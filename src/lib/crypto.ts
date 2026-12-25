import { createCipheriv, createDecipheriv, createHash, randomBytes } from "crypto";

// Application-level encryption for secrets at rest (AI provider keys, channel
// credentials). Uses AES-256-GCM. Legacy plaintext values are still readable
// and get encrypted the next time they are written.
// Prefer SECRETS_ENCRYPTION_KEY; fall back to JWT_SECRET in small deployments.

const PREFIX = "enc:v1:";

function getKey(): Buffer {
  const raw = process.env.SECRETS_ENCRYPTION_KEY || process.env.JWT_SECRET || "";
  if (!raw) {
    if (process.env.NODE_ENV === "production") {
      console.error(
        "[crypto] Neither SECRETS_ENCRYPTION_KEY nor JWT_SECRET is set — secrets stored with a well-known dev key!"
      );
    }
    return createHash("sha256").update("insecure-dev-secrets-key-change-me").digest();
  }
  return createHash("sha256").update(`${raw}:secrets-at-rest`).digest();
}

export function encryptSecret(plain: string): string {
  if (!plain || plain.startsWith(PREFIX)) return plain;
  try {
    const iv = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm", getKey(), iv);
    const encrypted = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
    const tag = cipher.getAuthTag();
    return PREFIX + Buffer.concat([iv, tag, encrypted]).toString("base64");
  } catch (e) {
    console.error("[crypto] encrypt failed", e);
    return plain;
  }
}

export function decryptSecret(stored: string): string {
  if (!stored) return stored;
  if (!stored.startsWith(PREFIX)) return stored; // legacy plaintext
  try {
    const buf = Buffer.from(stored.slice(PREFIX.length), "base64");
    const iv = buf.subarray(0, 12);
    const tag = buf.subarray(12, 28);
    const data = buf.subarray(28);
    const decipher = createDecipheriv("aes-256-gcm", getKey(), iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(data), decipher.final()]).toString("utf8");
  } catch (e) {
    console.error("[crypto] decrypt failed — returning empty");
    return "";
  }
}

// ────────────────────────────────────────────────────────────
// Additional crypto helpers (hashed one-time tokens, signed widget
// sessions, TOTP 2FA). All use Node crypto.
// ────────────────────────────────────────────────────────────
import { createHmac, timingSafeEqual } from "node:crypto";

export function randomToken(bytes = 32): string {
  return randomBytes(bytes).toString("base64url");
}

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

function widgetKey(): Buffer {
  const raw = process.env.WIDGET_SIGNING_KEY || process.env.SECRETS_ENCRYPTION_KEY || process.env.JWT_SECRET || "";
  if (!raw) {
    if (process.env.NODE_ENV === "production") throw new Error("WIDGET_SIGNING_KEY/JWT_SECRET missing");
    return createHash("sha256").update("insecure-dev-widget-key").digest();
  }
  return createHash("sha256").update(`${raw}:widget-session`).digest();
}

export interface WidgetSessionPayload {
  tenantId: string;
  origin: string;
  exp: number;
  mode: "restricted" | "unrestricted";
  pow?: string;
}

export function signWidgetToken(payload: WidgetSessionPayload): string {
  const body = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = createHmac("sha256", widgetKey()).update(body).digest("base64url");
  return `${body}.${sig}`;
}

export function verifyWidgetToken(token: string): WidgetSessionPayload | null {
  if (!token || typeof token !== "string" || token.length > 2000) return null;
  const [body, sig] = token.split(".");
  if (!body || !sig) return null;
  const expected = createHmac("sha256", widgetKey()).update(body).digest("base64url");
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const payload = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as WidgetSessionPayload;
    if (!payload.tenantId || !payload.exp || payload.exp < Math.floor(Date.now() / 1000)) return null;
    return payload;
  } catch {
    return null;
  }
}

// Stable, tenant-scoped visitor identity for the widget conversation history.
// Signed with the same widget HMAC secret but domain-separated from session
// tokens so a short-lived session token can never be replayed as a visitor
// token. Stored in the browser (localStorage) and renewed on each session.
export const WIDGET_VISITOR_TTL_SEC = 400 * 24 * 60 * 60;

export interface WidgetVisitorPayload {
  v: 1;
  tenantId: string;
  visitorId: string;
  exp: number;
}

function visitorTokenSig(body: string): string {
  return createHmac("sha256", widgetKey()).update(`widget-visitor:${body}`).digest("base64url");
}

