// Client-safe route-based widget placement rules. Stored inside a tenant's
// widgetSettingsJson and shared by the dashboard, settings parser and tests.

export const WIDGET_ROUTE_CORNERS = ["bottom-left", "bottom-right"] as const;
export type WidgetRouteCorner = (typeof WIDGET_ROUTE_CORNERS)[number];

export const WIDGET_ROUTE_RULES_MAX = 30;
export const WIDGET_ROUTE_MARGIN_X_MAX = 600;
export const WIDGET_ROUTE_MARGIN_Y_MAX = 800;
export const WIDGET_ROUTE_MARGIN_DEFAULT = 16;
export const WIDGET_ROUTE_WIDTH_MAX = 10000;

export interface WidgetRouteRule {
  path: string;
  // Optional query condition, e.g. "tab=progress&mode=full" (values support *).
  query: string;
  // Optional viewport width range in px (inclusive). null = no limit.
  minWidth: number | null;
  maxWidth: number | null;
  hidden: boolean;
  corner: WidgetRouteCorner;
  marginX: number;
  marginY: number;
}

export interface WidgetRouteMatchContext {
  pathname: string;
  search: string;
  width: number;
}

function clampMargin(value: unknown, max: number, fallback: number): number {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(0, Math.min(max, Math.round(n)));
}

function cleanWidth(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n) || n <= 0) return null;
  return Math.max(1, Math.min(WIDGET_ROUTE_WIDTH_MAX, Math.round(n)));
}

/**
 * Normalises a pathname-only route pattern. Query strings and hashes are
 * stripped here (use cleanWidgetRouteQuery for query conditions). Supports
 * "*" as a wildcard and keeps a trailing "/*" intact; other trailing slashes
 * are removed.
 */
