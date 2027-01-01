import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { clientIp, rateLimit, tooManyRequests } from "@/lib/rate-limit";
import { parseJsonLimited, handleRouteError } from "@/lib/http";
import { originHostFromRequest, platformHost, parseAllowedDomains, parseWidgetSettings, hostAllowed, createPowChallenge, verifyPow } from "@/lib/tenant-settings";
import { getPlatformSettings } from "@/lib/config";
import { getEffectiveAssistantPolicy, resolveAssistantPolicy } from "@/lib/assistant-policy";
import { signWidgetToken, signWidgetVisitorToken, verifyWidgetVisitorToken, newWidgetVisitorId, WIDGET_VISITOR_TTL_SEC } from "@/lib/crypto";
import { getStartChatPayload } from "@/lib/chat-flows";
import { getTenantEntitlements } from "@/lib/entitlements";
import { WIDGET_VISITOR_COOKIE, readCookie, widgetVisitorCookie } from "@/lib/widget-cookie";
import { effectiveAssistantName, resolveAssistantGreeting } from "@/lib/avatar/config";
import {
  clearVisitorIdentity,
  getVisitorIdentity,
  linkVisitorIdentity,
  toPublicCustomerIdentity,
  verifyIdentityToken,
} from "@/lib/widget-identity";

async function verifyTurnstile(token: string, ip: string): Promise<boolean> {
  const secret = process.env.TURNSTILE_SECRET_KEY;
  if (!secret) return true;
  if (!token) return false;
  try {
    const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ secret, response: token, remoteip: ip }).toString(),
      signal: AbortSignal.timeout(8000),
    });
    const data = await res.json();
    return data?.success === true;
  } catch {
    return false;
  }
}

