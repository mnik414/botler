import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { clientIp, rateLimit, tooManyRequests } from "@/lib/rate-limit";
import { parseJsonLimited, handleRouteError } from "@/lib/http";
import { originHostFromRequest, normalizeDomain } from "@/lib/tenant-settings";

// The ping runs in the customer's page origin, so the browser requires CORS.
const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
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

// POST /api/widget/ping — records which domains the widget is actually loaded on
// (install health check for the business dashboard).
export async function POST(req: Request) {
  try {
    const limit = await rateLimit(`widget-ping:${clientIp(req)}`, 60, 60_000);
    if (!limit.ok) return withCors(tooManyRequests(limit.retryAfterSec));
    const body = await parseJsonLimited<any>(req, 4 * 1024);
    const tenantId = typeof body.tenantId === "string" ? body.tenantId : "";
    if (!tenantId) return withCors(NextResponse.json({ error: "tenantId الزامی است" }, { status: 400 }));
    const tenant = await db.tenant.findUnique({ where: { id: tenantId }, select: { id: true, status: true, deletedAt: true } });
    if (!tenant || tenant.deletedAt || tenant.status === "deleted" || tenant.status === "suspended") return withCors(NextResponse.json({ error: "not found" }, { status: 404 }));
    const originHost = normalizeDomain(originHostFromRequest(req) || "") || "unknown";
    const userAgent = (req.headers.get("user-agent") || "").slice(0, 300);
    await db.widgetInstall.upsert({
      where: { tenantId_origin: { tenantId, origin: originHost } },
      create: { tenantId, origin: originHost, userAgent, ip: clientIp(req), count: 1 },
      update: { lastSeenAt: new Date(), count: { increment: 1 }, userAgent, ip: clientIp(req) },
    });
    return withCors(NextResponse.json({ ok: true }));
  } catch (e) {
    return withCors(handleRouteError(e, "widget/ping"));
  }
}
