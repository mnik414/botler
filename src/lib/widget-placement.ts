// Smart FAB placement helpers: sanitize the compact page-layout outline sent
// by the widget loader, score the four allowed corners against fixed/sticky
// (non-moving) UI only, and ask the tenant's AI provider to choose one corner
// (with heuristic fallback). Scrollable in-flow content is intentionally
// ignored: only viewport-anchored elements such as bottom sheets, sticky
// headers, cookie banners and floating buttons can cover the FAB.
import { createHash } from "node:crypto";
import { AVATAR_CORNER_IDS, type AvatarCorner } from "@/lib/avatar/config";
import { resolveProviderChain } from "@/lib/ai-providers";
import { callLLMWithFallback, type LLMMessage } from "@/lib/llm-providers";
import { getPlatformSettings } from "@/lib/config";
import { logger } from "@/lib/logger";
import { decidePlacementCorner, resolveDecisionProvider } from "@/lib/decision-provider";

export interface PlacementRect { x: number; y: number; w: number; h: number }
export interface PlacementRegion extends PlacementRect { tag: string; pos: string; role: string; label: string }
export interface PlacementControl extends PlacementRect { kind: string; label: string; pos: string }
export interface PlacementLayout {
  viewport: { w: number; h: number };
  fabSize: number;
  regions: PlacementRegion[];
  controls: PlacementControl[];
}

export interface ParsedPlacement {
  kind: "corner";
  placement: string;
  corner: AvatarCorner;
}

export interface PlacementCandidateInfo {
  id: string;
  kind: "corner";
  placement: string;
  label: string;
  side: "left" | "right";
  corner: AvatarCorner;
  risk: number;
  clearance: number;
  overlaps: number;
  box: PlacementRect;
  preference: number;
}

export const PLACEMENT_MARGIN = 16;
const PLACEMENT_CACHE_VERSION = 2;
const HEURISTIC_MAX_AGE_MS = 15 * 60_000;
const ALLOWED_POSITIONS = ["fixed", "sticky", "static", "absolute", "relative"];

// Smart placement only ever chooses one of these four corners. Right-hand
// corners always come before left-hand corners (right-handed reach), and on
// the same side the conventional bottom corner comes before the top corner.
const CORNER_PREFERENCE_ORDER: readonly AvatarCorner[] = ["bottom-right", "top-right", "bottom-left", "top-left"];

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

function cleanPos(v: unknown): string {
  const s = String(v || "").toLowerCase();
  return ALLOWED_POSITIONS.includes(s) ? s : "static";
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
        pos: cleanPos(r.pos),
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
      controls.push({
        ...rect,
        kind: cleanText(c.kind, 20).toLowerCase() || "control",
        label: cleanText(c.label, 60),
        pos: cleanPos(c.pos),
      });
    }
  }
  return { viewport, fabSize, regions, controls };
}

export function placementFingerprint(layout: PlacementLayout, preference = ""): string {
  // Versioned so stale caches from the old "anywhere" placement algorithm are
  // never reused.
  return createHash("sha256")
    .update(JSON.stringify([PLACEMENT_CACHE_VERSION, layout, preference]))
    .digest("hex")
    .slice(0, 32);
}

export function isValidCorner(v: unknown): v is AvatarCorner {
  return typeof v === "string" && (AVATAR_CORNER_IDS as readonly string[]).includes(v);
}

export function defaultCornerForSide(position: "left" | "right"): AvatarCorner {
  return position === "right" ? "bottom-right" : "bottom-left";
}

// Smart placement always prefers the right side of the screen for right-handed
// reach. A left corner is only selected when both right corners are blocked or
// clearly worse because of fixed/sticky UI. An explicit manual left setting
// still controls non-smart placement, but smart auto-placement stays right-first.
export function preferredPlacementSide(position: "left" | "right", explicit: boolean, viewportWidth: number): "left" | "right" {
  void position;
  void explicit;
  void viewportWidth;
  return "right";
}

export function parsePlacementValue(v: unknown, layout?: PlacementLayout): ParsedPlacement | null {
  void layout;
  if (isValidCorner(v)) return { kind: "corner", placement: v, corner: v };
  return null;
}

export function isValidPlacement(v: unknown, layout?: PlacementLayout): boolean {
  return !!parsePlacementValue(v, layout);
}

