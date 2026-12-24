// Resolve the dedicated trial plan used for new signups. The trial plan is an
// internal (non-public, non-self-serve) plan and is not part of the paid
// catalogue. When `useConfigured` is true the admin `trial_plan` setting wins
// (used for post-verification trials).
import { db } from "@/lib/db";
import { getPlatformSettings, type PlatformSettings } from "@/lib/config";

export async function resolveTrialPlan(opts: { useConfigured?: boolean; settings?: PlatformSettings } = {}) {
  const settings = opts.settings || await getPlatformSettings();
  if (opts.useConfigured && settings.trialPlan) {
    const configured = await db.plan.findFirst({
      where: { OR: [{ code: settings.trialPlan }, { slug: settings.trialPlan }], archivedAt: null, isActive: true },
    });
    if (configured) return configured;
  }
  const dedicated = await db.plan.findFirst({
    where: { archivedAt: null, isActive: true, trialEnabled: true },
    orderBy: [{ isPublic: "asc" }, { sortOrder: "asc" }, { priceMonthly: "asc" }],
  });
  if (dedicated) return dedicated;
  return db.plan.findFirst({
    where: { archivedAt: null, isActive: true, isPublic: false, priceMonthly: 0 },
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
  });
}
