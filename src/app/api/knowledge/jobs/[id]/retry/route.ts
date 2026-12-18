import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { isResponse, requireTenantOwner } from "@/lib/auth";
import { parseJsonLimited, handleRouteError } from "@/lib/http";
import { scheduleWorker } from "@/lib/ingestion-worker";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const body = await parseJsonLimited<any>(req, 4096).catch(() => ({}));
    const auth = await requireTenantOwner(req, body.tenantId);
    if (isResponse(auth)) return auth;
    const job = await db.ingestionJob.findFirst({ where: { id, tenantId: auth.tenantId } });
    if (!job) return NextResponse.json({ error: "job not found" }, { status: 404 });
    await db.ingestionJob.update({
      where: { id },
      data: { status: "queued", attempts: 0, errorMessage: "", scheduledAt: new Date() },
    });
    if (job.knowledgeItemId) {
      await db.knowledgeItem.update({ where: { id: job.knowledgeItemId }, data: { status: "queued", errorMessage: "" } }).catch(() => {});
    }
    scheduleWorker();
    return NextResponse.json({ ok: true });
  } catch (e) {
    return handleRouteError(e, "knowledge/jobs/retry");
  }
}
