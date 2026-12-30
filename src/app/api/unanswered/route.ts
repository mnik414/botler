import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { isResponse, requireTenant, requireTenantOwner } from "@/lib/auth";
import { parseJsonLimited, handleRouteError } from "@/lib/http";
import { buildChunks } from "@/lib/text";
import { embedKnowledgeItem, invalidateKnowledgeCache } from "@/lib/rag";
import { markBotlerManuallyManagedIfPlatform } from "@/lib/platform-tenant";

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const auth = await requireTenant(req, searchParams.get("tenantId"));
    if (isResponse(auth)) return auth;
    const includeResolved = searchParams.get("includeResolved") === "1";
    const items = await db.unansweredQuestion.findMany({
      where: { tenantId: auth.tenantId, ...(includeResolved ? {} : { resolvedAt: null }) },
      orderBy: { createdAt: "desc" },
      take: 200,
    });
    return NextResponse.json(items);
  } catch (e) {
    return handleRouteError(e, "unanswered GET");
  }
}

export async function PATCH(req: Request) {
  try {
    const body = await parseJsonLimited<any>(req, 32 * 1024);
    const auth = await requireTenantOwner(req, body.tenantId);
    if (isResponse(auth)) return auth;
    if (typeof body.id !== "string") return NextResponse.json({ error: "id الزامی است" }, { status: 400 });
    const row = await db.unansweredQuestion.findFirst({ where: { id: body.id, tenantId: auth.tenantId } });
    if (!row) return NextResponse.json({ error: "مورد یافت نشد" }, { status: 404 });

    // Convert an unanswered question into a FAQ knowledge item using the provided answer.
    if (typeof body.answer === "string" && body.answer.trim()) {
      const content = body.answer.trim();
      const question = row.question.slice(0, 1000);
      const chunks = buildChunks(content, question);
      const item = await db.knowledgeItem.create({
        data: {
          tenantId: auth.tenantId,
          type: "faq",
          title: question.slice(0, 300),
          question,
          content,
          chunksJson: JSON.stringify(chunks),
          status: "ready",
          size: content.length,
          progress: 100,
        },
      });
      await markBotlerManuallyManagedIfPlatform(auth.tenantId);
      await embedKnowledgeItem(auth.tenantId, item.id, chunks);
      invalidateKnowledgeCache(auth.tenantId);
      await db.unansweredQuestion.update({ where: { id: row.id }, data: { resolvedAt: new Date() } });
      return NextResponse.json({ ok: true, knowledgeItemId: item.id });
    }
    const updated = await db.unansweredQuestion.update({
      where: { id: row.id },
      data: { resolvedAt: body.resolved === false ? null : new Date() },
    });
    return NextResponse.json({ ok: true, item: updated });
  } catch (e) {
    return handleRouteError(e, "unanswered PATCH");
  }
}
