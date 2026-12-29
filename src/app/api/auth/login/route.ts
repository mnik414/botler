import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import bcrypt from "bcryptjs";
import { clientIp, rateLimit, rateLimitDurable, tooManyRequests } from "@/lib/rate-limit";
import { parseJsonLimited, handleRouteError } from "@/lib/http";
import { decryptSecret, verifyTotp } from "@/lib/crypto";
import { logger } from "@/lib/logger";
import { writeAudit } from "@/lib/audit";
import { finishLogin } from "@/lib/login-flow";
import {
  createSmsChallenge,
  getActiveSmsAuth,
  isPhoneAssignedToOtherUser,
  maskSmsPhone,
  normalizeSmsPhone,
  sendSmsOtp,
} from "@/lib/sms-auth";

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
    const smsAuth = await getActiveSmsAuth();
    // When SMS login is available, a blank password is allowed so legacy
    // accounts created without a password can verify via phone/SMS instead of
    // hitting a dead-end validation or credentials error.
    if (!email || (!password && !smsAuth)) return NextResponse.json({ error: "ایمیل و رمز عبور را وارد کنید" }, { status: 400 });

    const comboKey = `login-combo:${ip}:${email.slice(0, 200)}`;
    const comboLimit = await rateLimitDurable(comboKey, 8, 15 * 60_000);
    if (!comboLimit.ok) {
      return tooManyRequests(comboLimit.retryAfterSec, "تلاش‌های ورود برای این حساب از این نشانی بیش از حد مجاز است. کمی بعد دوباره تلاش کنید.");
    }

    const user = await db.user.findUnique({ where: { email }, include: { tenant: true } });
    if (!user || user.deletedAt) {
      await bcrypt.compare(password || "", DUMMY_PASSWORD_HASH).catch(() => {});
      await new Promise((r) => setTimeout(r, 250));
      return NextResponse.json({ error: "ایمیل یا رمز عبور اشتباه است" }, { status: 401 });
    }
    const passwordless = !user.passwordHash;
    if (passwordless) {
      if (!smsAuth) {
        return NextResponse.json(
          { error: "برای این حساب هنوز رمز عبور تنظیم نشده است؛ از «رمز عبور را فراموش کردید؟» برای تنظیم رمز استفاده کنید.", code: "PASSWORD_NOT_SET" },
          { status: 403 },
        );
      }
    } else {
      const valid = await bcrypt.compare(password, user.passwordHash);
      if (!valid) {
        await new Promise((r) => setTimeout(r, 250));
        return NextResponse.json({ error: "ایمیل یا رمز عبور اشتباه است" }, { status: 401 });
      }
    }

    if (smsAuth?.loginMode === "sms_only" && !passwordless) {
      return NextResponse.json(
        { error: "ورود با رمز عبور غیرفعال است؛ با کد پیامکی وارد شوید", code: "SMS_LOGIN_REQUIRED" },
        { status: 403 },
      );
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

    // Default mode after activating SMS: password first, then SMS code (multi-step).
    // Legacy accounts without a password always use phone/SMS verification
    // (and are asked to register + verify a phone if none is stored).
    const requiresSms = !!smsAuth && (smsAuth.loginMode === "password_sms" || passwordless);
    if (requiresSms) {
      const smsLimit = await rateLimitDurable(`sms-2fa:${user.id}`, 5, 10 * 60_000);
      if (!smsLimit.ok) {
        return tooManyRequests(smsLimit.retryAfterSec, "تعداد ارسال کد پیامکی برای این حساب بیش از حد مجاز است. کمی بعد دوباره تلاش کنید.");
      }
      let phone = user.phone ? normalizeSmsPhone(user.phone) : "";
      const isSetup = !phone;
      if (isSetup) {
        const rawPhone = typeof body.phone === "string" ? body.phone.trim() : "";
        if (!rawPhone) {
          return NextResponse.json(
            { error: "برای ورود باید شماره موبایل خود را ثبت و تأیید کنید", code: "PHONE_REQUIRED", requiresPhone: true },
            { status: 401 },
          );
        }
        phone = normalizeSmsPhone(rawPhone);
        if (!phone) {
          return NextResponse.json({ error: "شماره موبایل معتبر ایران وارد کنید" }, { status: 400 });
        }
        if (await isPhoneAssignedToOtherUser(phone, user.id)) {
          return NextResponse.json({ error: "این شماره موبایل قابل استفاده نیست" }, { status: 400 });
        }
      }
      const challenge = await createSmsChallenge({
        userId: user.id,
        phone,
        purpose: isSetup ? "setup_phone" : "login_2fa",
        ip,
      });
      const sent = await sendSmsOtp(phone, challenge.code);
      if (!sent.ok) {
        await db.smsOtpChallenge.updateMany({
          where: { id: challenge.challengeId },
          data: { consumedAt: new Date() },
        }).catch(() => {});
        return NextResponse.json(
          { error: `ارسال کد پیامکی ناموفق بود${sent.error ? `: ${sent.error}` : ""}` },
          { status: 503 },
        );
      }
      return NextResponse.json({
        ok: true,
        requiresSms: true,
        code: "SMS_REQUIRED",
        challengeId: challenge.challengeId,
        phoneMasked: maskSmsPhone(phone),
        isSetup,
        message: isSetup ? "کد تأیید به شماره موبایل ارسال شد" : "کد ورود به شماره موبایل شما ارسال شد",
      });
    }

    const response = await finishLogin(user.id, req);
    logger.info("login success", { userId: user.id, role: user.role });
    return response;
  } catch (e) {
    return handleRouteError(e, "auth/login");
  }
}
