import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getAuthUser, unauthorized } from "@/lib/auth";
import { clientIp, rateLimit, rateLimitDurable, tooManyRequests } from "@/lib/rate-limit";
import { handleRouteError } from "@/lib/http";
import { createOneTimeToken } from "@/lib/accounts";
import { sendMail, appBaseUrl } from "@/lib/mailer";
import { getPlatformSettings } from "@/lib/config";

export async function POST(req: Request) {
  try {
    const user = await getAuthUser(req);
    if (!user) return unauthorized();
    const limit = await rateLimit(`resend-verify:${clientIp(req)}`, 5, 60 * 60_000);
    if (!limit.ok) return tooManyRequests(limit.retryAfterSec);
    const durable = await rateLimitDurable(`resend-verify-user:${user.id}`, 5, 60 * 60_000);
    if (!durable.ok) return tooManyRequests(durable.retryAfterSec);
    const dbUser = await db.user.findUnique({ where: { id: user.id }, select: { id: true, email: true, emailVerifiedAt: true } });
    if (!dbUser) return unauthorized();
    if (dbUser.emailVerifiedAt) return NextResponse.json({ ok: true, alreadyVerified: true, message: "ایمیل شما قبلاً تأیید شده است." });
    const token = await createOneTimeToken(user.id, "verify_email", 24 * 3600_000);
    const settings = await getPlatformSettings();
    const link = `${appBaseUrl(req)}/?view=verify-email&token=${encodeURIComponent(token)}`;
    await sendMail(dbUser.email, `تأیید ایمیل ${settings.platformName || "باتلر"}`, `برای تأیید ایمیل خود روی لینک زیر کلیک کنید (اعتبار ۲۴ ساعت):\n${link}`);
    return NextResponse.json({ ok: true, message: "ایمیل تأیید مجدداً ارسال شد." });
  } catch (e) {
    return handleRouteError(e, "auth/resend-verification");
  }
}
