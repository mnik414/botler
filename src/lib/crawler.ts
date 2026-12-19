// Safe website crawler: DNS-pinned SSRF protection, robots.txt, same-host only,
// depth/page/size/time caps, content-type checks, HTML text cleaning and dedupe.
import http from "node:http";
import https from "node:https";
import dns from "node:dns";
import { promisify } from "node:util";
import { isPrivateIp, isPrivateHostname } from "@/lib/safe-http";

const lookupAsync = promisify(dns.lookup);

export class CrawlError extends Error {
  code: string;
  constructor(message: string, code: string) {
    super(message);
    this.code = code;
  }
}

export interface CrawlOptions {
  maxPages?: number;
  maxDepth?: number;
  maxPageBytes?: number;
  maxTotalBytes?: number;
  timeoutMs?: number;
  totalTimeMs?: number;
}

export interface CrawledPage {
  url: string;
  title: string;
  text: string;
}

interface FetchResult {
  status: number;
  headers: Record<string, any>;
  body: Buffer;
  text: string;
  contentType: string;
}

async function pinnedFetch(rawUrl: string, opts: { timeoutMs: number; maxBytes: number; accept?: string }): Promise<FetchResult> {
  let url: URL;
  try { url = new URL(rawUrl); } catch { throw new CrawlError("آدرس وب‌سایت نامعتبر است", "INVALID_URL"); }
  if (url.protocol !== "https:" && url.protocol !== "http:") throw new CrawlError("فقط آدرس‌های http/https مجاز هستند", "INVALID_URL");
  if (url.username || url.password) throw new CrawlError("آدرس نباید نام کاربری/رمز داشته باشد", "INVALID_URL");
  const allowPrivate = process.env.CRAWLER_ALLOW_PRIVATE === "1";
  if (!allowPrivate && isPrivateHostname(url.hostname)) throw new CrawlError("آدرس‌های داخلی/خصوصی مجاز نیستند", "SSRF_BLOCKED");

  let addresses: { address: string; family: number }[];
  try {
    addresses = await lookupAsync(url.hostname, { all: true }) as any;
  } catch {
    throw new CrawlError("دامنه وب‌سایت قابل تشخیص نیست", "DNS_FAILED");
  }
  if (!addresses.length) throw new CrawlError("دامنه وب‌سایت قابل تشخیص نیست", "DNS_FAILED");
  if (!allowPrivate) {
    for (const a of addresses) {
      if (isPrivateIp(a.address)) throw new CrawlError("دامنه به شبکه داخلی اشاره می‌کند و مجاز نیست", "SSRF_BLOCKED");
    }
  }
  const pinned = addresses[0];
  const isHttps = url.protocol === "https:";
  const lib = isHttps ? https : http;

  return new Promise<FetchResult>((resolve, reject) => {
    let settled = false;
    const finish = (err: any, val?: FetchResult) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (err) reject(err); else resolve(val!);
    };
    const req = lib.request(
      {
        protocol: url.protocol,
        hostname: url.hostname,
        port: url.port || (isHttps ? 443 : 80),
        path: `${url.pathname}${url.search}`,
        method: "GET",
        headers: { "user-agent": "BotlerCrawler/1.0 (+https://botler.help)", accept: opts.accept || "text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.1" },
        lookup: (_h: string, o: any, cb: any) => {
          if (typeof o === "object" && o && o.all) return cb(null, [{ address: pinned.address, family: pinned.family }]);
          return cb(null, pinned.address, pinned.family);
        },
      } as any,
      (res) => {
        const status = res.statusCode || 500;
        if (status >= 300 && status < 400) {
          res.resume();
          return finish(null, { status, headers: res.headers, body: Buffer.alloc(0), text: "", contentType: String(res.headers["content-type"] || "") });
        }
        const chunks: Buffer[] = [];
        let total = 0;
        res.on("data", (c: Buffer) => {
          total += c.length;
          if (total > opts.maxBytes) {
            req.destroy();
            return finish(new CrawlError("حجم صفحه وب بیش از حد مجاز است", "PAGE_TOO_LARGE"));
          }
          chunks.push(c);
        });
        res.on("end", () => {
          const body = Buffer.concat(chunks);
          finish(null, {
            status,
            headers: res.headers,
            body,
            text: body.toString("utf8"),
            contentType: String(res.headers["content-type"] || ""),
          });
        });
        res.on("error", () => finish(new CrawlError("خطا در دریافت صفحه وب", "NETWORK_ERROR")));
      }
    );
    const timer = setTimeout(() => { req.destroy(); finish(new CrawlError("مهلت دریافت صفحه وب تمام شد", "TIMEOUT")); }, opts.timeoutMs);
    req.on("error", (e: any) => finish(new CrawlError(e?.message || "خطا در اتصال به وب‌سایت", "NETWORK_ERROR")));
    req.end();
  });
}

