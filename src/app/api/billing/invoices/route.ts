import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getAuthUser, isResponse, requireTenantOwner } from "@/lib/auth";
import { getPlatformSettings } from "@/lib/config";
import { parsePlanSnapshot } from "@/lib/plans";
import { expireInvoiceIfOverdue, getPrimaryCard, publicCard } from "@/lib/invoices";

// GET /api/billing/invoices?tenantId= — invoices for the tenant (owner)
export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const auth = await requireTenantOwner(req, searchParams.get("tenantId"));
  if (isResponse(auth)) return auth;

  await (await import("@/lib/invoices")).expirePendingInvoices().catch(() => {});
  const invoices = await db.invoice.findMany({
    where: { tenantId: auth.tenantId },
    include: { plan: { select: { id: true, name: true, slug: true, code: true, priceMonthly: true } } },
    orderBy: { createdAt: "desc" },
    take: 200,
  });
  return NextResponse.json(invoices.map((inv) => ({
    id: inv.id,
    invoiceNumber: inv.invoiceNumber,
    tenantId: inv.tenantId,
    planId: inv.planId,
    plan: inv.plan,
    planSnapshot: parsePlanSnapshot(inv.planSnapshotJson),
    subtotal: inv.subtotal,
    tax: inv.tax,
    amount: inv.amount,
    currency: inv.currency,
    billingCycle: inv.billingCycle,
    months: inv.months,
    status: inv.status,
    paymentRef: inv.paymentRef,
    trackingNumber: inv.trackingNumber,
    rejectionReason: inv.rejectionReason,
    note: inv.note,
    hasReceipt: !!inv.receiptFile,
    expiresAt: inv.expiresAt,
    paidAt: inv.paidAt,
    periodStart: inv.periodStart,
    periodEnd: inv.periodEnd,
    createdAt: inv.createdAt,
  })));
}
