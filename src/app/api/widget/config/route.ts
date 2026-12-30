import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { clientIp, rateLimit, tooManyRequests } from "@/lib/rate-limit";
import { parseJsonLimited, handleRouteError } from "@/lib/http";
import { originHostFromRequest, platformHost, parseAllowedDomains, parseWidgetSettings, hostAllowed, cleanChatterCustomPrompt } from "@/lib/tenant-settings";
import { getPlatformSettings } from "@/lib/config";
import { getEffectiveAssistantPolicy, resolveAssistantPolicy } from "@/lib/assistant-policy";
import { AVATAR_FILE } from "@/lib/avatar/asset";
import { effectiveAssistantName } from "@/lib/avatar/config";
import { signWidgetPlacementToken } from "@/lib/crypto";
import { getTenantIdentityConfig } from "@/lib/widget-identity";

// The appearance bootstrap runs on the customer's page origin before the chat
// iframe is opened, so it needs CORS and must never return private settings.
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

// POST /api/widget/config — public, cache-free appearance/capability bootstrap
// for the launcher (style, avatar, colours, safe logo). Domain-restricted when
// the tenant configured an allow-list, exactly like /api/widget/session.
export async function POST(req: Request) {
  try {
    const ip = clientIp(req);
    const limit = await rateLimit(`widget-config:${ip}`, 240, 60_000);
    if (!limit.ok) return withCors(tooManyRequests(limit.retryAfterSec));

    const body = await parseJsonLimited<any>(req, 4 * 1024);
    const tenantId = typeof body.tenantId === "string" ? body.tenantId : "";
    if (!tenantId) return withCors(NextResponse.json({ error: "tenantId الزامی است" }, { status: 400 }));

    const tenant = await db.tenant.findUnique({
      where: { id: tenantId },
      select: { id: true, slug: true, name: true, status: true, deletedAt: true, accentColor: true, logoUrl: true, language: true, allowedDomainsJson: true, widgetSettingsJson: true, agent: { select: { name: true } } },
    });
    if (!tenant || tenant.deletedAt || tenant.status === "deleted") {
      return withCors(NextResponse.json({ error: "کسب‌وکار یافت نشد", code: "NOT_FOUND" }, { status: 404 }));
    }
    if (tenant.status === "suspended") {
      return withCors(NextResponse.json({ error: "این کسب‌وکار موقتاً غیرفعال شده است", code: "TENANT_SUSPENDED" }, { status: 403 }));
    }

    const domains = parseAllowedDomains(tenant.allowedDomainsJson);
    const requestOriginHost = originHostFromRequest(req) || "";
    if (domains.length > 0) {
      const effectiveHost = requestOriginHost;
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

    const platform = await getPlatformSettings();
    const settings = parseWidgetSettings(tenant.widgetSettingsJson);
    const identity = await getTenantIdentityConfig(tenant.id);
    const policy = await getEffectiveAssistantPolicy(tenant.id, settings, platform).catch(() =>
      resolveAssistantPolicy({ platform, planFlags: {}, widgetSettings: settings }),
    );
    const safeLogo = /^(https:\/\/|data:image\/)/.test(settings.logoUrl || tenant.logoUrl || "") ? (settings.logoUrl || tenant.logoUrl) : "";
    const accent = settings.accentColor || tenant.accentColor || "#10b981";
    const assistantName = effectiveAssistantName(tenant.agent?.name, settings);

    const smartPlacementEnabled = settings.smartPlacementEnabled === true;
    const placementToken = smartPlacementEnabled
      ? signWidgetPlacementToken({
          v: 1,
          tenantId: tenant.id,
          origin: requestOriginHost,
          exp: Math.floor(Date.now() / 1000) + 1800,
        })
      : "";

    return withCors(NextResponse.json({
      tenantId: tenant.id,
      launcherStyle: settings.launcherStyle,
      launcherSize: settings.launcherSize,
      accentColor: /^#[0-9a-fA-F]{3,8}$/.test(accent) ? accent : "#10b981",
      smartPlacementEnabled,
      smartPlacementMode: settings.smartPlacementMode === "hide" ? "hide" : "smooth",
      routeRules: settings.routeRules,
      placementToken,
      bubbleText: settings.bubbleText || "گفتگو با منشی",
      bubbleBaseTimeoutMs: settings.bubbleBaseTimeoutMs,
      bubbleSmartTimeout: settings.bubbleSmartTimeout,
      logoUrl: safeLogo.slice(0, 2000),
      position: settings.position === "right" ? "right" : "left",
      positionExplicit: settings.positionExplicit === true,
      language: tenant.language || "fa",
      avatar: settings.avatar,
      avatarAsset: AVATAR_FILE,
      assistantName,
      fontFamily: settings.fontFamily,
      fontUrl: settings.fontUrl,
      identityEnabled: identity.enabled && identity.hasSecret,
      identityEndpoint: identity.enabled && identity.hasSecret ? identity.endpointPath : "",
      capabilities: {
        voiceInputEnabled: policy.voiceInputEnabled === true,
      },
      aiChatter: {
        enabled: settings.aiChatterEnabled
          && settings.launcherStyle === "mascot"
          && settings.avatar.interactions.idleChatter
          && (settings.aiChatterFunny || settings.aiChatterInformative || (settings.aiChatterCustomEnabled && !!cleanChatterCustomPrompt(settings.aiChatterCustomPrompt))),
        funny: settings.aiChatterFunny,
        informative: settings.aiChatterInformative,
        custom: settings.aiChatterCustomEnabled && !!cleanChatterCustomPrompt(settings.aiChatterCustomPrompt),
        personalize: settings.aiChatterPersonalize,
        cooldownSec: settings.aiChatterCooldownSec,
      },
    }));
  } catch (e) {
    return withCors(handleRouteError(e, "widget/config"));
  }
}
