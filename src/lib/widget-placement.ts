// Smart FAB placement helpers: sanitize the compact page-layout outline sent
// by the widget loader, compute a deterministic clearance heuristic over
// corners + free points across the viewport, and ask the tenant's AI provider
// to choose the best position (with heuristic fallback).
import { createHash } from "node:crypto";
import { AVATAR_CORNER_IDS, type AvatarCorner } from "@/lib/avatar/config";
import { resolveProviderChain } from "@/lib/ai-providers";
import { callLLMWithFallback, type LLMMessage } from "@/lib/llm-providers";
import { getPlatformSettings } from "@/lib/config";
import { logger } from "@/lib/logger";

export interface PlacementRect { x: number; y: number; w: number; h: number }
export interface PlacementRegion extends PlacementRect { tag: string; pos: string; role: string; label: string }
export interface PlacementControl extends PlacementRect { kind: string; label: string }
export interface PlacementLayout {
  viewport: { w: number; h: number };
  fabSize: number;
  regions: PlacementRegion[];
  controls: PlacementControl[];
}

export interface PlacementPoint { x: number; y: number }
export interface ParsedPlacement {
  kind: "corner" | "point";
  placement: string;
  corner?: AvatarCorner;
  x?: number;
  y?: number;
}

export interface PlacementCandidateInfo {
  id: string;
  kind: "corner" | "edge" | "control" | "grid";
  placement: string;
  label: string;
  side: "left" | "right";
  corner?: AvatarCorner;
  risk: number;
  clearance: number;
  overlaps: number;
  box: PlacementRect;
  preference: number;
}

export const PLACEMENT_MARGIN = 16;
const HEURISTIC_MAX_AGE_MS = 15 * 60_000;
const POINT_RE = /^point:(-?\d+):(-?\d+)$/;

function clampInt(v: unknown, min: number, max: number, fallback: number): number {
  const n = typeof v === "number" ? v : Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n)));
}

