// Single source of truth for tenant widget settings, allowed domains and public projection.
import { createHmac, createHash, randomBytes } from "node:crypto";
import {
  LAUNCHER_SIZE_DEFAULT,
  LAUNCHER_STYLES,
  cloneAvatarSettings,
  defaultAvatarSettings,
  normalizeAvatarSettings,
  normalizeLauncherSize,
  type AvatarSettings,
  type LauncherStyle,
} from "@/lib/avatar/config";
import { normalizeWidgetRouteRules, type WidgetRouteRule } from "@/lib/widget-route-rules";

export interface WidgetSettings {
  position: "left" | "right";
  positionExplicit: boolean;
  launcherStyle: LauncherStyle;
  // Universal FAB size percent (50-150); applies to every launcher style.
  launcherSize: number;
  // AI-selected per-page FAB placement (opt-in; falls back to `position` when off).
  smartPlacementEnabled: boolean;
  smartPlacementMode: "smooth" | "hide";
  // Explicit per-path overrides: exact corner + margins, or hide the widget.
  // Matching rules take precedence over smart placement.
  routeRules: WidgetRouteRule[];
  bubbleText: string;
  // Mascot speech-bubble display duration: admin base timeout in ms and
  // optional length-aware "smart" extension applied on top of the base.
  bubbleBaseTimeoutMs: number;
  bubbleSmartTimeout: boolean;
  logoUrl: string;
  avatar: AvatarSettings;
  showSources: boolean;
  showConfidence: boolean;
  quickQuestions: string[];
  greeting: string;
  accentColor: string;
  // Optional custom font for the widget UI and chat iframe. `fontUrl` should
  // point to a woff2 file that allows cross-origin requests (CORS).
  fontFamily: string;
  fontUrl: string;
  // Owner permission: allow the widget to read the currently visible page
  // section and add it to the tenant's knowledge/context for accurate answers.
  pageContextEnabled: boolean;
  // Page assistant (opt-in, plan-gated, and platform-capped).
  assistantActionsEnabled: boolean;
  assistantAllowHtmlEdits: boolean;
  // Strict privacy/size control: only capture elements visible in the current viewport.
  assistantVisibleOnly: boolean;
  assistantVoiceEnabled: boolean;
  assistantReadAloudEnabled: boolean;
  assistantVoiceLang: string;
  // AI-generated idle chatter for the mascot, grounded in business knowledge
  // (funny site-aware lines + short informative facts). Off by default.
  aiChatterEnabled: boolean;
  aiChatterFunny: boolean;
  aiChatterInformative: boolean;
  // Owner-defined custom topic/style for chatter, mixed with the built-in
  // funny + informative generators when enabled.
  aiChatterCustomEnabled: boolean;
  aiChatterCustomPrompt: string;
  // Let verified site-API customer data (e.g. first name, active program)
  // personalize the chatter when available.
  aiChatterPersonalize: boolean;
  // Minimum seconds between AI chatter bubbles (anti-annoyance control).
  aiChatterCooldownSec: number;
}

export const DEFAULT_WIDGET_SETTINGS: WidgetSettings = {
  position: "left",
  positionExplicit: false,
  launcherStyle: "classic",
  launcherSize: LAUNCHER_SIZE_DEFAULT,
  smartPlacementEnabled: false,
  smartPlacementMode: "smooth",
  routeRules: [],
  bubbleText: "گفتگو با منشی",
  bubbleBaseTimeoutMs: 3000,
  bubbleSmartTimeout: true,
  logoUrl: "",
  avatar: defaultAvatarSettings(),
  showSources: false,
  showConfidence: false,
  quickQuestions: [],
  greeting: "",
  accentColor: "",
  fontFamily: "",
  fontUrl: "",
  pageContextEnabled: false,
  assistantActionsEnabled: false,
  assistantAllowHtmlEdits: false,
  assistantVisibleOnly: true,
  assistantVoiceEnabled: false,
  assistantReadAloudEnabled: true,
  assistantVoiceLang: "",
  aiChatterEnabled: false,
  aiChatterFunny: true,
  aiChatterInformative: true,
  aiChatterCustomEnabled: false,
  aiChatterCustomPrompt: "",
  aiChatterPersonalize: false,
  aiChatterCooldownSec: 90,
};

export const AI_CHATTER_CUSTOM_PROMPT_MAX = 700;