function parseRobots(text: string): string[] {
  const disallow: string[] = [];
  let applies = false;
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.split("#")[0].trim();
    if (!line) continue;
    const [keyRaw, ...rest] = line.split(":");
    const key = (keyRaw || "").trim().toLowerCase();
    const val = rest.join(":").trim();
    if (key === "user-agent") {
      applies = val === "*" || /botler/i.test(val);
    } else if (key === "disallow" && applies && val) {
      disallow.push(val);
    }
  }
  return disallow;
}

function robotsAllows(disallow: string[], pathname: string): boolean {
  for (const rule of disallow) {
    if (pathname.startsWith(rule)) return false;
    if (rule.includes("*")) {
      const re = new RegExp("^" + rule.split("*").map((p) => p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join(".*"));
      if (re.test(pathname)) return false;
    }
  }
  return true;
}

export function htmlToText(html: string): { title: string; text: string } {
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = titleMatch ? decodeEntities(titleMatch[1].replace(/<[^>]+>/g, "")).replace(/\s+/g, " ").trim() : "";
  let body = html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, " ")
    .replace(/<svg[\s\S]*?<\/svg>/gi, " ")
    .replace(/<!--[\s\S]*?-->/g, " ");
  const metaDesc = html.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']*)["']/i)?.[1] || "";
  body = body.replace(/<\/(p|div|li|h[1-6]|tr|section|article|header|footer|blockquote)>/gi, "\n")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, " ");
  const text = decodeEntities(body).replace(/[ \t]+/g, " ").replace(/\n\s*\n+/g, "\n").trim();
  const withDesc = metaDesc && !text.includes(metaDesc) ? `${text}\n${decodeEntities(metaDesc)}` : text;
  return { title, text: withDesc.slice(0, 40000) };
}

function decodeEntities(s: string): string {
  return s.replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_m, h) => { try { return String.fromCodePoint(parseInt(h, 16)); } catch { return ""; } })
    .replace(/&#(\d+);/g, (_m, d) => { try { return String.fromCodePoint(parseInt(d, 10)); } catch { return ""; } });
}

function extractLinks(html: string, baseUrl: URL): string[] {
  const links: string[] = [];
  for (const m of html.matchAll(/<a[^>]+href=["']([^"'#]+)["']/gi)) {
    try {
      const u = new URL(m[1], baseUrl);
      if (u.protocol !== "http:" && u.protocol !== "https:") continue;
      u.hash = "";
      if (u.hostname.toLowerCase() !== baseUrl.hostname.toLowerCase()) continue;
      links.push(u.toString());
    } catch {}
  }
  return links;
}

