import { NextResponse } from "next/server";
import { isResponse, requireRole } from "@/lib/auth";
import { handleRouteError } from "@/lib/http";
import { writeAudit } from "@/lib/audit";
import { runBackupNow } from "@/lib/backup";

export const maxDuration = 180;

export async function POST(req: Request) {
  try {
    const auth = await requireRole(req, ["super_admin"]);
    if (isResponse(auth)) return auth;
    try {
      const run = await runBackupNow("manual");
      await writeAudit({
        req,
        actor: auth,
        action: "admin.backup_run_manual",
        targetType: "backup",
        targetId: run.id,
        before: {},
        after: { key: run.key, bucket: run.bucket, sizeBytes: run.sizeBytes, durationMs: run.durationMs },
      });
      return NextResponse.json({ ok: true, run });
    } catch (e: any) {
      return NextResponse.json({ error: e?.message || "پشتیبان‌گیری ناموفق بود" }, { status: 400 });
    }
  } catch (e) {
    return handleRouteError(e, "admin/backup/run POST");
  }
}
