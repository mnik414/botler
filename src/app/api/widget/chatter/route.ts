import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { clientIp, rateLimit, tooManyRequests } from "@/lib/rate-limit";
import { parseJsonLimited, handleRouteError } from "@/lib/http";
import {
  originHostFromRequest,
  platformHost,
  parseAllowedDomains,
  parseWidgetSettings,
  hostAllowed,
  cleanChatterCustomPrompt,
} from "@/lib/tenant-settings";
import { getWidgetChatterLines, personalizeChatterLines } from "@/lib/widget-chatter";
import { verifyIdentityToken } from "@/lib/widget-identity";

// Called by the host-page loader and the widget iframe, so CORS is required.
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

// POST /api/widget/chatter — returns cached AI-generated mascot chatter lines
// (site-aware funny lines + knowledge-backed facts). Optionally personalized
// with the verified site-API identity (first name / active program), when the
// owner enabled personalization.
export async function POST(req: Request) {
  try {
    const ip = clientIp(req);
    const ipLimit = await rateLimit(`widget-chatter:${ip}`, 180, 60_000);
    if (!ipLimit.ok) return withCors(tooManyRequests(ipLimit.retryAfterSec));

    const body = await parseJsonLimited<any>(req, 8 * 1024);
    const tenantId = typeof body.tenantId === "string" ? body.tenantId : "";
    if (!tenantId) return withCors(NextResponse.json({ error: "tenantId الزامی است" }, { status: 400 }));

    const tenantLimit = await rateLimit(`widget-chatter-tenant:${tenantId}`, 600, 60_000);
    if (!tenantLimit.ok) return withCors(tooManyRequests(tenantLimit.retryAfterSec));

    const tenant = await db.tenant.findUnique({
      where: { id: tenantId },
      select: {
        id: true,
        status: true,
        deletedAt: true,
        allowedDomainsJson: true,
        widgetSettingsJson: true,
        identityConfig: { select: { enabled: true } },
      },
    });
    if (!tenant || tenant.deletedAt || tenant.status === "deleted") {
      return withCors(NextResponse.json({ error: "کسب‌وکار یافت نشد", code: "NOT_FOUND" }, { status: 404 }));
    }
    if (tenant.status === "suspended") {
      return withCors(NextResponse.json({ error: "این کسب‌وکار موقتاً غیرفعال شده است", code: "TENANT_SUSPENDED" }, { status: 403 }));
    }

    const domains = parseAllowedDomains(tenant.allowedDomainsJson);
    if (domains.length > 0) {
      const effectiveHost = originHostFromRequest(req) || "";
      if (!effectiveHost) {
        return withCors(NextResponse.json({ error: "مبدأ درخواست مشخص نیست", code: "ORIGIN_REQUIRED" }, { status: 403 }));
      }
      const platform = platformHost(req);
      const hostHeader = (req.headers.get("host") || req.headers.get("x-forwarded-host") || "").split(":")[0].toLowerCase();
      const allowed = hostAllowed(effectiveHost, domains) || (!!platform && effectiveHost === platform) || (!!hostHeader && effectiveHost === hostHeader);
      if (!allowed) {
        return withCors(NextResponse.json({ error: "این دامنه برای نصب ویجت مجاز نیست", code: "ORIGIN_NOT_ALLOWED" }, { status: 403 }));
      }
    }

    const settings = parseWidgetSettings(tenant.widgetSettingsJson);
    const customActive = settings.aiChatterCustomEnabled && !!cleanChatterCustomPrompt(settings.aiChatterCustomPrompt);
    const enabled = settings.aiChatterEnabled
      && settings.launcherStyle === "mascot"
      && settings.avatar.interactions.idleChatter
      && (settings.aiChatterFunny || settings.aiChatterInformative || customActive);
    const cooldownSec = settings.aiChatterCooldownSec;
    if (!enabled) {
      return withCors(NextResponse.json({ enabled: false, cooldownSec, lines: [] }));
    }

    let identity: Awaited<ReturnType<typeof verifyIdentityToken>> = null;
    const identityToken = typeof body.identityToken === "string" ? body.identityToken.trim() : "";
    if (settings.aiChatterPersonalize && tenant.identityConfig?.enabled && identityToken) {
      identity = await verifyIdentityToken(tenantId, identityToken, { consumeNonce: false }).catch(() => null);
    }

    const lines = await getWidgetChatterLines(tenantId, settings).catch(() => []);
    const personalized = personalizeChatterLines(lines, identity, { personalize: settings.aiChatterPersonalize });
    return withCors(NextResponse.json({
      enabled: true,
      cooldownSec,
      personalized: !!(identity && settings.aiChatterPersonalize),
      lines: personalized,
    }));
  } catch (e) {
    return withCors(handleRouteError(e, "widget/chatter"));
  }
}
