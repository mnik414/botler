// Kavenegar SMS login verification: encrypted config, OTP challenges, and API client.
import crypto from "node:crypto";
import { db } from "@/lib/db";
import { getSetting, setSetting, getPlatformSettings } from "@/lib/config";
import { encryptSecret, decryptSecret } from "@/lib/crypto";
import { normalizePhone } from "@/lib/ai-engine";
import { logger } from "@/lib/logger";

export type SmsLoginMode = "password_sms" | "sms_only" | "password_or_sms";
export type SmsSendMethod = "line" | "template";

export interface StoredSmsAuthConfig {
  enabled: boolean;
  apiTokenEncrypted: string;
  senderLine: string;
  loginTemplate: string;
  sendMethod: SmsSendMethod;
  loginMode: SmsLoginMode;
}

export interface SmsAuthSettingsView {
  enabled: boolean;
  hasApiToken: boolean;
  senderLine: string;
  loginTemplate: string;
  sendMethod: SmsSendMethod;
  loginMode: SmsLoginMode;
  ready: boolean;
  effectiveMode: SmsLoginMode | null;
}

export interface ActiveSmsAuth {
  loginMode: SmsLoginMode;
  sendMethod: SmsSendMethod;
  senderLine: string;
  loginTemplate: string;
}

const SETTING_KEY = "sms_auth";
export const SMS_OTP_TTL_MS = 5 * 60_000;
export const SMS_OTP_MAX_ATTEMPTS = 5;

const DEFAULT_CONFIG: StoredSmsAuthConfig = {
  enabled: false,
  apiTokenEncrypted: "",
  senderLine: "",
  loginTemplate: "",
  sendMethod: "line",
  loginMode: "password_sms",
};

const LOGIN_MODES: SmsLoginMode[] = ["password_sms", "sms_only", "password_or_sms"];
const SEND_METHODS: SmsSendMethod[] = ["line", "template"];

function cleanSenderLine(input: unknown): string {
  const v = typeof input === "string" ? input.trim() : "";
  if (!v) return "";
  if (!/^[A-Za-z0-9+\-_ ]{2,50}$/.test(v)) throw new Error("خط اختصاصی کاوه‌نگار نامعتبر است");
  return v;
}

function cleanTemplate(input: unknown): string {
  const v = typeof input === "string" ? input.trim() : "";
  if (!v) return "";
  if (!/^[A-Za-z0-9_\-\u0600-\u06FF]{2,100}$/.test(v)) throw new Error("نام قالب کاوه‌نگار نامعتبر است");
  return v;
}

function cleanApiToken(input: unknown): string {
  if (typeof input !== "string") return "";
  const v = input.trim();
  if (!v) return "";
  if (!/^[A-Za-z0-9._-]{8,300}$/.test(v)) throw new Error("توکن API کاوه‌نگار نامعتبر است");
  return v;
}

function normalizeStored(raw: unknown): StoredSmsAuthConfig {
  const o = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const sendMethod = SEND_METHODS.includes(o.sendMethod as SmsSendMethod) ? (o.sendMethod as SmsSendMethod) : "line";
  const loginMode = LOGIN_MODES.includes(o.loginMode as SmsLoginMode) ? (o.loginMode as SmsLoginMode) : "password_sms";
  let senderLine = "";
  let loginTemplate = "";
  try { senderLine = cleanSenderLine(o.senderLine); } catch {}
  try { loginTemplate = cleanTemplate(o.loginTemplate); } catch {}
  return {
    enabled: o.enabled === true,
    apiTokenEncrypted: typeof o.apiTokenEncrypted === "string" ? o.apiTokenEncrypted : "",
    senderLine,
    loginTemplate,
    sendMethod,
    loginMode,
  };
}

export async function getSmsAuthStored(): Promise<StoredSmsAuthConfig> {
  const raw = await getSetting<StoredSmsAuthConfig>(SETTING_KEY, DEFAULT_CONFIG);
  return normalizeStored(raw);
}

export function isSmsAuthReady(config: StoredSmsAuthConfig): boolean {
  if (!config.enabled || !config.apiTokenEncrypted) return false;
  if (config.sendMethod === "template") return !!config.loginTemplate;
  return !!config.senderLine;
}

export function toSmsAuthView(config: StoredSmsAuthConfig): SmsAuthSettingsView {
  const ready = isSmsAuthReady(config);
  return {
    enabled: config.enabled,
    hasApiToken: !!config.apiTokenEncrypted,
    senderLine: config.senderLine,
    loginTemplate: config.loginTemplate,
    sendMethod: config.sendMethod,
    loginMode: config.loginMode,
    ready,
    effectiveMode: ready ? config.loginMode : null,
  };
}

