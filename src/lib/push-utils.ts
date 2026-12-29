// Pure helpers shared by the Web Push settings/subscription APIs and tests.
// Kept free of Prisma/Next imports so they can be unit-tested directly.

export const DEFAULT_PUSH_SUBJECT = "mailto:support@botler.help";

/**
 * VAPID `subject` must be a contact identity: a mailto: address or an https URL.
 * Empty values fall back to the platform support address.
 */
export function normalizePushSubject(raw: unknown): string {
  const value = typeof raw === "string" ? raw.trim() : "";
  if (!value) return DEFAULT_PUSH_SUBJECT;
  if (value.length > 500) throw new Error("موضوع VAPID بیش از حد طولانی است");
  if (/^mailto:/i.test(value)) {
    const email = value.slice(7).trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new Error("آدرس mailto موضوع VAPID نامعتبر است");
    }
    return `mailto:${email}`;
  }
  try {
    const u = new URL(value);
    if (u.protocol !== "https:") throw new Error("bad protocol");
    return u.toString();
  } catch {
    throw new Error("موضوع VAPID باید با mailto: یا https:// شروع شود");
  }
}

export interface NormalizedPushSubscription {
  endpoint: string;
  p256dh: string;
  auth: string;
  expirationTime: number | null;
}

function cleanKeyPart(raw: unknown): string {
  const v = typeof raw === "string" ? raw.trim() : "";
  if (!v || v.length > 256) return "";
  if (!/^[A-Za-z0-9_\-+/=]+$/.test(v)) return "";
  return v;
}

export function normalizePushSubscriptionInput(input: unknown): NormalizedPushSubscription | null {
  if (!input || typeof input !== "object" || Array.isArray(input)) return null;
  const o = input as Record<string, unknown>;
  const endpointRaw = typeof o.endpoint === "string" ? o.endpoint.trim() : "";
  if (!endpointRaw || endpointRaw.length > 2048) return null;
  let endpoint: URL;
  try {
    endpoint = new URL(endpointRaw);
  } catch {
    return null;
  }
  if (endpoint.protocol !== "https:") return null;
  if (!endpoint.hostname || endpoint.username || endpoint.password) return null;

  const keysObj = o.keys && typeof o.keys === "object" && !Array.isArray(o.keys) ? (o.keys as Record<string, unknown>) : {};
  const p256dh = cleanKeyPart(keysObj.p256dh);
  const auth = cleanKeyPart(keysObj.auth);
  if (p256dh.length < 20 || auth.length < 8) return null;
  const exp = typeof o.expirationTime === "number" && Number.isFinite(o.expirationTime) ? o.expirationTime : null;
  return { endpoint: endpoint.toString(), p256dh, auth, expirationTime: exp };
}
