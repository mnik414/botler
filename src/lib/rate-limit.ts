// Rate limiting entry points.
// - clientIp() derives the visitor IP ONLY from trusted proxy hops.
// - rateLimit() uses the configured store (memory default / Redis when REDIS_URL).
// - rateLimitDurable() persists critical limits in SQLite/Postgres.
import { getStore, incrDurable } from "@/lib/rate-limit-store";

export interface RateLimitResult {
  ok: boolean;
  retryAfterSec: number;
}

export async function rateLimit(key: string, limit: number, windowMs: number): Promise<RateLimitResult> {
  const store = await getStore();
  const r = await store.incr(key, windowMs);
  if (r.count > limit) {
    return { ok: false, retryAfterSec: Math.max(1, Math.ceil((r.resetAtMs - Date.now()) / 1000)) };
  }
  return { ok: true, retryAfterSec: 0 };
}

export async function rateLimitDurable(key: string, limit: number, windowMs: number): Promise<RateLimitResult> {
  return incrDurable(key, limit, windowMs);
}

function trustedProxyCount(): number {
  const raw = process.env.TRUSTED_PROXY_COUNT;
  if (raw !== undefined && raw !== "") {
    const n = Number.parseInt(raw, 10);
    return Number.isFinite(n) && n > 0 ? n : 0;
  }
  // Secure default: trust nothing in production, one local proxy in development.
  return process.env.NODE_ENV === "production" ? 0 : 1;
}

const IP_RE = /^[0-9a-fA-F:.]{2,64}$/;

function sanitizeIp(raw: string | null | undefined): string | null {
  if (!raw) return null;
  let ip = raw.trim();
  if (ip.startsWith("::ffff:")) ip = ip.slice(7);
  // strip port for IPv4 "1.2.3.4:5678"
  const v4port = ip.match(/^(\d{1,3}(?:\.\d{1,3}){3}):\d+$/);
  if (v4port) ip = v4port[1];
  if (!IP_RE.test(ip)) return null;
  return ip.toLowerCase();
}

// Derive client IP from trusted proxy configuration.
// TRUSTED_PROXY_COUNT = number of reverse proxies in front of the app that
// append to X-Forwarded-For. The client is the entry at (length - count).
// X-Real-IP is only used when explicitly enabled for a trusted proxy.
export function clientIp(req: Request): string {
  const count = trustedProxyCount();
  if (count <= 0) return "direct";
  const xff = req.headers.get("x-forwarded-for");
  if (xff) {
    const parts = xff.split(",").map((p) => p.trim()).filter(Boolean);
    if (parts.length >= count) {
      const candidate = sanitizeIp(parts[parts.length - count]);
      if (candidate) return candidate;
    } else if (parts.length > 0) {
      const candidate = sanitizeIp(parts[0]);
      if (candidate) return candidate;
    }
    return "invalid";
  }
  if (process.env.TRUSTED_REAL_IP_HEADER === "1") {
    const real = sanitizeIp(req.headers.get("x-real-ip"));
    if (real) return real;
  }
  return "direct";
}

// Always-forwarded client IP for widget session/origin checks (proxy-controlled).
export function forwardedHeaderIp(req: Request): string {
  const count = trustedProxyCount();
  if (count <= 0) return "direct";
  const xff = req.headers.get("x-forwarded-for");
  if (xff) {
    const parts = xff.split(",").map((p) => p.trim()).filter(Boolean);
    const candidate = sanitizeIp(parts[Math.max(0, parts.length - count)]);
    if (candidate) return candidate;
  }
  return clientIp(req);
}

export function tooManyRequests(retryAfterSec: number, message = "تعداد درخواست‌ها بیش از حد مجاز است. لطفاً کمی بعد تلاش کنید."): Response {
  return new Response(JSON.stringify({ error: message, code: "RATE_LIMITED" }), {
    status: 429,
    headers: {
      "Content-Type": "application/json",
      "Retry-After": String(retryAfterSec),
    },
  });
}
