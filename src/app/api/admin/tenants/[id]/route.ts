import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { isResponse, requireRole } from "@/lib/auth";
import { handleRouteError } from "@/lib/http";
import { effectiveTenantStatus } from "@/lib/tenant-status";
import { parseAllowedDomains, parseWidgetSettings } from "@/lib/tenant-settings";

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const auth = await requireRole(req, ["super_admin"]);
    if (isResponse(auth)) return auth;
    const { id } = await params;
    const tenant = await db.tenant.findUnique({
      where: { id },
      include: {
        plan: true,
        subscription: { include: { plan: true } },
        agent: { select: { id: true, name: true, model: true, modelOverride: true, aiProviderId: true, humanHandoff: true, growthLoop: true, captureLeads: true } },
        users: { select: { id: true, email: true, name: true, role: true, emailVerifiedAt: true, twoFactorEnabled: true, lastLoginAt: true, deletedAt: true, createdAt: true }, orderBy: { createdAt: "asc" } },
        knowledge: { select: { id: true, title: true, type: true, status: true, size: true, errorMessage: true, progress: true, createdAt: true }, orderBy: { createdAt: "desc" }, take: 50 },
        channelConnections: { select: { id: true, platform: true, status: true, handle: true, lastTestedAt: true, lastTestOk: true, errorMessage: true, lastErrorAt: true, lastMessageAt: true, messageCount: true } },
        invoices: { include: { plan: { select: { name: true, code: true } } }, orderBy: { createdAt: "desc" }, take: 20 },
        aiProviders: { select: { id: true, name: true, type: true, model: true, baseUrl: true, isActive: true, isGlobal: true, healthState: true, lastError: true, failureCount: true, lastTestedAt: true, lastTestOk: true, priority: true } },
        ingestionJobs: { orderBy: { createdAt: "desc" }, take: 20, select: { id: true, type: true, status: true, progress: true, sourceName: true, errorMessage: true, attempts: true, maxAttempts: true, createdAt: true, finishedAt: true } },
        widgetInstalls: { orderBy: { lastSeenAt: "desc" }, take: 10 },
        alerts: { where: { resolvedAt: null }, orderBy: { createdAt: "desc" }, take: 10 },
      },
    });
    if (!tenant) return NextResponse.json({ error: "کسب‌وکار یافت نشد" }, { status: 404 });
    const [conversations, tokenAgg, auditLogs] = await Promise.all([
      db.conversation.findMany({ where: { tenantId: id }, orderBy: { updatedAt: "desc" }, take: 15, select: { id: true, endUserName: true, channel: true, status: true, messageCount: true, satisfaction: true, updatedAt: true } }),
      db.tokenUsageLog.aggregate({ where: { tenantId: id }, _sum: { tokens: true } }),
      db.auditLog.findMany({ where: { tenantId: id }, orderBy: { createdAt: "desc" }, take: 20 }),
    ]);
    const { aiProviders: _p, ...rest } = tenant;
    return NextResponse.json({
      ...rest,
      effectiveStatus: effectiveTenantStatus(tenant, tenant.subscription),
      allowedDomains: parseAllowedDomains(tenant.allowedDomainsJson),
      widgetSettings: parseWidgetSettings(tenant.widgetSettingsJson),
      aiProviders: tenant.aiProviders,
      totalTokens: tokenAgg._sum.tokens || 0,
      recentConversations: conversations,
      auditLogs,
    });
  } catch (e) {
    return handleRouteError(e, "admin/tenants/[id]");
  }
}
