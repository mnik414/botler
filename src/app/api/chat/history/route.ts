import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { clientIp, rateLimit, tooManyRequests } from "@/lib/rate-limit";
import { parseWidgetSettings } from "@/lib/tenant-settings";
import { handleRouteError } from "@/lib/http";

function safeSources(json: string): any[] {
  try {
    const arr = JSON.parse(json || "[]");
    return Array.isArray(arr) ? arr.slice(0, 3).map((x: any) => ({ title: String(x?.title || "").slice(0, 80) })) : [];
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
    if (convo.tenant.deletedAt || convo.tenant.status === "deleted") return NextResponse.json({ error: "not found" }, { status: 404 });

    const settings = parseWidgetSettings(convo.tenant.widgetSettingsJson);
    const messages = await db.message.findMany({
      where: { conversationId: convo.id, role: { in: ["user", "assistant", "operator"] } },
      orderBy: { createdAt: "asc" },
      take: 200,
      select: { id: true, role: true, content: true, createdAt: true, deliveryStatus: true, sourcesJson: true, confidence: true, handoff: true },
    });
    return NextResponse.json({
      conversationId: convo.id,
      status: convo.status,
      satisfaction: convo.satisfaction,
      showSources: settings.showSources,
      showConfidence: settings.showConfidence,
      messages: messages.map((m) => ({
        id: m.id,
        role: m.role,
        content: m.content,
        createdAt: m.createdAt,
        deliveryStatus: m.role === "operator" ? m.deliveryStatus || "delivered" : "",
        ...(settings.showConfidence && m.role === "assistant" ? { confidence: m.confidence } : {}),
        ...(settings.showSources && m.role === "assistant" ? { sources: safeSources(m.sourcesJson) } : {}),
      })),
    });
  } catch (e) {
    return handleRouteError(e, "chat/history");
  }
}
