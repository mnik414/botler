// Central platform configuration helpers backed by PlatformConfig.
import { db } from "@/lib/db";
import { DEFAULT_CURRENCY, DEFAULT_INVOICE_EXPIRY_HOURS, DEFAULT_RECEIPT_MAX_SIZE_MB, DEFAULT_TAX_RATE_PERCENT, normalizeCurrency, type CurrencyCode } from "@/lib/plans";

export interface AssistantPlatformSettings {
  actionsEnabled: boolean;
  allowHtmlEdits: boolean;
  /** Global hard cap: DOM snapshots may only contain the visible viewport. */
  visibleOnly: boolean;
  maxActionsPerTurn: number;
  maxStepsPerAction: number;
  timeoutMs: number;
  maxSnapshotChars: number;
  maxTextChars: number;
  sttProviderId: string;
  sttModel: string;
}

export interface PlatformSettings {
  platformName: string;
  supportEmail: string;
  defaultAiProviderId: string;
  embeddingProviderId: string;
  trialPlan: string;
  trialDays: number;
  verifiedTrialDays: number;
  paymentInstructions: string;
  currency: CurrencyCode;
  invoiceExpiryHours: number;
  receiptMaxSizeMb: number;
  taxRate: number; // VAT percent applied to new invoices (0..100)
  featureFlags: Record<string, boolean>;
  assistant: AssistantPlatformSettings;
  basePromptAddendum: string;
  chatTimeoutMs: number;
  retrievalThreshold: number;
  widgetSessionTtlSec: number;
  limits: {
    maxUploadBytes: number;
    maxMessageLen: number;
    chatPerIpPerMin: number;
    chatPerTenantPerMin: number;
    dailyTenantMessages: number;
    dailySessionMessages: number;
    dailyMessagesPerIp: number;
    newConversationsPerIpPerHour: number;
  };
}

export const DEFAULT_SETTINGS: PlatformSettings = {
  platformName: "باتلر",
  supportEmail: "support@botler.help",
  defaultAiProviderId: "",
  embeddingProviderId: "",
  trialPlan: "",
  trialDays: 14,
  verifiedTrialDays: 30,
  paymentInstructions: "مبلغ فاکتور را دقیقاً به شماره کارت اعلام‌شده واریز کنید، سپس تصویر رسید را در همین صفحه بارگذاری نمایید. پرداخت شما پس از بررسی مدیر پلتفرم تأیید می‌شود.",
  currency: DEFAULT_CURRENCY,
  invoiceExpiryHours: DEFAULT_INVOICE_EXPIRY_HOURS,
  receiptMaxSizeMb: DEFAULT_RECEIPT_MAX_SIZE_MB,
  taxRate: DEFAULT_TAX_RATE_PERCENT,
  featureFlags: {
    ocr: false,
    crawler: true,
    turnstile: false,
    analytics: false,
  },
  assistant: {
    actionsEnabled: false,
    allowHtmlEdits: false,
    visibleOnly: true,
    maxActionsPerTurn: 4,
    maxStepsPerAction: 12,
    timeoutMs: 6000,
    maxSnapshotChars: 8000,
    maxTextChars: 3000,
    sttProviderId: "",
    sttModel: "",
  },
  basePromptAddendum: "",
  chatTimeoutMs: 20000,
  retrievalThreshold: 0.18,
  widgetSessionTtlSec: 1800,
  limits: {
    maxUploadBytes: 10 * 1024 * 1024,
    maxMessageLen: 2000,
    chatPerIpPerMin: 30,
    chatPerTenantPerMin: 240,
    dailyTenantMessages: 5000,
    dailySessionMessages: 120,
    dailyMessagesPerIp: 300,
    newConversationsPerIpPerHour: 20,
  },
};

export async function getSetting<T = any>(key: string, fallback: T): Promise<T> {
  try {
    const row = await db.platformConfig.findUnique({ where: { key } });
    if (!row) return fallback;
    const parsed = JSON.parse(row.valueJson);
    return (parsed?.value !== undefined ? parsed.value : parsed) as T;
  } catch {
    return fallback;
  }
}

