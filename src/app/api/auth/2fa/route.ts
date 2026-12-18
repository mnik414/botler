import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { db } from "@/lib/db";
import { getAuthUser, unauthorized } from "@/lib/auth";
import { clientIp, rateLimit, tooManyRequests } from "@/lib/rate-limit";
import { parseJsonLimited, handleRouteError } from "@/lib/http";
import { decryptSecret, encryptSecret, generateTotpSecret, otpauthUrl, verifyTotp } from "@/lib/crypto";
import { getPlatformSettings } from "@/lib/config";
import { writeAudit } from "@/lib/audit";

export async function GET(req: Request) {
  const user = await getAuthUser(req);
  if (!user) return unauthorized();
  const row = await db.user.findUnique({ where: { id: user.id }, select: { twoFactorEnabled: true } });
  return NextResponse.json({ enabled: !!row?.twoFactorEnabled });
}

export async function POST(req: Request) {
  try {
    const auth = await getAuthUser(req);
    if (!auth) return unauthorized();
    const limit = await rateLimit(`2fa:${clientIp(req)}:${auth.id}`, 20, 15 * 60_000);
    if (!limit.ok) return tooManyRequests(limit.retryAfterSec);
    const body = await parseJsonLimited<any>(req, 4 * 1024);
    const action = body.action;
    const user = await db.user.findUnique({ where: { id: auth.id } });
    if (!user) return unauthorized();
    const settings = await getPlatformSettings();

    if (action === "begin") {
      if (user.twoFactorEnabled) return NextResponse.json({ error: "ورود دو مرحله‌ای از قبل فعال است" }, { status: 400 });
      const secret = generateTotpSecret();
      await db.user.update({ where: { id: user.id }, data: { twoFactorSecret: encryptSecret(secret), twoFactorEnabled: false } });
      return NextResponse.json({ secret, otpauthUrl: otpauthUrl(settings.platformName || "Butler", user.email, secret) });
    }
    if (action === "enable") {
      const code = typeof body.code === "string" ? body.code.trim() : "";
      if (!user.twoFactorSecret) return NextResponse.json({ error: "ابتدا مرحله راه‌اندازی را آغاز کنید" }, { status: 400 });
      if (!verifyTotp(decryptSecret(user.twoFactorSecret), code)) return NextResponse.json({ error: "کد ۶ رقمی نامعتبر است" }, { status: 400 });
      await db.user.update({ where: { id: user.id }, data: { twoFactorEnabled: true } });
      await writeAudit({ req, actor: user, action: "auth.2fa_enabled", targetType: "user", targetId: user.id });
      return NextResponse.json({ ok: true, enabled: true });
    }
    if (action === "disable") {
      if (user.role === "super_admin") return NextResponse.json({ error: "غیرفعال‌سازی 2FA برای مدیر پلتفرم مجاز نیست" }, { status: 400 });
      const code = typeof body.code === "string" ? body.code.trim() : "";
      const password = typeof body.password === "string" ? body.password : "";
      if (!password || !user.passwordHash || !(await bcrypt.compare(password, user.passwordHash))) {
        return NextResponse.json({ error: "رمز عبور نامعتبر است" }, { status: 401 });
      }
      if (!user.twoFactorEnabled || !verifyTotp(decryptSecret(user.twoFactorSecret), code)) {
        return NextResponse.json({ error: "کد دو مرحله‌ای نامعتبر است" }, { status: 400 });
      }
      await db.user.update({ where: { id: user.id }, data: { twoFactorEnabled: false, twoFactorSecret: "" } });
      await writeAudit({ req, actor: user, action: "auth.2fa_disabled", targetType: "user", targetId: user.id });
      return NextResponse.json({ ok: true, enabled: false });
    }
    return NextResponse.json({ error: "عملیات نامعتبر است" }, { status: 400 });
  } catch (e) {
    return handleRouteError(e, "auth/2fa");
  }
}
