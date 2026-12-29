import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { clientIp, rateLimit, tooManyRequests } from "@/lib/rate-limit";
import { parseJsonLimited, handleRouteError } from "@/lib/http";
import { originHostFromRequest, platformHost, parseAllowedDomains, hostAllowed } from "@/lib/tenant-settings";
import { maybeCleanupWidgetInteractionEvents } from "@/lib/widget-analytics";

// Public, CORS-enabled interaction telemetry from the widget loader. Stores
// only validated event names/counters + page path (no message content/PII).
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

const ALLOWED_EVENTS = new Set([
  "widget_open",
  "widget_close",
  "launcher_click",
  "mascot_poke",
  "mascot_drag_start",
  "mascot_drop",
  "mascot_throw",
  "mascot_action",
  "voice_hold",
]);

const ALLOWED_ACTIONS = new Set([
  "dance", "jump", "spin", "wave", "sing", "walk", "hide", "cookie", "nap",
]);

function cleanEvent(raw: unknown): { event: string; path: string; metaJson: string } | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const o = raw as Record<string, unknown>;
  const event = typeof o.event === "string" ? o.event.trim() : "";
  if (!ALLOWED_EVENTS.has(event)) return null;
  const path = typeof o.path === "string" ? o.path.slice(0, 300) : "";
  const rawMeta = o.meta && typeof o.meta === "object" && !Array.isArray(o.meta) ? (o.meta as Record<string, unknown>) : {};
  const meta: Record<string, string | number | boolean> = {};
  for (const key of ["style", "action", "count", "distance", "durationMs"]) {
    const v = rawMeta[key];
    if (typeof v === "string") {
      if (key === "action" && !ALLOWED_ACTIONS.has(v)) continue;
      if (key === "style" && !["classic", "round", "logo", "mascot"].includes(v)) continue;
      meta[key] = v.slice(0, 40);
    } else if (typeof v === "number" && Number.isFinite(v)) {
      meta[key] = Math.max(-1e9, Math.min(1e9, Math.round(v)));
    } else if (typeof v === "boolean") {
      meta[key] = v;
    }
  }
  return { event, path, metaJson: JSON.stringify(meta) };
}

export async function OPTIONS() {
  const res = new NextResponse(null, { status: 204 });
  return withCors(res);
}

export async function POST(req: Request) {
  try {
    const ip = clientIp(req);
    const limit = await rateLimit(`widget-events:${ip}`, 240, 60_000);
    if (!limit.ok) return withCors(tooManyRequests(limit.retryAfterSec));

    const body = await parseJsonLimited<any>(req, 32 * 1024);
    const tenantId = typeof body?.tenantId === "string" ? body.tenantId : "";
    if (!tenantId) return withCors(NextResponse.json({ error: "tenantId الزامی است" }, { status: 400 }));

    const tenant = await db.tenant.findUnique({
      where: { id: tenantId },
      select: { id: true, status: true, deletedAt: true, allowedDomainsJson: true },
    });
    if (!tenant || tenant.deletedAt || tenant.status === "deleted" || tenant.status === "suspended") {
      return withCors(NextResponse.json({ error: "کسب‌وکار یافت نشد" }, { status: 404 }));
    }

    const domains = parseAllowedDomains(tenant.allowedDomainsJson);
    const requestHost = originHostFromRequest(req) || "";
    if (domains.length > 0) {
      if (!requestHost) {
        return withCors(NextResponse.json({ error: "مبدأ درخواست مشخص نیست" }, { status: 403 }));
      }
      const platform = platformHost(req);
      const hostHeader = (req.headers.get("host") || req.headers.get("x-forwarded-host") || "").split(":")[0].toLowerCase();
      const allowed = hostAllowed(requestHost, domains) || (!!platform && requestHost === platform) || (!!hostHeader && requestHost === hostHeader);
      if (!allowed) {
        return withCors(NextResponse.json({ error: "این دامنه برای ویجت مجاز نیست" }, { status: 403 }));
      }
    }

    const sessionId = typeof body.sessionId === "string" && /^[a-zA-Z0-9_-]{1,80}$/.test(body.sessionId)
      ? body.sessionId
      : "";
    const list = Array.isArray(body.events) ? body.events.slice(0, 25) : [];
    const clean = list.map(cleanEvent).filter((x: { event: string; path: string; metaJson: string } | null): x is { event: string; path: string; metaJson: string } => !!x);
    if (clean.length === 0) return withCors(NextResponse.json({ ok: true, accepted: 0 }));

    await db.widgetInteractionEvent.createMany({
      data: clean.map((e: { event: string; path: string; metaJson: string }) => ({
        tenantId: tenant.id,
        sessionId,
        event: e.event,
        path: e.path,
        metaJson: e.metaJson,
      })),
    });
    // Opportunistic hourly retention guard so stale telemetry is pruned even
    // if the background scheduler misses a tick.
    await maybeCleanupWidgetInteractionEvents();
    return withCors(NextResponse.json({ ok: true, accepted: clean.length }));
  } catch (e) {
    return withCors(handleRouteError(e, "widget/events"));
  }
}
