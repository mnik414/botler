import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { clientIp, rateLimit, tooManyRequests } from "@/lib/rate-limit";
import { handleRouteError } from "@/lib/http";
import { verifyWidgetToken, verifyWidgetVisitorToken } from "@/lib/crypto";
import { WIDGET_VISITOR_COOKIE, readCookie } from "@/lib/widget-cookie";

const MAX_CONVERSATIONS = 30;

// GET /api/widget/conversations?tenantId=&widgetToken=&visitorToken=
// Lists the requesting visitor's own widget conversations (newest first) so the
// widget can keep a history list even after starting a new chat. Access is
// scoped to the signed visitor identity; trackTokens are per-conversation
// secrets and are only returned for conversations owned by that visitor.
export async function GET(req: Request) {
  try {
    const rl = await rateLimit(`widget-conversations:${clientIp(req)}`, 120, 60_000);
    if (!rl.ok) return tooManyRequests(rl.retryAfterSec);

    const { searchParams } = new URL(req.url);
    const tenantId = searchParams.get("tenantId") || "";
    const widgetToken = searchParams.get("widgetToken") || "";
    const visitorToken = searchParams.get("visitorToken") || "";
    if (!tenantId) {
      return NextResponse.json({ error: "tenantId الزامی است" }, { status: 400 });
    }

    const session = verifyWidgetToken(widgetToken);
    if (!session) {
      return NextResponse.json(
        { error: "نشست ویجت نامعتبر یا منقضی شده است. صفحه را تازه‌سازی کنید.", code: "WIDGET_TOKEN_INVALID" },
        { status: 401 }
      );
    }
    if (session.tenantId !== tenantId) {
      return NextResponse.json(
        { error: "نشست ویجت با این کسب‌وکار مطابقت ندارد", code: "WIDGET_TOKEN_MISMATCH" },
        { status: 403 }
      );
    }

    // Prefer the explicit visitor token, but accept the HttpOnly visitor cookie
    // so the list still loads after localStorage is cleared or unavailable.
    const queryVisitor = verifyWidgetVisitorToken(visitorToken);
    const cookieVisitor = verifyWidgetVisitorToken(readCookie(req, WIDGET_VISITOR_COOKIE));
    const visitor = queryVisitor && queryVisitor.tenantId === tenantId
      ? queryVisitor
      : cookieVisitor && cookieVisitor.tenantId === tenantId ? cookieVisitor : null;
    if (!visitor) {
      return NextResponse.json(
        { error: "شناسه بازدیدکننده نامعتبر است", code: "VISITOR_TOKEN_INVALID" },
        { status: 401 }
      );
    }

    const tenant = await db.tenant.findUnique({
      where: { id: tenantId },
      select: { status: true, deletedAt: true },
    });
    if (!tenant || tenant.deletedAt || tenant.status === "deleted") {
      return NextResponse.json({ error: "کسب‌وکار یافت نشد", code: "TENANT_NOT_FOUND" }, { status: 404 });
    }
    if (tenant.status === "suspended") {
      return NextResponse.json(
        { error: "این کسب‌وکار موقتاً غیرفعال شده است", code: "TENANT_SUSPENDED" },
        { status: 403 }
      );
    }

    // One-time migration for conversations created before visitor history
    // existed: the widget sends its locally persisted active conversation
    // (trackToken proves possession) so it can be attached to this visitor.
    const claimId = searchParams.get("claimConversationId") || "";
    const claimToken = searchParams.get("claimTrackToken") || "";
    if (claimId && claimToken && claimId.length <= 100 && claimToken.length >= 16 && claimToken.length <= 200) {
      await db.conversation
        .updateMany({
          where: { id: claimId, tenantId, channel: "widget", trackToken: claimToken, visitorId: null },
          data: { visitorId: visitor.visitorId },
        })
        .catch(() => {});
    }

    const rows = await db.conversation.findMany({
      where: {
        tenantId,
        visitorId: visitor.visitorId,
        channel: "widget",
        trackToken: { not: null },
        messageCount: { gt: 0 },
      },
      orderBy: { updatedAt: "desc" },
      take: MAX_CONVERSATIONS,
      select: {
        id: true,
        trackToken: true,
        status: true,
        messageCount: true,
        createdAt: true,
        updatedAt: true,
        messages: {
          where: { role: "user" },
          orderBy: { createdAt: "asc" },
          take: 1,
          select: { content: true },
        },
      },
    });

    const conversations = rows
      .filter((c) => !!c.trackToken)
      .map((c) => {
        const rawTitle = c.messages[0]?.content || "";
        return {
          id: c.id,
          trackToken: c.trackToken,
          title: rawTitle.replace(/\s+/g, " ").trim().slice(0, 80) || "گفتگو",
          status: c.status,
          messageCount: c.messageCount,
          createdAt: c.createdAt,
          updatedAt: c.updatedAt,
        };
      });

    return NextResponse.json(
      { conversations },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (e) {
    return handleRouteError(e, "widget/conversations");
  }
}
