import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getAuthUser, unauthorized, forbidden } from "@/lib/auth";
import { getPlatformSettings } from "@/lib/config";
import { parsePlanSnapshot } from "@/lib/plans";
import { expireInvoiceIfOverdue, getPrimaryCard, publicCard } from "@/lib/invoices";

async function loadAuthorizedInvoice(req: Request, id: string) {
  const user = await getAuthUser(req);
  if (!user) return { error: unauthorized() };
  const inv = await db.invoice.findUnique({
    where: { id },
    include: { plan: true, events: { orderBy: { createdAt: "asc" }, take: 100 } },
  });
  if (!inv) return { error: NextResponse.json({ error: "فاکتور یافت نشد" }, { status: 404 }) };
  if (user.role !== "super_admin" && !(user.role === "business_owner" && user.tenantId === inv.tenantId)) {
    return { error: forbidden("دسترسی به این فاکتور مجاز نیست") };
  }
  return { user, inv };
}

// GET /api/billing/invoices/[id] — invoice/checkout detail (owner or super_admin)
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const loaded = await loadAuthorizedInvoice(req, id);
  if ("error" in loaded) return loaded.error;
  const { inv } = loaded;
  const fresh = await expireInvoiceIfOverdue(inv);
  const settings = await getPlatformSettings();
  const card = await getPrimaryCard();
  const tenant = await db.tenant.findUnique({ where: { id: inv.tenantId }, select: { id: true, name: true, slug: true, accentColor: true } });
  return NextResponse.json({
    invoice: {
      id: fresh.id,
      invoiceNumber: fresh.invoiceNumber,
      status: fresh.status,
      tenantId: fresh.tenantId,
      planId: fresh.planId,
      subtotal: fresh.subtotal,
      tax: fresh.tax,
      amount: fresh.amount,
      currency: fresh.currency,
      billingCycle: fresh.billingCycle,
      months: fresh.months,
      paymentRef: fresh.paymentRef,
      trackingNumber: fresh.trackingNumber,
      rejectionReason: fresh.rejectionReason,
      note: fresh.note,
      payerCardLast4: fresh.payerCardLast4,
      paymentDate: fresh.paymentDate,
      receiptUploadedAt: fresh.receiptUploadedAt,
      receiptAttempts: fresh.receiptAttempts,
      hasReceipt: !!fresh.receiptFile,
      receiptUrl: fresh.receiptFile ? `/api/billing/invoices/${fresh.id}/receipt` : "",
      displayedCardMasked: fresh.displayedCardMasked,
      expiresAt: fresh.expiresAt,
      paidAt: fresh.paidAt,
      periodStart: fresh.periodStart,
      periodEnd: fresh.periodEnd,
      createdAt: fresh.createdAt,
      reviewedAt: fresh.reviewedAt,
    },
    planSnapshot: parsePlanSnapshot(fresh.planSnapshotJson),
    plan: fresh.plan ? { id: fresh.plan.id, name: fresh.plan.name, slug: fresh.plan.slug, code: fresh.plan.code } : null,
    tenant,
    events: fresh.events,
    paymentInstructions: settings.paymentInstructions,
    paymentCard: publicCard(card),
    settings: { currency: settings.currency, receiptMaxSizeMb: settings.receiptMaxSizeMb, invoiceExpiryHours: settings.invoiceExpiryHours, taxRate: settings.taxRate },
  });
}
