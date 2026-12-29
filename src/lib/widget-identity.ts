import { createHmac, timingSafeEqual } from "node:crypto";
import { db } from "@/lib/db";
import { decryptSecret, encryptSecret } from "@/lib/crypto";

export const DEFAULT_IDENTITY_ENDPOINT = "/api/botler/identity";
export const IDENTITY_EXTRA_MAX_CHARS = 1000;
export const IDENTITY_EXTRA_MAX_BYTES = 2000;
const PATH_RE = /^\/api\/botler(?:\/[A-Za-z0-9_-]{1,80})+$/;
const SECRET_RE = /^[A-Za-z0-9._-]{16,200}$/;

export interface TenantIdentityConfigView {
  enabled: boolean;
  endpointPath: string;
  hasSecret: boolean;
}

export interface VerifiedCustomerIdentity {
  phone: string;
  name: string;
  customerId: string;
  activePlan?: {
    programName: string;
    totalDays: number;
    startDate: string;
    endDate: string;
    daysRemaining: number;
  };
  /** Site-generated per-customer context. Internal only — never return to the browser API. */
  extra?: string;
}

export type PublicCustomerIdentity = Omit<VerifiedCustomerIdentity, "extra">;

export function sanitizeIdentityExtra(input: unknown): string {
  if (typeof input !== "string") return "";
  let text = input
    .replace(/\r\n?/g, "\n")
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "")
    .replace(/[<>]/g, "")
    .split("\n")
    .map((line) => line.replace(/[ \t]+/g, " ").trim())
    .filter(Boolean)
    .join("\n")
    .trim();
  if (!text) return "";
  let chars = Array.from(text);
  if (chars.length > IDENTITY_EXTRA_MAX_CHARS) {
    chars = chars.slice(0, IDENTITY_EXTRA_MAX_CHARS);
  }
  if (Buffer.byteLength(chars.join(""), "utf8") > IDENTITY_EXTRA_MAX_BYTES) {
    let lo = 0;
    let hi = chars.length;
    while (lo < hi) {
      const mid = Math.ceil((lo + hi) / 2);
      if (Buffer.byteLength(chars.slice(0, mid).join(""), "utf8") <= IDENTITY_EXTRA_MAX_BYTES) lo = mid;
      else hi = mid - 1;
    }
    chars = chars.slice(0, lo);
  }
  return chars.join("").trim();
}

export function toPublicCustomerIdentity(identity: VerifiedCustomerIdentity | null): PublicCustomerIdentity | null {
  if (!identity) return null;
  const { extra: _extra, ...rest } = identity;
  return rest;
}

interface IdentityClaims {
  v?: number;
  iss?: string;
  aud?: string;
  iat?: number;
  exp?: number;
  jti?: string;
  tenantId?: string;
  phone?: string;
  name?: string;
  customerId?: string;
  activePlan?: VerifiedCustomerIdentity["activePlan"];
  extra?: string;
}

function safeEqual(a: string, b: string): boolean {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  return ba.length === bb.length && timingSafeEqual(ba, bb);
}

export function validateIdentityEndpointPath(input: unknown): string {
  const value = typeof input === "string" ? input.trim() : "";
  if (!value) return DEFAULT_IDENTITY_ENDPOINT;
  if (!PATH_RE.test(value)) {
    throw new Error("مسیر endpoint باید با /api/botler/ شروع شود و فقط شامل حروف انگلیسی، عدد، - و _ باشد");
  }
  return value;
}

export function validateIdentitySecret(input: unknown): string {
  const value = typeof input === "string" ? input.trim() : "";
  if (!SECRET_RE.test(value)) {
    throw new Error("توکن امضا باید حداقل ۱۶ کاراکتر و فقط شامل حروف انگلیسی، عدد، . _ - باشد");
  }
  return value;
}

