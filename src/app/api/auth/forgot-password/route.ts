import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { clientIp, rateLimit, rateLimitDurable, tooManyRequests } from "@/lib/rate-limit";
import { parseJsonLimited, handleRouteError } from "@/lib/http";
import { createOneTimeToken } from "@/lib/accounts";
import { sendMail, appBaseUrl } from "@/lib/mailer";
import { getPlatformSettings } from "@/lib/config";

export async function POST(req: Request) {
  try {
    const ip = clientIp(req);
    const limit = await rateLimit(`forgot:${ip}`, 10, 15 * 60_000);
    if (!limit.ok) return tooManyRequests(limit.retryAfterSec);
    const durable = await rateLimitDurable(`forgot:${ip}`, 20, 60 * 60_000);
    if (!durable.ok) return tooManyRequests(durable.retryAfterSec);
    const body = await parseJsonLimited<any>(req, 4 * 1024);
    const email = typeof body.email === "string" ? body.email.toLowerCase().trim() : "";
    if (!email) return NextResponse.json({ error: "ایمیل را وارد کنید" }, { status: 400 });

    // Always return the same response (no account enumeration).
    const user = await db.user.findUnique({ where: { email }, select: { id: true, deletedAt: true, email: true } });
    if (user && !user.deletedAt) {
      const emailLimit = await rateLimitDurable(`forgot-email:${email}`, 5, 60 * 60_000);
      if (emailLimit.ok) {
        const token = await createOneTimeToken(user.id, "reset_password", 30 * 60_000);
        const settings = await getPlatformSettings();
        const link = `${appBaseUrl(req)}/?view=reset-password&token=${encodeURIComponent(token)}`;
        await sendMail(
          email,
          `بازیابی رمز عبور ${settings.platformName || "باتلر"}`,
          `برای تعیین رمز عبور جدید روی لینک زیر کلیک کنید (اعتبار ۳۰ دقیقه، یک‌بار مصرف):\n${link}\n\nاگر این درخواست از طرف شما نبود، این ایمیل را نادیده بگیرید.`
        );
      }
    }
    return NextResponse.json({ ok: true, message: "اگر حسابی با این ایمیل وجود داشته باشد، لینک بازیابی ارسال می‌شود." });
  } catch (e) {
    return handleRouteError(e, "auth/forgot-password");
  }
}
