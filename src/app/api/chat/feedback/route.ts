import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { clientIp, rateLimit, tooManyRequests } from "@/lib/rate-limit";
import { parseJsonLimited, handleRouteError } from "@/lib/http";

// POST /api/chat/feedback — visitor satisfaction rating (1..5), authenticated by
// conversationId + secret trackToken.
export async function POST(req: Request) {
  try {
    const rl = await rateLimit(`chat-feedback:${clientIp(req)}`, 20, 60_000);
    if (!rl.ok) return tooManyRequests(rl.retryAfterSec);
    const body = await parseJsonLimited<any>(req, 4 * 1024);
    const { conversationId, trackToken, tenantId } = body;
    const rating = Number(body.rating);
    if (typeof conversationId !== "string" || typeof trackToken !== "string" || !conversationId || !trackToken) {
      return NextResponse.json({ error: "شناسه گفتگو نامعتبر است" }, { status: 400 });
    }
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
      return NextResponse.json({ error: "امتیاز باید بین ۱ تا ۵ باشد" }, { status: 400 });
    }
    const where: any = { id: conversationId, trackToken };
    if (typeof tenantId === "string" && tenantId) where.tenantId = tenantId;
    const convo = await db.conversation.findFirst({ where, select: { id: true } });
    if (!convo) return NextResponse.json({ error: "گفتگو یافت نشد" }, { status: 404 });
    await db.conversation.update({
      where: { id: convo.id },
      data: { satisfaction: rating, satisfactionComment: typeof body.comment === "string" ? body.comment.slice(0, 500) : "" },
    });
    return NextResponse.json({ ok: true });
  } catch (e) {
    return handleRouteError(e, "chat/feedback");
  }
}