function cleanText(v: unknown, max: number): string {
  return String(v ?? "").replace(/[\u0000-\u001f<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
}

function cleanRect(obj: any): PlacementRect {
  return {
    x: clampInt(obj?.x, -2000, 10000, 0),
    y: clampInt(obj?.y, -2000, 10000, 0),
    w: clampInt(obj?.w, 0, 10000, 0),
    h: clampInt(obj?.h, 0, 10000, 0),
  };
}

export function sanitizePlacementLayout(raw: any): PlacementLayout {
  const src = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
  const vp = src.viewport && typeof src.viewport === "object" ? src.viewport : {};
  const viewport = { w: clampInt(vp.w, 200, 6000, 1280), h: clampInt(vp.h, 200, 6000, 800) };
  const fabSize = clampInt(src.fabSize, 32, 220, 64);
  const regions: PlacementRegion[] = [];
  if (Array.isArray(src.regions)) {
    for (const r of src.regions.slice(0, 28)) {
      if (!r || typeof r !== "object") continue;
      const rect = cleanRect(r);
      if (rect.w < 4 || rect.h < 4) continue;
      regions.push({
        ...rect,
        tag: cleanText(r.tag, 20).toLowerCase() || "div",
        pos: ["fixed", "sticky", "static", "absolute", "relative"].includes(String(r.pos)) ? String(r.pos) : "static",
        role: cleanText(r.role, 24).toLowerCase(),
        label: cleanText(r.label, 60),
      });
    }
  }
  const controls: PlacementControl[] = [];
  if (Array.isArray(src.controls)) {
    for (const c of src.controls.slice(0, 40)) {
      if (!c || typeof c !== "object") continue;
      const rect = cleanRect(c);
      if (rect.w < 4 || rect.h < 4) continue;
      controls.push({ ...rect, kind: cleanText(c.kind, 20).toLowerCase() || "control", label: cleanText(c.label, 60) });
    }
  }
  return { viewport, fabSize, regions, controls };
}

export function placementFingerprint(layout: PlacementLayout, preference = ""): string {
  return createHash("sha256").update(preference ? JSON.stringify([layout, preference]) : JSON.stringify(layout)).digest("hex").slice(0, 32);
}

export function isValidCorner(v: unknown): v is AvatarCorner {
  return typeof v === "string" && (AVATAR_CORNER_IDS as readonly string[]).includes(v);
}

export function defaultCornerForSide(position: "left" | "right"): AvatarCorner {
  return position === "right" ? "bottom-right" : "bottom-left";
}

// When no position is configured, prefer the right side on mobile (easier
// right-handed reach). An explicit left/right setting always wins; this is a
// preference for smart placement, not a hard constraint.
export function preferredPlacementSide(position: "left" | "right", explicit: boolean, viewportWidth: number): "left" | "right" {
  if (explicit) return position === "right" ? "right" : "left";
  return viewportWidth <= 768 ? "right" : position === "right" ? "right" : "left";
}

export function placementPointString(x: number, y: number): string {
  return `point:${Math.round(x)}:${Math.round(y)}`;
}

export function clampPlacementPoint(layout: PlacementLayout, x: unknown, y: unknown): PlacementPoint {
  const maxX = Math.max(0, layout.viewport.w - layout.fabSize - PLACEMENT_MARGIN);
  const maxY = Math.max(0, layout.viewport.h - layout.fabSize - PLACEMENT_MARGIN);
  return {
    x: clampInt(x, PLACEMENT_MARGIN, Math.max(PLACEMENT_MARGIN, maxX), PLACEMENT_MARGIN),
    y: clampInt(y, PLACEMENT_MARGIN, Math.max(PLACEMENT_MARGIN, maxY), PLACEMENT_MARGIN),
  };
}

export function parsePlacementValue(v: unknown, layout?: PlacementLayout): ParsedPlacement | null {
  if (isValidCorner(v)) return { kind: "corner", placement: v, corner: v };
  if (v && typeof v === "object" && !Array.isArray(v)) {
    const o = v as any;
    if (Number.isFinite(Number(o.x)) && Number.isFinite(Number(o.y))) {
      const p = layout ? clampPlacementPoint(layout, o.x, o.y) : { x: Math.round(Number(o.x)), y: Math.round(Number(o.y)) };
      return { kind: "point", placement: placementPointString(p.x, p.y), x: p.x, y: p.y };
    }
    return null;
  }
  if (typeof v === "string") {
    const m = POINT_RE.exec(v.trim());
    if (m) {
      const rawX = Number(m[1]);
      const rawY = Number(m[2]);
      if (!Number.isFinite(rawX) || !Number.isFinite(rawY)) return null;
      const p = layout ? clampPlacementPoint(layout, rawX, rawY) : { x: Math.round(rawX), y: Math.round(rawY) };
      const max = layout ? Math.max(layout.viewport.w, layout.viewport.h) + layout.fabSize + 2000 : 20000;
      if (Math.abs(p.x) > max || Math.abs(p.y) > max) return null;
      return { kind: "point", placement: placementPointString(p.x, p.y), x: p.x, y: p.y };
    }
  }
  return null;
}

export function isValidPlacement(v: unknown, layout?: PlacementLayout): boolean {
  return !!parsePlacementValue(v, layout);
}

function cornerOrder(preferred: AvatarCorner): AvatarCorner[] {
  const right = preferred.endsWith("right");
  const preferredBottom = preferred.startsWith("bottom");
  const order: AvatarCorner[] = [];
  const push = (c: AvatarCorner) => { if (!order.includes(c)) order.push(c); };
  push(preferred);
  push(`${preferredBottom ? "bottom" : "top"}-${right ? "left" : "right"}`);
  push(`${preferredBottom ? "top" : "bottom"}-${right ? "right" : "left"}`);
  push(`${preferredBottom ? "top" : "bottom"}-${right ? "left" : "right"}`);
  return order;
}

export function cornerBox(corner: AvatarCorner, layout: PlacementLayout): PlacementRect {
  const { w, h } = layout.viewport;
  const s = layout.fabSize;
  return {
    x: corner.endsWith("right") ? Math.max(0, w - s - PLACEMENT_MARGIN) : PLACEMENT_MARGIN,
    y: corner.startsWith("top") ? PLACEMENT_MARGIN : Math.max(0, h - s - PLACEMENT_MARGIN),
    w: s,
    h: s,
  };
}

function overlapArea(a: PlacementRect, b: PlacementRect): number {
  const x = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x));
  const y = Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
  return x * y;
}

