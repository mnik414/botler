import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { isResponse, requireTenantOwner } from "@/lib/auth";
import { parseJsonLimited, handleRouteError } from "@/lib/http";
import { enqueueJob } from "@/lib/ingestion-worker";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const body = await parseJsonLimited<any>(req, 4096).catch(() => ({}));
    const { searchParams } = new URL(req.url);
    const auth = await requireTenantOwner(req, body.tenantId || searchParams.get("tenantId"));
    if (isResponse(auth)) return auth;
    const item = await db.knowledgeItem.findFirst({ where: { id, tenantId: auth.tenantId } });
    if (!item) return NextResponse.json({ error: "منبع دانش یافت نشد" }, { status: 404 });
    const job = await enqueueJob({
      tenantId: auth.tenantId,
      type: item.type === "website" ? "website_recrawl" : "reindex",
      knowledgeItemId: item.id,
      sourceName: item.title,
      payload: item.type === "website" ? { url: item.url, maxPages: 8, maxDepth: 1, recrawlHours: 24 } : {},
      itemStatus: "queued",
    });
    return NextResponse.json({ ok: true, job: { id: job.id, status: job.status } }, { status: 202 });
  } catch (e) {
    return handleRouteError(e, "knowledge/reindex");
  }
}
