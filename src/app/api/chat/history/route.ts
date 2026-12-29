import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { clientIp, rateLimit, tooManyRequests } from "@/lib/rate-limit";
import { parseWidgetSettings } from "@/lib/tenant-settings";
import { handleRouteError } from "@/lib/http";
import { parseChatActions, parseFlowState as parseFlowStateSafe } from "@/lib/flow-definition";

function parseSourceList(json: string): { id: string; title: string }[] {
  try {
    const arr = JSON.parse(json || "[]");
    if (!Array.isArray(arr)) return [];
    return arr.slice(0, 3).map((x: any) => typeof x === "string"
      ? { id: x, title: "" }
      : { id: String(x?.id || ""), title: String(x?.title || "") });
  } catch {
    return [];
  }
}

// GET /api/chat/history?tenantId=&conversationId=&trackToken=
// Server-backed conversation history for the widget (operator replies, resumes).
export async function GET(req: Request) {
  try {
    const rl = await rateLimit(`chat-history:${clientIp(req)}`, 120, 60_000);
    if (!rl.ok) return tooManyRequests(rl.retryAfterSec);
    const { searchParams } = new URL(req.url);
    const tenantId = searchParams.get("tenantId") || "";
    const conversationId = searchParams.get("conversationId") || "";
    const trackToken = searchParams.get("trackToken") || "";
    if (!tenantId || !conversationId || !trackToken) {
      return NextResponse.json({ error: "پارامترهای گفتگو ناقص است" }, { status: 400 });
    }
    const convo = await db.conversation.findFirst({
      where: { id: conversationId, tenantId, trackToken },
      include: { tenant: { select: { widgetSettingsJson: true, status: true, deletedAt: true } } },
    });
    if (!convo) return NextResponse.json({ error: "گفتگو یافت نشد" }, { status: 404 });
    if (convo.tenant.deletedAt || convo.tenant.status === "deleted" || convo.tenant.status === "suspended") return NextResponse.json({ error: "not found" }, { status: 404 });

    const settings = parseWidgetSettings(convo.tenant.widgetSettingsJson);
    const messages = await db.message.findMany({
      where: { conversationId: convo.id, role: { in: ["user", "assistant", "operator"] } },
      orderBy: { createdAt: "asc" },
      take: 200,
      select: { id: true, role: true, content: true, createdAt: true, deliveryStatus: true, sourcesJson: true, actionsJson: true, confidence: true, handoff: true },
    });
    const parsedSources = new Map<string, { id: string; title: string }[]>();
    const legacyIds = new Set<string>();
    for (const m of messages) {
      const list = m.role === "assistant" ? parseSourceList(m.sourcesJson) : [];
      parsedSources.set(m.id, list);
      for (const s of list) if (s.id && !s.title) legacyIds.add(s.id);
    }
    const titleMap = new Map<string, string>();
    if (legacyIds.size) {
      const items = await db.knowledgeItem.findMany({
        where: { id: { in: Array.from(legacyIds) }, tenantId },
        select: { id: true, title: true, question: true },
      }).catch(() => []);
      for (const item of items) titleMap.set(item.id, item.question || item.title || "منبع");
    }
    const lastIndex = messages.length - 1;
    return NextResponse.json({
      conversationId: convo.id,
      status: convo.status,
      satisfaction: convo.satisfaction,
      showSources: settings.showSources,
      showConfidence: settings.showConfidence,
      flow: parseFlowStateSafe(convo.flowStateJson),
      messages: messages.map((m, idx) => {
        const sources = (parsedSources.get(m.id) || []).map((s) => ({ title: (s.title || titleMap.get(s.id) || "منبع").slice(0, 80) }));
        const isLast = idx === lastIndex;
        return {
          id: m.id,
          role: m.role,
          content: m.content,
          createdAt: m.createdAt,
          deliveryStatus: m.role === "operator" ? m.deliveryStatus || "delivered" : "",
          ...(settings.showConfidence && m.role === "assistant" ? { confidence: m.confidence } : {}),
          ...(settings.showSources && m.role === "assistant" ? { sources } : {}),
          ...(isLast && m.role === "assistant" && convo.status !== "handoff" ? { actions: parseChatActions(m.actionsJson) } : {}),
        };
      }),
    });
  } catch (e) {
    return handleRouteError(e, "chat/history");
  }
}
