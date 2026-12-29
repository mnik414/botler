import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getAuthUser, unauthorized } from "@/lib/auth";
import { clientIp, rateLimit, rateLimitDurable, tooManyRequests } from "@/lib/rate-limit";
import { parseJsonLimited, handleRouteError } from "@/lib/http";
import { writeAudit } from "@/lib/audit";
import {
  createSmsChallenge,
  getSmsAuthSettingsView,
  isPhoneAssignedToOtherUser,
  maskSmsPhone,
  normalizeSmsPhone,
  sendSmsOtp,
  verifySmsChallenge,
} from "@/lib/sms-auth";

// POST /api/auth/phone — authenticated user sets/changes their own mobile number via SMS.
export async function POST(req: Request) {
  try {
    const auth = await getAuthUser(req);
    if (!auth) return unauthorized();
    const ip = clientIp(req);

    const body = await parseJsonLimited<any>(req, 4 * 1024);
    const action = typeof body.action === "string" ? body.action : "";

    if (action === "request") {
      const limit = await rateLimitDurable(`phone-change-ip:${ip}`, 20, 15 * 60_000);
      if (!limit.ok) return tooManyRequests(limit.retryAfterSec);
      const soft = await rateLimit(`phone-change-soft:${auth.id}`, 5, 60_000);
      if (!soft.ok) return tooManyRequests(soft.retryAfterSec);
      const view = await getSmsAuthSettingsView();
      if (!view.ready) {
        return NextResponse.json({ error: "سامانه پیامکی پلتفرم فعال نیست" }, { status: 400 });
      }
      const phone = normalizeSmsPhone(body.phone);
      if (!phone) return NextResponse.json({ error: "شماره موبایل معتبر ایران وارد کنید" }, { status: 400 });
      if (await isPhoneAssignedToOtherUser(phone, auth.id)) {
        return NextResponse.json({ error: "این شماره موبایل قبلاً ثبت شده است" }, { status: 409 });
      }
      const challenge = await createSmsChallenge({ userId: auth.id, phone, purpose: "change_phone", ip });
      const sent = await sendSmsOtp(phone, challenge.code);
      if (!sent.ok) {
        await db.smsOtpChallenge.updateMany({ where: { id: challenge.challengeId }, data: { consumedAt: new Date() } }).catch(() => {});
        return NextResponse.json({ error: "ارسال کد پیامکی ناموفق بود" }, { status: 503 });
      }
      return NextResponse.json({
        ok: true,
        challengeId: challenge.challengeId,
        phoneMasked: maskSmsPhone(phone),
        message: "کد تأیید به شماره موبایل ارسال شد.",
      });
    }

    if (action === "verify") {
      const limit = await rateLimit(`phone-change-verify:${ip}`, 30, 15 * 60_000);
      if (!limit.ok) return tooManyRequests(limit.retryAfterSec);
      const challengeId = typeof body.challengeId === "string" ? body.challengeId.trim() : "";
      const code = typeof body.code === "string" ? body.code.trim() : "";
      const verified = await verifySmsChallenge(challengeId, code);
      if (!verified.ok || verified.challenge.purpose !== "change_phone" || verified.challenge.userId !== auth.id) {
        return NextResponse.json({ error: "کد پیامکی نامعتبر یا منقضی است", code: "SMS_CODE_INVALID" }, { status: 401 });
      }
      const phone = verified.challenge.phone;
      if (await isPhoneAssignedToOtherUser(phone, auth.id)) {
        return NextResponse.json({ error: "این شماره موبایل قبلاً ثبت شده است" }, { status: 409 });
      }
      await db.user.update({ where: { id: auth.id }, data: { phone, phoneVerifiedAt: new Date() } });
      await writeAudit({
        req,
        actor: { id: auth.id, role: auth.role },
        action: "auth.phone_changed",
        targetType: "user",
        targetId: auth.id,
        after: { phoneVerified: true },
      });
      return NextResponse.json({ ok: true, phone: maskSmsPhone(phone), message: "شماره موبایل تأیید و ذخیره شد." });
    }

    return NextResponse.json({ error: "عملیات نامعتبر است" }, { status: 400 });
  } catch (e) {
    return handleRouteError(e, "auth/phone");
  }
}
