// Helpers for the platform-owned tenant ("botler") whose assistant powers
// Botler's own marketing site. It is not a customer business: super_admin is
// treated as its implicit owner, it is unlimited, and manual dashboard edits
// are protected from the marketing-content auto-sync.
import { db } from "@/lib/db";
import { BOTLER_TENANT_SLUG } from "@/lib/botler";

const MANUAL_OVERRIDE_KEY = "botler_manual_override";

export interface PlatformTenantBasics {
  id: string;
  slug: string;
  name: string;
  businessType: string;
  accentColor: string;
  status: string;
}

export interface SessionTenantPayload extends PlatformTenantBasics {
  isPlatform?: boolean;
}

interface SessionUserInput {
  role: string;
  tenantId?: string | null;
  tenant?: { id: string; slug: string; name: string; businessType: string; accentColor: string; status: string } | null;
}

export async function getPlatformTenant(): Promise<PlatformTenantBasics | null> {
  const tenant = await db.tenant.findUnique({
    where: { slug: BOTLER_TENANT_SLUG },
    select: { id: true, slug: true, name: true, businessType: true, accentColor: true, status: true },
  });
  if (!tenant) return null;
  return { ...tenant, status: "active" };
}

// Session payload tenant. Superadmins are implicit owners of the platform
// tenant, so their session carries Botler's tenant even though their DB
// tenantId stays null (preserving the no-impersonation / no-customer-access
// privacy boundary).
export async function resolveSessionTenant(user: SessionUserInput): Promise<SessionTenantPayload | null> {
  if (user.role === "super_admin") {
    const platform = await getPlatformTenant();
    return platform ? { ...platform, isPlatform: true } : null;
  }
  const tenant = user.tenant;
  if (!tenant) return null;
  return { ...tenant, isPlatform: tenant.slug === BOTLER_TENANT_SLUG ? true : undefined };
}

export async function isPlatformTenantId(tenantId?: string | null): Promise<boolean> {
  if (!tenantId) return false;
  const tenant = await db.tenant.findUnique({ where: { id: tenantId }, select: { slug: true } });
  return tenant?.slug === BOTLER_TENANT_SLUG;
}

function parseBoolConfig(valueJson: string | null | undefined): boolean {
  if (!valueJson) return false;
  try {
    const parsed = JSON.parse(valueJson);
    const value = parsed && typeof parsed === "object" && "value" in parsed ? parsed.value : parsed;
    return value === true;
  } catch {
    return false;
  }
}

export async function isBotlerManuallyManaged(): Promise<boolean> {
  try {
    const row = await db.platformConfig.findUnique({ where: { key: MANUAL_OVERRIDE_KEY } });
    return parseBoolConfig(row?.valueJson);
  } catch {
    return false;
  }
}

export async function markBotlerManuallyManaged(): Promise<void> {
  try {
    await db.platformConfig.upsert({
      where: { key: MANUAL_OVERRIDE_KEY },
      create: { key: MANUAL_OVERRIDE_KEY, valueJson: JSON.stringify({ value: true }) },
      update: { valueJson: JSON.stringify({ value: true }) },
    });
  } catch {
    // Best-effort marker; never block the owner's actual edit.
  }
}

export async function markBotlerManuallyManagedIfPlatform(tenantId?: string | null): Promise<void> {
  if (await isPlatformTenantId(tenantId)) await markBotlerManuallyManaged();
}