function regionWeight(r: PlacementRegion): number {
  if (r.pos === "fixed" || r.pos === "sticky") return 4;
  if (r.role === "dialog" || r.role === "alertdialog") return 3;
  if (r.tag === "dialog") return 3;
  if (["header", "footer", "nav", "aside"].includes(r.tag) || ["banner", "navigation", "contentinfo", "complementary"].includes(r.role)) return 2.2;
  return 1.6;
}

function scoreBox(box: PlacementRect, layout: PlacementLayout): { risk: number; overlaps: number; clearance: number } {
  const fabArea = Math.max(1, layout.fabSize * layout.fabSize);
  let risk = 0;
  let overlaps = 0;
  let totalWeight = 0;
  for (const r of layout.regions) {
    const weight = regionWeight(r);
    totalWeight += weight;
    const ratio = overlapArea(box, r) / fabArea;
    if (ratio > 0.01) { overlaps++; risk += ratio * weight; }
  }
  for (const c of layout.controls) {
    const ratio = overlapArea(box, c) / fabArea;
    if (ratio > 0.01) { overlaps++; risk += ratio * 2.4; }
    totalWeight += 2.4;
  }
  const clearance = totalWeight > 0 ? Math.max(0, Math.min(1, 1 - risk / Math.max(1, totalWeight * 0.55))) : 1;
  return { risk: Number(risk.toFixed(4)), overlaps, clearance: Number(clearance.toFixed(3)) };
}

export function scorePlacementCorners(layout: PlacementLayout, preferred: AvatarCorner): Array<PlacementCandidateInfo & { corner: AvatarCorner }> {
  const raw = cornerOrder(preferred).map((corner, index) => {
    const box = cornerBox(corner, layout);
    const scored = scoreBox(box, layout);
    return {
      id: `corner:${corner}`,
      kind: "corner" as const,
      placement: corner,
      label: `corner ${corner}`,
      side: corner.endsWith("right") ? "right" as const : "left" as const,
      corner,
      risk: scored.risk,
      clearance: scored.clearance,
      overlaps: scored.overlaps,
      box,
      preference: index,
    };
  });
  // Preserve the preferred order for ties (Array.sort is stable in Node 22).
  raw.sort((a, b) => a.risk - b.risk);
  return raw;
}

function controlLabel(c: PlacementControl): string {
  return c.label ? `${c.kind} "${c.label}"` : c.kind;
}

