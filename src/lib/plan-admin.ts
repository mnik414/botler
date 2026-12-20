// Validation / normalization for admin plan create & update.
import { DEFAULT_FEATURE_FLAGS, normalizeBillingPeriod, parseFeaturesList, parseFeatureFlagsRaw, PLAN_LIMIT_KEYS } from "@/lib/plans";

export interface PlanWriteData {
  code?: string;
  slug?: string;
  name?: string;
  nameEn?: string;
  description?: string;
  priceMonthly?: number;
  originalPrice?: number | null;
  billingPeriod?: string;
  customPeriodDays?: number | null;
  trialEnabled?: boolean;
  isActive?: boolean;
  isPublic?: boolean;
  selfServe?: boolean;
  popular?: boolean;
  sortOrder?: number;
  ctaText?: string;
  messageLimit?: number;
  conversationLimit?: number;
  voiceMinutes?: number;
  tokenLimit?: number;
  knowledgeItemsLimit?: number;
  knowledgeStorageMb?: number;
  channelsLimit?: number;
  operatorsLimit?: number;
  domainsLimit?: number;
  uploadSizeMb?: number;
  featuresJson?: string;
  featureFlagsJson?: string;
}

const SLUG_RE = /^[a-z0-9][a-z0-9-]{1,40}$/;

function toInt(v: unknown): number | null {
  if (v === "" || v === null || v === undefined) return null;
  const n = Number(v);
  if (!Number.isFinite(n)) return null;
  return Math.round(n);
}

