import { NextResponse } from "next/server";
import { isResponse, requireRole } from "@/lib/auth";
import { handleRouteError } from "@/lib/http";
import { rateLimit } from "@/lib/rate-limit";
import { sendTestPushToUser } from "@/lib/push";

export async function POST(req: Request) {
  try {
    const auth = await requireRole(req, ["super_admin", "business_owner", "operator"]);
    if (isResponse(auth)) return auth;
    const limited = await rateLimit(`push-test:${auth.id}`, 5, 60_000);
    if (!limited.ok) {
      return NextResponse.json({ error: "تعداد درخواست ارسال اعلان آزمایشی زیاد است" }, { status: 429 });
    }
    const result = await sendTestPushToUser(auth.id, auth.role);
    if (result.sent === 0) {
      return NextResponse.json(
        { error: "هیچ دستگاهی برای حساب شما ثبت نشده است. ابتدا از آیکون زنگ بالای پنل، اعلان‌ها را فعال کنید.", ...result },
        { status: 400 },
      );
    }
    return NextResponse.json({ ok: true, ...result });
  } catch (e: any) {
    if (e instanceof Error && /فعال نشده/.test(e.message)) {
      return NextResponse.json({ error: e.message }, { status: 400 });
    }
    return handleRouteError(e, "push/test POST");
  }
}