export function collectPlacementCandidates(layout: PlacementLayout, preferred: AvatarCorner): PlacementCandidateInfo[] {
  const { w: vw, h: vh } = layout.viewport;
  const s = layout.fabSize;
  const minX = PLACEMENT_MARGIN;
  const minY = PLACEMENT_MARGIN;
  const maxX = Math.max(minX, vw - s - PLACEMENT_MARGIN);
  const maxY = Math.max(minY, vh - s - PLACEMENT_MARGIN);
  const seen = new Map<string, PlacementCandidateInfo>();
  const out: PlacementCandidateInfo[] = [];
  let seq = 0;

  function add(x: number, y: number, kind: PlacementCandidateInfo["kind"], label: string, corner?: AvatarCorner, preference?: number) {
    const rx = Math.max(minX, Math.min(maxX, Math.round(x)));
    const ry = Math.max(minY, Math.min(maxY, Math.round(y)));
    const key = `${rx},${ry}`;
    if (seen.has(key)) return;
    const box = { x: rx, y: ry, w: s, h: s };
    const scored = scoreBox(box, layout);
    const pref = preference ?? (kind === "corner" ? 0 : kind === "edge" ? 10 + seq : kind === "control" ? 100 + seq : 1000 + seq);
    const item: PlacementCandidateInfo = {
      id: `c${out.length}`,
      kind,
      placement: corner || placementPointString(rx, ry),
      label,
      side: rx + s / 2 >= vw / 2 ? "right" : "left",
      corner,
      risk: scored.risk,
      clearance: scored.clearance,
      overlaps: scored.overlaps,
      box,
      preference: pref,
    };
    seen.set(key, item);
    out.push(item);
    seq++;
  }

  const corners = cornerOrder(preferred);
  corners.forEach((c, i) => {
    const box = cornerBox(c, layout);
    add(box.x, box.y, "corner", `corner ${c}`, c, i);
  });

  // Edge positions (mid-right / mid-left etc.) — exactly where a map control
  // or docked panel often leaves the cleanest space.
  for (const frac of [0.2, 0.35, 0.5, 0.65, 0.8]) {
    const y = minY + (maxY - minY) * frac;
    const pct = Math.round(frac * 100);
    add(minX, y, "edge", `left edge ${pct}%`);
    add(maxX, y, "edge", `right edge ${pct}%`);
  }
  for (const frac of [0.25, 0.5, 0.75]) {
    const x = minX + (maxX - minX) * frac;
    const pct = Math.round(frac * 100);
    add(x, minY, "edge", `top edge ${pct}%`);
    add(x, maxY, "edge", `bottom edge ${pct}%`);
  }

  // Control-adjacent candidates: directly above/below/beside real buttons.
  const gap = 8;
  for (const c of layout.controls.slice(0, 32)) {
    const name = controlLabel(c);
    add(c.x + (c.w - s) / 2, c.y - s - gap, "control", `above ${name}`);
    add(c.x + (c.w - s) / 2, c.y + c.h + gap, "control", `below ${name}`);
    add(c.x - s - gap, c.y + (c.h - s) / 2, "control", `left of ${name}`);
    add(c.x + c.w + gap, c.y + (c.h - s) / 2, "control", `right of ${name}`);
  }

  // Coarse interior grid so genuinely free-form positions are considered.
  for (const xf of [0.2, 0.4, 0.5, 0.6, 0.8]) {
    for (const yf of [0.2, 0.35, 0.5, 0.65, 0.8]) {
      add(minX + (maxX - minX) * xf, minY + (maxY - minY) * yf, "grid", `interior ${Math.round(xf * 100)}%/${Math.round(yf * 100)}%`);
    }
  }

  // Keep the AI prompt focused: all corners, all control-adjacent and edge
  // candidates, plus the clearest interior points.
  const cornersOut = out.filter((c) => c.kind === "corner");
  const controlsOut = out.filter((c) => c.kind === "control").sort((a, b) => a.risk - b.risk || a.preference - b.preference).slice(0, 24);
  const edgesOut = out.filter((c) => c.kind === "edge");
  const gridOut = out.filter((c) => c.kind === "grid").sort((a, b) => a.risk - b.risk || a.preference - b.preference).slice(0, 10);
  const selected = [...cornersOut, ...edgesOut, ...controlsOut, ...gridOut];
  selected.sort((a, b) => {
    if (Math.abs(a.risk - b.risk) > 1e-9) return a.risk - b.risk;
    const ac = a.kind === "corner" ? 0 : 1;
    const bc = b.kind === "corner" ? 0 : 1;
    if (ac !== bc) return ac - bc;
    return a.preference - b.preference;
  });
  selected.forEach((c, i) => { c.id = `c${i}`; });
  return selected;
}

export function heuristicPlacement(layout: PlacementLayout, preferred: AvatarCorner): { placement: string; reason: string; scores: Array<PlacementCandidateInfo & { corner: AvatarCorner }> } {
  // The deterministic fallback stays corner-based (predictable and cheap);
  // free-point / control-adjacent candidates are offered to the AI chooser.
  const scores = scorePlacementCorners(layout, preferred);
  const best = scores[0];
  return {
    placement: best.placement,
    reason: `heuristic: lowest overlap risk (${best.risk})`,
    scores,
  };
}