export function normalizePlanInput(body: any, partial: boolean): { data?: PlanWriteData; error?: string } {
  if (!body || typeof body !== "object" || Array.isArray(body)) return { error: "بدنه درخواست نامعتبر است" };
  const data: PlanWriteData = {};
  const has = (k: string) => Object.prototype.hasOwnProperty.call(body, k);

  if (has("name") || !partial) {
    const name = typeof body.name === "string" ? body.name.trim() : "";
    if (name.length < 2 || name.length > 120) return { error: "نام پلن باید بین ۲ تا ۱۲۰ کاراکتر باشد" };
    data.name = name;
  }
  if (has("nameEn")) {
    const v = typeof body.nameEn === "string" ? body.nameEn.trim() : "";
    if (v.length > 120) return { error: "نام انگلیسی بیش از حد طولانی است" };
    data.nameEn = v;
  }
  if (has("description") || !partial) {
    const v = typeof body.description === "string" ? body.description.trim() : "";
    if (v.length < 2 || v.length > 500) return { error: "توضیح کوتاه پلن باید بین ۲ تا ۵۰۰ کاراکتر باشد" };
    data.description = v;
  }
  if (has("slug") || !partial) {
    const v = typeof body.slug === "string" ? body.slug.trim().toLowerCase() : "";
    if (!SLUG_RE.test(v)) return { error: "اسلاگ باید ۲ تا ۴۱ کاراکتر انگلیسی/عدد/خط‌تیره باشد" };
    data.slug = v;
    if (!has("code") || !body.code) data.code = v;
  }
  if (has("code") && body.code !== undefined && body.code !== "") {
    const v = typeof body.code === "string" ? body.code.trim().toLowerCase() : "";
    if (!SLUG_RE.test(v)) return { error: "کد پلن نامعتبر است" };
    data.code = v;
  }

  const priceRaw = has("price") ? body.price : body.priceMonthly;
  if (has("price") || has("priceMonthly") || !partial) {
    const price = toInt(priceRaw);
    if (price === null || price < 0 || price > 10_000_000_000) return { error: "قیمت باید عدد صحیح نامنفی (به تومان) باشد" };
    data.priceMonthly = price;
  }
  if (has("originalPrice")) {
    if (body.originalPrice === null || body.originalPrice === "") data.originalPrice = null;
    else {
      const p = toInt(body.originalPrice);
      if (p === null || p < 0 || p > 10_000_000_000) return { error: "قیمت اصلی نامعتبر است" };
      data.originalPrice = p;
    }
  }
  if (has("billingPeriod") || !partial) {
    const bp = normalizeBillingPeriod(body.billingPeriod);
    if (body.billingPeriod !== undefined && !["monthly", "quarterly", "yearly", "custom"].includes(body.billingPeriod)) {
      return { error: "دوره صورتحساب نامعتبر است" };
    }
    data.billingPeriod = bp;
    if (bp === "custom") {
      const days = toInt(body.customPeriodDays);
      if (days === null || days < 1 || days > 3650) return { error: "برای دوره سفارشی، تعداد روز (۱ تا ۳۶۵۰) الزامی است" };
      data.customPeriodDays = days;
    } else {
      data.customPeriodDays = null;
    }
  }

  for (const [key, field] of [
    ["trialEnabled", "trialEnabled"], ["isActive", "isActive"], ["isPublic", "isPublic"],
    ["selfServe", "selfServe"], ["popular", "popular"], ["isHighlighted", "popular"],
  ] as const) {
    if (has(key)) (data as any)[field] = !!body[key];
  }
  if (has("sortOrder")) {
    const v = toInt(body.sortOrder);
    if (v === null || v < -100000 || v > 100000) return { error: "ترتیب نمایش نامعتبر است" };
    data.sortOrder = v;
  }
  if (has("ctaText")) {
    const v = typeof body.ctaText === "string" ? body.ctaText.trim() : "";
    if (v.length > 60) return { error: "متن دکمه حداکثر ۶۰ کاراکتر است" };
    data.ctaText = v || "خرید پلن";
  }

  // Limits: accept flat fields or nested `limits` object.
  const limitsSource: any = body.limits && typeof body.limits === "object" && !Array.isArray(body.limits) ? body.limits : {};
  for (const key of PLAN_LIMIT_KEYS) {
    if (has(key) || Object.prototype.hasOwnProperty.call(limitsSource, key)) {
      const raw = Object.prototype.hasOwnProperty.call(limitsSource, key) ? limitsSource[key] : body[key];
      const v = toInt(raw);
      if (v === null || v < -1 || v > 2_000_000_000) return { error: `مقدار ${key} نامعتبر است (عدد صحیح ≥ ۰ یا -۱ برای نامحدود)` };
      (data as any)[key] = v;
    } else if (!partial) {
      // -1 = unlimited (preserves the legacy default when a field is omitted);
      // an explicit 0 means disabled.
      (data as any)[key] = -1;
    }
  }

  if (has("features") || !partial) {
    const list = parseFeaturesList(body.features);
    if (list.length > 30) return { error: "حداکثر ۳۰ ویژگی مجاز است" };
    data.featuresJson = JSON.stringify(list);
  }
  if (has("featureFlags") || (!partial && !has("featureFlagsJson"))) {
    const flags = parseFeatureFlagsRaw(body.featureFlags || {});
    // preserve explicit false values while filling missing keys with defaults
    for (const k of Object.keys(DEFAULT_FEATURE_FLAGS)) {
      if (body.featureFlags && typeof body.featureFlags[k] === "boolean") flags[k] = body.featureFlags[k];
    }
    data.featureFlagsJson = JSON.stringify(flags);
  }
  if (has("featureFlagsJson") && typeof body.featureFlagsJson === "string") {
    data.featureFlagsJson = JSON.stringify(parseFeatureFlagsRaw(body.featureFlagsJson));
  }

  return { data };
}

export function serializePlan(plan: any) {
  let features: string[] = [];
  try {
    const parsed = JSON.parse(plan.featuresJson || "[]");
    if (Array.isArray(parsed)) features = parsed.filter((x: unknown) => typeof x === "string");
  } catch {}
  const featureFlags = parseFeatureFlagsRaw(plan.featureFlagsJson);
  return {
    id: plan.id,
    code: plan.code,
    slug: plan.slug || plan.code,
    name: plan.name,
    nameEn: plan.nameEn || "",
    description: plan.description,
    price: plan.priceMonthly,
    priceMonthly: plan.priceMonthly,
    originalPrice: plan.originalPrice ?? null,
    billingPeriod: plan.billingPeriod || "monthly",
    customPeriodDays: plan.customPeriodDays ?? null,
    trialEnabled: !!plan.trialEnabled,
    isActive: !!plan.isActive,
    isPublic: !!plan.isPublic,
    selfServe: !!plan.selfServe,
    isHighlighted: !!plan.popular,
    popular: !!plan.popular,
    sortOrder: plan.sortOrder ?? 0,
    ctaText: plan.ctaText || "خرید پلن",
    archivedAt: plan.archivedAt || null,
    archived: !!plan.archivedAt,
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
    features,
    featureFlags,
    createdAt: plan.createdAt,
    updatedAt: plan.updatedAt,
    _count: plan._count,
  };
}
