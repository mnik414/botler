// Server-side plan limit / feature enforcement helpers.
import { getTenantEntitlements } from "@/lib/entitlements";

export interface GuardResult {
  ok: boolean;
  code?: string;
  error?: string;
  limit?: number;
}

export async function guardCount(tenantId: string, key: "knowledgeItemsLimit" | "channelsLimit" | "operatorsLimit" | "domainsLimit", current: number, add = 1): Promise<GuardResult> {
  const ent = await getTenantEntitlements(tenantId).catch(() => null);
  const limit = ent ? (ent[key] as number) : -1;
  if (limit >= 0 && current + add > limit) {
    const label = key === "knowledgeItemsLimit" ? "تعداد منابع دانش" : key === "channelsLimit" ? "تعداد کانال‌ها" : key === "operatorsLimit" ? "تعداد اپراتورها" : "تعداد دامنه‌های مجاز";
    const code = key === "knowledgeItemsLimit" ? "PLAN_LIMIT_KNOWLEDGE_ITEMS" : key === "channelsLimit" ? "PLAN_LIMIT_CHANNELS" : key === "operatorsLimit" ? "PLAN_LIMIT_OPERATORS" : "PLAN_LIMIT_DOMAINS";
    return { ok: false, code, limit, error: `سقف ${label} در پلن فعلی شما ${limit} است. برای افزایش، پلن خود را ارتقا دهید.` };
  }
  return { ok: true, limit };
}

export async function guardBytes(tenantId: string, key: "knowledgeStorageMb" | "uploadSizeMb", currentBytes: number, addBytes: number): Promise<GuardResult> {
  const ent = await getTenantEntitlements(tenantId).catch(() => null);
  const limitMb = ent ? (ent[key] as number) : -1;
  if (limitMb >= 0 && currentBytes + addBytes > limitMb * 1024 * 1024) {
    const label = key === "uploadSizeMb" ? "حجم هر فایل" : "فضای ذخیره‌سازی دانش";
    const code = key === "uploadSizeMb" ? "PLAN_LIMIT_UPLOAD_SIZE" : "PLAN_LIMIT_KNOWLEDGE_STORAGE";
    return { ok: false, code, limit: limitMb, error: `سقف ${label} در پلن فعلی شما ${limitMb} مگابایت است. برای افزایش، پلن خود را ارتقا دهید.` };
  }
  return { ok: true, limit: limitMb };
}

export async function guardFeature(tenantId: string, flag: string, label: string): Promise<GuardResult> {
  const ent = await getTenantEntitlements(tenantId).catch(() => null);
  if (ent && ent.featureFlags[flag] === false) {
    return { ok: false, code: `PLAN_FEATURE_${flag.replace(/[A-Z]/g, (m) => "_" + m).toUpperCase()}`, error: `قابلیت «${label}» در پلن فعلی شما فعال نیست. برای استفاده، پلن خود را ارتقا دهید.` };
  }
  return { ok: true };
}
