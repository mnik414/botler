import { NextResponse } from "next/server";
import { isResponse, requireRole } from "@/lib/auth";
import { handleRouteError } from "@/lib/http";
import { runHealthChecks } from "@/lib/health-check";
import { processQueue } from "@/lib/ingestion-worker";

export async function POST(req: Request) {
  try {
    const auth = await requireRole(req, ["super_admin"]);
    if (isResponse(auth)) return auth;
    const channels = await runHealthChecks();
    const jobs = await processQueue(10);
    return NextResponse.json({ ok: true, channels, jobsProcessed: jobs });
  } catch (e) {
    return handleRouteError(e, "admin/health/check");
  }
}
