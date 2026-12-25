import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { clientIp, rateLimit, tooManyRequests } from "@/lib/rate-limit";
import { parseJsonLimited, handleRouteError } from "@/lib/http";
import { originHostFromRequest, parseWidgetSettings } from "@/lib/tenant-settings";
import { verifyWidgetPlacementToken } from "@/lib/crypto";
import { recordUsage } from "@/lib/quota";
import { logger } from "@/lib/logger";
import {
  choosePlacementWithAi,
  defaultCornerForSide,
  heuristicPlacement,
  parsePlacementValue,
  preferredPlacementSide,
  placementCacheMaxAge,
  placementFingerprint,
  sanitizePlacementLayout,
} from "@/lib/widget-placement";

// Called by the host-page loader before revealing the FAB, so it needs CORS.
const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
  "Cache-Control": "no-store",
};

function withCors<T extends Response>(res: T): T {
  for (const [k, v] of Object.entries(CORS_HEADERS)) res.headers.set(k, v);
  return res;
}

export async function OPTIONS() {
  const res = new NextResponse(null, { status: 204 });
  for (const [k, v] of Object.entries(CORS_HEADERS)) res.headers.set(k, v);
  res.headers.set("Access-Control-Max-Age", "86400");
  return res;
}

type MemoryEntry = { placement: string; source: string; reason: string; ts: number };
const memoryCache = new Map<string, MemoryEntry>();

function rememberMemory(key: string, entry: MemoryEntry) {
  memoryCache.set(key, entry);
  if (memoryCache.size > 600) {
    const first = memoryCache.keys().next().value;
    if (first) memoryCache.delete(first);
  }
}

