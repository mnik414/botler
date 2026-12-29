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
    if (type !== "invoices") {
      return NextResponse.json(
        { error: "خروجی داده‌های مشتریان و گفتگوها برای مدیر پلتفرم مجاز نیست" },
        { status: 403 },
      );
    }
    const rows = await db.invoice.findMany({ include: { tenant: { select: { name: true, slug: true } }, plan: { select: { code: true, name: true } } }, orderBy: { createdAt: "desc" }, take: 5000 });
    body = csv(["invoiceNumber", "id", "tenant", "plan", "status", "amount", "currency", "paymentRef", "paidAt", "note", "billingCycle", "months", "createdAt"], rows.map((i) => [`INV-${i.id.slice(-8).toUpperCase()}`, i.id, `${i.tenant.name} (${i.tenant.slug})`, i.plan.code, i.status, i.amount, i.currency, i.paymentRef, i.paidAt?.toISOString() || "", i.note, i.billingCycle, i.months, i.createdAt.toISOString()]));
    return new NextResponse(body, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="admin-${type}.csv"`, "Cache-Control": "no-store" } });
  } catch (e) {
    return handleRouteError(e, "admin/export");
  }
}