export function newWidgetVisitorId(): string {
  return randomBytes(18).toString("base64url");
}

export function signWidgetVisitorToken(payload: WidgetVisitorPayload): string {
  const body = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  return `${body}.${visitorTokenSig(body)}`;
}

export function verifyWidgetVisitorToken(token: string): WidgetVisitorPayload | null {
  if (!token || typeof token !== "string" || token.length > 2000) return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  if (!body || !sig) return null;
  const expected = visitorTokenSig(body);
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const payload = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as WidgetVisitorPayload;
    if (!payload || payload.v !== 1) return null;
    if (typeof payload.tenantId !== "string" || !payload.tenantId) return null;
    if (typeof payload.visitorId !== "string" || !/^[A-Za-z0-9_-]{16,64}$/.test(payload.visitorId)) return null;
    if (typeof payload.exp !== "number" || !Number.isFinite(payload.exp) || payload.exp < Math.floor(Date.now() / 1000)) return null;
    return payload;
  } catch {
    return null;
  }
}

// TOTP (RFC 6238) — base32 secret, SHA1, 6 digits, 30s step.
const B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
export function generateTotpSecret(bytes = 20): string {
  const buf = randomBytes(bytes);
  let bits = 0, value = 0, out = "";
  for (const byte of buf) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += B32[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += B32[(value << (5 - bits)) & 31];
  return out;
}

function base32Decode(secret: string): Buffer {
  const clean = secret.replace(/=+$/g, "").replace(/\s+/g, "").toUpperCase();
  let bits = 0, value = 0;
  const bytes: number[] = [];
  for (const ch of clean) {
    const idx = B32.indexOf(ch);
    if (idx < 0) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

export function totpAt(secret: string, counter: number): string {
  const key = base32Decode(secret);
  const buf = Buffer.alloc(8);
  const high = Math.floor(counter / 0x100000000);
  const low = counter >>> 0;
  buf.writeUInt32BE(high, 0);
  buf.writeUInt32BE(low, 4);
  const mac = createHmac("sha1", key).update(buf).digest();
  const offset = mac[mac.length - 1] & 0x0f;
  const code = (((mac[offset] & 0x7f) << 24) | (mac[offset + 1] << 16) | (mac[offset + 2] << 8) | mac[offset + 3]) % 1000000;
  return String(code).padStart(6, "0");
}

export function verifyTotp(secret: string, code: string, window = 1): boolean {
  if (!secret || !/^\d{6}$/.test(String(code || ""))) return false;
  const counter = Math.floor(Date.now() / 30000);
  for (let i = -window; i <= window; i++) {
    const expected = totpAt(secret, counter + i);
    if (expected.length === code.length && timingSafeEqual(Buffer.from(expected), Buffer.from(code))) return true;
  }
  return false;
}

export function otpauthUrl(issuer: string, account: string, secret: string): string {
  return `otpauth://totp/${encodeURIComponent(issuer)}:${encodeURIComponent(account)}?secret=${secret}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=6&period=30`;
}

// Short-lived, domain-separated ticket for public smart-placement requests.
// Issued by /api/widget/config after origin/domain checks so /api/widget/placement
// cannot be spammed by arbitrary callers.
export interface WidgetPlacementPayload {
  v: 1;
  tenantId: string;
  origin: string;
  exp: number;
}

function placementKey(): Buffer {
  const raw = process.env.WIDGET_SIGNING_KEY || process.env.SECRETS_ENCRYPTION_KEY || process.env.JWT_SECRET || "";
  const base = raw
    ? createHash("sha256").update(`${raw}:widget-session`).digest()
    : createHash("sha256").update("insecure-dev-widget-key").digest();
  return createHash("sha256").update(base).update("placement").digest();
}

export function signWidgetPlacementToken(payload: WidgetPlacementPayload): string {
  const body = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = createHmac("sha256", placementKey()).update(body).digest("base64url");
  return `${body}.${sig}`;
}

export function verifyWidgetPlacementToken(token: string): WidgetPlacementPayload | null {
  if (!token || typeof token !== "string" || token.length > 2000) return null;
  const [body, sig] = token.split(".");
  if (!body || !sig) return null;
  const expected = createHmac("sha256", placementKey()).update(body).digest("base64url");
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const payload = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as WidgetPlacementPayload;
    if (payload.v !== 1 || !payload.tenantId || !payload.exp || payload.exp < Math.floor(Date.now() / 1000)) return null;
    return payload;
  } catch {
    return null;
  }
}
