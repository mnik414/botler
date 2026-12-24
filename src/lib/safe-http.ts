// SSRF-safe outbound HTTP for user-configured endpoints.
// - validates URL at call time (protocol, credentials, private ranges)
// - resolves DNS and pins the connection to the validated address
// - blocks redirects, enforces timeout and response size caps
import http from "node:http";
import https from "node:https";
import dns from "node:dns";
import { promisify } from "node:util";

const lookupAsync = promisify(dns.lookup);

export function isPrivateIp(ip: string): boolean {
  const host = ip.toLowerCase().replace(/^\[|\]$/g, "");
  if (host === "::1" || host === "::" || host === "0:0:0:0:0:0:0:1" || host === "0:0:0:0:0:0:0:0") return true;
  if (host.startsWith("fe80:") || host.startsWith("fc") || host.startsWith("fd") || host.startsWith("ff")) return true;
  if (host.startsWith("::ffff:")) {
    const rest = host.slice(7);
    if (rest.includes(".")) return isPrivateIp(rest);
    const m = rest.match(/^([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
    if (m) {
      const hi = parseInt(m[1], 16), lo = parseInt(m[2], 16);
      return isPrivateIp(`${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`);
    }
  }
  const v4 = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (v4) {
    const p = v4.slice(1).map(Number);
    if (p.some((n) => n < 0 || n > 255)) return true;
    const [a, b] = p;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 192 && p[2] === 0 && (p[3] === 0 || p[3] === 2)) return true;
    if (a === 198 && (b === 18 || b === 19 || b === 51)) return true;
    if (a === 203 && b === 0 && p[2] === 113) return true;
    if (a >= 224) return true;
    return false;
  }
  return false;
}

export function isPrivateHostname(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".internal") || host.endsWith(".local")) return true;
  return isPrivateIp(host);
}

export function validateBaseUrl(raw: string): { ok: true; url: string } | { ok: false; error: string } {
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    return { ok: false, error: "آدرس Base URL نامعتبر است" };
  }
  if (parsed.username || parsed.password) return { ok: false, error: "Base URL نباید نام کاربری/رمز داشته باشد" };
  const allowPrivate = process.env.ALLOW_PRIVATE_AI_BASE_URL === "1";
  if (!allowPrivate) {
    if (parsed.protocol !== "https:") return { ok: false, error: "Base URL باید با https شروع شود" };
    if (isPrivateHostname(parsed.hostname)) return { ok: false, error: "آدرس‌های داخلی/خصوصی مجاز نیستند" };
  } else if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    return { ok: false, error: "پروتکل Base URL نامعتبر است" };
  }
  parsed.search = "";
  parsed.hash = "";
  let normalized = parsed.toString().replace(/\/+$/, "");
  if (/\/chat\/completions$/i.test(normalized)) return { ok: false, error: "Base URL باید بدون مسیر chat/completions باشد" };
  normalized = normalized.replace(/\/+$/, "");
  return { ok: true, url: normalized };
}

export interface SafeRequestOptions {
  method?: string;
  headers?: Record<string, string>;
  body?: string | Buffer | Uint8Array;
  timeoutMs?: number;
  maxBytes?: number;
  allowAnyBase?: boolean; // true only for our own fixed external URLs (e.g. crawler uses its own guard)
}

export interface SafeResponse {
  status: number;
  headers: Record<string, string | string[] | undefined>;
  text: string;
  json: <T = any>() => T;
}

export class SafeHttpError extends Error {
  code: string;
  status?: number;
  retryable: boolean;
  constructor(message: string, code: string, opts: { status?: number; retryable?: boolean } = {}) {
    super(message);
    this.code = code;
    this.status = opts.status;
    this.retryable = opts.retryable ?? false;
  }
}