export interface PlacementAiAgent {
  aiProviderId?: string | null;
  model?: string | null;
  modelOverride?: string | null;
  name?: string;
}

export interface PlacementAiResult {
  placement: string;
  reason: string;
  tokens: number;
  model?: string;
  providerId?: string;
  scores: PlacementCandidateInfo[];
}

const PLACEMENT_SYSTEM_PROMPT = `You choose the best position for a floating assistant button (FAB) on a webpage so it does not cover important UI.
You receive a compact, sanitized layout outline: viewport size, FAB size, notable regions (fixed/sticky bars, bottom sheets, headers, nav, footers, cookie banners, floating widgets, dialogs) and interactive controls, with bounding boxes in viewport pixels. Candidate positions across the entire page are provided, each with an id, placement, label, side, x/y top-left, and overlap risk/clearance (lower risk = less overlap).
You are NOT limited to screen corners. Prefer ANY position with the least overlap — for example mid-right just above a map/location button, beside a bottom sheet, etc. Avoid covering fixed/sticky UI, cookie banners, floating widgets, navigation bars, and primary action buttons.
Horizontal preference: respect the requested preferredSide when overlap/clearance is comparable — use the configured left/right position if set, otherwise prefer the right side on mobile (easier right-handed reach). This is a preference, never a hard constraint: if the preferred side is blocked or clearly worse, choose the better side instead. If the page is empty, keep the preferred corner.
Reply with ONLY a valid JSON object, no markdown:
- choose a candidate: {"candidate":"c12","reason":"one short sentence"}
- or choose raw coordinates (top-left of FAB): {"x":1130,"y":320,"reason":"one short sentence"}
- or choose a corner: {"placement":"top-right","reason":"one short sentence"}`;

export function parsePlacementReply(
  content: string,
  allowed: AvatarCorner[],
  options?: { candidates?: PlacementCandidateInfo[]; layout?: PlacementLayout }
): { placement: string; reason: string } | null {
  const raw = String(content || "");
  const candidates = options?.candidates || [];
  const layout = options?.layout;
  const defaultReason = "AI selected the clearest position";
  let obj: any = null;
  try { obj = JSON.parse(raw.trim()); } catch {
    const m = raw.match(/\{[\s\S]*\}/);
    if (m) { try { obj = JSON.parse(m[0]); } catch {} }
  }
  if (obj && typeof obj === "object") {
    const reason = cleanText(obj.reason, 180) || defaultReason;
    // Candidate id reference
    const candRef = obj.candidate ?? obj.id;
    if (candRef !== undefined && candRef !== null) {
      const found = candidates.find((c) => c.id === String(candRef) || c.placement === String(candRef) || c.label === String(candRef));
      if (found) return { placement: found.placement, reason };
    }
    // Explicit x/y coordinates (either top-level or inside placement)
    const objXY = obj.x !== undefined && obj.y !== undefined ? obj : obj.placement && typeof obj.placement === "object" ? obj.placement : null;
    if (objXY && Number.isFinite(Number(objXY.x)) && Number.isFinite(Number(objXY.y))) {
      const parsed = parsePlacementValue({ x: Number(objXY.x), y: Number(objXY.y) }, layout);
      if (parsed) return { placement: parsed.placement, reason };
    }
    const pv = obj.placement;
    if (isValidCorner(pv) && allowed.includes(pv)) return { placement: pv, reason };
    if (typeof pv === "string" && POINT_RE.test(pv.trim())) {
      const parsed = parsePlacementValue(pv, layout);
      if (parsed) return { placement: parsed.placement, reason };
    }
    if (typeof pv === "string") {
      const found = candidates.find((c) => c.id === pv || c.placement === pv);
      if (found) return { placement: found.placement, reason };
    }
  }
  // Tolerate providers that wrap the JSON or return a bare token.
  const lower = raw.toLowerCase();
  const pointMatch = raw.match(/point:-?\d+:-?\d+/i);
  if (pointMatch) {
    const parsed = parsePlacementValue(pointMatch[0], layout);
    if (parsed) return { placement: parsed.placement, reason: defaultReason };
  }
  for (const c of allowed) {
    if (lower.includes(`"placement"`) && lower.includes(`"${c}"`)) return { placement: c, reason: defaultReason };
  }
  for (const c of allowed) {
    if (new RegExp(`(^|[^a-z-])${c}([^a-z-]|$)`).test(lower)) return { placement: c, reason: defaultReason };
  }
  const candMatch = raw.match(/\bc\d{1,3}\b/i);
  if (candMatch) {
    const found = candidates.find((c) => c.id.toLowerCase() === candMatch[0].toLowerCase());
    if (found) return { placement: found.placement, reason: defaultReason };
  }
  return null;
}

