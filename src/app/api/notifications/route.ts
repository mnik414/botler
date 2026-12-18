import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getAuthUser, isResponse, requireTenant } from "@/lib/auth";
import { parseJsonLimited, handleRouteError } from "@/lib/http";

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const auth = await requireTenant(req, searchParams.get("tenantId"));
    if (isResponse(auth)) return auth;
    const notifications = await db.notification.findMany({
      where: { OR: [{ tenantId: auth.tenantId }, { userId: auth.user.id }] },
      orderBy: { createdAt: "desc" },
      take: 50,
    });
    const unread = notifications.filter((n) => !n.readAt).length;
    return NextResponse.json({ notifications, unread });
  } catch (e) {
    return handleRouteError(e, "notifications GET");
  }
}

export async function PATCH(req: Request) {
  try {
    const body = await parseJsonLimited<any>(req, 4096);
    const auth = await requireTenant(req, body.tenantId);
    if (isResponse(auth)) return auth;
    if (body.all === true) {
      await db.notification.updateMany({
        where: { OR: [{ tenantId: auth.tenantId }, { userId: auth.user.id }], readAt: null },
        data: { readAt: new Date() },
      });
      return NextResponse.json({ ok: true });
    }
    if (typeof body.id !== "string") return NextResponse.json({ error: "id الزامی است" }, { status: 400 });
    const existing = await db.notification.findFirst({ where: { id: body.id, OR: [{ tenantId: auth.tenantId }, { userId: auth.user.id }] } });
    if (!existing) return NextResponse.json({ error: "اعلان یافت نشد" }, { status: 404 });
    await db.notification.update({ where: { id: body.id }, data: { readAt: body.read === false ? null : new Date() } });
    return NextResponse.json({ ok: true });
  } catch (e) {
    return handleRouteError(e, "notifications PATCH");
  }
}