export async function safeRequest(url: string, opts: SafeRequestOptions = {}): Promise<SafeResponse> {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new SafeHttpError("آدرس درخواست نامعتبر است", "SSRF_BLOCKED", { retryable: false });
  }
  if (parsed.username || parsed.password) throw new SafeHttpError("آدرس نباید نام کاربری/رمز داشته باشد", "SSRF_BLOCKED", { retryable: false });
  const allowPrivate = process.env.ALLOW_PRIVATE_AI_BASE_URL === "1";
  if (!allowPrivate) {
    if (parsed.protocol !== "https:") throw new SafeHttpError("Base URL باید با https شروع شود", "SSRF_BLOCKED", { retryable: false });
    if (isPrivateHostname(parsed.hostname)) throw new SafeHttpError("آدرس‌های داخلی/خصوصی مجاز نیستند", "SSRF_BLOCKED", { retryable: false });
  } else if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw new SafeHttpError("پروتکل آدرس نامعتبر است", "SSRF_BLOCKED", { retryable: false });
  }

  let pinned: { address: string; family: number } | null = null;
  if (!allowPrivate) {
    try {
      const results = await lookupAsync(parsed.hostname, { all: true }) as { address: string; family: number }[];
      if (!results.length) throw new Error("no DNS records");
      for (const r of results) {
        if (isPrivateIp(r.address)) throw new SafeHttpError("آدرس مقصد به شبکه داخلی اشاره می‌کند", "SSRF_BLOCKED");
      }
      pinned = results[0];
    } catch (e: any) {
      if (e instanceof SafeHttpError) throw e;
      throw new SafeHttpError("نام دامنه مقصد قابل تشخیص نیست", "DNS_FAILED", { retryable: true });
    }
  }

  const timeoutMs = Math.max(1000, Math.min(opts.timeoutMs || 20000, 60000));
  const maxBytes = opts.maxBytes || 2 * 1024 * 1024;
  const isHttps = parsed.protocol === "https:";
  const lib = isHttps ? https : http;

  return new Promise<SafeResponse>((resolve, reject) => {
    let settled = false;
    const done = (err: any, value?: SafeResponse) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (err) reject(err);
      else resolve(value!);
    };
    const req = lib.request(
      {
        protocol: parsed.protocol,
        hostname: parsed.hostname,
        port: parsed.port || (isHttps ? 443 : 80),
        path: `${parsed.pathname}${parsed.search}`,
        method: opts.method || "GET",
        headers: {
          "user-agent": "Botler/1.0",
          ...(opts.headers || {}),
        },
        ...(pinned
          ? {
              lookup: (_host: string, options: any, cb: any) => {
                if (typeof options === "object" && options && options.all) {
                  return cb(null, [{ address: pinned!.address, family: pinned!.family }]);
                }
                return cb(null, pinned!.address, pinned!.family);
              },
            }
          : {}),
        // Node https request with pinned lookup uses the pinned address while keeping SNI/hostname.
      } as any,
      (res) => {
        const status = res.statusCode || 500;
        if (status >= 300 && status < 400) {
          res.resume();
          return done(new SafeHttpError("ریدایرکت از سمت ارائه‌دهنده مجاز نیست", "REDIRECT_BLOCKED", { status, retryable: false }));
        }
        const chunks: Buffer[] = [];
        let total = 0;
        res.on("data", (chunk: Buffer) => {
          total += chunk.length;
          if (total > maxBytes) {
            req.destroy();
            return done(new SafeHttpError("پاسخ ارائه‌دهنده بیش از حد بزرگ است", "RESPONSE_TOO_LARGE", { status, retryable: false }));
          }
          chunks.push(chunk);
        });
        res.on("end", () => {
          const text = Buffer.concat(chunks).toString("utf8");
          done(null, {
            status,
            headers: res.headers,
            text,
            json: <T = any>() => JSON.parse(text) as T,
          });
        });
        res.on("error", (e) => done(new SafeHttpError(e.message, "NETWORK_ERROR", { retryable: true })));
      }
    );
    const timer = setTimeout(() => {
      req.destroy();
      done(new SafeHttpError(`مهلت پاسخ‌دهی (${timeoutMs}ms) تمام شد`, "TIMEOUT", { retryable: true }));
    }, timeoutMs);
    req.on("error", (e: any) => {
      if (e instanceof SafeHttpError) return done(e);
      done(new SafeHttpError(e?.message || "network error", "NETWORK_ERROR", { retryable: true }));
    });
    if (opts.body) req.write(opts.body);
    req.end();
  });
}
