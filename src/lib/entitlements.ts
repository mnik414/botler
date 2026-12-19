// Tenant plan entitlements — reads the plan snapshot stored on the active
// subscription first (so existing subscribers keep their snapshot until
// renewal) and falls back to the live Plan row for legacy rows.
import { db } from "@/lib/db";
import { parsePlanSnapshot, planToSnapshot, parseFeatureFlagsRaw, type PlanSnapshot } from "@/lib/plans";

export interface TenantEntitlements extends PlanSnapshot {
  fromSnapshot: boolean;
}

export async function getTenantEntitlements(tenantId: string): Promise<TenantEntitlements | null> {
  const tenant = await db.tenant.findUnique({
    where: { id: tenantId },
    select: {
      plan: true,
      subscription: { select: { planSnapshotJson: true, planId: true, status: true } },
      requestedPlanCode: true,
    },
  });
  if (!tenant) return null;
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