export function cleanWidgetRoutePath(value: unknown): string {
  if (typeof value !== "string") return "";
  let s = value.trim();
  if (!s) return "";
  if (/^https?:\/\//i.test(s)) {
    try {
      s = new URL(s).pathname || "/";
    } catch {
      return "";
    }
  }
  const hashOrQuery = s.search(/[?#]/);
  if (hashOrQuery >= 0) s = s.slice(0, hashOrQuery);
  if (!s.startsWith("/")) s = "/" + s;
  s = s.replace(/\/{2,}/g, "/").slice(0, 200);
  if (s.length > 1 && s.endsWith("/") && !s.endsWith("/*")) s = s.slice(0, -1);
  if (!s || !/^\/[^\s<>"'`\\]*$/.test(s)) return "";
  return s;
}

export function cleanWidgetRouteQuery(value: unknown): string {
  if (typeof value !== "string") return "";
  let s = value.trim();
  if (!s) return "";
  const hash = s.indexOf("#");
  if (hash >= 0) s = s.slice(0, hash);
  if (s.startsWith("?")) s = s.slice(1);
  s = s.trim().slice(0, 200);
  if (!s) return "";
  if (/[\s<>"'`\\#]/.test(s)) return "";
  return s;
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function wildcardMatch(pattern: string, value: string): boolean {
  if (pattern === "*") return true;
  if (!pattern.includes("*")) return value === pattern;
  const parts = pattern.split("*").map(escapeRegex);
  try {
    return new RegExp(`^${parts.join(".*")}$`).test(value);
  } catch {
    return false;
  }
}

export function widgetRoutePathMatches(pattern: string, pathname: string): boolean {
  if (!pattern) return false;
  if (!pattern.includes("*")) return pathname === pattern;
  return wildcardMatch(pattern, pathname);
}

export function widgetRouteQueryMatches(pattern: string, search: string): boolean {
  const raw = cleanWidgetRouteQuery(pattern);
  if (!raw) return true;
  const actual = new URLSearchParams(search || "");
  if (raw === "*") return Array.from(actual.keys()).length > 0;
  for (const pair of raw.split("&")) {
    if (!pair) continue;
    const eq = pair.indexOf("=");
    const keyRaw = eq >= 0 ? pair.slice(0, eq) : pair;
    const valRaw = eq >= 0 ? pair.slice(eq + 1) : "";
    let key = keyRaw;
    let val = valRaw;
    try { key = decodeURIComponent(keyRaw.replace(/\+/g, " ")); } catch {}
    try { val = decodeURIComponent(valRaw.replace(/\+/g, " ")); } catch {}
    if (!key) return false;
    if (!actual.has(key)) return false;
    if (val === "*" || val === "") continue;
    const values = actual.getAll(key);
    if (!values.some((v) => wildcardMatch(val, v))) return false;
  }
  return true;
}

export function widgetRouteWidthMatches(rule: Pick<WidgetRouteRule, "minWidth" | "maxWidth">, width: number): boolean {
  if (rule.minWidth !== null && rule.minWidth !== undefined && width < rule.minWidth) return false;
  if (rule.maxWidth !== null && rule.maxWidth !== undefined && width > rule.maxWidth) return false;
  return true;
}

// Returns -1 when the rule does not match; otherwise a specificity score.
export function widgetRouteRuleScore(rule: WidgetRouteRule, ctx: WidgetRouteMatchContext): number {
  if (!rule.path || !widgetRoutePathMatches(rule.path, ctx.pathname)) return -1;
  if (!widgetRouteQueryMatches(rule.query, ctx.search)) return -1;
  if (!widgetRouteWidthMatches(rule, ctx.width)) return -1;
  const pathExact = !rule.path.includes("*");
  let score = (pathExact ? 100000 : 10000) + rule.path.replace(/\*/g, "").length * 100 + rule.path.length;
  if (rule.query) {
    const pairs = rule.query.split("&").filter(Boolean).length;
    score += 5000 + pairs * 100 + Math.min(rule.query.length, 200);
  }
  if (rule.minWidth !== null || rule.maxWidth !== null) {
    const span = (rule.maxWidth ?? WIDGET_ROUTE_WIDTH_MAX) - (rule.minWidth ?? 1);
    score += 2000 + (rule.minWidth !== null ? 300 : 0) + (rule.maxWidth !== null ? 300 : 0) - Math.min(200, Math.max(0, Math.round(span / 50)));
  }
  return score;
}

export function findBestWidgetRouteRule<T extends WidgetRouteRule>(rules: T[], ctx: WidgetRouteMatchContext): T | null {
  let best: T | null = null;
  let bestScore = -1;
  for (const rule of rules) {
    if (!rule || !rule.path) continue;
    const score = widgetRouteRuleScore(rule, ctx);
    if (score > bestScore) {
      best = rule;
      bestScore = score;
    }
  }
  return best;
}

export function normalizeWidgetRouteRules(input: unknown): WidgetRouteRule[] {
  if (!Array.isArray(input)) return [];
  const out: WidgetRouteRule[] = [];
  const seen = new Set<string>();
  for (const raw of input.slice(0, WIDGET_ROUTE_RULES_MAX * 2)) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) continue;
    const rule = raw as Partial<WidgetRouteRule>;
    let rawPath = typeof rule.path === "string" ? rule.path.trim() : "";
    let inlineQuery = "";
    const hashIdx = rawPath.indexOf("#");
    if (hashIdx >= 0) rawPath = rawPath.slice(0, hashIdx);
    const qIdx = rawPath.indexOf("?");
    if (qIdx >= 0) {
      inlineQuery = rawPath.slice(qIdx + 1);
      rawPath = rawPath.slice(0, qIdx);
    }
    const path = cleanWidgetRoutePath(rawPath);
    if (!path) continue;
    const explicitQuery = rule.query !== undefined && rule.query !== null ? String(rule.query).trim() : "";
    const query = cleanWidgetRouteQuery(explicitQuery || inlineQuery);
    const minWidth = cleanWidth(rule.minWidth);
    const maxWidth = cleanWidth(rule.maxWidth);
    const key = `${path}|${query}|${minWidth ?? ""}|${maxWidth ?? ""}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      path,
      query,
      minWidth,
      maxWidth,
      hidden: rule.hidden === true,
      corner: rule.corner === "bottom-left" ? "bottom-left" : "bottom-right",
      marginX: clampMargin(rule.marginX, WIDGET_ROUTE_MARGIN_X_MAX, WIDGET_ROUTE_MARGIN_DEFAULT),
      marginY: clampMargin(rule.marginY, WIDGET_ROUTE_MARGIN_Y_MAX, WIDGET_ROUTE_MARGIN_DEFAULT),
    });
    if (out.length >= WIDGET_ROUTE_RULES_MAX) break;
  }
  return out;
}
