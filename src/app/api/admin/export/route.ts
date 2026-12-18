import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { isResponse, requireRole } from "@/lib/auth";
import { handleRouteError } from "@/lib/http";

function cell(v: any): string {
  let s = v === null || v === undefined ? "" : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return `"${s.replace(/"/g, '""')}"`;
}
function csv(headers: string[], rows: any[][]): string {
  return "\uFEFF" + [headers.map(cell).join(","), ...rows.map((r) => r.map(cell).join(","))].join("\r\n");
}

export async function GET(req: Request) {
  try {
    const auth = await requireRole(req, ["super_admin"]);
    if (isResponse(auth)) return auth;
    const { searchParams } = new URL(req.url);
    const type = searchParams.get("type") || "invoices";
    let body = "";
    if (type === "invoices") {
      const rows = await db.invoice.findMany({ include: { tenant: { select: { name: true, slug: true } }, plan: { select: { code: true, name: true } } }, orderBy: { createdAt: "desc" }, take: 5000 });
      body = csv(["invoiceNumber", "id", "tenant", "plan", "status", "amount", "currency", "paymentRef", "paidAt", "note", "billingCycle", "months", "createdAt"], rows.map((i) => [`INV-${i.id.slice(-8).toUpperCase()}`, i.id, `${i.tenant.name} (${i.tenant.slug})`, i.plan.code, i.status, i.amount, i.currency, i.paymentRef, i.paidAt?.toISOString() || "", i.note, i.billingCycle, i.months, i.createdAt.toISOString()]));
    } else if (type === "leads") {
      const rows = await db.lead.findMany({ include: { tenant: { select: { name: true } } }, orderBy: { createdAt: "desc" }, take: 5000 });
      body = csv(["id", "tenant", "name", "phone", "email", "status", "intent", "source", "createdAt"], rows.map((l) => [l.id, l.tenant.name, l.name, l.phone, l.email, l.status, l.intent, l.source, l.createdAt.toISOString()]));
    } else if (type === "conversations") {
      const rows = await db.conversation.findMany({ include: { tenant: { select: { name: true } } }, orderBy: { createdAt: "desc" }, take: 5000 });
      body = csv(["id", "tenant", "channel", "status", "user", "phone", "satisfaction", "messageCount", "createdAt"], rows.map((c) => [c.id, c.tenant.name, c.channel, c.status, c.endUserName, c.endUserPhone, c.satisfaction, c.messageCount, c.createdAt.toISOString()]));
    } else {
      return NextResponse.json({ error: "نوع خروجی نامعتبر است" }, { status: 400 });
    }
    return new NextResponse(body, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="admin-${type}.csv"`, "Cache-Control": "no-store" } });
  } catch (e) {
    return handleRouteError(e, "admin/export");
  }
}
