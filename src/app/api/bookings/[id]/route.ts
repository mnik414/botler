import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { isResponse, requireTenant } from "@/lib/auth";
import { parseJsonLimited, handleRouteError } from "@/lib/http";

const STATUSES = ["pending", "confirmed", "cancelled"];

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const body = await parseJsonLimited<any>(req, 16 * 1024);
    const auth = await requireTenant(req, body.tenantId);
    if (isResponse(auth)) return auth;
    const booking = await db.booking.findFirst({ where: { id, tenantId: auth.tenantId } });
    if (!booking) return NextResponse.json({ error: "رزرو یافت نشد" }, { status: 404 });
    const data: any = {};
    if (body.status !== undefined) {
      if (typeof body.status !== "string" || !STATUSES.includes(body.status)) {
        return NextResponse.json({ error: "وضعیت رزرو نامعتبر است" }, { status: 400 });
      }
      data.status = body.status;
    }
    if (body.scheduledAt !== undefined) {
      data.scheduledAt = body.scheduledAt ? new Date(body.scheduledAt) : null;
      if (data.scheduledAt && isNaN(data.scheduledAt.getTime())) return NextResponse.json({ error: "تاریخ نامعتبر است" }, { status: 400 });
    }
    if (body.payload && typeof body.payload === "object") data.payloadJson = JSON.stringify(body.payload).slice(0, 5000);
    if (Object.keys(data).length === 0) return NextResponse.json({ error: "تغییری ارسال نشد" }, { status: 400 });
    const updated = await db.booking.update({ where: { id }, data });
    return NextResponse.json(updated);
  } catch (e) {
    return handleRouteError(e, "bookings/[id]");
  }
}
