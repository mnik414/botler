import { db } from "@/lib/db";
import { addMonthsClamped } from "@/lib/date";
import { effectiveTenantStatus } from "@/lib/tenant-status";

export interface QuotaResult {
  ok: boolean;
  reason?: string;
  code?: string;
}

// Checks tenant status + monthly plan quota, rolling usage over when the
// subscription period has elapsed. Must be called BEFORE spending LLM tokens.
export async function checkQuota(tenantId: string): Promise<QuotaResult> {
  const tenant = await db.tenant.findUnique({
    where: { id: tenantId },
    select: { status: true, deletedAt: true, plan: true, subscription: true },
  });
  if (!tenant) return { ok: false, reason: "کسب‌وکار یافت نشد", code: "TENANT_NOT_FOUND" };
  if (tenant.deletedAt || tenant.status === "deleted") return { ok: false, reason: "این کسب‌وکار حذف شده است", code: "TENANT_DELETED" };
  if (tenant.status === "suspended") return { ok: false, reason: "این کسب‌وکار موقتاً غیرفعال شده است", code: "TENANT_SUSPENDED" };

  let sub = tenant.subscription;
  if (!sub) return { ok: true };
  if (sub.status === "canceled") return { ok: false, reason: "اشتراک این کسب‌وکار لغو شده است", code: "SUB_CANCELED" };
  if (sub.status === "past_due") return { ok: false, reason: "پرداخت صورتحساب این کسب‌وکار به‌روز نیست. لطفاً با پشتیبانی تماس بگیرید.", code: "PAST_DUE" };

  // Lazy monthly rollover (paid active subscriptions only)
  if (sub.renewsAt && sub.renewsAt.getTime() <= Date.now()) {
    if (sub.status === "trial") {
      return { ok: false, reason: "دوره آزمایشی به پایان رسیده است. برای ادامه، پلن خود را تمدید کنید یا ایمیل خود را تأیید کنید.", code: "TRIAL_EXPIRED" };
    }
    let next = sub.renewsAt;
    while (next.getTime() <= Date.now()) next = addMonthsClamped(next, 1);
    await db.subscription.update({
      where: { tenantId },
      data: { messageUsage: 0, conversationUsage: 0, voiceUsage: 0, tokenUsage: 0, renewsAt: next },
    });
    sub = { ...sub, messageUsage: 0, conversationUsage: 0, voiceUsage: 0, tokenUsage: 0, renewsAt: next };
  }

  const status = effectiveTenantStatus(tenant, sub);
  if (status === "trial_expired") return { ok: false, reason: "دوره آزمایشی به پایان رسیده است.", code: "TRIAL_EXPIRED" };

  const plan = tenant.plan;
  if (plan) {
    if (plan.messageLimit > 0 && sub.messageUsage >= plan.messageLimit) {
      return { ok: false, reason: "سهمیه پیام ماهانه پلن شما به پایان رسیده است", code: "QUOTA_MESSAGES" };
    }
    if (plan.tokenLimit > 0 && sub.tokenUsage >= plan.tokenLimit) {
      return { ok: false, reason: "سهمیه توکن ماهانه پلن شما به پایان رسیده است", code: "QUOTA_TOKENS" };
    }
    if (plan.conversationLimit > 0 && sub.conversationUsage >= plan.conversationLimit) {
      return { ok: false, reason: "سهمیه گفتگوی ماهانه پلن شما به پایان رسیده است", code: "QUOTA_CONVERSATIONS" };
    }
    if (plan.voiceMinutes > 0 && sub.voiceUsage >= plan.voiceMinutes) {
      return { ok: false, reason: "سهمیه دقیقه صوتی ماهانه پلن شما به پایان رسیده است", code: "QUOTA_VOICE" };
    }
  }
  return { ok: true };
}

export async function reserveMessages(tenantId: string, count = 1): Promise<QuotaResult> {
  if (count <= 0) return { ok: true };
  const tenant = await db.tenant.findUnique({
    where: { id: tenantId },
    select: { plan: { select: { messageLimit: true } }, subscription: { select: { tenantId: true } } },
  });
  if (!tenant?.subscription) return { ok: true };
  const limit = tenant.plan?.messageLimit ?? 0;
  if (limit <= 0) {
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
  const tenant = await db.tenant.findUnique({
    where: { id: tenantId },
    select: { plan: { select: { conversationLimit: true } }, subscription: { select: { tenantId: true } } },
  });
  if (!tenant?.subscription) return { ok: true };
  const limit = tenant.plan?.conversationLimit ?? 0;
  if (limit <= 0) {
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
