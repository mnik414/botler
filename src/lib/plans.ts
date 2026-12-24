// Plan/billing helpers. Plan data itself lives ONLY in the database (Plan table);
// this module defines shapes, generic capability keys, snapshot helpers and
// period math. No plan names, prices, limits or feature lists are hard-coded here.
import { addMonthsClamped, addDays } from "@/lib/date";

export const DEFAULT_TAX_RATE_PERCENT = 9; // default VAT rate; admin-configurable via platform settings (tax_rate)
export const OPEN_INVOICE_WINDOW_MS = 30 * 60_000;
export const DEFAULT_INVOICE_EXPIRY_HOURS = 48;
export const DEFAULT_RECEIPT_MAX_SIZE_MB = 5;
export const DEFAULT_CURRENCY = "toman"; // toman (IRT) | rial (IRR display = toman * 10)

export type CurrencyCode = "toman" | "rial";
export type BillingPeriod = "monthly" | "quarterly" | "yearly" | "custom";

export const BILLING_PERIOD_LABELS: Record<BillingPeriod, string> = {
  monthly: "ماهانه",
  quarterly: "سه‌ماهه",
  yearly: "سالانه",
  custom: "دوره سفارشی",
};

export const FEATURE_FLAG_LABELS: Record<string, string> = {
  humanHandoff: "انتقال گفتگو به اپراتور انسانی",
  bookings: "ثبت رزرو و سفارش",
  leadCapture: "ثبت خودکار لید و سرنخ",
  export: "خروجی CSV / گزارش‌گیری",
  customBranding: "برندینگ اختصاصی (لوگو و رنگ)",
  apiAccess: "دسترسی API و ارائه‌دهنده اختصاصی",
  prioritySupport: "پشتیبانی اولویت‌دار",
  pageActions: "دستیار صفحه (اقدامات و صدا)",
};

export const DEFAULT_FEATURE_FLAGS: Record<string, boolean> = {
  humanHandoff: true,
  bookings: true,
  leadCapture: true,
  export: true,
  customBranding: true,
  apiAccess: true,
  prioritySupport: false,
  pageActions: false,
};

export const PLAN_LIMIT_KEYS = [
  "messageLimit",
  "conversationLimit",
  "voiceMinutes",
  "tokenLimit",
  "knowledgeItemsLimit",
  "knowledgeStorageMb",
  "channelsLimit",
  "operatorsLimit",
  "domainsLimit",
  "uploadSizeMb",
] as const;
export type PlanLimitKey = (typeof PLAN_LIMIT_KEYS)[number];

// Unified limit semantics across the app:
//   -1 = unlimited, 0 = disabled / no allowance, >0 = explicit cap.
export type PlanLimitKind = "unlimited" | "disabled" | "limited" | "missing";

export function planLimitKind(value: number | null | undefined): PlanLimitKind {
  if (value === null || value === undefined) return "missing";
  const n = Number(value);
  if (!Number.isFinite(n)) return "missing";
  if (n < 0) return "unlimited";
  if (n === 0) return "disabled";
  return "limited";
}

export function isPlanLimitUnlimited(value: number | null | undefined): boolean {
  return planLimitKind(value) === "unlimited";
}

export function formatPlanLimit(value: number | null | undefined, zeroLabel = "غیرفعال"): string {
  const kind = planLimitKind(value);
  if (kind === "unlimited") return "نامحدود";
  if (kind === "disabled") return zeroLabel;
  if (kind === "missing") return "—";
  return Number(value).toLocaleString("fa-IR");
}

export interface PlanSnapshot {
  id: string;
  code: string;
  slug: string;
  name: string;
  nameEn: string;
  description: string;
  price: number; // Toman per billing period
  originalPrice: number | null;
  billingPeriod: BillingPeriod;
  customPeriodDays: number | null;
  currency: string; // IRT
  messageLimit: number;
  conversationLimit: number;
  voiceMinutes: number;
  tokenLimit: number;
  knowledgeItemsLimit: number;
  knowledgeStorageMb: number;
  channelsLimit: number;
  operatorsLimit: number;
  domainsLimit: number;
  uploadSizeMb: number;
  features: string[];
  featureFlags: Record<string, boolean>;
  ctaText: string;
  popular: boolean;
  trialEnabled: boolean;
  selfServe: boolean;
  isActive: boolean;
  isPublic: boolean;
}