function cornerPreferenceRank(corner: AvatarCorner): number {
  const i = CORNER_PREFERENCE_ORDER.indexOf(corner);
  return i < 0 ? CORNER_PREFERENCE_ORDER.length : i;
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

function isAnchoredPos(pos: string): boolean {
  return pos === "fixed" || pos === "sticky";
}

function isDialogRegion(r: PlacementRegion): boolean {
  return r.role === "dialog" || r.role === "alertdialog" || r.tag === "dialog";
}

function regionWeight(r: PlacementRegion): number {
  // Scrollable in-flow content is not an obstacle for the FAB.
  if (!isAnchoredPos(r.pos) && !isDialogRegion(r)) return 0;
  return isDialogRegion(r) ? 5 : 4;
}

function controlWeight(c: PlacementControl): number {
  // Only fixed/sticky (non-moving) controls matter; buttons that scroll with
  // the page are ignored.
  return isAnchoredPos(c.pos) ? 5 : 0;
}

function scoreBox(box: PlacementRect, layout: PlacementLayout): { risk: number; overlaps: number; clearance: number } {
  const fabArea = Math.max(1, layout.fabSize * layout.fabSize);
  let risk = 0;
  let overlaps = 0;
  let totalWeight = 0;
  for (const r of layout.regions) {
    const weight = regionWeight(r);
    if (weight <= 0) continue;
    totalWeight += weight;
    const ratio = overlapArea(box, r) / fabArea;
    if (ratio > 0.01) { overlaps++; risk += ratio * weight; }
  }
  for (const c of layout.controls) {
    const weight = controlWeight(c);
    if (weight <= 0) continue;
    totalWeight += weight;
    const ratio = overlapArea(box, c) / fabArea;
    if (ratio > 0.01) { overlaps++; risk += ratio * weight; }
  }
  const clearance = totalWeight > 0 ? Math.max(0, Math.min(1, 1 - risk / Math.max(1, totalWeight * 0.55))) : 1;
  return { risk: Number(risk.toFixed(4)), overlaps, clearance: Number(clearance.toFixed(3)) };
}

export function scorePlacementCorners(layout: PlacementLayout, preferred?: AvatarCorner): Array<PlacementCandidateInfo & { corner: AvatarCorner }> {
  void preferred;
  const raw = CORNER_PREFERENCE_ORDER.map((corner) => {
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
      preference: cornerPreferenceRank(corner),
    };
  });
  // Lower overlap risk always wins; ties are resolved right-first, bottom-first.
  raw.sort((a, b) => a.risk - b.risk || a.preference - b.preference);
  return raw;
}

export function collectPlacementCandidates(layout: PlacementLayout, preferred?: AvatarCorner): PlacementCandidateInfo[] {
  return scorePlacementCorners(layout, preferred).map((c, i) => ({ ...c, id: `c${i}` }));
}

