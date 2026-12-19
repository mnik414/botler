import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import bcrypt from "bcryptjs";
import { clientIp, rateLimit, rateLimitDurable, tooManyRequests } from "@/lib/rate-limit";
import { parseJsonLimited, handleRouteError } from "@/lib/http";
import { issueSessionForUser, setAuthCookies } from "@/lib/session";
import { decryptSecret, verifyTotp } from "@/lib/crypto";
import { logger } from "@/lib/logger";
import { writeAudit } from "@/lib/audit";

const DUMMY_PASSWORD_HASH = "$2b$12$t2IIkOpzlh.ZbAxothK/j./mnELYB65i8NCUmebqUJDgxofIlutPC";

export async function POST(req: Request) {
  try {
    const ip = clientIp(req);
    // Durable limits survive restarts: per-IP and per-IP+account (never global account lockout).
    const ipLimit = await rateLimitDurable(`login-ip:${ip}`, 30, 5 * 60_000);
    if (!ipLimit.ok) return tooManyRequests(ipLimit.retryAfterSec, "تلاش‌های ورود از این نشانی بیش از حد مجاز است. کمی بعد دوباره تلاش کنید.");
    const softLimit = await rateLimit(`login-soft:${ip}`, 15, 60_000);
    if (!softLimit.ok) return tooManyRequests(softLimit.retryAfterSec);

    const body = await parseJsonLimited<any>(req, 8 * 1024);
    const email = typeof body.email === "string" ? body.email.toLowerCase().trim() : "";
    const password = typeof body.password === "string" ? body.password : "";
    if (!email || !password) return NextResponse.json({ error: "ایمیل و رمز عبور را وارد کنید" }, { status: 400 });

    const comboKey = `login-combo:${ip}:${email.slice(0, 200)}`;
    const comboLimit = await rateLimitDurable(comboKey, 8, 15 * 60_000);
    if (!comboLimit.ok) {
      return tooManyRequests(comboLimit.retryAfterSec, "تلاش‌های ورود برای این حساب از این نشانی بیش از حد مجاز است. کمی بعد دوباره تلاش کنید.");
    }

    const user = await db.user.findUnique({ where: { email }, include: { tenant: true } });
    if (!user || !user.passwordHash || user.deletedAt) {
      await bcrypt.compare(password, DUMMY_PASSWORD_HASH).catch(() => {});
      await new Promise((r) => setTimeout(r, 250));
      return NextResponse.json({ error: "ایمیل یا رمز عبور اشتباه است" }, { status: 401 });
    }
    const valid = await bcrypt.compare(password, user.passwordHash);
    if (!valid) {
      await new Promise((r) => setTimeout(r, 250));
      return NextResponse.json({ error: "ایمیل یا رمز عبور اشتباه است" }, { status: 401 });
    }

    // 2FA check (optional for all roles, including super_admin)
    if (user.twoFactorEnabled && user.twoFactorSecret) {
      const code = typeof body.totp === "string" ? body.totp.trim() : "";
      if (!code) {
        return NextResponse.json({ error: "کد ورود دو مرحله‌ای را وارد کنید", code: "TOTP_REQUIRED", requires2fa: true }, { status: 401 });
      }
      const secret = decryptSecret(user.twoFactorSecret);
      let usedRecovery = false;
      if (!verifyTotp(secret, code)) {
        const { consumeRecoveryCode } = await import("@/lib/recovery-codes");
        usedRecovery = await consumeRecoveryCode(user.id, code);
        if (!usedRecovery) {
          return NextResponse.json({ error: "کد دو مرحله‌ای نامعتبر است", code: "TOTP_INVALID", requires2fa: true }, { status: 401 });
        }
      }
      if (usedRecovery) {
        await writeAudit({ req, actor: { id: user.id, email: user.email, role: user.role }, action: "auth.2fa_recovery_used", targetType: "user", targetId: user.id });
      }
    }

    const { token, csrf } = await issueSessionForUser(user, req);
    await db.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } }).catch(() => {});

    const response = NextResponse.json({
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      avatarUrl: user.avatarUrl,
      emailVerified: !!user.emailVerifiedAt,
      twoFactorEnabled: user.twoFactorEnabled,
      tenant: user.tenant
        ? {
            id: user.tenant.id,
            slug: user.tenant.slug,
            name: user.tenant.name,
            businessType: user.tenant.businessType,
            accentColor: user.tenant.accentColor,
            status: user.tenant.status,
          }
        : null,
    });
    setAuthCookies(response, token, csrf);
    logger.info("login success", { userId: user.id, role: user.role });
    return response;
  } catch (e) {
    return handleRouteError(e, "auth/login");
  }
}
