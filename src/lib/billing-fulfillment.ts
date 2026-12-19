// Idempotent plan fulfillment for paid invoices.
// Rules:
//  - upgrade (higher price than current plan): new period starts immediately, usage resets
//  - same plan renewal before expiry: extends from current renewal date (keeps current counters)
//  - same plan after expiry: new period from now, usage resets
//  - downgrade (lower price): takes effect at renewal (scheduled on subscription)
//  - no active subscription: starts immediately
import { db } from "@/lib/db";
import { addPeriod, parsePlanSnapshot, planToSnapshot } from "@/lib/plans";

export interface FulfillInvoiceResult {
  idempotent: boolean;
  scheduledDowngrade?: boolean;
  subscription?: any;
  snapshot: any;
}

export async function applyPaidInvoiceInTransaction(
  tx: any,
  invoice: any,
  actor: { id: string; email?: string },
  opts: { legacyAction?: string } = {}
): Promise<FulfillInvoiceResult> {
  const now = new Date();
  // Atomic claim: only one concurrent approval can transition the invoice to paid.
  const prevSubscription = await tx.subscription.findUnique({ where: { tenantId: invoice.tenantId } });
  const claim = await tx.invoice.updateMany({
    where: { id: invoice.id, status: { not: "paid" } },
    data: {
      status: "paid",
      paidAt: now,
      confirmedBy: actor.id,
      confirmedAt: now,
      reviewedBy: actor.id,
      reviewedAt: now,
      fulfilledAt: now,
      rejectionReason: "",
    },
  });
  if (claim.count === 0) {
    const current = await tx.invoice.findUniqueOrThrow({ where: { id: invoice.id } });
    return { idempotent: true, subscription: prevSubscription, snapshot: parsePlanSnapshot(current.planSnapshotJson) || {} };
  }

  const paid = await tx.invoice.findUniqueOrThrow({ where: { id: invoice.id } });
  const planRow = await tx.plan.findUnique({ where: { id: paid.planId } });
  const snap = parsePlanSnapshot(paid.planSnapshotJson) || (planRow ? planToSnapshot(planRow) : null);
  if (!snap) throw new Error("PLAN_SNAPSHOT_MISSING");
  const snapJson = JSON.stringify(snap);

  const prev = prevSubscription;
  let sub: any;
  let scheduledDowngrade = false;

  if (!prev || prev.status === "canceled") {
    // No active subscription: start immediately.
    const renewsAt = addPeriod(now, snap.billingPeriod, snap.customPeriodDays);
    sub = prev
      ? await tx.subscription.update({
          where: { tenantId: paid.tenantId },
          data: { planId: snap.id, status: "active", startedAt: now, renewsAt, messageUsage: 0, conversationUsage: 0, voiceUsage: 0, tokenUsage: 0, planSnapshotJson: snapJson, pendingPlanId: null, pendingPlanSnapshotJson: "", pendingEffectiveAt: null },
        })
      : await tx.subscription.create({
          data: { tenantId: paid.tenantId, planId: snap.id, status: "active", startedAt: now, renewsAt, planSnapshotJson: snapJson },
        });
    await tx.tenant.update({ where: { id: paid.tenantId }, data: { planId: snap.id, status: "active", deletedAt: null } });
  } else {
    const currentPlanRow = await tx.plan.findUnique({ where: { id: prev.planId } });
    const currentSnap = parsePlanSnapshot(prev.planSnapshotJson) || (currentPlanRow ? planToSnapshot(currentPlanRow) : null) || snap;
    const currentPrice = currentSnap.price ?? currentPlanRow?.priceMonthly ?? 0;
    const samePlan = prev.planId === snap.id;
    const prevActive = prev.status === "active" || prev.status === "trial" ? !!(prev.renewsAt && prev.renewsAt.getTime() > now.getTime()) : false;
    const isUpgrade = !samePlan && snap.price > currentPrice;
    const isDowngrade = !samePlan && snap.price < currentPrice;

    if (samePlan) {
      if (prev.renewsAt && prev.renewsAt.getTime() > now.getTime()) {
        // Renewal before expiry: extend from current end date, keep counters.
        const renewsAt = addPeriod(prev.renewsAt, snap.billingPeriod, snap.customPeriodDays);
        sub = await tx.subscription.update({
          where: { tenantId: paid.tenantId },
          data: { status: "active", renewsAt, planSnapshotJson: snapJson, pendingPlanId: null, pendingPlanSnapshotJson: "", pendingEffectiveAt: null },
        });
      } else {
        // Expired/trial ended: new period starts now, reset counters.
        const renewsAt = addPeriod(now, snap.billingPeriod, snap.customPeriodDays);
        sub = await tx.subscription.update({
          where: { tenantId: paid.tenantId },
          data: { planId: snap.id, status: "active", startedAt: now, renewsAt, messageUsage: 0, conversationUsage: 0, voiceUsage: 0, tokenUsage: 0, planSnapshotJson: snapJson, pendingPlanId: null, pendingPlanSnapshotJson: "", pendingEffectiveAt: null },
        });
      }
      await tx.tenant.update({ where: { id: paid.tenantId }, data: { planId: snap.id, status: "active", deletedAt: null } });
    } else if (isUpgrade || !prevActive) {
      // Upgrade or inactive/expired/trial subscription: new period now, reset usage.
      const renewsAt = addPeriod(now, snap.billingPeriod, snap.customPeriodDays);
      sub = await tx.subscription.update({
        where: { tenantId: paid.tenantId },
        data: {
          planId: snap.id,
          status: "active",
          startedAt: now,
          renewsAt,
          messageUsage: 0,
          conversationUsage: 0,
          voiceUsage: 0,
          tokenUsage: 0,
          planSnapshotJson: snapJson,
          pendingPlanId: null,
          pendingPlanSnapshotJson: "",
          pendingEffectiveAt: null,
        },
      });
      await tx.tenant.update({ where: { id: paid.tenantId }, data: { planId: snap.id, status: "active", deletedAt: null } });
    } else if (isDowngrade) {
      // Downgrade takes effect at renewal: keep current plan/snapshot active.
      const effectiveAt = prev.renewsAt && prev.renewsAt.getTime() > now.getTime() ? prev.renewsAt : now;
      sub = await tx.subscription.update({
        where: { tenantId: paid.tenantId },
        data: { pendingPlanId: snap.id, pendingPlanSnapshotJson: snapJson, pendingEffectiveAt: effectiveAt },
      });
      scheduledDowngrade = true;
    } else {
      // Equal price, different plan: treat as change effective now (new period).
      const renewsAt = addPeriod(now, snap.billingPeriod, snap.customPeriodDays);
      sub = await tx.subscription.update({
        where: { tenantId: paid.tenantId },
        data: {
          planId: snap.id, status: "active", startedAt: now, renewsAt,
          messageUsage: 0, conversationUsage: 0, voiceUsage: 0, tokenUsage: 0,
          planSnapshotJson: snapJson, pendingPlanId: null, pendingPlanSnapshotJson: "", pendingEffectiveAt: null,
        },
      });
      await tx.tenant.update({ where: { id: paid.tenantId }, data: { planId: snap.id, status: "active", deletedAt: null } });
    }
  }

  return { idempotent: false, scheduledDowngrade, subscription: sub, snapshot: snap };
}

