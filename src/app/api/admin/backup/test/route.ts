import { NextResponse } from "next/server";
import { isResponse, requireRole } from "@/lib/auth";
import { handleRouteError } from "@/lib/http";
import { writeAudit } from "@/lib/audit";
import { testBackupConnection } from "@/lib/backup";

export const maxDuration = 60;

export async function POST(req: Request) {
  try {
    const auth = await requireRole(req, ["super_admin"]);
    if (isResponse(auth)) return auth;
    try {
      await testBackupConnection();
    } catch (e: any) {
      await writeAudit({
        req,
        actor: auth,
        action: "admin.backup_connection_tested",
        targetType: "platform_settings",
        targetId: "s3_backup",
        before: {},
        after: { ok: false, error: String(e?.message || e).slice(0, 500) },
      });
      return NextResponse.json({ error: e?.message || "اتصال به S3 ناموفق بود" }, { status: 400 });
    }
    await writeAudit({
      req,
      actor: auth,
      action: "admin.backup_connection_tested",
      targetType: "platform_settings",
      targetId: "s3_backup",
      before: {},
      after: { ok: true },
    });
    return NextResponse.json({ ok: true });
  } catch (e) {
    return handleRouteError(e, "admin/backup/test POST");
  }
}
