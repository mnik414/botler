import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { isResponse, requireTenant } from "@/lib/auth";
import { parsePagination } from "@/lib/pagination";
import { handleRouteError } from "@/lib/http";

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const { searchParams } = new URL(req.url);
    const auth = await requireTenant(req, searchParams.get("tenantId"));
    if (isResponse(auth)) return auth;
    const convo = await db.conversation.findFirst({ where: { id, tenantId: auth.tenantId }, select: { id: true } });
    if (!convo) return NextResponse.json({ error: "not found" }, { status: 404 });
    // Mark operator unread as read when opening the conversation.
    if (searchParams.get("markRead") !== "0") {
      await db.conversation.update({ where: { id }, data: { operatorUnread: 0, lastOperatorReadAt: new Date() } }).catch(() => {});
    }
    const { limit, offset } = parsePagination(searchParams, { limit: 500, max: 1000 });
    const messages = await db.message.findMany({ where: { conversationId: id }, orderBy: { createdAt: "asc" }, take: limit, skip: offset });
    return NextResponse.json(
      messages.map((m) => {
        let sources: any[] = [];
        try {
          const parsed = JSON.parse(m.sourcesJson || "[]");
          if (Array.isArray(parsed)) sources = parsed;
        } catch { sources = []; }
        return { ...m, sources };
      })
    );
  } catch (e) {
    return handleRouteError(e, "conversations/messages");
  }
}
