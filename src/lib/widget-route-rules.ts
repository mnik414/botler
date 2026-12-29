// Client-safe route-based widget placement rules. Stored inside a tenant's
// widgetSettingsJson and shared by the dashboard, settings parser and tests.

export const WIDGET_ROUTE_CORNERS = ["bottom-left", "bottom-right"] as const;
export type WidgetRouteCorner = (typeof WIDGET_ROUTE_CORNERS)[number];

export const WIDGET_ROUTE_RULES_MAX = 30;
export const WIDGET_ROUTE_MARGIN_X_MAX = 600;
export const WIDGET_ROUTE_MARGIN_Y_MAX = 800;
export const WIDGET_ROUTE_MARGIN_DEFAULT = 16;

export interface WidgetRouteRule {
  path: string;
  hidden: boolean;
  corner: WidgetRouteCorner;
  marginX: number;
  marginY: number;
}

function clampMargin(value: unknown, max: number, fallback: number): number {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(0, Math.min(max, Math.round(n)));
}

/**
 * Normalises a pathname-only route pattern. Query strings and hashes are not
 * part of route matching. Supports "*" as a wildcard and keeps a trailing
 * "/*" intact; other trailing slashes are removed.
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

export function normalizeWidgetRouteRules(input: unknown): WidgetRouteRule[] {
  if (!Array.isArray(input)) return [];
  const out: WidgetRouteRule[] = [];
  const seen = new Set<string>();
  for (const raw of input.slice(0, WIDGET_ROUTE_RULES_MAX * 2)) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) continue;
    const rule = raw as Partial<WidgetRouteRule>;
    const path = cleanWidgetRoutePath(rule.path);
    if (!path || seen.has(path)) continue;
    seen.add(path);
    out.push({
      path,
      hidden: rule.hidden === true,
      corner: rule.corner === "bottom-left" ? "bottom-left" : "bottom-right",
      marginX: clampMargin(rule.marginX, WIDGET_ROUTE_MARGIN_X_MAX, WIDGET_ROUTE_MARGIN_DEFAULT),
      marginY: clampMargin(rule.marginY, WIDGET_ROUTE_MARGIN_Y_MAX, WIDGET_ROUTE_MARGIN_DEFAULT),
    });
    if (out.length >= WIDGET_ROUTE_RULES_MAX) break;
  }
  return out;
}
