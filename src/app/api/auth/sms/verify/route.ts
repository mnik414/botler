import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { clientIp, rateLimit, tooManyRequests } from "@/lib/rate-limit";
import { parseJsonLimited, handleRouteError } from "@/lib/http";
import { logger } from "@/lib/logger";
import { writeAudit } from "@/lib/audit";
import { finishLogin } from "@/lib/login-flow";
import { isPhoneAssignedToOtherUser, normalizeSmsPhone, verifySmsChallenge } from "@/lib/sms-auth";

// POST /api/auth/sms/verify — verify an SMS code and finish login.
export async function POST(req: Request) {
  try {
    const ip = clientIp(req);
    const limit = await rateLimit(`sms-verify:${ip}`, 30, 15 * 60_000);
    if (!limit.ok) return tooManyRequests(limit.retryAfterSec, "تعداد تلاش‌های تأیید کد پیامکی بیش از حد مجاز است.");

    const body = await parseJsonLimited<any>(req, 4 * 1024);
    const challengeId = typeof body.challengeId === "string" ? body.challengeId.trim() : "";
    const code = typeof body.code === "string" ? body.code.trim() : "";
    if (!challengeId || !code) {
      return NextResponse.json({ error: "شناسه و کد پیامکی الزامی است", code: "SMS_CODE_INVALID" }, { status: 400 });
    }
    const verified = await verifySmsChallenge(challengeId, code);
    if (!verified.ok) {
      return NextResponse.json(
        { error: "کد پیامکی نامعتبر یا منقضی است", code: "SMS_CODE_INVALID" },
        { status: 401 },
      );
    }
    const challenge = verified.challenge;
    if (!challenge.userId || challenge.purpose === "change_phone") {
      return NextResponse.json(
        { error: "کد پیامکی نامعتبر یا منقضی است", code: "SMS_CODE_INVALID" },
        { status: 401 },
      );
    }
    const user = await db.user.findUnique({ where: { id: challenge.userId } });
    if (!user || user.deletedAt) {
      return NextResponse.json({ error: "حساب کاربری یافت نشد" }, { status: 401 });
    }

    if (challenge.purpose === "setup_phone") {
      if (await isPhoneAssignedToOtherUser(challenge.phone, user.id)) {
        return NextResponse.json({ error: "این شماره موبایل قبلاً برای حساب دیگری ثبت شده است" }, { status: 409 });
      }
      await db.user.update({
        where: { id: user.id },
        data: { phone: challenge.phone, phoneVerifiedAt: new Date() },
      });
    } else {
      if (!user.phone || normalizeSmsPhone(user.phone) !== challenge.phone) {
        return NextResponse.json(
          { error: "شماره موبایل حساب تغییر کرده است؛ دوباره تلاش کنید", code: "SMS_CODE_INVALID" },
          { status: 401 },
        );
      }
      await db.user.update({
        where: { id: user.id },
        data: { phoneVerifiedAt: user.phoneVerifiedAt || new Date() },
      }).catch(() => {});
    }

    await writeAudit({
      req,
      actor: { id: user.id, email: user.email, role: user.role },
      action: challenge.purpose === "setup_phone" ? "auth.phone_verified_setup" : "auth.sms_login",
      targetType: "user",
      targetId: user.id,
    });
    const response = await finishLogin(user.id, req);
    logger.info("sms login success", { userId: user.id, role: user.role, setup: challenge.purpose === "setup_phone" });
    return response;
  } catch (e) {
    return handleRouteError(e, "auth/sms/verify");
  }
}
