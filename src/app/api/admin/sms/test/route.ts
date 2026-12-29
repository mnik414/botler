import { NextResponse } from "next/server";
import { clientIp, rateLimit, tooManyRequests } from "@/lib/rate-limit";
import { parseJsonLimited, handleRouteError } from "@/lib/http";
import { isResponse, requireRole } from "@/lib/auth";
import { generateSmsCode, getSmsAuthSettingsView, normalizeSmsPhone, sendSmsOtp } from "@/lib/sms-auth";

// POST /api/admin/sms/test — send a test login code using current Kavenegar config.
export async function POST(req: Request) {
  try {
    const auth = await requireRole(req, ["super_admin"]);
    if (isResponse(auth)) return auth;
    const limit = await rateLimit(`sms-test:${clientIp(req)}`, 10, 10 * 60_000);
    if (!limit.ok) return tooManyRequests(limit.retryAfterSec);
    const body = await parseJsonLimited<any>(req, 4 * 1024);
    const phone = normalizeSmsPhone(body.phone);
    if (!phone) return NextResponse.json({ error: "شماره موبایل معتبر ایران وارد کنید" }, { status: 400 });
    const view = await getSmsAuthSettingsView();
    if (!view.ready) {
      return NextResponse.json({ error: "ابتدا تنظیمات پیامک را کامل و فعال کنید" }, { status: 400 });
    }
    const result = await sendSmsOtp(phone, generateSmsCode());
    if (!result.ok) {
      return NextResponse.json({ error: `ارسال پیامک تست ناموفق بود: ${result.error}` }, { status: 502 });
    }
    return NextResponse.json({ ok: true, message: "پیامک تست ارسال شد." });
  } catch (e) {
    return handleRouteError(e, "admin/sms/test");
  }
}
