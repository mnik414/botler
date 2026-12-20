import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { isResponse, requireRole } from "@/lib/auth";
import { handleRouteError } from "@/lib/http";
import { effectiveTenantStatus } from "@/lib/tenant-status";
import { BOTLER_TENANT_SLUG } from "@/lib/botler";

export async function GET(req: Request) {
  try {
    const auth = await requireRole(req, ["super_admin"]);
    if (isResponse(auth)) return auth;
    const since30 = new Date(Date.now() - 30 * 86400000);
    const [tenants, plans, users, conversations, leads, tokensByTenant, tokensByModel, tokenAgg, invoices, revenueAgg, internalLeads, recentConversations, unanswered] = await Promise.all([
      db.tenant.findMany({ include: { plan: true, subscription: true } }),
      db.plan.findMany(),
      db.user.count({ where: { deletedAt: null } }),
      db.conversation.count(),
      db.lead.count(),
      db.tokenUsageLog.groupBy({ by: ["tenantId"], _sum: { tokens: true } }),
      db.tokenUsageLog.groupBy({ by: ["model"], _sum: { tokens: true }, _count: { _all: true } }),
      db.tokenUsageLog.aggregate({ _sum: { tokens: true } }),
      db.invoice.findMany({ where: { status: "paid", createdAt: { gte: since30 } }, select: { amount: true, createdAt: true } }),
      db.invoice.aggregate({ where: { status: "paid" }, _sum: { amount: true } }),
      db.internalLead.count(),
      db.conversation.findMany({ where: { createdAt: { gte: since30 } }, select: { createdAt: true } }),
      db.unansweredQuestion.count({ where: { resolvedAt: null } }),
    ]);
    const tokensMap = new Map(tokensByTenant.map((t) => [t.tenantId, t._sum.tokens || 0]));
    const now = new Date();
    const localKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    const revenueByDay = new Map<string, number>();
    for (const inv of invoices) {
      const key = localKey(inv.createdAt);
      revenueByDay.set(key, (revenueByDay.get(key) || 0) + inv.amount);
    }
    const conversationsByDay = new Map<string, number>();
    for (const c of recentConversations) {
      const key = localKey(c.createdAt);
      conversationsByDay.set(key, (conversationsByDay.get(key) || 0) + 1);
    }
    const last30 = Array.from({ length: 30 }, (_, i) => {
      const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (29 - i), 12);
      const key = localKey(d);
      return { date: key, revenue: revenueByDay.get(key) || 0, conversations: conversationsByDay.get(key) || 0 };
    });

    const enriched = tenants.map((t) => ({ ...t, effectiveStatus: effectiveTenantStatus(t, t.subscription) }));
    const liveTenants = enriched.filter((t) => t.effectiveStatus !== "deleted" && t.slug !== BOTLER_TENANT_SLUG);
    // MRR counts only paid/active subscriptions of non-suspended, non-deleted workspaces.
    const payingTenants = enriched.filter((t) => t.effectiveStatus === "active" && t.subscription?.status === "active");
    const byPlan = plans.map((p) => {
      const count = payingTenants.filter((t) => t.planId === p.id).length;
      return { plan: p.name, code: p.code, count, revenue: count * p.priceMonthly };
    });
    const topTenants = payingTenants
      .map((t) => ({
        id: t.id, name: t.name, slug: t.slug, plan: t.plan?.name, status: t.effectiveStatus, createdAt: t.createdAt,
        mrr: t.plan?.priceMonthly || 0, tokens: tokensMap.get(t.id) || 0,
      }))
      .sort((a, b) => b.mrr - a.mrr)
      .slice(0, 8);

    const countByStatus: Record<string, number> = {};
    for (const t of liveTenants) countByStatus[t.effectiveStatus] = (countByStatus[t.effectiveStatus] || 0) + 1;

    return NextResponse.json({
      kpis: {
        totalTenants: liveTenants.length,
        activeTenants: liveTenants.filter((t) => t.effectiveStatus === "active" || t.effectiveStatus === "trial").length,
        payingTenants: payingTenants.length,
        trialTenants: countByStatus["trial"] || 0,
        suspendedTenants: liveTenants.filter((t) => t.effectiveStatus === "suspended").length,
        totalUsers: users,
        totalConversations: conversations,
        totalLeads: leads,
        totalInternalLeads: internalLeads,
        mrr: payingTenants.reduce((s, t) => s + (t.plan?.priceMonthly || 0), 0),
        totalRevenue: revenueAgg._sum.amount || 0,
        totalTokens: tokenAgg._sum.tokens || 0,
        unansweredCount: unanswered,
        tenantsByStatus: countByStatus,
      },
      plans: byPlan,
      topTenants,
      revenueTrend: last30,
      // Token usage includes every non-deleted tenant (including the platform's
      // own assistant) so the breakdown is consistent with kpis.totalTokens.
      tokenUsageByTenant: enriched
        .filter((t) => t.effectiveStatus !== "deleted")
        .map((t) => ({
          id: t.id,
          name: t.name,
          slug: t.slug,
          plan: t.plan?.name || null,
          isPlatform: t.slug === BOTLER_TENANT_SLUG,
          tokens: tokensMap.get(t.id) || 0,
        }))
        .sort((a, b) => b.tokens - a.tokens)
        .slice(0, 10),
      tokenUsageByModel: tokensByModel
        .map((m) => ({
          model: m.model || "unknown",
          tokens: m._sum.tokens || 0,
          requests: m._count?._all || 0,
        }))
        .sort((a, b) => b.tokens - a.tokens)
        .slice(0, 8),
    });
  } catch (e) {
    return handleRouteError(e, "admin/stats");
  }
}
