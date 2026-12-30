import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { analyzeConversations } from "@/lib/ai-engine";
import { isResponse, requireTenantOwner } from "@/lib/auth";
import { handleRouteError } from "@/lib/http";
import { effectiveTenantStatus } from "@/lib/tenant-status";
import { BOTLER_TENANT_SLUG } from "@/lib/botler";

const CHANNELS = ["widget", "website", "telegram", "bale", "instagram", "whatsapp", "tiktok", "airbnb", "voice"];

export async function GET(req: Request, { params }: { params: Promise<{ tenantId: string }> }) {
  try {
    const { tenantId: requested } = await params;
    const auth = await requireTenantOwner(req, requested);
    if (isResponse(auth)) return auth;
    const tenantId = auth.tenantId;
    const { searchParams } = new URL(req.url);
    const daysRaw = Number(searchParams.get("days") || 14);
    const days = [7, 14, 30, 90].includes(daysRaw) ? daysRaw : 14;
    const since = new Date(Date.now() - days * 86400000);
    const now = new Date();
    const dayStart = new Date(now); dayStart.setHours(0, 0, 0, 0);

    const [
      tenant, subscription, totalConversations, totalLeads, windowConversations,
      windowLeads, leadsByStatusRows, convertedValue, tokenAgg, internalLeads, unansweredCount,
    ] = await Promise.all([
      db.tenant.findUnique({ where: { id: tenantId }, include: { plan: true } }),
      db.subscription.findUnique({ where: { tenantId }, include: { plan: true } }),
      db.conversation.count({ where: { tenantId } }),
      db.lead.count({ where: { tenantId } }),
      db.conversation.findMany({
        where: { tenantId, createdAt: { gte: since } },
        select: { id: true, status: true, leadCaptured: true, satisfaction: true, confidence: true, createdAt: true, channel: true },
        orderBy: { createdAt: "desc" },
        take: 5000,
      }),
      db.lead.findMany({ where: { tenantId, createdAt: { gte: since } }, select: { createdAt: true, status: true }, take: 5000 }),
      db.lead.groupBy({ by: ["status"], where: { tenantId }, _count: { _all: true } }),
      db.lead.aggregate({ where: { tenantId, status: "converted" }, _sum: { value: true } }),
      db.tokenUsageLog.aggregate({ where: { tenantId, createdAt: { gte: since } }, _sum: { tokens: true } }),
      db.internalLead.count({ where: { tenantId } }),
      db.unansweredQuestion.count({ where: { tenantId, resolvedAt: null } }),
    ]);

    const analysis = await analyzeConversations(tenantId, Math.max(days, 30));

    // Accurate per-day trends for the requested window.
    const localKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    const convByDay = new Map<string, number>();
    for (const c of windowConversations) {
      const key = localKey(c.createdAt);
      convByDay.set(key, (convByDay.get(key) || 0) + 1);
    }
    const leadsByDay = new Map<string, number>();
    for (const l of windowLeads) {
      const key = localKey(l.createdAt);
      leadsByDay.set(key, (leadsByDay.get(key) || 0) + 1);
    }
    const trends = Array.from({ length: days }, (_, i) => {
      const d = new Date(dayStart.getFullYear(), dayStart.getMonth(), dayStart.getDate() - (days - 1 - i), 12);
      const key = localKey(d);
      return { date: key, conversations: convByDay.get(key) || 0, leads: leadsByDay.get(key) || 0 };
    });

    const channelSet = new Set<string>(CHANNELS);
    for (const c of windowConversations) if (c.channel) channelSet.add(c.channel);
    const channels = Array.from(channelSet).map((ch) => ({ channel: ch, count: windowConversations.filter((c) => c.channel === ch).length })).filter((c) => c.count > 0 || CHANNELS.includes(c.channel));

    const rated = windowConversations.filter((c) => (c.satisfaction || 0) > 0);
    const avgSatisfaction = rated.length ? rated.reduce((s, c) => s + c.satisfaction, 0) / rated.length : 0;
    const avgConfidence = windowConversations.length
      ? windowConversations.reduce((s, c) => s + (c.confidence || 0), 0) / windowConversations.length
      : 0;
    const statusCounts = new Map(leadsByStatusRows.map((r) => [r.status, r._count._all]));
    const isPlatform = tenant?.slug === BOTLER_TENANT_SLUG;
    const usageLimit = (value: number | undefined) => (isPlatform ? -1 : (value ?? 0));

    return NextResponse.json({
      tenant,
      subscription,
      effectiveStatus: effectiveTenantStatus(tenant || {}, subscription),
      kpis: {
        totalConversations,
        totalLeads,
        windowConversations: windowConversations.length,
        windowLeads: windowLeads.length,
        convertedLeads: statusCounts.get("converted") || 0,
        conversionRate: windowConversations.length ? Number((windowLeads.length / windowConversations.length).toFixed(2)) : 0,
        handoffCount: windowConversations.filter((c) => c.status === "handoff").length,
        avgConfidence: Number(avgConfidence.toFixed(2)),
        avgSatisfaction: Number(avgSatisfaction.toFixed(1)),
        satisfactionCount: rated.length,
        totalTokens: tokenAgg._sum.tokens || 0,
        revenue: convertedValue._sum.value || 0,
        internalLeads,
        unansweredCount,
      },
      usage: subscription
        ? {
            message: { used: subscription.messageUsage, limit: usageLimit(subscription.plan?.messageLimit) },
            conversation: { used: subscription.conversationUsage, limit: usageLimit(subscription.plan?.conversationLimit) },
            voice: { used: subscription.voiceUsage, limit: usageLimit(subscription.plan?.voiceMinutes) },
            token: { used: subscription.tokenUsage, limit: usageLimit(subscription.plan?.tokenLimit) },
          }
        : isPlatform
          ? {
              message: { used: 0, limit: -1 },
              conversation: { used: 0, limit: -1 },
              voice: { used: 0, limit: -1 },
              token: { used: 0, limit: -1 },
            }
          : null,
      trends,
      channels,
      leadsByStatus: ["new", "contacted", "converted", "lost"].map((s) => ({ status: s, count: statusCounts.get(s) || 0 })),
      analysis: { ...analysis, avgSatisfaction: Number(avgSatisfaction.toFixed(2)) },
    });
  } catch (e) {
    return handleRouteError(e, "analytics");
  }
}
