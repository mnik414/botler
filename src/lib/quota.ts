import { db } from "@/lib/db";
import { BOTLER_TENANT_SLUG } from "@/lib/botler";
import { addPeriod, parsePlanSnapshot, planToSnapshot, type PlanSnapshot } from "@/lib/plans";
import { effectiveTenantStatus } from "@/lib/tenant-status";

export interface QuotaResult {
  ok: boolean;
  reason?: string;
  code?: string;
}

function limitsFrom(plan: any, subscription: any): PlanSnapshot | null {
  const snap = parsePlanSnapshot(subscription?.planSnapshotJson);
  if (snap) return snap;
  if (plan) return planToSnapshot(plan);
  return null;
}

function periodForSnapshot(snap: PlanSnapshot): { period: PlanSnapshot["billingPeriod"]; customDays: number | null } {
  return { period: snap.billingPeriod, customDays: snap.customPeriodDays };
}

// Checks tenant status + monthly plan quota (from the subscription's immutable
// plan snapshot), rolling usage over when the subscription period has elapsed
// and applying any scheduled downgrade at renewal. Must be called BEFORE
// spending LLM tokens.
export async function checkQuota(tenantId: string): Promise<QuotaResult> {
  const tenant = await db.tenant.findUnique({
    where: { id: tenantId },
    select: { slug: true, status: true, deletedAt: true, plan: true, subscription: true },
  });
  if (!tenant) return { ok: false, reason: "کسب‌وکار یافت نشد", code: "TENANT_NOT_FOUND" };
  if (tenant.deletedAt || tenant.status === "deleted" || tenant.status === "suspended") {
    return { ok: false, reason: "این کسب‌وکار موقتاً غیرفعال شده است", code: "TENANT_SUSPENDED" };
  }
  // Botler's own platform tenant is unlimited and never trial-limited.
  if (tenant.slug === BOTLER_TENANT_SLUG) return { ok: true };

  let sub = tenant.subscription;
  if (!sub) return { ok: true };
  if (sub.status === "canceled") return { ok: false, reason: "اشتراک این کسب‌وکار لغو شده است", code: "SUB_CANCELED" };
  if (sub.status === "past_due") return { ok: false, reason: "پرداخت صورتحساب این کسب‌وکار به‌روز نیست. لطفاً با پشتیبانی تماس بگیرید.", code: "PAST_DUE" };

  const snap = limitsFrom(tenant.plan, sub);

  // Lazy rollover (paid active subscriptions only)
  if (sub.renewsAt && sub.renewsAt.getTime() <= Date.now()) {
    if (sub.status === "trial") {
      return { ok: false, reason: "دوره آزمایشی به پایان رسیده است. برای ادامه، پلن خود را تمدید کنید یا ایمیل خود را تأیید کنید.", code: "TRIAL_EXPIRED" };
    }
    const now = new Date();
    const pendingSnap = parsePlanSnapshot(sub.pendingPlanSnapshotJson);
    if (sub.pendingPlanId && pendingSnap && (!sub.pendingEffectiveAt || sub.pendingEffectiveAt.getTime() <= now.getTime())) {
      // Scheduled downgrade takes effect at renewal.
      const next = addPeriod(sub.renewsAt.getTime() < now.getTime() ? now : sub.renewsAt, pendingSnap.billingPeriod, pendingSnap.customPeriodDays);
      const updated = await db.subscription.update({
        where: { tenantId },
        data: {
          planId: pendingSnap.id,
          planSnapshotJson: JSON.stringify(pendingSnap),
          pendingPlanId: null,
          pendingPlanSnapshotJson: "",
          pendingEffectiveAt: null,
          renewsAt: next,
          messageUsage: 0,
          conversationUsage: 0,
          voiceUsage: 0,
          tokenUsage: 0,
        },
      });
      await db.tenant.update({ where: { id: tenantId }, data: { planId: pendingSnap.id } }).catch(() => {});
      sub = updated;
      return checkLimits(limitsFrom({ ...tenant.plan, ...pendingSnap }, updated), updated);
    }
    let next = sub.renewsAt;
    const periodSnap = snap || planToSnapshot(tenant.plan as any);
    let guard = 0;
    while (next.getTime() <= now.getTime() && guard++ < 500) {
      next = addPeriod(next, periodSnap.billingPeriod, periodSnap.customPeriodDays);
    }
    await db.subscription.update({
      where: { tenantId },
      data: { messageUsage: 0, conversationUsage: 0, voiceUsage: 0, tokenUsage: 0, renewsAt: next },
    });
    sub = { ...sub, messageUsage: 0, conversationUsage: 0, voiceUsage: 0, tokenUsage: 0, renewsAt: next };
  }

  const status = effectiveTenantStatus(tenant, sub);
  if (status === "trial_expired") return { ok: false, reason: "دوره آزمایشی به پایان رسیده است.", code: "TRIAL_EXPIRED" };

  return checkLimits(snap, sub);
}

function checkLimit(
  limit: number,
  used: number,
  opts: { zeroReason: string; exceededReason: string; code: string }
): QuotaResult | null {
  if (limit < 0) return null; // -1 = unlimited
  if (limit === 0) return { ok: false, reason: opts.zeroReason, code: opts.code };
  if (used >= limit) return { ok: false, reason: opts.exceededReason, code: opts.code };
  return null;
}

