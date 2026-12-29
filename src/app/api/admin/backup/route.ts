import { NextResponse } from "next/server";
import { isResponse, requireRole } from "@/lib/auth";
import { parseJsonLimited, handleRouteError } from "@/lib/http";
import { writeAudit } from "@/lib/audit";
import { getBackupSettingsView, saveBackupSettings, listBackupRuns } from "@/lib/backup";

export async function GET(req: Request) {
  try {
    const auth = await requireRole(req, ["super_admin"]);
    if (isResponse(auth)) return auth;
    const [settings, runs] = await Promise.all([getBackupSettingsView(), listBackupRuns(30)]);
    return NextResponse.json({ settings, runs });
  } catch (e) {
    return handleRouteError(e, "admin/backup GET");
  }
}

export async function PATCH(req: Request) {
  try {
    const auth = await requireRole(req, ["super_admin"]);
    if (isResponse(auth)) return auth;
    const body = await parseJsonLimited<any>(req, 16 * 1024);
    const before = await getBackupSettingsView();
    let after;
    try {
      after = await saveBackupSettings(body && typeof body === "object" && !Array.isArray(body) ? body : {});
    } catch (e: any) {
      return NextResponse.json({ error: e instanceof Error ? e.message : "تنظیمات پشتیبان‌گیری نامعتبر است" }, { status: 400 });
    }
    await writeAudit({
      req,
      actor: auth,
      action: "admin.backup_settings_updated",
      targetType: "platform_settings",
      targetId: "s3_backup",
      before,
      after,
    });
    return NextResponse.json({ ok: true, settings: after, runs: await listBackupRuns(30) });
  } catch (e) {
    return handleRouteError(e, "admin/backup PATCH");
  }
}