export interface PlanLike {
  id: string;
  code: string;
  slug?: string | null;
  name: string;
  nameEn?: string | null;
  description: string;
  priceMonthly: number;
  originalPrice?: number | null;
  billingPeriod?: string | null;
  customPeriodDays?: number | null;
  messageLimit: number;
  conversationLimit: number;
  voiceMinutes: number;
  tokenLimit: number;
  knowledgeItemsLimit?: number | null;
  knowledgeStorageMb?: number | null;
  channelsLimit?: number | null;
  operatorsLimit?: number | null;
  domainsLimit?: number | null;
  uploadSizeMb?: number | null;
  featuresJson?: string | null;
  featureFlagsJson?: string | null;
  ctaText?: string | null;
  popular?: boolean | null;
  trialEnabled?: boolean | null;
  selfServe?: boolean | null;
  isActive?: boolean | null;
  isPublic?: boolean | null;
}

function parseStringArray(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) return parsed.filter((x): x is string => typeof x === "string");
  } catch {}
  return [];
}

export function parseFeatureFlagsRaw(raw: string | Record<string, boolean> | null | undefined): Record<string, boolean> {
  let obj: any = raw;
  if (typeof raw === "string") {
    try { obj = raw ? JSON.parse(raw) : {}; } catch { obj = {}; }
  }
  const out: Record<string, boolean> = { ...DEFAULT_FEATURE_FLAGS };
  if (obj && typeof obj === "object" && !Array.isArray(obj)) {
    for (const [k, v] of Object.entries(obj)) {
      if (typeof v === "boolean" && /^[a-zA-Z0-9_]+$/.test(k)) out[k] = v;
    }
  }
  return out;
}

export function normalizeBillingPeriod(v: unknown): BillingPeriod {
  return v === "monthly" || v === "quarterly" || v === "yearly" || v === "custom" ? v : "monthly";
}

export function planToSnapshot(plan: PlanLike, currency = "IRT"): PlanSnapshot {
  return {
    id: plan.id,
    code: plan.code,
    slug: plan.slug || plan.code,
    name: plan.name,
    nameEn: plan.nameEn || "",
    description: plan.description,
    price: plan.priceMonthly,
    originalPrice: plan.originalPrice ?? null,
    billingPeriod: normalizeBillingPeriod(plan.billingPeriod),
    customPeriodDays: plan.customPeriodDays ?? null,
    currency,
    messageLimit: plan.messageLimit,
    conversationLimit: plan.conversationLimit,
    voiceMinutes: plan.voiceMinutes,
    tokenLimit: plan.tokenLimit,
    knowledgeItemsLimit: plan.knowledgeItemsLimit ?? -1,
    knowledgeStorageMb: plan.knowledgeStorageMb ?? -1,
    channelsLimit: plan.channelsLimit ?? -1,
    operatorsLimit: plan.operatorsLimit ?? -1,
    domainsLimit: plan.domainsLimit ?? -1,
    uploadSizeMb: plan.uploadSizeMb ?? -1,
    features: parseStringArray(plan.featuresJson),
    featureFlags: parseFeatureFlagsRaw(plan.featureFlagsJson),
    ctaText: plan.ctaText || "خرید پلن",
    popular: !!plan.popular,
    trialEnabled: !!plan.trialEnabled,
    selfServe: plan.selfServe !== false,
    isActive: plan.isActive !== false,
    isPublic: plan.isPublic !== false,
  };
}

