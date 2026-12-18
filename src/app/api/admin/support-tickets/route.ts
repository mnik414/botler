import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { isResponse, requireRole } from "@/lib/auth";
import { parseJsonLimited, handleRouteError } from "@/lib/http";
import { writeAudit } from "@/lib/audit";

export async function GET(req: Request) {
  try {
    const auth = await requireRole(req, ["super_admin"]);
    if (isResponse(auth)) return auth;
    const { searchParams } = new URL(req.url);
    const status = searchParams.get("status");
    const where: any = status && status !== "all" ? { status } : {};
    const tickets = await db.supportTicket.findMany({ where, orderBy: { createdAt: "desc" }, take: 100, include: { tenant: { select: { name: true } } } });
    return NextResponse.json(tickets);
  } catch (e) {
    return handleRouteError(e, "admin/support-tickets GET");
  }
}

export async function POST(req: Request) {
  try {
    const auth = await requireRole(req, ["super_admin"]);
    if (isResponse(auth)) return auth;
    const body = await parseJsonLimited<any>(req, 16 * 1024);
    if (typeof body.subject !== "string" || typeof body.message !== "string" || !body.subject.trim() || !body.message.trim()) {
      return NextResponse.json({ error: "عنوان و متن تیکت الزامی است" }, { status: 400 });
    }
    const ticket = await db.supportTicket.create({
      data: {
        tenantId: typeof body.tenantId === "string" && body.tenantId ? body.tenantId : null,
        userId: typeof body.userId === "string" && body.userId ? body.userId : null,
        subject: body.subject.trim().slice(0, 200),
        message: body.message.slice(0, 5000),
        status: "open",
      },
    });
    return NextResponse.json(ticket, { status: 201 });
  } catch (e) {
    return handleRouteError(e, "admin/support-tickets POST");
  }
}

export async function PATCH(req: Request) {
  try {
    const auth = await requireRole(req, ["super_admin"]);
    if (isResponse(auth)) return auth;
    const body = await parseJsonLimited<any>(req, 16 * 1024);
    if (typeof body.id !== "string") return NextResponse.json({ error: "id الزامی است" }, { status: 400 });
    const data: any = {};
    if (typeof body.status === "string" && ["open", "in_progress", "closed"].includes(body.status)) data.status = body.status;
    if (typeof body.reply === "string") data.reply = body.reply.slice(0, 5000);
    const updated = await db.supportTicket.update({ where: { id: body.id }, data });
    await writeAudit({ req, actor: auth, action: "admin.support_ticket_updated", targetType: "support_ticket", targetId: body.id, after: data });
    return NextResponse.json(updated);
  } catch (e) {
    return handleRouteError(e, "admin/support-tickets PATCH");
  }
}