// POST /api/widget/session — validates embed origin and issues a short-lived
// signed widget session token required by /api/chat.
export async function POST(req: Request) {
  try {
    const ip = clientIp(req);
    const rl = await rateLimit(`widget-session:${ip}`, 120, 60_000);
    if (!rl.ok) return tooManyRequests(rl.retryAfterSec);

    const body = await parseJsonLimited<any>(req, 8 * 1024);
    const tenantId = typeof body.tenantId === "string" ? body.tenantId : "";
    if (!tenantId) return NextResponse.json({ error: "tenantId الزامی است" }, { status: 400 });

    const settings = await getPlatformSettings();
    const tenant = await db.tenant.findUnique({
      where: { id: tenantId },
      include: { agent: { select: { name: true, greetingMessage: true, humanHandoff: true } } },
    });
    if (!tenant || tenant.deletedAt || tenant.status === "deleted") {
      return NextResponse.json({ error: "کسب‌وکار یافت نشد", code: "NOT_FOUND" }, { status: 404 });
    }
    if (tenant.status === "suspended") {
      return NextResponse.json({ error: "این کسب‌وکار موقتاً غیرفعال شده است", code: "TENANT_SUSPENDED" }, { status: 403 });
    }

    const domains = parseAllowedDomains(tenant.allowedDomainsJson);
    const requestHost = originHostFromRequest(req);
    const restrictionEnabled = domains.length > 0;
    const effectiveHost = requestHost || "";
    if (restrictionEnabled) {
      if (!effectiveHost) {
        return NextResponse.json({ error: "مبدأ درخواست مشخص نیست", code: "ORIGIN_REQUIRED" }, { status: 403 });
      }
      const platform = platformHost(req);
      const hostHeader = (req.headers.get("host") || req.headers.get("x-forwarded-host") || "").split(":")[0].toLowerCase();
      const allowed = hostAllowed(effectiveHost, domains) || (!!platform && effectiveHost === platform) || (!!hostHeader && effectiveHost === hostHeader);
      if (!allowed) {
        return NextResponse.json({ error: "این دامنه برای نصب ویجت مجاز نیست", code: "ORIGIN_NOT_ALLOWED" }, { status: 403 });
      }
    }

    if (settings.featureFlags.turnstile && process.env.TURNSTILE_SECRET_KEY) {
      const ok = await verifyTurnstile(String(body.turnstileToken || ""), ip);
      if (!ok) return NextResponse.json({ error: "تأیید ضدربات ناموفق بود", code: "TURNSTILE_FAILED" }, { status: 403 });
    }

    // Anomaly check → reveal PoW challenge when traffic is high.
    const dayStart = new Date();
    dayStart.setHours(0, 0, 0, 0);
    const [todayMessages, recentConvos] = await Promise.all([
      db.message.count({ where: { conversation: { tenantId }, role: "user", createdAt: { gte: dayStart } } }),
      db.conversation.count({ where: { tenantId, channel: "widget", createdAt: { gte: new Date(Date.now() - 3600_000) }, clientIp: ip } }),
    ]);
    const powThreshold = Math.floor(settings.limits.dailyTenantMessages * 0.8);
    const convoThreshold = Math.max(5, Math.floor(settings.limits.newConversationsPerIpPerHour * 0.6));
    const powRequired = todayMessages >= powThreshold || recentConvos >= convoThreshold;
    if (powRequired) {
      const challenge = typeof body.challenge === "string" ? body.challenge : "";
      const nonce = typeof body.nonce === "string" ? body.nonce : "";
      if (!challenge || !nonce) {
        const fresh = createPowChallenge(3);
        return NextResponse.json(
          { error: "تأیید امنیتی لازم است", code: "POW_REQUIRED", challenge: fresh.challenge, difficulty: fresh.difficulty },
          { status: 403 }
        );
      }
      if (!verifyPow(challenge, nonce, 3)) {
        const fresh = createPowChallenge(3);
        return NextResponse.json(
          { error: "تأیید امنیتی نامعتبر است", code: "POW_INVALID", challenge: fresh.challenge, difficulty: fresh.difficulty },
          { status: 403 }
        );
      }
    }

    const ttl = Math.max(300, Math.min(settings.widgetSessionTtlSec || 1800, 7200));
    const exp = Math.floor(Date.now() / 1000) + ttl;
    const widgetSettings = parseWidgetSettings(tenant.widgetSettingsJson);
    const assistantPolicy = await getEffectiveAssistantPolicy(tenantId, widgetSettings, settings).catch(() =>
      resolveAssistantPolicy({ platform: settings, planFlags: {}, widgetSettings }),
    );
    const serverStt = !!settings.assistant.sttProviderId;
    const entitlements = await getTenantEntitlements(tenantId).catch(() => null);
    const humanHandoffEnabled = tenant.agent?.humanHandoff === true && entitlements?.featureFlags?.humanHandoff !== false;
    const { startFlow, faqButtons } = await getStartChatPayload(tenantId, { allowHandoff: humanHandoffEnabled }).catch(() => ({ startFlow: null, faqButtons: [] }));
    const token = signWidgetToken({
      tenantId,
      origin: effectiveHost,
      exp,
      mode: restrictionEnabled ? "restricted" : "unrestricted",
    });
    // Reuse the browser's signed visitor identity when valid; otherwise fall
    // back to the HttpOnly visitor cookie (survives localStorage loss) and only
    // then mint a new identity. Re-signing renews expiry without changing the id.
    const bodyVisitor = typeof body.visitorToken === "string" ? verifyWidgetVisitorToken(body.visitorToken) : null;
    const cookieVisitor = verifyWidgetVisitorToken(readCookie(req, WIDGET_VISITOR_COOKIE));
    const existingVisitor = bodyVisitor && bodyVisitor.tenantId === tenantId
      ? bodyVisitor
      : cookieVisitor && cookieVisitor.tenantId === tenantId ? cookieVisitor : null;
    let visitorId = existingVisitor ? existingVisitor.visitorId : newWidgetVisitorId();

    const identityToken = typeof body.identityToken === "string" ? body.identityToken.trim() : "";
    const identityChecked = body.identityChecked === true;
    const identityConfig = await db.tenantIdentityConfig
      .findUnique({ where: { tenantId } })
      .catch(() => null);
    let verifiedIdentity = null as Awaited<ReturnType<typeof verifyIdentityToken>>;
    if (identityConfig?.enabled) {
      if (identityToken) {
        verifiedIdentity = await verifyIdentityToken(tenantId, identityToken);
      }
      if (verifiedIdentity) {
        const existingIdentity = await getVisitorIdentity(tenantId, visitorId);
        if (existingIdentity?.phone && existingIdentity.phone !== verifiedIdentity.phone) {
          await clearVisitorIdentity(tenantId, visitorId);
          visitorId = newWidgetVisitorId();
        }
        await linkVisitorIdentity(tenantId, visitorId, verifiedIdentity);
      } else if (identityChecked && !identityToken) {
        const existingIdentity = await getVisitorIdentity(tenantId, visitorId);
        if (existingIdentity) {
          await clearVisitorIdentity(tenantId, visitorId);
          visitorId = newWidgetVisitorId();
        }
      }
      if (!verifiedIdentity) {
        verifiedIdentity = identityToken ? await getVisitorIdentity(tenantId, visitorId) : null;
      }
    }
    const visitorToken = signWidgetVisitorToken({
      v: 1,
      tenantId,
      visitorId,
      exp: Math.floor(Date.now() / 1000) + WIDGET_VISITOR_TTL_SEC,
    });

    const assistantName = effectiveAssistantName(tenant.agent?.name, widgetSettings);
    const rawGreeting = widgetSettings.greeting || tenant.agent?.greetingMessage || `سلام! من منشی ${tenant.name} هستم. چطور می‌توانم کمکتان کنم؟`;
    const greetingMessage = widgetSettings.greeting
      ? widgetSettings.greeting
      : resolveAssistantGreeting(rawGreeting, {
          oldName: tenant.agent?.name || "",
          newName: assistantName,
          businessName: tenant.name,
        });
    const effectiveAccent = /^#[0-9a-fA-F]{3,8}$/.test(widgetSettings.accentColor || "")
      ? widgetSettings.accentColor
      : tenant.accentColor;
    const response = NextResponse.json({
      token,
      visitorToken,
      expiresAt: new Date(exp * 1000).toISOString(),
      mode: restrictionEnabled ? "restricted" : "unrestricted",
      tenant: { id: tenant.id, slug: tenant.slug, name: tenant.name, accentColor: effectiveAccent, logoUrl: tenant.logoUrl, language: tenant.language },
      agent: { name: assistantName, greetingMessage },
      widgetSettings,
      verifiedIdentity: toPublicCustomerIdentity(verifiedIdentity),
      assistantPolicy,
      humanHandoffEnabled,
      serverStt,
      startFlow,
      faqButtons,
    });
    response.headers.set("Cache-Control", "no-store");
    response.headers.append("Set-Cookie", widgetVisitorCookie(req, visitorToken, WIDGET_VISITOR_TTL_SEC));
    return response;
  } catch (e) {
    return handleRouteError(e, "widget/session");
  }
}
