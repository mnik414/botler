// Single source of truth for tenant/subscription effective status.
// Tenant.status (suspended/deleted) and Subscription.status (trial/active/...)
// are combined here so every UI/API reports the same thing.
import { BOTLER_TENANT_SLUG } from "@/lib/botler";

export type EffectiveStatus = "active" | "trial" | "trial_expired" | "past_due" | "canceled" | "suspended";

export function effectiveTenantStatus(tenant: { status?: string | null; deletedAt?: Date | string | null; slug?: string | null }, subscription?: { status?: string | null; renewsAt?: Date | string | null } | null, now = new Date()): EffectiveStatus {
  // Tenants are never deleted. Legacy soft-deleted rows (if any) are treated as suspended.
  if (tenant.deletedAt || tenant.status === "deleted") return "suspended";
  // The platform tenant is always active and unlimited; it has no trial or plan expiry.
  if (tenant.slug === BOTLER_TENANT_SLUG) return "active";
  if (tenant.status === "suspended") return "suspended";
  if (subscription) {
    if (subscription.status === "canceled") return "canceled";
    if (subscription.status === "past_due") return "past_due";
    if (subscription.status === "trial") {
      if (subscription.renewsAt && new Date(subscription.renewsAt).getTime() <= now.getTime()) return "trial_expired";
      return "trial";
    }
    if (subscription.status === "active") return "active";
  }
  if (tenant.status === "trial") return "trial";
  return "active";
}

export const EFFECTIVE_STATUS_LABELS: Record<EffectiveStatus, string> = {
  active: "فعال",
  trial: "آزمایشی",
  trial_expired: "آزمایش منقضی",
  past_due: "پرداخت معوق",
  canceled: "لغو شده",
  suspended: "غیرفعال",
};

export function effectiveStatusBadgeClass(status: string): string {
  switch (status) {
    case "active":
      return "bg-emerald-500/15 text-emerald-800 border-emerald-500/30";
    case "trial":
      return "bg-sky-500/15 text-sky-800 border-sky-500/30";
    case "trial_expired":
    case "past_due":
      return "bg-amber-500/15 text-amber-800 border-amber-500/30";
    case "suspended":
    case "canceled":
      return "bg-rose-500/15 text-rose-800 border-rose-500/30";
    default:
      return "bg-zinc-500/15 text-zinc-600 border-zinc-500/30";
  }
}