export async function getSmsAuthSettingsView(): Promise<SmsAuthSettingsView> {
  return toSmsAuthView(await getSmsAuthStored());
}

/** Active auth configuration, or null when SMS login is disabled/incomplete. */
export async function getActiveSmsAuth(): Promise<ActiveSmsAuth | null> {
  const config = await getSmsAuthStored();
  if (!isSmsAuthReady(config)) return null;
  return {
    loginMode: config.loginMode,
    sendMethod: config.sendMethod,
    senderLine: config.senderLine,
    loginTemplate: config.loginTemplate,
  };
}

export async function saveSmsAuthSettings(input: Record<string, unknown>): Promise<SmsAuthSettingsView> {
  const current = await getSmsAuthStored();
  const next: StoredSmsAuthConfig = { ...current };
  if (typeof input.enabled === "boolean") next.enabled = input.enabled;
  if (typeof input.sendMethod === "string") {
    if (!SEND_METHODS.includes(input.sendMethod as SmsSendMethod)) throw new Error("روش ارسال پیامک نامعتبر است");
    next.sendMethod = input.sendMethod as SmsSendMethod;
  }
  if (input.senderLine !== undefined) next.senderLine = cleanSenderLine(input.senderLine);
  if (input.loginTemplate !== undefined) next.loginTemplate = cleanTemplate(input.loginTemplate);
  if (typeof input.loginMode === "string") {
    if (!LOGIN_MODES.includes(input.loginMode as SmsLoginMode)) throw new Error("حالت ورود با پیامک نامعتبر است");
    next.loginMode = input.loginMode as SmsLoginMode;
  }
  if (input.clearApiToken === true) {
    next.apiTokenEncrypted = "";
  } else if (typeof input.apiToken === "string" && input.apiToken.trim()) {
    next.apiTokenEncrypted = encryptSecret(cleanApiToken(input.apiToken));
  }
  if (next.enabled) {
    if (!next.apiTokenEncrypted) throw new Error("برای فعال‌سازی ورود با پیامک، توکن API کاوه‌نگار الزامی است");
    if (next.sendMethod === "line" && !next.senderLine) throw new Error("برای ارسال با خط اختصاصی، شماره خط کاوه‌نگار الزامی است");
    if (next.sendMethod === "template" && !next.loginTemplate) throw new Error("برای ارسال با قالب، نام قالب ورود کاوه‌نگار الزامی است");
  }
  await setSetting(SETTING_KEY, next);
  return toSmsAuthView(next);
}

export function normalizeSmsPhone(input: unknown): string {
  return normalizePhone(String(input ?? "").trim());
}

export function maskSmsPhone(phone: string): string {
  const p = normalizeSmsPhone(phone);
  if (!p) return "";
  return `${p.slice(0, 6)}****${p.slice(-3)}`;
}

export async function findUserByPhone(phoneInput: string) {
  const phone = normalizeSmsPhone(phoneInput);
  if (!phone) return null;
  return db.user.findFirst({ where: { phone, deletedAt: null }, include: { tenant: true } });
}

export async function isPhoneAssignedToOtherUser(phoneInput: string, excludeUserId?: string): Promise<boolean> {
  const phone = normalizeSmsPhone(phoneInput);
  if (!phone) return false;
  const other = await db.user.findFirst({
    where: { phone, deletedAt: null, ...(excludeUserId ? { id: { not: excludeUserId } } : {}) },
    select: { id: true },
  });
  return !!other;
}

function otpPepper(): Buffer {
  const raw = process.env.SECRETS_ENCRYPTION_KEY || process.env.JWT_SECRET || "";
  if (!raw && process.env.NODE_ENV === "production") {
    throw new Error("SMS OTP signing secret is not configured");
  }
  return crypto.createHash("sha256").update(`${raw || "insecure-dev-sms-otp"}:sms-otp`).digest();
}

function hashOtp(phone: string, code: string): string {
  return crypto.createHmac("sha256", otpPepper()).update(`${phone}:${code}`).digest("hex");
}

function safeEqualHex(a: string, b: string): boolean {
  const ba = Buffer.from(a, "utf8");
  const bb = Buffer.from(b, "utf8");
  return ba.length === bb.length && crypto.timingSafeEqual(ba, bb);
}

export function generateSmsCode(): string {
  return String(crypto.randomInt(0, 1_000_000)).padStart(6, "0");
}

