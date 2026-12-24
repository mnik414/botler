// Shared checkout invoice creation used by the owner checkout endpoint and the
// post-signup payment handoff. Creates (or reuses) a pending_payment invoice
// with an immutable plan snapshot.
import { db } from "@/lib/db";
import { getPlatformSettings, type PlatformSettings } from "@/lib/config";
import {
  OPEN_INVOICE_WINDOW_MS,
  computePeriod,
  parsePlanSnapshot,
  planToSnapshot,
  type PlanLike,
  type PlanSnapshot,
} from "@/lib/plans";
import { getPrimaryCard, uniqueInvoiceNumber, addInvoiceEvent } from "@/lib/invoices";
import { maskCardNumber } from "@/lib/payment-cards";

export interface CheckoutInvoiceResult {
  invoice: any;
  snapshot: PlanSnapshot;
  reused: boolean;
  settings: PlatformSettings;
  primaryCard: Awaited<ReturnType<typeof getPrimaryCard>>;
}

export async function createOrReuseCheckoutInvoice(params: {
  tenantId: string;
  plan: PlanLike;
  actor?: { role?: string; id?: string };
  now?: Date;
}): Promise<CheckoutInvoiceResult> {
  const { tenantId, plan } = params;
  const actor = params.actor || {};
  const now = params.now || new Date();
  const settings = await getPlatformSettings();
  const currency = settings.currency === "rial" ? "IRR" : "IRT";
  const snapshot = planToSnapshot(plan, currency);
  const { periodStart, periodEnd, months, billingCycle } = computePeriod(now, snapshot);
  const subtotal = snapshot.price;
  const taxPercent = Math.max(0, Math.min(100, Number(settings.taxRate) || 0));
  const tax = Math.round(subtotal * (taxPercent / 100));
  const amount = subtotal + tax;
  const expiresAt = new Date(now.getTime() + settings.invoiceExpiryHours * 3600_000);

  // Idempotency: collapse double-clicks/replays into the open pending invoice.
  const openInvoice = await db.invoice.findFirst({
    where: {
      tenantId,
      planId: plan.id,
      status: { in: ["pending_payment", "pending"] },
      createdAt: { gte: new Date(now.getTime() - OPEN_INVOICE_WINDOW_MS) },
    },
    orderBy: { createdAt: "desc" },
  });

  const primaryCard = await getPrimaryCard();
  let invoice = openInvoice;
  if (!invoice) {
    const invoiceNumber = await uniqueInvoiceNumber(now);
    invoice = await db.invoice.create({
      data: {
        invoiceNumber,
        tenantId,
        planId: plan.id,
        subtotal,
        tax,
        amount,
        currency,
        billingCycle,
        months,
        status: "pending_payment",
        expiresAt,
        planSnapshotJson: JSON.stringify(snapshot),
        displayedCardMasked: primaryCard ? maskCardNumber(primaryCard.cardNumber) : "",
        periodStart,
        periodEnd,
      },
    });
    await addInvoiceEvent(invoice.id, "created", {
      actorRole: actor.role || "owner",
      actorId: actor.id || "",
      message: "فاکتور ایجاد شد و در انتظار پرداخت است.",
    });
  }

  return {
    invoice,
    snapshot: parsePlanSnapshot(invoice.planSnapshotJson) || snapshot,
    reused: !!openInvoice,
    settings,
    primaryCard,
  };
}
