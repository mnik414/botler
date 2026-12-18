import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { isResponse, requireRole } from "@/lib/auth";
import { parseJsonLimited, handleRouteError } from "@/lib/http";
import { writeAudit } from "@/lib/audit";

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const auth = await requireRole(req, ["super_admin"]);
    if (isResponse(auth)) return auth;
    const { id } = await params;
    const convo = await db.conversation.findUnique({
      where: { id },
      include: {
        tenant: { select: { id: true, name: true, slug: true } },
        messages: { orderBy: { createdAt: "asc" }, take: 300 },
        leads: true,
        bookings: true,
      },
    });
    if (!convo) return NextResponse.json({ error: "گفتگو یافت نشد" }, { status: 404 });
    await writeAudit({ req, actor: auth, tenantId: convo.tenantId, action: "admin.conversation_viewed", targetType: "conversation", targetId: convo.id });
    return NextResponse.json(convo);
  } catch (e) {
    return handleRouteError(e, "admin/conversations/[id] GET");
  }
}

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const auth = await requireRole(req, ["super_admin"]);
    if (isResponse(auth)) return auth;
    const { id } = await params;
    const body = await parseJsonLimited<any>(req, 4096);
    const existing = await db.conversation.findUnique({ where: { id }, select: { id: true, tenantId: true, status: true } });
    if (!existing) return NextResponse.json({ error: "گفتگو یافت نشد" }, { status: 404 });
    if (typeof body.status !== "string" || !["ai", "handoff", "closed"].includes(body.status)) {
      return NextResponse.json({ error: "وضعیت نامعتبر است" }, { status: 400 });
    }
    const updated = await db.conversation.update({
      where: { id },
      data: { status: body.status, ...(body.status === "closed" ? { operatorUnread: 0 } : {}) },
      select: { id: true, status: true },
    });
    await writeAudit({ req, actor: auth, tenantId: existing.tenantId, action: "admin.conversation_moderated", targetType: "conversation", targetId: id, before: { status: existing.status }, after: { status: updated.status } });
    return NextResponse.json({ ok: true, conversation: updated });
  } catch (e) {
    return handleRouteError(e, "admin/conversations/[id] PATCH");
  }
}
