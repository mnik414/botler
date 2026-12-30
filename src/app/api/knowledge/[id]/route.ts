import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { isResponse, requireTenantOwner } from "@/lib/auth";
import { parseJsonLimited, handleRouteError } from "@/lib/http";
import { buildChunks } from "@/lib/text";
import { embedKnowledgeItem, invalidateKnowledgeCache } from "@/lib/rag";
import { enqueueJob } from "@/lib/ingestion-worker";
import { markBotlerManuallyManagedIfPlatform } from "@/lib/platform-tenant";

// PATCH /api/knowledge/[id] — edit title/content/question/url and re-chunk.
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const body = await parseJsonLimited<any>(req, 1_200_000);
    const auth = await requireTenantOwner(req, body.tenantId);
    if (isResponse(auth)) return auth;

    const existing = await db.knowledgeItem.findFirst({ where: { id, tenantId: auth.tenantId } });
    if (!existing) return NextResponse.json({ error: "منبع دانش یافت نشد" }, { status: 404 });

    const data: any = {};
    if (typeof body.title === "string" && body.title.trim()) data.title = body.title.trim().slice(0, 300);
    if (typeof body.question === "string") data.question = body.question.trim().slice(0, 1000);
    if (typeof body.url === "string") data.url = body.url.slice(0, 2000);
    if (typeof body.content === "string") {
      if (body.content.length > 1_000_000) return NextResponse.json({ error: "محتوا بیش از حد طولانی است (حداکثر ۱ میلیون کاراکتر)" }, { status: 400 });
      if (body.content.trim().length < 2) return NextResponse.json({ error: "محتوا معتبر نیست" }, { status: 400 });
      data.content = body.content;
    }

    const content = data.content ?? existing.content;
    const question = data.question ?? existing.question;
    if (existing.type === "faq" && !question.trim()) return NextResponse.json({ error: "سوال برای سوال متداول الزامی است" }, { status: 400 });
    const chunks = buildChunks(content, existing.type === "faq" ? question : undefined);
    const updated = await db.knowledgeItem.update({
      where: { id },
      data: {
        ...data,
        chunksJson: JSON.stringify(chunks),
        size: content.length,
        status: "ready",
        progress: 100,
        errorMessage: "",
        version: { increment: 1 },
      },
    });
    await markBotlerManuallyManagedIfPlatform(auth.tenantId);
    await embedKnowledgeItem(auth.tenantId, id, chunks);
    invalidateKnowledgeCache(auth.tenantId);
    // Queue a reindex job only when embeddings provider exists; keeps audit trail of processing.
    const job = await enqueueJob({
      tenantId: auth.tenantId,
      type: "reindex",
      knowledgeItemId: id,
      sourceName: updated.title,
      payload: {},
      maxAttempts: 2,
    });
    await db.knowledgeItem.update({ where: { id }, data: { status: "ready" } }).catch(() => {});
    return NextResponse.json({ ...updated, chunks, job: { id: job.id } });
  } catch (e) {
    return handleRouteError(e, "knowledge/[id] PATCH");
  }
}

export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const { searchParams } = new URL(req.url);
    const auth = await requireTenantOwner(req, searchParams.get("tenantId"));
    if (isResponse(auth)) return auth;

    const item = await db.knowledgeItem.findFirst({ where: { id, tenantId: auth.tenantId }, select: { id: true, type: true } });
    if (!item) return NextResponse.json({ error: "not found" }, { status: 404 });

    await db.knowledgeItem.delete({ where: { id } });
    await db.ingestionJob.deleteMany({ where: { knowledgeItemId: id, status: "queued" } }).catch(() => {});
    await markBotlerManuallyManagedIfPlatform(auth.tenantId);
    invalidateKnowledgeCache(auth.tenantId);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return handleRouteError(e, "knowledge/[id] DELETE");
  }
}