async function kavenegarPost(
  apiToken: string,
  path: string,
  params: Record<string, string>,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const url = `https://api.kavenegar.com/v1/${encodeURIComponent(apiToken)}/${path}`;
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams(params).toString(),
      signal: AbortSignal.timeout(10_000),
    });
    let json: any = null;
    try { json = await res.json(); } catch {}
    const status = Number(json?.return?.status ?? res.status);
    if (!res.ok || status !== 200) {
      const msg = typeof json?.return?.message === "string" && json.return.message.trim()
        ? json.return.message.trim().slice(0, 200)
        : `HTTP ${res.status}`;
      logger.warn("kavenegar send failed", { path, status, message: msg });
      return { ok: false, error: msg };
    }
    return { ok: true };
  } catch (e: any) {
    logger.warn("kavenegar request error", { path, error: String(e?.message || e).slice(0, 200) });
    return { ok: false, error: "ارتباط با سامانه پیامکی ناموفق بود" };
  }
}

export async function sendSmsOtp(
  phoneInput: string,
  code: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const stored = await getSmsAuthStored();
  if (!stored.enabled) return { ok: false, error: "ورود با پیامک غیرفعال است" };
  const apiToken = decryptSecret(stored.apiTokenEncrypted);
  if (!apiToken) return { ok: false, error: "توکن API کاوه‌نگار نامعتبر است" };
  const receptor = normalizeSmsPhone(phoneInput);
  if (!receptor) return { ok: false, error: "شماره موبایل نامعتبر است" };
  if (stored.sendMethod === "template") {
    if (!stored.loginTemplate) return { ok: false, error: "قالب ورود کاوه‌نگار تنظیم نشده است" };
    return kavenegarPost(apiToken, "verify/lookup.json", {
      receptor,
      token: code,
      template: stored.loginTemplate,
    });
  }
  if (!stored.senderLine) return { ok: false, error: "خط اختصاصی کاوه‌نگار تنظیم نشده است" };
  const settings = await getPlatformSettings();
  const message = `کد ورود شما به ${settings.platformName || "باتلر"}: ${code}\nاین کد ۵ دقیقه اعتبار دارد و محرمانه است.`;
  return kavenegarPost(apiToken, "sms/send.json", {
    receptor,
    sender: stored.senderLine,
    message,
  });
}

export async function createSmsChallenge(opts: {
  userId?: string | null;
  phone: string;
  purpose: "login_2fa" | "sms_login" | "setup_phone" | "change_phone";
  ip?: string;
}): Promise<{ challengeId: string; code: string; phone: string }> {
  const phone = normalizeSmsPhone(opts.phone);
  if (!phone) throw new Error("شماره موبایل نامعتبر است");
  const code = generateSmsCode();
  const now = new Date();
  await db.smsOtpChallenge.deleteMany({ where: { expiresAt: { lt: new Date(now.getTime() - 3600_000) } } }).catch(() => {});
  await db.smsOtpChallenge.updateMany({
    where: {
      ...(opts.userId ? { userId: opts.userId } : { phone }),
      purpose: opts.purpose,
      consumedAt: null,
    },
    data: { consumedAt: now },
  }).catch(() => {});
  const row = await db.smsOtpChallenge.create({
    data: {
      userId: opts.userId || null,
      phone,
      purpose: opts.purpose,
      codeHash: hashOtp(phone, code),
      expiresAt: new Date(now.getTime() + SMS_OTP_TTL_MS),
      ip: String(opts.ip || "").slice(0, 100),
    },
  });
  return { challengeId: row.id, code, phone };
}

export async function verifySmsChallenge(
  challengeId: string,
  code: string,
): Promise<{ ok: true; challenge: { id: string; userId: string | null; phone: string; purpose: string } } | { ok: false }> {
  if (typeof challengeId !== "string" || !challengeId || challengeId.length > 100) return { ok: false };
  if (typeof code !== "string" || !/^\d{6}$/.test(code.trim())) return { ok: false };
  const row = await db.smsOtpChallenge.findUnique({ where: { id: challengeId } });
  if (!row || row.consumedAt || row.expiresAt.getTime() <= Date.now() || row.attempts >= SMS_OTP_MAX_ATTEMPTS) {
    return { ok: false };
  }
  const expected = hashOtp(row.phone, code.trim());
  if (!safeEqualHex(expected, row.codeHash)) {
    await db.smsOtpChallenge.update({ where: { id: row.id }, data: { attempts: { increment: 1 } } }).catch(() => {});
    return { ok: false };
  }
  const consumed = await db.smsOtpChallenge.updateMany({
    where: { id: row.id, consumedAt: null, attempts: { lt: SMS_OTP_MAX_ATTEMPTS } },
    data: { consumedAt: new Date(), attempts: { increment: 1 } },
  });
  if (consumed.count !== 1) return { ok: false };
  return {
    ok: true,
    challenge: { id: row.id, userId: row.userId, phone: row.phone, purpose: row.purpose },
  };
}