export async function choosePlacementWithAi(input: {
  tenantId: string;
  agent?: PlacementAiAgent | null;
  layout: PlacementLayout;
  preferred: AvatarCorner;
  preferredSide?: "left" | "right";
  path?: string;
  title?: string;
}): Promise<PlacementAiResult | null> {
  const { tenantId, agent, layout, preferred } = input;
  const preferredSide = input.preferredSide || (preferred.endsWith("right") ? "right" : "left");
  const chain = await resolveProviderChain(tenantId, agent?.aiProviderId, agent?.modelOverride).catch(() => []);
  if (!chain.length) return null;

  const candidates = collectPlacementCandidates(layout, preferred);
  const compactRegions = layout.regions.slice(0, 24).map((r) => `${r.tag}${r.pos === "fixed" || r.pos === "sticky" ? `:${r.pos}` : ""}${r.role ? `:${r.role}` : ""}${r.label ? ` "${r.label}"` : ""} @${r.x},${r.y} ${r.w}x${r.h}`);
  const compactControls = layout.controls.slice(0, 32).map((c) => `${c.kind}${c.label ? ` "${c.label}"` : ""} @${c.x},${c.y} ${c.w}x${c.h}`);
  const payload = {
    preferredCorner: preferred,
    preferredSide,
    path: cleanText(input.path, 180),
    title: cleanText(input.title, 100),
    viewport: layout.viewport,
    fabSize: layout.fabSize,
    candidates: candidates.map((c) => ({
      id: c.id, placement: c.placement, kind: c.kind, label: c.label, side: c.side,
      x: c.box.x, y: c.box.y, risk: c.risk, clearance: c.clearance, overlaps: c.overlaps,
    })),
    regions: compactRegions,
    controls: compactControls,
  };
  const messages: LLMMessage[] = [
    { role: "system", content: PLACEMENT_SYSTEM_PROMPT },
    { role: "user", content: JSON.stringify(payload).slice(0, 16000) },
  ];
  try {
    const settings = await getPlatformSettings();
    const res = await callLLMWithFallback(chain, messages, {
      temperature: 0.1,
      maxTokens: 180,
      timeoutMs: Math.max(2000, Math.min(6000, settings.chatTimeoutMs || 5000)),
    });
    const parsed = parsePlacementReply(res.content || "", candidates.map((c) => c.corner).filter((c): c is AvatarCorner => !!c), { candidates, layout });
    if (!parsed) return null;
    return {
      placement: parsed.placement,
      reason: parsed.reason,
      tokens: res.tokens || 0,
      model: res.model,
      providerId: res.providerId,
      scores: candidates,
    };
  } catch (e: any) {
    logger.warn("widget placement AI failed — using heuristic", { tenantId, error: e?.message || String(e) });
    return null;
  }
}

export function placementCacheMaxAge(source: string, updatedAt: Date): number {
  return source === "ai" ? Number.POSITIVE_INFINITY : HEURISTIC_MAX_AGE_MS - (Date.now() - updatedAt.getTime());
}
