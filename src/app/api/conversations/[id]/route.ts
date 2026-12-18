import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { isResponse, requireTenant } from "@/lib/auth";
import { parseJsonLimited, handleRouteError } from "@/lib/http";

const STATUSES = ["ai", "handoff", "closed"];

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const body = await parseJsonLimited<any>(req, 4096);
    const auth = await requireTenant(req, body.tenantId);
    if (isResponse(auth)) return auth;
    const convo = await db.conversation.findFirst({ where: { id, tenantId: auth.tenantId }, select: { id: true, status: true } });
    if (!convo) return NextResponse.json({ error: "not found" }, { status: 404 });
    const data: any = {};
    if (body.status !== undefined) {
      if (typeof body.status !== "string" || !STATUSES.includes(body.status)) return NextResponse.json({ error: "وضعیت نامعتبر است" }, { status: 400 });
      data.status = body.status;
      if (body.status !== "handoff") { data.operatorUnread = 0; data.lastOperatorReadAt = new Date(); }
      if (body.status === "handoff") data.handoffAt = new Date();
    }
    if (body.markRead === true) { data.operatorUnread = 0; data.lastOperatorReadAt = new Date(); }
    if (Object.keys(data).length === 0) return NextResponse.json({ error: "تغییری ارسال نشد" }, { status: 400 });
    const updated = await db.conversation.update({ where: { id }, data, select: { id: true, status: true, operatorUnread: true } });
    return NextResponse.json({ ok: true, conversation: updated });
  } catch (e) {
    return handleRouteError(e, "conversations/[id] PATCH");
  }
}
