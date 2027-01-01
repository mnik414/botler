// Visible page-section context captured by the website widget (tenant opt-in).
// The content comes from an untrusted host page: it is validated, stripped of
// markup/control characters, size-limited and never executed as instructions.
// It is strictly request-scoped and is NEVER persisted to shared knowledge or RAG.
import { normalizePersian, tokenize } from "@/lib/text";
import { hostAllowed } from "@/lib/tenant-settings";

export const PAGE_CONTEXT_MAX_TEXT = 6000;
export const PAGE_CONTEXT_MAX_TITLE = 200;
export const PAGE_CONTEXT_MAX_URL = 500;

export interface PageContext {
  url: string;
  host: string;
  title: string;
  text: string;
}

export interface PageContextForPrompt extends PageContext {
  sourceId?: string;
  sourceTitle?: string;
}

export function normalizePageText(raw: string): string {
  return String(raw || "")
    .replace(/\r\n?/g, "\n")
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, " ")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function stripHtml(raw: string): string {
  return raw
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, " ")
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, " ")
    .replace(/<noscript\b[^>]*>[\s\S]*?<\/noscript>/gi, " ")
    .replace(/<[^>]{1,600}>/g, " ");
}

export function parsePageContext(raw: unknown): PageContext | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  if (typeof obj.url !== "string" || typeof obj.text !== "string") return null;

  let parsed: URL;
  try {
    parsed = new URL(obj.url.trim());
  } catch {
    return null;
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
  parsed.hash = "";

  const text = normalizePageText(stripHtml(obj.text)).slice(0, PAGE_CONTEXT_MAX_TEXT);
  if (text.length < 10) return null;
  const rawTitle = typeof obj.title === "string" ? normalizePageText(obj.title).replace(/\s+/g, " ") : "";
  const fallbackTitle = `صفحه ${parsed.hostname}${parsed.pathname}`.replace(/\s+/g, " ");
  const title = (rawTitle || fallbackTitle).slice(0, PAGE_CONTEXT_MAX_TITLE);

  return {
    url: parsed.toString().slice(0, PAGE_CONTEXT_MAX_URL),
    host: parsed.hostname.toLowerCase(),
    title,
    text,
  };
}

// Only the tenant's allowed domains (when configured) may contribute page
// context. Tenants in unrestricted legacy mode accept any http(s) host, same
// as their widget embedding policy.
export function pageContextAllowedForTenant(ctx: Pick<PageContext, "host">, allowedDomains: string[]): boolean {
  if (!ctx.host) return false;
  if (!allowedDomains.length) return true;
  return hostAllowed(ctx.host, allowedDomains);
}

const PAGE_DEICTIC_RE = /(این|همین)\s*(بخش|قسمت|صفحه|جا|دکمه|کارت|محصول|پلن|فرم|باکس|عکس|تصویر|متن|توضیح|قیمت|محتوا|آیتم|گزینه|عنوان|جدول|لیست|منو|سفارش|رزرو)|اینجا|اینجاست|این‌جا|این جا|روی\s*(صفحه|سایت)|توی\s*(صفحه|سایت)|همین\s*(بالا|پایین)|(current|this)\s+(section|part|page|button|card|product|item|option|here)/i;

export function pageContextIsRelevant(message: string, pageText: string): { relevant: boolean; score: number } {
  const qTokens = tokenize(message);
  const pTokens = new Set(tokenize(pageText));
  const matched = new Set<string>();
  let hits = 0;
  for (const t of qTokens) {
    if (pTokens.has(t)) {
      matched.add(t);
      hits++;
      continue;
    }
    if (t.length > 3) {
      for (const p of pTokens) {
        if (p.length > 3 && (p.startsWith(t) || t.startsWith(p) || p.includes(t) || t.includes(p))) {
          matched.add(t);
          hits += 0.6;
          break;
        }
      }
    }
  }
  const deictic = PAGE_DEICTIC_RE.test(message) || PAGE_DEICTIC_RE.test(normalizePersian(message));
  const coverage = qTokens.length ? Math.min(1, hits / Math.max(1, Math.min(qTokens.length, 4))) : 0;
  const relevant = deictic || hits > 0;
  const score = Math.min(1, (deictic ? 0.55 : 0) + (hits > 0 ? 0.3 + 0.25 * coverage : 0));
  return { relevant, score: Number(score.toFixed(2)) };
}
