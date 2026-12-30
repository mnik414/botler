// Tenant plan entitlements — reads the plan snapshot stored on the active
// subscription first (so existing subscribers keep their snapshot until
// renewal) and falls back to the live Plan row for legacy rows.
import { db } from "@/lib/db";
import { BOTLER_TENANT_SLUG } from "@/lib/botler";
import { DEFAULT_FEATURE_FLAGS, FEATURE_FLAG_LABELS, parsePlanSnapshot, planToSnapshot, parseFeatureFlagsRaw, type PlanSnapshot } from "@/lib/plans";

export const PLATFORM_PLAN_NAME = "پلتفرم باتلر — نامحدود";

export interface TenantEntitlements extends PlanSnapshot {
  fromSnapshot: boolean;
  isPlatform?: boolean;
}

// Synthetic, code-owned unlimited plan for Botler's own platform tenant.
// It is deliberately independent of editable Plan rows so it can never be
// trial-limited, hidden, archived, or accidentally downgraded by admins.
export function buildPlatformPlanSnapshot(): PlanSnapshot {
  const flagKeys = new Set([...Object.keys(DEFAULT_FEATURE_FLAGS), ...Object.keys(FEATURE_FLAG_LABELS)]);
  const featureFlags: Record<string, boolean> = {};
  for (const key of flagKeys) featureFlags[key] = true;
  return {
    id: "platform-unlimited",
    code: "platform",
    slug: "platform",
    name: PLATFORM_PLAN_NAME,
    nameEn: "Botler Platform Unlimited",
    description: "پلن داخلی و نامحدود پلتفرم باتلر",
    price: 0,
    originalPrice: null,
    billingPeriod: "monthly",
    customPeriodDays: null,
    currency: "IRT",
    messageLimit: -1,
    conversationLimit: -1,
    voiceMinutes: -1,
    tokenLimit: -1,
    knowledgeItemsLimit: -1,
    knowledgeStorageMb: -1,
    channelsLimit: -1,
    operatorsLimit: -1,
    domainsLimit: -1,
    uploadSizeMb: -1,
    features: ["دسترسی کامل و نامحدود پلتفرم"],
    featureFlags,
    ctaText: "",
    popular: false,
    trialEnabled: false,
    selfServe: false,
    isActive: true,
    isPublic: false,
  };
}

export async function getTenantEntitlements(tenantId: string): Promise<TenantEntitlements | null> {
  const tenant = await db.tenant.findUnique({
    where: { id: tenantId },
    select: {
      slug: true,
      plan: true,
      subscription: { select: { planSnapshotJson: true, planId: true, status: true } },
      requestedPlanCode: true,
    },
  });
  if (!tenant) return null;
  if (tenant.slug === BOTLER_TENANT_SLUG) {
    return { ...buildPlatformPlanSnapshot(), fromSnapshot: false, isPlatform: true };
  }
  const snap = parsePlanSnapshot(tenant.subscription?.planSnapshotJson);
  if (snap) return { ...snap, fromSnapshot: true };
  if (tenant.plan) return { ...planToSnapshot(tenant.plan), fromSnapshot: false };
  return null;
}

export async function getTenantFeatureFlags(tenantId: string): Promise<Record<string, boolean>> {
  const ent = await getTenantEntitlements(tenantId);
  if (!ent) return parseFeatureFlagsRaw({});
  return ent.featureFlags;
}

export async function tenantHasFeature(tenantId: string, flag: string): Promise<boolean> {
  const flags = await getTenantFeatureFlags(tenantId);
  return flags[flag] !== false;
}

export async function tenantLimit(tenantId: string, key: keyof PlanSnapshot): Promise<number> {
  const ent = await getTenantEntitlements(tenantId);
  if (!ent) return -1;
  const v = ent[key];
  return typeof v === "number" ? v : -1;
}