export async function crawlWebsite(startUrl: string, options: CrawlOptions = {}): Promise<{ pages: CrawledPage[]; skipped: string[] }> {
  const maxPages = Math.min(options.maxPages ?? 8, 20);
  const maxDepth = Math.min(options.maxDepth ?? 1, 3);
  const maxPageBytes = Math.min(options.maxPageBytes ?? 500 * 1024, 2 * 1024 * 1024);
  const maxTotalBytes = Math.min(options.maxTotalBytes ?? 2 * 1024 * 1024, 5 * 1024 * 1024);
  const timeoutMs = Math.min(options.timeoutMs ?? 8000, 15000);
  const deadline = Date.now() + Math.min(options.totalTimeMs ?? 45000, 60000);

  let start: URL;
  try { start = new URL(startUrl); } catch { throw new CrawlError("آدرس وب‌سایت نامعتبر است", "INVALID_URL"); }
  if (start.protocol !== "https:" && start.protocol !== "http:") throw new CrawlError("فقط آدرس‌های http/https مجاز هستند", "INVALID_URL");
  if (process.env.CRAWLER_ALLOW_PRIVATE !== "1" && isPrivateHostname(start.hostname)) throw new CrawlError("آدرس‌های داخلی/خصوصی مجاز نیستند", "SSRF_BLOCKED");
  start.hash = "";

  // robots.txt (best effort, same origin)
  let disallow: string[] = [];
  try {
    const robots = await pinnedFetch(`${start.origin}/robots.txt`, { timeoutMs: Math.min(timeoutMs, 5000), maxBytes: 64 * 1024, accept: "text/plain" });
    if (robots.status === 200) disallow = parseRobots(robots.text);
  } catch {
    // No robots or unreachable robots does not block crawling
  }

  const queue: { url: string; depth: number }[] = [{ url: start.toString(), depth: 0 }];
  const seen = new Set<string>([start.toString()]);
  const pages: CrawledPage[] = [];
  const skipped: string[] = [];
  const textHashes = new Set<string>();
  let totalBytes = 0;

  while (queue.length && pages.length < maxPages && Date.now() < deadline && totalBytes < maxTotalBytes) {
    const next = queue.shift()!;
    const u = new URL(next.url);
    if (!robotsAllows(disallow, u.pathname)) { skipped.push(`${next.url} (robots.txt)`); continue; }
    try {
      const res = await pinnedFetch(next.url, { timeoutMs: Math.max(1000, Math.min(timeoutMs, deadline - Date.now())), maxBytes: Math.min(maxPageBytes, maxTotalBytes - totalBytes) });
      totalBytes += res.body.length;
      if (res.status >= 300 && res.status < 400 && res.headers.location) {
        const target = new URL(String(res.headers.location), u);
        if (target.hostname.toLowerCase() === start.hostname.toLowerCase() && !seen.has(target.toString())) {
          target.hash = "";
          seen.add(target.toString());
          queue.push({ url: target.toString(), depth: next.depth });
        }
        continue;
      }
      if (res.status !== 200) { skipped.push(`${next.url} (HTTP ${res.status})`); continue; }
      const ct = res.contentType.toLowerCase();
      if (!ct.includes("text/html") && !ct.includes("text/plain")) { skipped.push(`${next.url} (content-type ${ct || "unknown"})`); continue; }
      if (ct.includes("text/html")) {
        const { title, text } = htmlToText(res.text);
        if (text.length >= 40) {
          const hash = simpleHash(text);
          if (!textHashes.has(hash)) {
            textHashes.add(hash);
            pages.push({ url: next.url, title: title || next.url, text });
          }
          if (next.depth < maxDepth) {
            for (const link of extractLinks(res.text, u)) {
              if (seen.has(link) || seen.size > 200) continue;
              seen.add(link);
              queue.push({ url: link, depth: next.depth + 1 });
            }
          }
        } else skipped.push(`${next.url} (متن کافی نداشت)`);
      } else {
        const text = res.text.trim().slice(0, 40000);
        if (text.length >= 40) {
          const hash = simpleHash(text);
          if (!textHashes.has(hash)) { textHashes.add(hash); pages.push({ url: next.url, title: next.url, text }); }
        }
      }
      // polite delay between pages
      if (queue.length && pages.length < maxPages) await new Promise((r) => setTimeout(r, 150));
    } catch (e: any) {
      if (next.depth === 0) throw e;
      skipped.push(`${next.url} (${e?.message || "error"})`);
    }
  }
  if (!pages.length) {
    throw new CrawlError("هیچ محتوای متنی قابل استفاده‌ای در وب‌سایت یافت نشد.", "EMPTY_SITE");
  }
  return { pages, skipped };
}

function simpleHash(s: string): string {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0).toString(16);
}
