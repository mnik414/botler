import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { isResponse, requireTenant } from "@/lib/auth";
import { parseJsonLimited, handleRouteError } from "@/lib/http";
import { parsePagination } from "@/lib/pagination";
import { guardFeature } from "@/lib/plan-guards";

const ALLOWED_TYPES = ["order", "reservation", "appointment", "callback"];

function parsePayload(json: string): any {
  try {
    return JSON.parse(json || "{}");
  } catch {
    return {};
  }
}

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const auth = await requireTenant(req, searchParams.get("tenantId"));
    if (isResponse(auth)) return auth;
    const { limit, offset } = parsePagination(searchParams, { limit: 200, max: 500 });
    const where: any = { tenantId: auth.tenantId };
    const status = searchParams.get("status");
    const type = searchParams.get("type");
    if (status && status !== "all") where.status = status;
    if (type && type !== "all") where.type = type;
    const bookings = await db.booking.findMany({
      where,
      include: { lead: { select: { id: true, name: true, phone: true } } },
      orderBy: { createdAt: "desc" },
      take: limit,
      skip: offset,
    });
    return NextResponse.json(bookings.map((b) => ({ ...b, payload: parsePayload(b.payloadJson) })));
  } catch (e) {
    return handleRouteError(e, "bookings GET");
  }
}

export async function POST(req: Request) {
  try {
    const body = await parseJsonLimited<any>(req, 32 * 1024);
    const auth = await requireTenant(req, body.tenantId);
    if (isResponse(auth)) return auth;
    const featureGuard = await guardFeature(auth.tenantId, "bookings", "ثبت رزرو و سفارش");
    if (!featureGuard.ok) return NextResponse.json({ error: featureGuard.error, code: featureGuard.code }, { status: 403 });
    const { type, payload, leadId, scheduledAt } = body;
    if (typeof type !== "string" || !ALLOWED_TYPES.includes(type)) {
      return NextResponse.json({ error: "نوع رزرو نامعتبر است" }, { status: 400 });
    }
    if (leadId) {
      const lead = await db.lead.findFirst({ where: { id: String(leadId), tenantId: auth.tenantId }, select: { id: true } });
      if (!lead) return NextResponse.json({ error: "لید یافت نشد" }, { status: 404 });
    }
    const booking = await db.booking.create({
      data: {
        tenantId: auth.tenantId,
        type,
        leadId: leadId ? String(leadId) : null,
        payloadJson: JSON.stringify(payload && typeof payload === "object" ? payload : {}),
        scheduledAt: scheduledAt ? new Date(scheduledAt) : null,
        status: "pending",
      },
    });
    return NextResponse.json(booking, { status: 201 });
  } catch (e) {
    return handleRouteError(e, "bookings POST");
  }
}