export async function getTenantIdentityConfig(
  tenantId: string,
): Promise<TenantIdentityConfigView> {
  const row = await db.tenantIdentityConfig
    .findUnique({ where: { tenantId } })
    .catch(() => null);
  return {
    enabled: row?.enabled === true,
    endpointPath: row?.endpointPath || DEFAULT_IDENTITY_ENDPOINT,
    hasSecret: !!row?.secretEncrypted,
  };
}

export async function saveTenantIdentityConfig(
  tenantId: string,
  input: {
    enabled?: boolean;
    endpointPath?: unknown;
    secret?: unknown;
    clearSecret?: boolean;
  },
): Promise<TenantIdentityConfigView> {
  const existing = await db.tenantIdentityConfig
    .findUnique({ where: { tenantId } })
    .catch(() => null);
  const enabled = typeof input.enabled === "boolean" ? input.enabled : existing?.enabled === true;
  const endpointPath =
    input.endpointPath !== undefined
      ? validateIdentityEndpointPath(input.endpointPath)
      : existing?.endpointPath || DEFAULT_IDENTITY_ENDPOINT;
  let secretEncrypted = existing?.secretEncrypted || "";
  if (input.clearSecret === true) {
    secretEncrypted = "";
  } else if (typeof input.secret === "string" && input.secret.trim()) {
    secretEncrypted = encryptSecret(validateIdentitySecret(input.secret));
  }
  if (enabled && !secretEncrypted) {
    throw new Error("برای فعال‌سازی احراز هویت کاربران، توکن امضای مشترک الزامی است");
  }
  await db.tenantIdentityConfig.upsert({
    where: { tenantId },
    create: { tenantId, enabled, endpointPath, secretEncrypted },
    update: { enabled, endpointPath, secretEncrypted },
  });
  return { enabled, endpointPath, hasSecret: !!secretEncrypted };
}