export function parsePlanSnapshot(raw: string | null | undefined): PlanSnapshot | null {
  if (!raw || raw === "{}" || raw === "") return null;
  try {
    const o = JSON.parse(raw);
    if (!o || typeof o !== "object" || !o.id || !o.name) return null;
    const flags = parseFeatureFlagsRaw(typeof o.featureFlagsJson === "string" ? o.featureFlagsJson : o.featureFlags || {});
    let features: string[] = [];
    if (Array.isArray(o.features)) features = o.features.filter((x: unknown) => typeof x === "string");
    else if (typeof o.featuresJson === "string") features = parseStringArray(o.featuresJson);
    return {
      id: String(o.id),
      code: String(o.code || o.slug || o.id),
      slug: String(o.slug || o.code || o.id),
      name: String(o.name),
      nameEn: String(o.nameEn || ""),
      description: String(o.description || ""),
      price: Number(o.price ?? o.priceMonthly ?? 0),
      originalPrice: o.originalPrice === null || o.originalPrice === undefined ? null : Number(o.originalPrice),
      billingPeriod: normalizeBillingPeriod(o.billingPeriod),
      customPeriodDays: o.customPeriodDays ? Number(o.customPeriodDays) : null,
      currency: String(o.currency || "IRT"),
      messageLimit: Number(o.messageLimit ?? -1),
      conversationLimit: Number(o.conversationLimit ?? -1),
      voiceMinutes: Number(o.voiceMinutes ?? -1),
      tokenLimit: Number(o.tokenLimit ?? -1),
      knowledgeItemsLimit: Number(o.knowledgeItemsLimit ?? -1),
      knowledgeStorageMb: Number(o.knowledgeStorageMb ?? -1),
      channelsLimit: Number(o.channelsLimit ?? -1),
      operatorsLimit: Number(o.operatorsLimit ?? -1),
      domainsLimit: Number(o.domainsLimit ?? -1),
      uploadSizeMb: Number(o.uploadSizeMb ?? -1),
      features,
      featureFlags: flags,
      ctaText: String(o.ctaText || "خرید پلن"),
      popular: !!o.popular,
      trialEnabled: !!o.trialEnabled,
      selfServe: o.selfServe !== false,
      isActive: o.isActive !== false,
      isPublic: o.isPublic !== false,
    };
  } catch {
    return null;
  }
}

export function monthsForPeriod(period: BillingPeriod): number {
  if (period === "quarterly") return 3;
  if (period === "yearly") return 12;
  return 1;
}

export function addPeriod(start: Date, period: BillingPeriod, customPeriodDays?: number | null, multiplier = 1): Date {
  if (period === "custom") {
    const days = Math.max(1, Math.round(customPeriodDays || 30));
    return addDays(start, days * Math.max(1, multiplier));
  }
  return addMonthsClamped(start, monthsForPeriod(period) * Math.max(1, multiplier));
}

export function computePeriod(start: Date, snapshot: Pick<PlanSnapshot, "billingPeriod" | "customPeriodDays">, billingCycle?: string): { periodStart: Date; periodEnd: Date; months: number; billingCycle: string } {
  // Admin plan billing period is authoritative. If a client explicitly asks for
  // a longer cycle (legacy callers), allow it only for monthly/quarterly/yearly plans.
  let period = snapshot.billingPeriod;
  let multiplier = 1;
  if (billingCycle && billingCycle !== period && ["monthly", "quarterly", "yearly"].includes(billingCycle) && period !== "custom") {
    const order = { monthly: 1, quarterly: 3, yearly: 12 };
    if (order[billingCycle as keyof typeof order] >= order[period as keyof typeof order]) {
      period = billingCycle as BillingPeriod;
    }
  }
  const months = period === "custom" ? 1 : monthsForPeriod(period) * multiplier;
  const periodEnd = addPeriod(start, period, snapshot.customPeriodDays, multiplier);
  return { periodStart: start, periodEnd, months, billingCycle: period };
}

export function invoiceTaxPercent(subtotal: number, tax: number): number {
  if (!Number.isFinite(subtotal) || subtotal <= 0 || !Number.isFinite(tax) || tax <= 0) return 0;
  return Math.round((tax / subtotal) * 10000) / 100;
}

export function formatCurrencyAmount(toman: number, currency: string = DEFAULT_CURRENCY): string {
  const isRial = currency === "rial";
  const value = isRial ? Math.round(toman * 10) : Math.round(toman);
  return `${value.toLocaleString("fa-IR")} ${isRial ? "ریال" : "تومان"}`;
}

export function normalizeCurrency(v: unknown): CurrencyCode {
  return v === "rial" ? "rial" : "toman";
}

export function parseFeaturesList(input: unknown): string[] {
  if (!Array.isArray(input)) return [];
  return input.map((x) => String(x).trim()).filter(Boolean).slice(0, 40).map((x) => x.slice(0, 200));
}

// Find a plan by either its stable code or public slug. Signup/checkout links
// may carry either form depending on where the user picked the plan.
export function findPlanByKey<T extends { code: string; slug?: string | null }>(plans: T[], key: string | null | undefined): T | undefined {
  const k = (key || "").trim();
  if (!k) return undefined;
  return plans.find((p) => p.code === k || (p.slug || "") === k);
}

// True when choosing this plan should lead straight to a payment invoice:
// paid, self-serve plans. The trial plan is internal/hidden and handled separately.
export function requiresPaidCheckout(plan: { priceMonthly: number; selfServe?: boolean | null }): boolean {
  return plan.priceMonthly > 0 && plan.selfServe !== false;
}