function checkLimits(plan: PlanSnapshot | null, sub: any): QuotaResult {
  if (!plan) return { ok: true };
  const messageErr = checkLimit(plan.messageLimit, sub.messageUsage, {
    zeroReason: "سهمیه پیام ماهانه پلن شما ۰ است؛ ارسال پیام در این پلن فعال نیست.",
    exceededReason: "سهمیه پیام ماهانه پلن شما به پایان رسیده است",
    code: "QUOTA_MESSAGES",
  });
  if (messageErr) return messageErr;
  const tokenErr = checkLimit(plan.tokenLimit, sub.tokenUsage, {
    zeroReason: "سهمیه توکن ماهانه پلن شما ۰ است؛ پاسخ‌گویی هوشمند در این پلن فعال نیست.",
    exceededReason: "سهمیه توکن ماهانه پلن شما به پایان رسیده است",
    code: "QUOTA_TOKENS",
  });
  if (tokenErr) return tokenErr;
  const convErr = checkLimit(plan.conversationLimit, sub.conversationUsage, {
    zeroReason: "سهمیه گفتگوی ماهانه پلن شما ۰ است؛ شروع گفتگو در این پلن فعال نیست.",
    exceededReason: "سهمیه گفتگوی ماهانه پلن شما به پایان رسیده است",
    code: "QUOTA_CONVERSATIONS",
  });
  if (convErr) return convErr;
  // Voice minutes are enforced by voice-specific flows, not text chat. A plan
  // with voiceMinutes=0 has voice disabled while text chat keeps working.
  return { ok: true };
}

async function subscriptionLimit(tenantId: string, pick: (snap: PlanSnapshot) => number): Promise<{ hasSub: boolean; limit: number }> {
  const tenant = await db.tenant.findUnique({
    where: { id: tenantId },
    select: { slug: true, plan: true, subscription: { select: { planSnapshotJson: true } } },
  });
  if (!tenant?.subscription) return { hasSub: false, limit: 0 };
  if (tenant.slug === BOTLER_TENANT_SLUG) return { hasSub: true, limit: -1 };
  const snap = limitsFrom(tenant.plan, tenant.subscription);
  return { hasSub: true, limit: snap ? pick(snap) : 0 };
}

export async function reserveMessages(tenantId: string, count = 1): Promise<QuotaResult> {
  if (count <= 0) return { ok: true };
  const { hasSub, limit } = await subscriptionLimit(tenantId, (s) => s.messageLimit);
  if (!hasSub) return { ok: true };
  if (limit === 0) return { ok: false, reason: "سهمیه پیام ماهانه پلن شما ۰ است؛ ارسال پیام در این پلن فعال نیست.", code: "QUOTA_MESSAGES" };
  if (limit < 0) {
    await db.subscription.update({ where: { tenantId }, data: { messageUsage: { increment: count } } });
    return { ok: true };
  }
  const updated = await db.subscription.updateMany({
    where: { tenantId, messageUsage: { lte: limit - count } },
    data: { messageUsage: { increment: count } },
  });
  if (updated.count === 0) return { ok: false, reason: "سهمیه پیام ماهانه پلن شما به پایان رسیده است", code: "QUOTA_MESSAGES" };
  return { ok: true };
}

export async function reserveConversations(tenantId: string, count = 1): Promise<QuotaResult> {
  if (count <= 0) return { ok: true };
  const { hasSub, limit } = await subscriptionLimit(tenantId, (s) => s.conversationLimit);
  if (!hasSub) return { ok: true };
  if (limit === 0) return { ok: false, reason: "سهمیه گفتگوی ماهانه پلن شما ۰ است؛ شروع گفتگو در این پلن فعال نیست.", code: "QUOTA_CONVERSATIONS" };
  if (limit < 0) {
    await db.subscription.update({ where: { tenantId }, data: { conversationUsage: { increment: count } } });
    return { ok: true };
  }
  const updated = await db.subscription.updateMany({
    where: { tenantId, conversationUsage: { lte: limit - count } },
    data: { conversationUsage: { increment: count } },
  });
  if (updated.count === 0) return { ok: false, reason: "سهمیه گفتگوی ماهانه پلن شما به پایان رسیده است", code: "QUOTA_CONVERSATIONS" };
  return { ok: true };
}

// Release reservations when the AI call fails — failed calls never consume quota.
export async function releaseMessages(tenantId: string, count = 1): Promise<void> {
  if (count <= 0) return;
  await db.subscription.updateMany({
    where: { tenantId, messageUsage: { gte: count } },
    data: { messageUsage: { decrement: count } },
  }).catch(() => {});
}

export async function releaseConversations(tenantId: string, count = 1): Promise<void> {
  if (count <= 0) return;
  await db.subscription.updateMany({
    where: { tenantId, conversationUsage: { gte: count } },
    data: { conversationUsage: { decrement: count } },
  }).catch(() => {});
}

export async function recordUsage(
  tenantId: string,
  opts: { tokens?: number; feature?: string; model?: string; conversations?: number; voiceMinutes?: number } = {}
): Promise<void> {
  const tokens = Math.max(0, Math.round(opts.tokens || 0));
  const conversations = Math.max(0, Math.round(opts.conversations || 0));
  const voiceMinutes = Math.max(0, Math.round(opts.voiceMinutes || 0));
  const ops: any[] = [];
  if (tokens > 0) {
    ops.push(
      db.tokenUsageLog.create({
        data: { tenantId, tokens, model: (opts.model || "unknown").slice(0, 100), feature: opts.feature || "chat" },
      })
    );
  }
  if (tokens > 0 || conversations > 0 || voiceMinutes > 0) {
    ops.push(
      db.subscription.updateMany({
        where: { tenantId },
        data: {
          ...(tokens > 0 ? { tokenUsage: { increment: tokens } } : {}),
          ...(conversations > 0 ? { conversationUsage: { increment: conversations } } : {}),
          ...(voiceMinutes > 0 ? { voiceUsage: { increment: voiceMinutes } } : {}),
        },
      })
    );
  }
  if (ops.length > 0) await db.$transaction(ops);
}