function base64urlDecodeToJson<T>(part: string): T | null {
  try {
    return JSON.parse(
      Buffer.from(part.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8"),
    ) as T;
  } catch {
    return null;
  }
}

function allowedAudience(): string {
  const raw = process.env.NEXT_PUBLIC_SITE_URL || process.env.NEXT_PUBLIC_BASE_URL || "https://botler.help";
  try {
    return new URL(raw.includes("://") ? raw : `https://${raw}`).hostname.toLowerCase();
  } catch {
    return "botler.help";
  }
}

export async function verifyIdentityToken(
  tenantId: string,
  token: string,
  opts: { consumeNonce?: boolean } = {},
): Promise<VerifiedCustomerIdentity | null> {
  if (!token || typeof token !== "string" || token.length > 6000) return null;
  const config = await db.tenantIdentityConfig
    .findUnique({ where: { tenantId } })
    .catch(() => null);
  if (!config || !config.enabled || !config.secretEncrypted) return null;
  let secret = "";
  try {
    secret = decryptSecret(config.secretEncrypted);
  } catch {
    return null;
  }
  if (!secret) return null;

  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [headerPart, payloadPart, sig] = parts;
  const expected = createHmac("sha256", secret)
    .update(`${headerPart}.${payloadPart}`)
    .digest("base64url");
  if (!safeEqual(sig, expected)) return null;

  const header = base64urlDecodeToJson<{ alg?: string; typ?: string }>(headerPart);
  if (!header || header.alg !== "HS256") return null;
  const claims = base64urlDecodeToJson<IdentityClaims>(payloadPart);
  if (!claims || typeof claims !== "object") return null;

  const now = Math.floor(Date.now() / 1000);
  if (claims.v !== 1) return null;
  if (!claims.exp || claims.exp <= now) return null;
  if (claims.iat && claims.iat > now + 60) return null;
  if (claims.tenantId && claims.tenantId !== tenantId) return null;
  const audience = typeof claims.aud === "string" ? claims.aud.toLowerCase() : "";
  const host = allowedAudience();
  if (audience !== host && audience !== "botler.help" && audience !== `https://${host}`) return null;
  const phone = typeof claims.phone === "string" ? claims.phone.trim().slice(0, 32) : "";
  if (!phone) return null;
  const name = typeof claims.name === "string" ? claims.name.trim().slice(0, 120) : "";
  const customerId = typeof claims.customerId === "string" ? claims.customerId.trim().slice(0, 120) : "";
  const jti = typeof claims.jti === "string" ? claims.jti.trim().slice(0, 120) : "";
  if (!jti) return null;

  // Single-use nonce protection for the short-lived assertion. Read-only
  // callers (e.g. chatter personalization) can verify without consuming the
  // nonce so the same assertion still works for the chat session.
  if (opts.consumeNonce !== false) {
    try {
      await db.widgetIdentityNonce.deleteMany({
        where: { createdAt: { lt: new Date(Date.now() - 60 * 60_000) } },
      });
      await db.widgetIdentityNonce.create({ data: { jti, tenantId } });
    } catch {
      return null;
    }
  }

  let activePlan: VerifiedCustomerIdentity["activePlan"];
  if (claims.activePlan && typeof claims.activePlan === "object") {
    const p = claims.activePlan;
    if (
      typeof p.programName === "string" &&
      typeof p.totalDays === "number" &&
      typeof p.startDate === "string" &&
      typeof p.endDate === "string" &&
      typeof p.daysRemaining === "number"
    ) {
      activePlan = {
        programName: p.programName.slice(0, 120),
        totalDays: Math.max(1, Math.round(p.totalDays)),
        startDate: p.startDate.slice(0, 40),
        endDate: p.endDate.slice(0, 40),
        daysRemaining: Math.max(0, Math.round(p.daysRemaining)),
      };
    }
  }

  const extra = sanitizeIdentityExtra(claims.extra);
  return { phone, name, customerId, ...(activePlan ? { activePlan } : {}), ...(extra ? { extra } : {}) };
}

export async function linkVisitorIdentity(
  tenantId: string,
  visitorId: string,
  identity: VerifiedCustomerIdentity,
) {
  if (!tenantId || !visitorId) return;
  const extraText = sanitizeIdentityExtra(identity.extra);
  await db.widgetVisitorIdentity.upsert({
    where: { tenantId_visitorId: { tenantId, visitorId } },
    create: {
      tenantId,
      visitorId,
      phone: identity.phone,
      name: identity.name,
      customerId: identity.customerId,
      activePlanJson: identity.activePlan ? JSON.stringify(identity.activePlan) : "",
      extraText,
      verifiedAt: new Date(),
    },
    update: {
      phone: identity.phone,
      name: identity.name,
      customerId: identity.customerId,
      activePlanJson: identity.activePlan ? JSON.stringify(identity.activePlan) : "",
      extraText,
      verifiedAt: new Date(),
    },
  });
}

export async function getVisitorIdentity(
  tenantId: string,
  visitorId: string | null | undefined,
): Promise<VerifiedCustomerIdentity | null> {
  if (!tenantId || !visitorId) return null;
  const row = await db.widgetVisitorIdentity
    .findUnique({ where: { tenantId_visitorId: { tenantId, visitorId } } })
    .catch(() => null);
  if (!row) return null;
  let activePlan: VerifiedCustomerIdentity["activePlan"];
  if (row.activePlanJson) {
    try {
      activePlan = JSON.parse(row.activePlanJson);
    } catch {}
  }
  const extra = sanitizeIdentityExtra(row.extraText);
  return {
    phone: row.phone,
    name: row.name,
    customerId: row.customerId,
    ...(activePlan ? { activePlan } : {}),
    ...(extra ? { extra } : {}),
  };
}

export async function clearVisitorIdentity(tenantId: string, visitorId: string) {
  if (!tenantId || !visitorId) return;
  await db.widgetVisitorIdentity
    .deleteMany({ where: { tenantId, visitorId } })
    .catch(() => null);
}