// POST /api/widget/placement — resolves the best FAB position (corner or free
// viewport point) for a compact, sanitized page layout outline. Results are
// cached by tenant + layout fingerprint (DB, with small in-memory fallback) so
// identical HTML never asks the AI again.
export async function POST(req: Request) {
  try {
    const ip = clientIp(req);
    const ipLimit = await rateLimit(`widget-placement:${ip}`, 60, 60_000);
    if (!ipLimit.ok) return withCors(tooManyRequests(ipLimit.retryAfterSec));

    const body = await parseJsonLimited<any>(req, 24 * 1024);
    const tenantId = typeof body.tenantId === "string" ? body.tenantId : "";
    const token = typeof body.token === "string" ? body.token : "";
    if (!tenantId) return withCors(NextResponse.json({ error: "tenantId الزامی است" }, { status: 400 }));
    const ticket = verifyWidgetPlacementToken(token);
    if (!ticket || ticket.tenantId !== tenantId) {
      return withCors(NextResponse.json({ error: "توکن جای‌گذاری نامعتبر یا منقضی شده است", code: "PLACEMENT_TOKEN_INVALID" }, { status: 401 }));
    }
    const requestOrigin = originHostFromRequest(req) || "";
    if (ticket.origin && requestOrigin && ticket.origin !== requestOrigin) {
      return withCors(NextResponse.json({ error: "مبدأ درخواست با توکن جای‌گذاری مطابقت ندارد", code: "ORIGIN_MISMATCH" }, { status: 403 }));
    }
    const tenantLimit = await rateLimit(`widget-placement-tenant:${tenantId}`, 120, 60_000);
    if (!tenantLimit.ok) return withCors(tooManyRequests(tenantLimit.retryAfterSec));

    const tenant = await db.tenant.findUnique({
      where: { id: tenantId },
      select: {
        id: true,
        status: true,
        deletedAt: true,
        widgetSettingsJson: true,
        agent: { select: { aiProviderId: true, model: true, modelOverride: true, name: true } },
      },
    });
    if (!tenant || tenant.deletedAt || tenant.status === "deleted") {
      return withCors(NextResponse.json({ error: "کسب‌وکار یافت نشد", code: "NOT_FOUND" }, { status: 404 }));
    }
    if (tenant.status === "suspended") {
      return withCors(NextResponse.json({ error: "این کسب‌وکار موقتاً غیرفعال شده است", code: "TENANT_SUSPENDED" }, { status: 403 }));
    }

    const settings = parseWidgetSettings(tenant.widgetSettingsJson);
    const layout = sanitizePlacementLayout(body.layout);
    const requestedSide = body.preferredSide === "left" || body.preferredSide === "right" ? body.preferredSide : null;
    const preferredSide = requestedSide || preferredPlacementSide(settings.position, settings.positionExplicit === true, layout.viewport.w);
    const fingerprint = placementFingerprint(layout, preferredSide);
    const preferred = defaultCornerForSide(preferredSide);
    const path = typeof body.path === "string" ? body.path.slice(0, 200) : "";
    const title = typeof body.title === "string" ? body.title.slice(0, 120) : "";

    // Admin turned the feature off after the page loaded: never spend AI tokens.
    if (!settings.smartPlacementEnabled) {
      const h = heuristicPlacement(layout, preferred);
      return withCors(NextResponse.json({ placement: h.placement, source: "heuristic", reason: "smart placement disabled", cached: false, fingerprint }));
    }

    const cacheKey = `${tenantId}:${fingerprint}`;
    const mem = memoryCache.get(cacheKey);
    const memPlacement = mem ? parsePlacementValue(mem.placement, layout) : null;
    if (mem && memPlacement && (mem.source === "ai" || Date.now() - mem.ts < 15 * 60_000)) {
      return withCors(NextResponse.json({ placement: memPlacement.placement, source: mem.source, reason: mem.reason, cached: true, fingerprint }));
    }

    let cachedRow: { placement: string; source: string; reason: string; updatedAt: Date } | null = null;
    try {
      cachedRow = await db.widgetPlacementCache.findUnique({
        where: { tenantId_fingerprint: { tenantId, fingerprint } },
        select: { placement: true, source: true, reason: true, updatedAt: true },
      });
    } catch (e: any) {
      logger.warn("widget placement cache lookup failed", { tenantId, error: e?.message || String(e) });
    }
    const cachedPlacement = cachedRow ? parsePlacementValue(cachedRow.placement, layout) : null;
    if (cachedRow && cachedPlacement && placementCacheMaxAge(cachedRow.source, cachedRow.updatedAt) > 0) {
      rememberMemory(cacheKey, { placement: cachedPlacement.placement, source: cachedRow.source, reason: cachedRow.reason, ts: cachedRow.updatedAt.getTime() });
      return withCors(NextResponse.json({
        placement: cachedPlacement.placement,
        source: cachedRow.source,
        reason: cachedRow.reason,
        cached: true,
        fingerprint,
      }));
    }

    const heuristic = heuristicPlacement(layout, preferred);
    const ai = await choosePlacementWithAi({
      tenantId,
      agent: tenant.agent,
      layout,
      preferred,
      preferredSide,
      path,
      title,
    });
    const parsedAi = ai ? parsePlacementValue(ai.placement, layout) : null;
    const parsedHeuristic = parsePlacementValue(heuristic.placement, layout);
    const placement = parsedAi?.placement || parsedHeuristic?.placement || heuristic.placement;
    const source = parsedAi ? "ai" : "heuristic";
    const reason = ai?.reason || heuristic.reason;
    rememberMemory(cacheKey, { placement, source, reason, ts: Date.now() });

    try {
      await db.widgetPlacementCache.upsert({
        where: { tenantId_fingerprint: { tenantId, fingerprint } },
        create: { tenantId, fingerprint, path, placement, source, reason },
        update: { path, placement, source, reason },
      });
    } catch (e: any) {
      logger.warn("widget placement cache write failed", { tenantId, error: e?.message || String(e) });
    }
    if (ai?.tokens) {
      void recordUsage(tenantId, { tokens: ai.tokens, feature: "widget_placement", model: ai.model || "unknown" }).catch(() => {});
    }

    return withCors(NextResponse.json({
      placement,
      source,
      reason,
      cached: false,
      fingerprint,
      candidates: ai?.scores.slice(0, 12).map((c) => ({ id: c.id, placement: c.placement, kind: c.kind, label: c.label, x: c.box.x, y: c.box.y, risk: c.risk })) || [],
    }));
  } catch (e) {
    return withCors(handleRouteError(e, "widget/placement"));
  }
}
