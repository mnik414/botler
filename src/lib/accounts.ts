// Account helpers: one-time tokens, trial upgrade after verification.
import { db } from "@/lib/db";
import { randomToken, hashToken } from "@/lib/crypto";
import { addDays } from "@/lib/date";
import { getPlatformSettings } from "@/lib/config";
import { planToSnapshot } from "@/lib/plans";

export async function createOneTimeToken(userId: string, type: "verify_email" | "reset_password", ttlMs: number): Promise<string> {
  const token = randomToken(32);
  await db.verificationToken.updateMany({ where: { userId, type, usedAt: null }, data: { usedAt: new Date() } }).catch(() => {});
  await db.verificationToken.create({
    data: { userId, type, tokenHash: hashToken(token), expiresAt: new Date(Date.now() + ttlMs) },
  });
  return token;
}

export async function consumeOneTimeToken(token: string, type: "verify_email" | "reset_password"): Promise<string | null> {
  if (!token || typeof token !== "string" || token.length > 200) return null;
  const hash = hashToken(token);
  const row = await db.verificationToken.findUnique({ where: { tokenHash: hash } });
  if (!row || row.type !== type || row.usedAt || row.expiresAt.getTime() <= Date.now()) return null;
  const updated = await db.verificationToken.updateMany({
    where: { id: row.id, usedAt: null },
    data: { usedAt: new Date() },
  });
  if (updated.count === 0) return null;
  return row.userId;
}

// After email verification: verified businesses move from the short unverified
// trial to the configured verified trial duration. Business trial only when the
// admin "trial_plan" setting allows it (default starter).
export async function applyVerifiedTrial(tenantId: string): Promise<void> {
  try {
    const settings = await getPlatformSettings();
    const tenant = await db.tenant.findUnique({ where: { id: tenantId }, include: { subscription: true } });
    if (!tenant || !tenant.subscription) return;
    if (tenant.subscription.status !== "trial") return;
    // After email verification the trial switches to the admin-configured
    // trial plan; if unset, the first active trial-enabled plan (lowest order).
    let plan = settings.trialPlan
      ? await db.plan.findFirst({ where: { OR: [{ code: settings.trialPlan }, { slug: settings.trialPlan }], archivedAt: null, isActive: true } })
      : null;
    if (!plan) plan = await db.plan.findFirst({ where: { archivedAt: null, isActive: true, trialEnabled: true }, orderBy: [{ sortOrder: "asc" }, { priceMonthly: "asc" }] });
    if (!plan) plan = await db.plan.findFirst({ where: { archivedAt: null, isActive: true }, orderBy: [{ sortOrder: "asc" }, { priceMonthly: "asc" }] });
    if (!plan) return;
    const now = new Date();
    const normalEnd = addDays(now, settings.verifiedTrialDays);
    const renewsAt = tenant.subscription.renewsAt && tenant.subscription.renewsAt > normalEnd ? tenant.subscription.renewsAt : normalEnd;
    await db.subscription.update({
      where: { tenantId },
      data: { planId: plan.id, status: "trial", renewsAt, planSnapshotJson: JSON.stringify(planToSnapshot(plan)) },
    });
    await db.tenant.update({ where: { id: tenantId }, data: { planId: plan.id } });
  } catch (e) {
    console.error("[accounts] applyVerifiedTrial failed", e);
  }
}
