import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { isResponse, requireRole } from "@/lib/auth";
import { handleRouteError } from "@/lib/http";
import { expirePendingInvoices } from "@/lib/invoices";

export async function GET(req: Request) {
  try {
    const auth = await requireRole(req, ["super_admin"]);
    if (isResponse(auth)) return auth;
    await expirePendingInvoices().catch(() => {});
    const grouped = await db.invoice.groupBy({ by: ["status"], _count: { _all: true } });
    const counts: Record<string, number> = {};
    let total = 0;
    for (const g of grouped) {
      counts[g.status] = g._count._all;
      total += g._count._all;
    }
    return NextResponse.json({
      counts,
      pending: (counts.pending || 0) + (counts.pending_payment || 0),
      receipt_submitted: counts.receipt_submitted || 0,
      paid: counts.paid || 0,
      rejected: counts.rejected || 0,
      expired: counts.expired || 0,
      failed: counts.failed || 0,
      total,
    });
  } catch (e) {
    return handleRouteError(e, "admin/invoices/counts");
  }
}