export async function setSetting(key: string, value: unknown): Promise<void> {
  const valueJson = JSON.stringify({ value });
  await db.platformConfig.upsert({
    where: { key },
    create: { key, valueJson },
    update: { valueJson },
  });
}

function unwrap(rowValue: string): any {
  try {
    const raw = JSON.parse(rowValue);
    if (raw && typeof raw === "object" && !Array.isArray(raw) && "value" in raw) return raw.value;
    return raw;
  } catch {
    return null;
  }
}

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n)));
}

export function normalizeAssistantPlatformSettings(input: unknown): AssistantPlatformSettings {
  const o = input && typeof input === "object" && !Array.isArray(input) ? (input as Record<string, unknown>) : {};
  return {
    actionsEnabled: o.actionsEnabled === true,
    allowHtmlEdits: o.allowHtmlEdits === true,
    visibleOnly: o.visibleOnly !== false,
    maxActionsPerTurn: clampInt(o.maxActionsPerTurn, 1, 10, DEFAULT_SETTINGS.assistant.maxActionsPerTurn),
    maxStepsPerAction: clampInt(o.maxStepsPerAction, 1, 30, DEFAULT_SETTINGS.assistant.maxStepsPerAction),
    timeoutMs: clampInt(o.timeoutMs, 1000, 30000, DEFAULT_SETTINGS.assistant.timeoutMs),
    maxSnapshotChars: clampInt(o.maxSnapshotChars, 4000, 30000, DEFAULT_SETTINGS.assistant.maxSnapshotChars),
    maxTextChars: clampInt(o.maxTextChars, 1000, 12000, DEFAULT_SETTINGS.assistant.maxTextChars),
    sttProviderId: typeof o.sttProviderId === "string" ? o.sttProviderId.trim().slice(0, 80) : "",
    sttModel: typeof o.sttModel === "string" ? o.sttModel.trim().slice(0, 120) : "",
  };
}

export async function getPlatformSettings(): Promise<PlatformSettings> {
  const rows = await db.platformConfig.findMany();
  const map = new Map(rows.map((r) => [r.key, unwrap(r.valueJson)]));
  const merged: PlatformSettings = {
    ...DEFAULT_SETTINGS,
    limits: { ...DEFAULT_SETTINGS.limits, ...(typeof map.get("limits") === "object" && map.get("limits") ? map.get("limits") : {}) },
    featureFlags: { ...DEFAULT_SETTINGS.featureFlags, ...(typeof map.get("feature_flags") === "object" && map.get("feature_flags") ? map.get("feature_flags") : {}) },
    assistant: normalizeAssistantPlatformSettings(map.get("assistant")),
  };
  if (typeof map.get("platform_name") === "string") merged.platformName = map.get("platform_name");
  if (typeof map.get("support_email") === "string") merged.supportEmail = map.get("support_email");
  if (typeof map.get("default_ai_provider_id") === "string") merged.defaultAiProviderId = map.get("default_ai_provider_id");
  if (typeof map.get("embedding_provider_id") === "string") merged.embeddingProviderId = map.get("embedding_provider_id");
  if (typeof map.get("trial_plan") === "string") merged.trialPlan = map.get("trial_plan");
  if (typeof map.get("trial_days") === "number") merged.trialDays = Math.min(365, Math.max(1, Math.round(map.get("trial_days"))));
  if (typeof map.get("verified_trial_days") === "number") merged.verifiedTrialDays = Math.min(365, Math.max(1, Math.round(map.get("verified_trial_days"))));
  if (typeof map.get("payment_instructions") === "string") merged.paymentInstructions = map.get("payment_instructions");
  if (typeof map.get("currency") === "string") merged.currency = normalizeCurrency(map.get("currency"));
  if (typeof map.get("invoice_expiry_hours") === "number") merged.invoiceExpiryHours = Math.min(168, Math.max(1, Math.round(map.get("invoice_expiry_hours"))));
  if (typeof map.get("receipt_max_size_mb") === "number") merged.receiptMaxSizeMb = Math.min(20, Math.max(1, Math.round(map.get("receipt_max_size_mb"))));
  if (typeof map.get("tax_rate") === "number" && Number.isFinite(map.get("tax_rate"))) {
    merged.taxRate = Math.min(100, Math.max(0, Math.round(map.get("tax_rate") * 100) / 100));
  }
  if (typeof map.get("base_prompt_addendum") === "string") merged.basePromptAddendum = map.get("base_prompt_addendum");
  if (typeof map.get("chat_timeout_ms") === "number") merged.chatTimeoutMs = Math.min(60000, Math.max(3000, map.get("chat_timeout_ms")));
  if (typeof map.get("retrieval_threshold") === "number") merged.retrievalThreshold = map.get("retrieval_threshold");
  if (typeof map.get("widget_session_ttl_sec") === "number") merged.widgetSessionTtlSec = map.get("widget_session_ttl_sec");
  return merged;
}