export function cleanChatterCustomPrompt(value: unknown): string {
  if (typeof value !== "string") return "";
  return value
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "")
    .replace(/[<>]/g, "")
    .replace(/\r\n?/g, "\n")
    .trim()
    .slice(0, AI_CHATTER_CUSTOM_PROMPT_MAX);
}

export const BUBBLE_TIMEOUT_MIN_MS = 1000;
export const BUBBLE_TIMEOUT_MAX_MS = 30000;
export const BUBBLE_TIMEOUT_DEFAULT_MS = 3000;

export function normalizeBubbleBaseTimeout(value: unknown, fallback = BUBBLE_TIMEOUT_DEFAULT_MS): number {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(BUBBLE_TIMEOUT_MIN_MS, Math.min(BUBBLE_TIMEOUT_MAX_MS, Math.round(n)));
}

export const AI_CHATTER_COOLDOWN_MIN = 15;
export const AI_CHATTER_COOLDOWN_MAX = 600;
export const AI_CHATTER_COOLDOWN_DEFAULT = 90;

export function normalizeChatterCooldown(value: unknown, fallback = AI_CHATTER_COOLDOWN_DEFAULT): number {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(AI_CHATTER_COOLDOWN_MIN, Math.min(AI_CHATTER_COOLDOWN_MAX, Math.round(n)));
}

function safeJson<T>(raw: string | null | undefined, fallback: T): T {
  try {
    const v = JSON.parse(raw || "");
    return v !== null && v !== undefined ? (v as T) : fallback;
  } catch {
    return fallback;
  }
}

