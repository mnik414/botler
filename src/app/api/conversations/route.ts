import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { isResponse, requireTenant } from "@/lib/auth";
import { parsePagination } from "@/lib/pagination";
import { parseJsonLimited, handleRouteError } from "@/lib/http";
import { deliverOutboundMessage } from "@/lib/operator-delivery";

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const auth = await requireTenant(req, searchParams.get("tenantId"));
    if (isResponse(auth)) return auth;
    const { limit, offset } = parsePagination(searchParams, { limit: 100, max: 200 });
    const status = searchParams.get("status");
    const where: any = { tenantId: auth.tenantId };
    if (status && status !== "all") where.status = status;
    const convos = await db.conversation.findMany({
      where,
      include: {
        messages: { orderBy: { createdAt: "desc" }, take: 20 },
        _count: { select: { messages: true } },
      },
      orderBy: { updatedAt: "desc" },
      take: limit,
      skip: offset,
    });
    return NextResponse.json(convos);
  } catch (e) {
    return handleRouteError(e, "conversations GET");
  }
}

// Operator replies are delivered to the visitor (widget via polling, channels via adapters)
// and delivery status is stored per message.
export async function POST(req: Request) {
  try {
    const body = await parseJsonLimited<any>(req, 16 * 1024);
    const auth = await requireTenant(req, body.tenantId);
    if (isResponse(auth)) return auth;
    const { conversationId, content } = body;
    if (typeof conversationId !== "string" || typeof content !== "string" || !conversationId || !content.trim()) {
      return NextResponse.json({ error: "conversationId و متن پیام الزامی است" }, { status: 400 });
    }
    if (content.length > 5000) return NextResponse.json({ error: "متن پیام بیش از حد طولانی است" }, { status: 400 });

    const convo = await db.conversation.findFirst({ where: { id: conversationId, tenantId: auth.tenantId } });
    if (!convo) return NextResponse.json({ error: "not found" }, { status: 404 });

    const delivery = await deliverOutboundMessage({
      tenantId: auth.tenantId,
      channel: convo.channel,
      senderKey: convo.senderKey,
      recipientFallback: convo.endUserPhone,
      content: content.trim(),
    });
    const msg = await db.message.create({
      data: {
        conversationId,
        role: "operator",
        content: content.trim(),
        deliveryStatus: delivery.delivered ? "delivered" : "failed",
        deliveryError: delivery.delivered ? "" : (delivery.error || "ارسال ناموفق").slice(0, 500),
        deliveredAt: delivery.delivered ? new Date() : null,
        channelPlatform: delivery.platform,
        externalRecipient: delivery.recipient,
      },
    });
    // Keep handoff state until operator resolves the conversation; bump unread tracking.
    await db.conversation.update({
      where: { id: conversationId },
      data: { operatorId: auth.user.id, operatorUnread: 0, lastOperatorReadAt: new Date(), messageCount: { increment: 1 } },
    });
    return NextResponse.json(msg, { status: 201 });
  } catch (e) {
    return handleRouteError(e, "conversations POST");
  }
}
