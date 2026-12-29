import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { clientIp, rateLimit, tooManyRequests } from "@/lib/rate-limit";
import { parseJsonLimited, handleRouteError } from "@/lib/http";
import {
  signWidgetVisitorToken,
  verifyWidgetToken,
  verifyWidgetVisitorToken,
  newWidgetVisitorId,
  WIDGET_VISITOR_TTL_SEC,
} from "@/lib/crypto";
import {
  clearVisitorIdentity,
  getVisitorIdentity,
  linkVisitorIdentity,
  toPublicCustomerIdentity,
  verifyIdentityToken,
} from "@/lib/widget-identity";

// POST /api/widget/identify — update/clear the verified site customer for the
// current widget visitor (e.g. after login/logout without reloading the iframe).
export async function POST(req: Request) {
  try {
    const ip = clientIp(req);
    const limit = await rateLimit(`widget-identify:${ip}`, 120, 60_000);
    if (!limit.ok) return tooManyRequests(limit.retryAfterSec);

    const body = await parseJsonLimited<any>(req, 16 * 1024);
    const tenantId = typeof body?.tenantId === "string" ? body.tenantId : "";
    const widgetToken = typeof body?.widgetToken === "string" ? body.widgetToken : "";
    const session = verifyWidgetToken(widgetToken);
    if (!tenantId || !session || session.tenantId !== tenantId) {
      return NextResponse.json({ error: "نشست ویجت نامعتبر است" }, { status: 401 });
    }

    const tenant = await db.tenant.findUnique({
      where: { id: tenantId },
      select: { id: true, status: true, deletedAt: true, identityConfig: true },
    });
    if (!tenant || tenant.deletedAt || tenant.status === "deleted" || tenant.status === "suspended") {
      return NextResponse.json({ error: "کسب‌وکار یافت نشد" }, { status: 404 });
    }
    if (!tenant.identityConfig?.enabled) {
      return NextResponse.json({ error: "احراز هویت کاربران برای این کسب‌وکار فعال نیست" }, { status: 400 });
    }

    const visitorToken = typeof body?.visitorToken === "string" ? body.visitorToken : "";
    const visitorPayload = verifyWidgetVisitorToken(visitorToken);
    let visitorId =
      visitorPayload && visitorPayload.tenantId === tenantId
        ? visitorPayload.visitorId
        : newWidgetVisitorId();

    const identityToken = typeof body?.identityToken === "string" ? body.identityToken.trim() : "";
    const identityChecked = body?.identityChecked === true;
    let verifiedIdentity = null as Awaited<ReturnType<typeof verifyIdentityToken>>;

    if (identityToken) {
      verifiedIdentity = await verifyIdentityToken(tenantId, identityToken);
    }

    if (verifiedIdentity) {
      const existing = await getVisitorIdentity(tenantId, visitorId);
      if (existing?.phone && existing.phone !== verifiedIdentity.phone) {
        await clearVisitorIdentity(tenantId, visitorId);
        visitorId = newWidgetVisitorId();
      }
      await linkVisitorIdentity(tenantId, visitorId, verifiedIdentity);
    } else if (identityChecked && !identityToken) {
      const existing = await getVisitorIdentity(tenantId, visitorId);
      if (existing) {
        await clearVisitorIdentity(tenantId, visitorId);
        visitorId = newWidgetVisitorId();
      }
    } else {
      verifiedIdentity = await getVisitorIdentity(tenantId, visitorId);
    }

    const nextVisitorToken = signWidgetVisitorToken({
      v: 1,
      tenantId,
      visitorId,
      exp: Math.floor(Date.now() / 1000) + WIDGET_VISITOR_TTL_SEC,
    });
    return NextResponse.json(
      {
        ok: true,
        visitorToken: nextVisitorToken,
        verifiedIdentity: toPublicCustomerIdentity(verifiedIdentity),
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (e) {
    return handleRouteError(e, "widget/identify");
  }
}
