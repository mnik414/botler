import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { clientIp, rateLimit, rateLimitDurable, tooManyRequests } from "@/lib/rate-limit";
import { parseJsonLimited, handleRouteError } from "@/lib/http";
import {
  createSmsChallenge,
  getActiveSmsAuth,
  maskSmsPhone,
  normalizeSmsPhone,
  sendSmsOtp,
} from "@/lib/sms-auth";

// POST /api/auth/sms/request — passwordless / alternate SMS login request.
// In password_sms mode codes are sent only from /api/auth/login after password.
export async function POST(req: Request) {
  try {
    const ip = clientIp(req);
    const ipLimit = await rateLimitDurable(`sms-login-ip:${ip}`, 20, 15 * 60_000);
    if (!ipLimit.ok) return tooManyRequests(ipLimit.retryAfterSec, "تعداد درخواست‌های کد پیامکی از این نشانی بیش از حد مجاز است.");
    const softLimit = await rateLimit(`sms-login-soft:${ip}`, 10, 60_000);
    if (!softLimit.ok) return tooManyRequests(softLimit.retryAfterSec);

    const body = await parseJsonLimited<any>(req, 4 * 1024);
    const phoneRaw = typeof body.phone === "string" ? body.phone.trim() : "";
    if (!phoneRaw) return NextResponse.json({ error: "شماره موبایل را وارد کنید" }, { status: 400 });
    const phone = normalizeSmsPhone(phoneRaw);
    if (!phone) return NextResponse.json({ error: "شماره موبایل معتبر ایران وارد کنید" }, { status: 400 });

    const sms = await getActiveSmsAuth();
    if (!sms) return NextResponse.json({ error: "ورود با پیامک فعال نیست", code: "SMS_LOGIN_DISABLED" }, { status: 403 });
    if (sms.loginMode === "password_sms") {
      return NextResponse.json(
        { error: "در حالت ورود چندمرحله‌ای، ابتدا رمز عبور را وارد کنید", code: "SMS_LOGIN_DISABLED" },
        { status: 403 },
      );
    }

    const phoneLimit = await rateLimitDurable(`sms-login-phone:${phone}`, 5, 10 * 60_000);
    if (!phoneLimit.ok) return tooManyRequests(phoneLimit.retryAfterSec, "تعداد درخواست کد برای این شماره بیش از حد مجاز است.");

    const user = await db.user.findFirst({ where: { phone, deletedAt: null }, select: { id: true } });
    if (user) {
      const challenge = await createSmsChallenge({ userId: user.id, phone, purpose: "sms_login", ip });
      const sent = await sendSmsOtp(phone, challenge.code);
      if (!sent.ok) {
        await db.smsOtpChallenge.updateMany({
          where: { id: challenge.challengeId },
          data: { consumedAt: new Date() },
        }).catch(() => {});
        return NextResponse.json({ error: "ارسال کد پیامکی ناموفق بود. لطفاً کمی بعد دوباره تلاش کنید." }, { status: 503 });
      }
      return NextResponse.json({
        ok: true,
        challengeId: challenge.challengeId,
        phoneMasked: maskSmsPhone(phone),
        expiresInSec: 300,
        message: "کد ورود به شماره موبایل شما ارسال شد.",
      });
    }

    // Unknown phone: identical response shape without sending an SMS (no enumeration).
    const dummy = await createSmsChallenge({ userId: null, phone, purpose: "sms_login", ip });
    return NextResponse.json({
      ok: true,
      challengeId: dummy.challengeId,
      phoneMasked: maskSmsPhone(phone),
      expiresInSec: 300,
      message: "اگر حسابی با این شماره وجود داشته باشد، کد ورود ارسال می‌شود.",
    });
  } catch (e) {
    return handleRouteError(e, "auth/sms/request");
  }
}