export function heuristicPlacement(layout: PlacementLayout, preferred?: AvatarCorner): { placement: string; reason: string; scores: Array<PlacementCandidateInfo & { corner: AvatarCorner }> } {
  const scores = scorePlacementCorners(layout, preferred);
  const best = scores[0];
  return {
    placement: best.placement,
    reason: `heuristic: clearest corner (risk ${best.risk})`,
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

const PLACEMENT_SYSTEM_PROMPT = `You choose the best position for a floating assistant button (FAB) on a webpage so it does not cover fixed UI.
You may ONLY choose one of four corner positions: "top-left", "top-right", "bottom-left", or "bottom-right".
You receive a compact, sanitized layout outline: viewport size, FAB size, and the fixed/sticky (non-moving) regions and controls currently visible in the viewport, with bounding boxes in viewport pixels. Scrollable in-flow page content is NOT included and must be ignored.
Four corner candidates are provided, each with an id, corner placement, x/y top-left, and overlap risk (lower is better; 0 means no overlap with fixed UI).
Rules, in order:
1. Never overlap fixed/sticky UI such as bottom sheets, sticky headers, navigation bars, cookie banners, dialogs, or fixed floating buttons when a clear corner exists. For example, if a fixed bottom sheet blocks the bottom corners, choose a top corner.
2. Prefer a right-side corner over a left-side corner for right-handed reach whenever the right corner is equally clear. Never choose a left corner when a right corner has the same or lower risk.
3. On the same side prefer the bottom corner over the top corner.
Reply with ONLY a valid JSON object, no markdown:
{"placement":"top-right","reason":"one short sentence"}`;

export function parsePlacementReply(
  content: string,
  allowed: AvatarCorner[],
  options?: { candidates?: PlacementCandidateInfo[]; layout?: PlacementLayout }
): { placement: string; reason: string } | null {
  const raw = String(content || "");
  const candidates = options?.candidates || [];
  const defaultReason = "AI selected the clearest corner";
  const allowedCorners = allowed.filter(isValidCorner);
  const acceptCorner = (corner: unknown): string | null =>
    isValidCorner(corner) && allowedCorners.includes(corner) ? corner : null;
  let obj: any = null;
  try { obj = JSON.parse(raw.trim()); } catch {
    const m = raw.match(/\{[\s\S]*\}/);
    if (m) { try { obj = JSON.parse(m[0]); } catch {} }
  }
  if (obj && typeof obj === "object") {
    const reason = cleanText(obj.reason, 180) || defaultReason;
    // Candidate id reference (candidates are always the four corners).
    const candRef = obj.candidate ?? obj.id;
    if (candRef !== undefined && candRef !== null) {
      const found = candidates.find((c) => c.id === String(candRef) || c.placement === String(candRef) || c.label === String(candRef));
      const corner = found ? acceptCorner(found.corner) : null;
      if (corner) return { placement: corner, reason };
    }
    const pv = obj.placement;
    const direct = acceptCorner(pv);
    if (direct) return { placement: direct, reason };
    if (typeof pv === "string") {
      const found = candidates.find((c) => c.id === pv || c.placement === pv);
      const corner = found ? acceptCorner(found.corner) : null;
      if (corner) return { placement: corner, reason };
    }
  }
  // Tolerate providers that wrap the JSON or return a bare corner token.
  const lower = raw.toLowerCase();
  for (const c of allowedCorners) {
    if (lower.includes(`"placement"`) && lower.includes(`"${c}"`)) return { placement: c, reason: defaultReason };
  }
  for (const c of allowedCorners) {
    if (new RegExp(`(^|[^a-z-])${c}([^a-z-]|$)`).test(lower)) return { placement: c, reason: defaultReason };
  }
  const candMatch = raw.match(/\bc\d{1,3}\b/i);
  if (candMatch) {
    const found = candidates.find((c) => c.id.toLowerCase() === candMatch[0].toLowerCase());
    const corner = found ? acceptCorner(found.corner) : null;
    if (corner) return { placement: corner, reason: defaultReason };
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
  const preferredSide: "left" | "right" = "right";

  const candidates = collectPlacementCandidates(layout, preferred);
  const compactRegions = layout.regions
    .filter((r) => isAnchoredPos(r.pos) || isDialogRegion(r))
    .slice(0, 24)
    .map((r) => `${r.tag}${isAnchoredPos(r.pos) ? `:${r.pos}` : ""}${r.role ? `:${r.role}` : ""}${r.label ? ` "${r.label}"` : ""} @${r.x},${r.y} ${r.w}x${r.h}`);
  const compactControls = layout.controls
    .filter((c) => isAnchoredPos(c.pos))
    .slice(0, 32)
    .map((c) => `${c.kind}${c.label ? ` "${c.label}"` : ""} @${c.x},${c.y} ${c.w}x${c.h}`);
  const payload = {
    preferredSide,
    allowedCorners: [...CORNER_PREFERENCE_ORDER],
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

  // Cheap decision model: choose the corner with calibrated choice probabilities.
  const decisionProvider = await resolveDecisionProvider(tenantId).catch(() => null);
  if (decisionProvider) {
    try {
      const choices: Record<string, string> = {};
      for (const c of candidates) {
        choices[c.placement] = `${c.placement} (${c.side} side): overlap risk ${c.risk.toFixed(2)}, overlaps ${c.overlaps}, clearance ${Math.round(c.clearance)}px`;
      }
      const state = JSON.stringify({
        preferredSide,
        preferredOrder: [...CORNER_PREFERENCE_ORDER],
        path: cleanText(input.path, 180),
        title: cleanText(input.title, 100),
        viewport: layout.viewport,
        fabSize: layout.fabSize,
        candidates: candidates.map((c) => ({
          placement: c.placement,
          side: c.side,
          risk: Number(c.risk.toFixed(2)),
          overlaps: c.overlaps,
          clearance: Math.round(c.clearance),
        })),
        fixedRegions: compactRegions.slice(0, 12),
        fixedControls: compactControls.slice(0, 12),
      });
      const dec = await decidePlacementCorner(decisionProvider, state.slice(0, 12000), choices);
      if (dec) {
        const chosen = candidates.find((c) => c.placement === dec.choice || c.id === dec.choice || c.label === dec.choice);
        if (chosen) {
          const bestRisk = candidates[0]?.risk ?? 0;
          const bestRightRisk = Math.min(...candidates.filter((c) => c.side === "right").map((c) => c.risk));
          const spatialOk = chosen.risk <= bestRisk + 1e-9 && (chosen.side === "right" || !(bestRightRisk <= chosen.risk + 1e-9));
          if (spatialOk) {
            return {
              placement: chosen.placement,
              reason: `decision model (${dec.model})`,
              tokens: dec.tokens,
              model: dec.model,
              providerId: dec.providerId,
              scores: candidates,
            };
          }
        }
      }
    } catch (e: any) {
      logger.warn("widget placement decision model failed — falling back to main model", { tenantId, error: e?.message || String(e) });
    }
  }

  const chain = await resolveProviderChain(tenantId, agent?.aiProviderId, agent?.modelOverride).catch(() => []);
  if (!chain.length) return null;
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
    const parsed = parsePlacementReply(res.content || "", [...CORNER_PREFERENCE_ORDER], { candidates, layout });
    if (!parsed) return null;
    const chosen = candidates.find((c) => c.placement === parsed.placement);
    if (!chosen) return null;
    // Enforce the spatial guarantees even if the model disobeys the prompt:
    // never accept a corner with more fixed-UI overlap than the clearest one,
    // and never accept a left corner when a right corner is at least as clear.
    const bestRisk = candidates[0]?.risk ?? 0;
    if (chosen.risk > bestRisk + 1e-9) return null;
    if (chosen.side === "left") {
      const bestRightRisk = Math.min(...candidates.filter((c) => c.side === "right").map((c) => c.risk));
      if (bestRightRisk <= chosen.risk + 1e-9) return null;
    }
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
