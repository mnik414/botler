import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { isResponse, requireTenant } from "@/lib/auth";
import { parseJsonLimited, handleRouteError } from "@/lib/http";
import { deliverOutboundMessage } from "@/lib/operator-delivery";

export async function POST(req: Request, { params }: { params: Promise<{ id: string; messageId: string }> }) {
  try {
    const { id, messageId } = await params;
    const body = await parseJsonLimited<any>(req, 4096).catch(() => ({}));
    const auth = await requireTenant(req, body.tenantId);
    if (isResponse(auth)) return auth;
    const convo = await db.conversation.findFirst({ where: { id, tenantId: auth.tenantId } });
    if (!convo) return NextResponse.json({ error: "not found" }, { status: 404 });
    const msg = await db.message.findFirst({ where: { id: messageId, conversationId: id, role: "operator" } });
    if (!msg) return NextResponse.json({ error: "پیام یافت نشد" }, { status: 404 });
    const delivery = await deliverOutboundMessage({
      tenantId: auth.tenantId, channel: convo.channel, senderKey: convo.senderKey,
      recipientFallback: convo.endUserPhone, content: msg.content,
    });
    const updated = await db.message.update({
      where: { id: messageId },
      data: {
        deliveryStatus: delivery.delivered ? "delivered" : "failed",
        deliveryError: delivery.delivered ? "" : (delivery.error || "ارسال ناموفق").slice(0, 500),
        deliveredAt: delivery.delivered ? new Date() : null,
        channelPlatform: delivery.platform,
        externalRecipient: delivery.recipient,
      },
    });
    return NextResponse.json(updated);
  } catch (e) {
    return handleRouteError(e, "conversations/retry");
  }
}
