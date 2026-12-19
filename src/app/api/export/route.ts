import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { isResponse, requireTenantOwner } from "@/lib/auth";
import { handleRouteError } from "@/lib/http";
import { guardFeature } from "@/lib/plan-guards";

function csvCell(v: any): string {
  let s = v === null || v === undefined ? "" : String(v);
  // Prevent CSV/formula injection in spreadsheet apps.
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return `"${s.replace(/"/g, '""')}"`;
}

function toCsv(headers: string[], rows: any[][]): string {
  return "\uFEFF" + [headers.map(csvCell).join(","), ...rows.map((r) => r.map(csvCell).join(","))].join("\r\n");
}

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const auth = await requireTenantOwner(req, searchParams.get("tenantId"));
    if (isResponse(auth)) return auth;
    const featureGuard = await guardFeature(auth.tenantId, "export", "خروجی CSV");
    if (!featureGuard.ok) return NextResponse.json({ error: featureGuard.error, code: featureGuard.code }, { status: 403 });
    const type = searchParams.get("type") || "conversations";
    let csv = "";
    let filename = `export-${type}.csv`;
    if (type === "conversations") {
      const rows = await db.conversation.findMany({
        where: { tenantId: auth.tenantId },
        include: { _count: { select: { messages: true } }, leads: { select: { name: true, phone: true } } },
        orderBy: { createdAt: "desc" },
        take: 5000,
      });
      csv = toCsv(
        ["id", "createdAt", "channel", "status", "endUserName", "endUserPhone", "confidence", "satisfaction", "messageCount", "leadCaptured"],
        rows.map((c) => [c.id, c.createdAt.toISOString(), c.channel, c.status, c.endUserName, c.endUserPhone, c.confidence, c.satisfaction, c._count.messages, c.leadCaptured])
      );
      filename = `conversations-${new Date().toISOString().slice(0, 10)}.csv`;
    } else if (type === "leads") {
      const rows = await db.lead.findMany({ where: { tenantId: auth.tenantId }, orderBy: { createdAt: "desc" }, take: 5000 });
      csv = toCsv(
        ["id", "createdAt", "name", "phone", "email", "source", "intent", "status", "value"],
        rows.map((l) => [l.id, l.createdAt.toISOString(), l.name, l.phone, l.email, l.source, l.intent, l.status, l.value])
      );
      filename = `leads-${new Date().toISOString().slice(0, 10)}.csv`;
    } else if (type === "bookings") {
      const rows = await db.booking.findMany({ where: { tenantId: auth.tenantId }, orderBy: { createdAt: "desc" }, take: 5000 });
      csv = toCsv(
        ["id", "createdAt", "type", "status", "scheduledAt", "payload"],
        rows.map((b) => [b.id, b.createdAt.toISOString(), b.type, b.status, b.scheduledAt?.toISOString() || "", b.payloadJson])
      );
      filename = `bookings-${new Date().toISOString().slice(0, 10)}.csv`;
    } else if (type === "invoices") {
      const rows = await db.invoice.findMany({ where: { tenantId: auth.tenantId }, include: { plan: { select: { name: true, code: true } } }, orderBy: { createdAt: "desc" }, take: 2000 });
      csv = toCsv(
        ["invoiceNumber", "id", "createdAt", "status", "plan", "billingCycle", "months", "subtotal", "tax", "amount", "currency", "paymentRef", "paidAt", "periodStart", "periodEnd", "note"],
        rows.map((i) => [`INV-${i.id.slice(-8).toUpperCase()}`, i.id, i.createdAt.toISOString(), i.status, i.plan?.code || "", i.billingCycle, i.months, i.subtotal, i.tax, i.amount, i.currency, i.paymentRef, i.paidAt?.toISOString() || "", i.periodStart.toISOString(), i.periodEnd.toISOString(), i.note])
      );
      filename = `invoices-${new Date().toISOString().slice(0, 10)}.csv`;
    } else {
      return NextResponse.json({ error: "نوع خروجی نامعتبر است" }, { status: 400 });
    }
    return new NextResponse(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (e) {
    return handleRouteError(e, "export");
  }
}