const FONT_FAMILY_RE = /^[a-zA-Z0-9 _-]{1,80}$/;
const FONT_URL_RE = /^https?:\/\/[^\s"'<>]{1,500}$/i;

export function cleanFontFamily(value: unknown): string {
  if (typeof value !== "string") return "";
  const s = value.trim();
  return FONT_FAMILY_RE.test(s) ? s : "";
}

export function cleanFontUrl(value: unknown): string {
  if (typeof value !== "string") return "";
  const s = value.trim();
  return FONT_URL_RE.test(s) ? s : "";
}

export function parseWidgetSettings(raw: string | null | undefined): WidgetSettings {
  const obj = safeJson<any>(raw, {});
  const out: WidgetSettings = { ...DEFAULT_WIDGET_SETTINGS, avatar: cloneAvatarSettings(DEFAULT_WIDGET_SETTINGS.avatar) };
  if (obj && typeof obj === "object") {
    if (obj.position === "left" || obj.position === "right") { out.position = obj.position; out.positionExplicit = true; }
    if ((LAUNCHER_STYLES as readonly string[]).includes(obj.launcherStyle)) out.launcherStyle = obj.launcherStyle as LauncherStyle;
    if (obj.launcherSize !== undefined) out.launcherSize = normalizeLauncherSize(obj.launcherSize);
    if (typeof obj.smartPlacementEnabled === "boolean") out.smartPlacementEnabled = obj.smartPlacementEnabled;
    if (obj.smartPlacementMode === "smooth" || obj.smartPlacementMode === "hide") out.smartPlacementMode = obj.smartPlacementMode;
    if (obj.routeRules !== undefined) out.routeRules = normalizeWidgetRouteRules(obj.routeRules);
    if (typeof obj.bubbleText === "string") out.bubbleText = obj.bubbleText.slice(0, 80);
    if (obj.bubbleBaseTimeoutMs !== undefined) out.bubbleBaseTimeoutMs = normalizeBubbleBaseTimeout(obj.bubbleBaseTimeoutMs);
    if (typeof obj.bubbleSmartTimeout === "boolean") out.bubbleSmartTimeout = obj.bubbleSmartTimeout;
    if (typeof obj.logoUrl === "string") out.logoUrl = obj.logoUrl.slice(0, 2000);
    if (typeof obj.showSources === "boolean") out.showSources = obj.showSources;
    if (typeof obj.showConfidence === "boolean") out.showConfidence = obj.showConfidence;
    if (Array.isArray(obj.quickQuestions)) out.quickQuestions = obj.quickQuestions.filter((q: any) => typeof q === "string" && q.trim()).slice(0, 8).map((q: string) => q.trim().slice(0, 80));
    if (typeof obj.greeting === "string") out.greeting = obj.greeting.slice(0, 500);
    if (typeof obj.accentColor === "string" && /^#[0-9a-fA-F]{3,8}$/.test(obj.accentColor)) out.accentColor = obj.accentColor;
    if (typeof obj.fontFamily === "string") out.fontFamily = cleanFontFamily(obj.fontFamily);
    if (typeof obj.fontUrl === "string") out.fontUrl = cleanFontUrl(obj.fontUrl);
    if (typeof obj.pageContextEnabled === "boolean") out.pageContextEnabled = obj.pageContextEnabled;
    if (typeof obj.assistantActionsEnabled === "boolean") out.assistantActionsEnabled = obj.assistantActionsEnabled;
    if (typeof obj.assistantAllowHtmlEdits === "boolean") out.assistantAllowHtmlEdits = obj.assistantAllowHtmlEdits;
    if (typeof obj.assistantVisibleOnly === "boolean") out.assistantVisibleOnly = obj.assistantVisibleOnly;
    if (typeof obj.assistantVoiceEnabled === "boolean") out.assistantVoiceEnabled = obj.assistantVoiceEnabled;
    if (typeof obj.assistantReadAloudEnabled === "boolean") out.assistantReadAloudEnabled = obj.assistantReadAloudEnabled;
    if (typeof obj.assistantVoiceLang === "string" && /^[a-zA-Z]{2,3}(?:-[a-zA-Z0-9]{2,8})?$/.test(obj.assistantVoiceLang.trim())) {
      out.assistantVoiceLang = obj.assistantVoiceLang.trim().slice(0, 16);
    }
    if (typeof obj.aiChatterEnabled === "boolean") out.aiChatterEnabled = obj.aiChatterEnabled;
    if (typeof obj.aiChatterFunny === "boolean") out.aiChatterFunny = obj.aiChatterFunny;
    if (typeof obj.aiChatterInformative === "boolean") out.aiChatterInformative = obj.aiChatterInformative;
    if (typeof obj.aiChatterCustomEnabled === "boolean") out.aiChatterCustomEnabled = obj.aiChatterCustomEnabled;
    if (typeof obj.aiChatterCustomPrompt === "string") out.aiChatterCustomPrompt = cleanChatterCustomPrompt(obj.aiChatterCustomPrompt);
    if (typeof obj.aiChatterPersonalize === "boolean") out.aiChatterPersonalize = obj.aiChatterPersonalize;
    if (obj.aiChatterCooldownSec !== undefined) out.aiChatterCooldownSec = normalizeChatterCooldown(obj.aiChatterCooldownSec);
    if (obj.avatar && typeof obj.avatar === "object" && !Array.isArray(obj.avatar)) {
      out.avatar = normalizeAvatarSettings(obj.avatar);
    }
  }
  return out;
}

export function mergeWidgetSettings(raw: string | null | undefined, patch: any): WidgetSettings {
  const cur = parseWidgetSettings(raw);
  if (!patch || typeof patch !== "object") return cur;
  const next: any = { ...cur, avatar: cloneAvatarSettings(cur.avatar) };
  if (patch.position === "left" || patch.position === "right") { next.position = patch.position; next.positionExplicit = true; }
  if ((LAUNCHER_STYLES as readonly string[]).includes(patch.launcherStyle)) next.launcherStyle = patch.launcherStyle;
  if (patch.launcherSize !== undefined) next.launcherSize = normalizeLauncherSize(patch.launcherSize, cur.launcherSize);
  if (typeof patch.smartPlacementEnabled === "boolean") next.smartPlacementEnabled = patch.smartPlacementEnabled;
  if (patch.smartPlacementMode === "smooth" || patch.smartPlacementMode === "hide") next.smartPlacementMode = patch.smartPlacementMode;
  if (patch.routeRules !== undefined) next.routeRules = normalizeWidgetRouteRules(patch.routeRules);
  if (typeof patch.bubbleText === "string") next.bubbleText = patch.bubbleText.slice(0, 80);
  if (patch.bubbleBaseTimeoutMs !== undefined) next.bubbleBaseTimeoutMs = normalizeBubbleBaseTimeout(patch.bubbleBaseTimeoutMs, cur.bubbleBaseTimeoutMs);
  if (typeof patch.bubbleSmartTimeout === "boolean") next.bubbleSmartTimeout = patch.bubbleSmartTimeout;
  if (typeof patch.logoUrl === "string") next.logoUrl = patch.logoUrl.slice(0, 2000);
  if (typeof patch.showSources === "boolean") next.showSources = patch.showSources;
  if (typeof patch.showConfidence === "boolean") next.showConfidence = patch.showConfidence;
  if (Array.isArray(patch.quickQuestions)) next.quickQuestions = patch.quickQuestions.filter((q: any) => typeof q === "string" && q.trim()).slice(0, 8).map((q: string) => q.trim().slice(0, 80));
  if (typeof patch.greeting === "string") next.greeting = patch.greeting.slice(0, 500);
  if (typeof patch.accentColor === "string" && /^#[0-9a-fA-F]{3,8}$/.test(patch.accentColor)) next.accentColor = patch.accentColor;
  if (typeof patch.fontFamily === "string") next.fontFamily = cleanFontFamily(patch.fontFamily);
  if (typeof patch.fontUrl === "string") next.fontUrl = cleanFontUrl(patch.fontUrl);
  if (typeof patch.pageContextEnabled === "boolean") next.pageContextEnabled = patch.pageContextEnabled;
  if (typeof patch.assistantActionsEnabled === "boolean") next.assistantActionsEnabled = patch.assistantActionsEnabled;
  if (typeof patch.assistantAllowHtmlEdits === "boolean") next.assistantAllowHtmlEdits = patch.assistantAllowHtmlEdits;
  if (typeof patch.assistantVisibleOnly === "boolean") next.assistantVisibleOnly = patch.assistantVisibleOnly;
  if (typeof patch.assistantVoiceEnabled === "boolean") next.assistantVoiceEnabled = patch.assistantVoiceEnabled;
  if (typeof patch.assistantReadAloudEnabled === "boolean") next.assistantReadAloudEnabled = patch.assistantReadAloudEnabled;
  if (typeof patch.assistantVoiceLang === "string") {
    const lang = patch.assistantVoiceLang.trim();
    next.assistantVoiceLang = /^[a-zA-Z]{2,3}(?:-[a-zA-Z0-9]{2,8})?$/.test(lang) ? lang.slice(0, 16) : "";
  }
  if (typeof patch.aiChatterEnabled === "boolean") next.aiChatterEnabled = patch.aiChatterEnabled;
  if (typeof patch.aiChatterFunny === "boolean") next.aiChatterFunny = patch.aiChatterFunny;
  if (typeof patch.aiChatterInformative === "boolean") next.aiChatterInformative = patch.aiChatterInformative;
  if (typeof patch.aiChatterCustomEnabled === "boolean") next.aiChatterCustomEnabled = patch.aiChatterCustomEnabled;
  if (patch.aiChatterCustomPrompt !== undefined) next.aiChatterCustomPrompt = cleanChatterCustomPrompt(patch.aiChatterCustomPrompt);
  if (typeof patch.aiChatterPersonalize === "boolean") next.aiChatterPersonalize = patch.aiChatterPersonalize;
  if (patch.aiChatterCooldownSec !== undefined) next.aiChatterCooldownSec = normalizeChatterCooldown(patch.aiChatterCooldownSec, cur.aiChatterCooldownSec);
  if (patch.avatar && typeof patch.avatar === "object" && !Array.isArray(patch.avatar)) {
    next.avatar = normalizeAvatarSettings(patch.avatar, cur.avatar);
  }
  return next as WidgetSettings;
}

export function parseAllowedDomains(raw: string | null | undefined): string[] {
  const arr = safeJson<any[]>(raw, []);
  const list = Array.isArray(arr) ? arr : [];
  return Array.from(new Set(list.filter((d) => typeof d === "string").map(normalizeDomain).filter(Boolean))).slice(0, 50);
}

export function normalizeDomain(input: string): string {
  let d = String(input || "").trim().toLowerCase();
  if (!d) return "";
  if (d.includes("://")) {
    try { d = new URL(d).hostname; } catch { return ""; }
  }
  d = d.split("/")[0].split(":")[0].replace(/\.$/, "");
  if (d.startsWith("*.")) {
    const base = d.slice(2);
    return /^[a-z0-9.-]+$/.test(base) && base.includes(".") ? `*.${base}` : "";
  }
  if (!/^[a-z0-9.-]+$/.test(d) || !d.includes(".")) return "";
  return d;
}

export function normalizeDomainList(input: unknown): string[] {
  const arr = Array.isArray(input) ? input : typeof input === "string" ? input.split(/[\n,]/) : [];
  return Array.from(new Set(arr.map((d) => normalizeDomain(String(d))).filter(Boolean))).slice(0, 50);
}

export function hostAllowed(host: string | null | undefined, domains: string[]): boolean {
  if (!host) return false;
  const h = host.toLowerCase().split(":")[0];
  if (domains.length === 0) return true; // unrestricted mode
  for (const d of domains) {
    if (d === h) return true;
    if (d.startsWith("*.")) {
      const base = d.slice(2);
      if (h === base || h.endsWith(`.${base}`)) return true;
    } else if (h === `www.${d}` || h === d) {
      return true;
    }
  }
  return false;
}

export function originHostFromRequest(req: Request): string | null {
  const origin = req.headers.get("origin");
  if (origin && origin !== "null") {
    try { return new URL(origin).hostname.toLowerCase(); } catch {}
  }
  const referer = req.headers.get("referer");
  if (referer) {
    try { return new URL(referer).hostname.toLowerCase(); } catch {}
  }
  return null;
}

export function platformHost(req: Request): string {
  const env = process.env as Record<string, string | undefined>;
  const configured = env.NEXT_PUBLIC_SITE_URL || env.NEXT_PUBLIC_BASE_URL || "https://botler.help";
  try {
    if (configured) return new URL(configured.includes("://") ? configured : `https://${configured}`).hostname.toLowerCase();
  } catch {}
  const host = req.headers.get("host") || req.headers.get("x-forwarded-host") || "";
  return host.split(":")[0].toLowerCase();
}

export function frameAncestorsForDomains(domains: string[]): string {
  // `*` only matches network schemes (http/https/ws/wss); local test pages opened
  // via file:// need an explicit file: source or Chrome blocks the iframe.
  if (!domains.length) return "* file:";
  const list: string[] = ["'self'"];
  for (const d of domains) {
    if (d.startsWith("*.")) {
      const base = d.slice(2);
      list.push(`https://${base}`, `https://*.${base}`, `http://${base}`, `http://*.${base}`);
    } else {
      list.push(`https://${d}`, `https://www.${d}`, `http://${d}`, `http://www.${d}`);
    }
  }
  return list.join(" ");
}

// PoW helpers (challenge signed with HMAC to prevent precomputation/forgery).
function powKey(): Buffer {
  const raw = process.env.WIDGET_SIGNING_KEY || process.env.SECRETS_ENCRYPTION_KEY || process.env.JWT_SECRET || "";
  return createHash("sha256").update(`${raw || "insecure-dev"}:pow`).digest();
}

export function createPowChallenge(difficulty = 3): { challenge: string; difficulty: number } {
  const ts = Date.now().toString(36);
  const nonce = randomBytes(8).toString("hex");
  const sig = createHmac("sha256", powKey()).update(`${ts}.${nonce}.${difficulty}`).digest("base64url").slice(0, 16);
  return { challenge: `${ts}.${nonce}.${difficulty}.${sig}`, difficulty };
}

export function verifyPow(challenge: string, nonce: string, minDifficulty = 3): boolean {
  if (!challenge || !nonce || nonce.length > 64) return false;
  const parts = challenge.split(".");
  if (parts.length !== 4) return false;
  const [tsB36, rand, diffStr, sig] = parts;
  const diff = Number(diffStr);
  if (!Number.isFinite(diff) || diff < minDifficulty || diff > 5) return false;
  const ts = parseInt(tsB36, 36);
  if (!Number.isFinite(ts) || Math.abs(Date.now() - ts) > 5 * 60_000) return false;
  const expected = createHmac("sha256", powKey()).update(`${tsB36}.${rand}.${diff}`).digest("base64url").slice(0, 16);
  if (expected !== sig) return false;
  const hash = createHash("sha256").update(`${challenge}:${nonce}`).digest("hex");
  return hash.startsWith("0".repeat(minDifficulty));
}

export function parseJsonObject<T = any>(raw: string | null | undefined): T {
  try {
    const v = JSON.parse(raw || "{}");
    return v && typeof v === "object" && !Array.isArray(v) ? (v as T) : ({} as T);
  } catch {
    return {} as T;
  }
}
