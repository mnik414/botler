import { NextResponse } from "next/server";
import { isResponse, requireRole } from "@/lib/auth";
import { parseJsonLimited, handleRouteError } from "@/lib/http";
import { rateLimit } from "@/lib/rate-limit";
import { removePushSubscription, savePushSubscription } from "@/lib/push";

const ALLOWED_ROLES = ["super_admin", "business_owner", "operator"];

export async function POST(req: Request) {
  try {
    const auth = await requireRole(req, ALLOWED_ROLES);
    if (isResponse(auth)) return auth;
    const limited = await rateLimit(`push-subscribe:${auth.id}`, 30, 60_000);
    if (!limited.ok) {
      return NextResponse.json(
        { error: "تعداد درخواست‌ها زیاد است؛ کمی بعد دوباره تلاش کنید" },
        { status: 429, headers: limited.retryAfterSec ? { "Retry-After": String(limited.retryAfterSec) } : undefined },
      );
    }
    const body = await parseJsonLimited<any>(req, 16 * 1024);
    const subscription = body && typeof body === "object" && body.subscription ? body.subscription : body;
    await savePushSubscription(auth.id, auth.tenantId || null, subscription, req.headers.get("user-agent") || "");
    return NextResponse.json({ ok: true });
  } catch (e: any) {
    if (e instanceof Error && /نامعتبر/.test(e.message)) {
      return NextResponse.json({ error: e.message }, { status: 400 });
    }
    return handleRouteError(e, "push/subscribe POST");
  }
}

export async function DELETE(req: Request) {
  try {
    const auth = await requireRole(req, ALLOWED_ROLES);
    if (isResponse(auth)) return auth;
    const body = await parseJsonLimited<any>(req, 4096);
    const result = await removePushSubscription(auth.id, body?.endpoint);
    return NextResponse.json(result);
  } catch (e) {
    return handleRouteError(e, "push/subscribe DELETE");
  }
}