// Keys persisted when admin saves global settings.
export async function savePlatformSettings(input: Partial<PlatformSettings>): Promise<void> {
  const ops: Promise<any>[] = [];
  if (typeof input.platformName === "string") ops.push(setSetting("platform_name", input.platformName));
  if (typeof input.supportEmail === "string") ops.push(setSetting("support_email", input.supportEmail));
  if (typeof input.defaultAiProviderId === "string") ops.push(setSetting("default_ai_provider_id", input.defaultAiProviderId));
  if (typeof input.embeddingProviderId === "string") ops.push(setSetting("embedding_provider_id", input.embeddingProviderId));
  if (typeof input.trialPlan === "string") ops.push(setSetting("trial_plan", input.trialPlan));
  if (typeof input.trialDays === "number") ops.push(setSetting("trial_days", Math.round(input.trialDays)));
  if (typeof input.verifiedTrialDays === "number") ops.push(setSetting("verified_trial_days", Math.round(input.verifiedTrialDays)));
  if (typeof input.paymentInstructions === "string") ops.push(setSetting("payment_instructions", input.paymentInstructions));
  if (typeof input.currency === "string") ops.push(setSetting("currency", normalizeCurrency(input.currency)));
  if (typeof input.invoiceExpiryHours === "number") ops.push(setSetting("invoice_expiry_hours", Math.round(input.invoiceExpiryHours)));
  if (typeof input.receiptMaxSizeMb === "number") ops.push(setSetting("receipt_max_size_mb", Math.round(input.receiptMaxSizeMb)));
  if (typeof input.taxRate === "number" && Number.isFinite(input.taxRate)) ops.push(setSetting("tax_rate", Math.min(100, Math.max(0, Math.round(input.taxRate * 100) / 100))));
  if (typeof input.basePromptAddendum === "string") ops.push(setSetting("base_prompt_addendum", input.basePromptAddendum));
  if (typeof input.chatTimeoutMs === "number") ops.push(setSetting("chat_timeout_ms", input.chatTimeoutMs));
  if (typeof input.retrievalThreshold === "number") ops.push(setSetting("retrieval_threshold", input.retrievalThreshold));
  if (typeof input.widgetSessionTtlSec === "number") ops.push(setSetting("widget_session_ttl_sec", input.widgetSessionTtlSec));
  if (input.featureFlags && typeof input.featureFlags === "object") ops.push(setSetting("feature_flags", input.featureFlags));
  if (input.assistant && typeof input.assistant === "object") {
    ops.push(getPlatformSettings().then((cur) => setSetting("assistant", normalizeAssistantPlatformSettings({ ...cur.assistant, ...input.assistant }))));
  }
  if (input.limits && typeof input.limits === "object") {
    const current = await getPlatformSettings();
    ops.push(setSetting("limits", { ...current.limits, ...input.limits }));
  }
  await Promise.all(ops);
}
