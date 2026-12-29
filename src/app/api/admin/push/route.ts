import { NextResponse } from "next/server";
import { isResponse, requireRole } from "@/lib/auth";
import { parseJsonLimited, handleRouteError } from "@/lib/http";
import { writeAudit } from "@/lib/audit";
import { getPushSettingsView, savePushSettings } from "@/lib/push";

export async function GET(req: Request) {
  try {
    const auth = await requireRole(req, ["super_admin"]);
    if (isResponse(auth)) return auth;
    const settings = await getPushSettingsView();
    return NextResponse.json({ settings });
  } catch (e) {
    return handleRouteError(e, "admin/push GET");
  }
}

export async function PATCH(req: Request) {
  try {
    const auth = await requireRole(req, ["super_admin"]);
    if (isResponse(auth)) return auth;
    const body = await parseJsonLimited<any>(req, 16 * 1024);
    const before = await getPushSettingsView();
    let after;
    try {
      after = await savePushSettings(body && typeof body === "object" && !Array.isArray(body) ? body : {});
    } catch (e: any) {
      return NextResponse.json({ error: e instanceof Error ? e.message : "تنظیمات اعلان‌های وب نامعتبر است" }, { status: 400 });
    }
    await writeAudit({
      req,
      actor: auth,
      action: "admin.push_settings_updated",
      targetType: "platform_settings",
      targetId: "web_push",
      before,
      after,
    });
    return NextResponse.json({ ok: true, settings: after });
  } catch (e) {
    return handleRouteError(e, "admin/push PATCH");
  }
}