export async function approveInvoice(invoiceId: string, actor: { id: string; email?: string }, extra: { paymentRef?: string; note?: string } = {}) {
  const existing = await db.invoice.findUnique({ where: { id: invoiceId }, include: { tenant: { include: { subscription: true } } } });
  if (!existing) return { error: "NOT_FOUND" as const };
  let result: FulfillInvoiceResult;
  try {
    result = await db.$transaction(async (tx) => {
      if (extra.paymentRef !== undefined || extra.note !== undefined) {
        await tx.invoice.update({
          where: { id: invoiceId },
          data: {
            ...(extra.paymentRef !== undefined ? { paymentRef: extra.paymentRef } : {}),
            ...(extra.note !== undefined ? { note: extra.note } : {}),
          },
        });
      }
      return applyPaidInvoiceInTransaction(tx, existing, actor);
    }, { timeout: 15000 });
  } catch (e: any) {
    if (e?.code === "P2002" || e?.code === "P2034") {
      const fresh = await db.invoice.findUnique({ where: { id: invoiceId } });
      if (fresh?.status === "paid") return { result: { idempotent: true, subscription: null, snapshot: parsePlanSnapshot(fresh.planSnapshotJson) || {} } as FulfillInvoiceResult, invoice: fresh };
    }
    throw e;
  }
  const fresh = await db.invoice.findUniqueOrThrow({ where: { id: invoiceId } });
  return { result, invoice: fresh };
}
