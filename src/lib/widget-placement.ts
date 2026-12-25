// Smart FAB placement helpers: sanitize the compact page-layout outline sent
// by the widget loader, compute a deterministic clearance heuristic, and ask
// the tenant's AI provider to choose the best corner (with heuristic fallback).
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

export interface PlacementCandidateInfo {
  corner: AvatarCorner;
  risk: number;
  clearance: number;
  overlaps: number;
  box: PlacementRect;
}

export const PLACEMENT_MARGIN = 16;
const HEURISTIC_MAX_AGE_MS = 15 * 60_000;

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

export function placementFingerprint(layout: PlacementLayout): string {
  return createHash("sha256").update(JSON.stringify(layout)).digest("hex").slice(0, 32);
}

export function isValidCorner(v: unknown): v is AvatarCorner {
  return typeof v === "string" && (AVATAR_CORNER_IDS as readonly string[]).includes(v);
}

export function defaultCornerForSide(position: "left" | "right"): AvatarCorner {
  return position === "right" ? "bottom-right" : "bottom-left";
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

export function scorePlacementCorners(layout: PlacementLayout, preferred: AvatarCorner): PlacementCandidateInfo[] {
  const fabArea = Math.max(1, layout.fabSize * layout.fabSize);
  const raw = cornerOrder(preferred).map((corner) => {
    const box = cornerBox(corner, layout);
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
    return { corner, risk: Number(risk.toFixed(4)), clearance: Number(clearance.toFixed(3)), overlaps, box };
  });
  // Preserve the preferred order for ties (Array.sort is stable in Node 22).
  raw.sort((a, b) => a.risk - b.risk);
  return raw;
}

export function heuristicPlacement(layout: PlacementLayout, preferred: AvatarCorner): { placement: AvatarCorner; reason: string; scores: PlacementCandidateInfo[] } {
  const scores = scorePlacementCorners(layout, preferred);
  const best = scores[0];
  return {
    placement: best.corner,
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
  placement: AvatarCorner;
  reason: string;
  tokens: number;
  model?: string;
  providerId?: string;
  scores: PlacementCandidateInfo[];
}

const PLACEMENT_SYSTEM_PROMPT = `You choose the best screen corner for a floating assistant button (FAB) on a webpage so it does not cover important UI.
You receive a compact, sanitized layout outline: viewport size, FAB size, notable regions (fixed/sticky bars, headers, nav, footers, cookie/consent banners, chat widgets, dialogs) and interactive controls, with bounding boxes in viewport pixels. Each candidate corner also has a precomputed overlap risk/clearance (lower risk = less overlap).
Choose exactly one corner from: bottom-left, bottom-right, top-left, top-right.
Prefer the corner with the least overlap with fixed/sticky UI, cookie banners, floating widgets, navigation bars, and primary action buttons. If the page is empty, keep the preferred corner.
Reply with ONLY a valid JSON object, no markdown: {"placement":"bottom-left|bottom-right|top-left|top-right","reason":"one short sentence"}`;

export function parsePlacementReply(content: string, allowed: AvatarCorner[]): { placement: AvatarCorner; reason: string } | null {
  const raw = String(content || "");
  let obj: any = null;
  try { obj = JSON.parse(raw.trim()); } catch {
    const m = raw.match(/\{[\s\S]*\}/);
    if (m) { try { obj = JSON.parse(m[0]); } catch {} }
  }
  if (obj && isValidCorner(obj.placement) && allowed.includes(obj.placement)) {
    return { placement: obj.placement, reason: cleanText(obj.reason, 180) || "AI selected the clearest corner" };
  }
  // Tolerate providers that wrap the JSON or return a bare corner token.
  const lower = raw.toLowerCase();
  for (const c of allowed) {
    if (lower.includes(`"placement"`) && lower.includes(`"${c}"`)) return { placement: c, reason: "AI selected the clearest corner" };
  }
  for (const c of allowed) {
    if (new RegExp(`(^|[^a-z-])${c}([^a-z-]|$)`).test(lower)) return { placement: c, reason: "AI selected the clearest corner" };
  }
  return null;
}

export async function choosePlacementWithAi(input: {
  tenantId: string;
  agent?: PlacementAiAgent | null;
  layout: PlacementLayout;
  preferred: AvatarCorner;
  path?: string;
  title?: string;
}): Promise<PlacementAiResult | null> {
  const { tenantId, agent, layout, preferred } = input;
  const heuristic = heuristicPlacement(layout, preferred);
  const chain = await resolveProviderChain(tenantId, agent?.aiProviderId, agent?.modelOverride || agent?.model).catch(() => []);
  if (!chain.length) return null;

  const candidates = heuristic.scores;
  const compactRegions = layout.regions.slice(0, 24).map((r) => `${r.tag}${r.pos === "fixed" || r.pos === "sticky" ? `:${r.pos}` : ""}${r.role ? `:${r.role}` : ""}${r.label ? ` "${r.label}"` : ""} @${r.x},${r.y} ${r.w}x${r.h}`);
  const compactControls = layout.controls.slice(0, 32).map((c) => `${c.kind}${c.label ? ` "${c.label}"` : ""} @${c.x},${c.y} ${c.w}x${c.h}`);
  const payload = {
    preferredCorner: preferred,
    path: cleanText(input.path, 180),
    title: cleanText(input.title, 100),
    viewport: layout.viewport,
    fabSize: layout.fabSize,
    candidates: candidates.map((c) => ({ corner: c.corner, risk: c.risk, clearance: c.clearance, overlaps: c.overlaps })),
    regions: compactRegions,
    controls: compactControls,
  };
  const messages: LLMMessage[] = [
    { role: "system", content: PLACEMENT_SYSTEM_PROMPT },
    { role: "user", content: JSON.stringify(payload).slice(0, 14000) },
  ];
  try {
    const settings = await getPlatformSettings();
    const res = await callLLMWithFallback(chain, messages, {
      temperature: 0.1,
      maxTokens: 140,
      timeoutMs: Math.max(2000, Math.min(5000, settings.chatTimeoutMs || 5000)),
    });
    const parsed = parsePlacementReply(res.content || "", candidates.map((c) => c.corner));
    if (!parsed) return null;
    return {
      placement: parsed.placement,
      reason: parsed.reason,
      tokens: res.tokens || 0,
      model: res.model,
      providerId: res.providerId,
      scores: heuristic.scores,
    };
  } catch (e: any) {
    logger.warn("widget placement AI failed — using heuristic", { tenantId, error: e?.message || String(e) });
    return null;
  }
}

export function placementCacheMaxAge(source: string, updatedAt: Date): number {
  return source === "ai" ? Number.POSITIVE_INFINITY : HEURISTIC_MAX_AGE_MS - (Date.now() - updatedAt.getTime());
}
