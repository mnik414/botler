import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { isResponse, requireRole } from "@/lib/auth";
import { handleRouteError } from "@/lib/http";

const INTERACTION_EVENTS = new Set([
  "mascot_poke",
  "mascot_drag_start",
  "mascot_drop",
  "mascot_throw",
  "mascot_action",
  "voice_hold",
]);

export async function GET(req: Request) {
  try {
    const auth = await requireRole(req, ["super_admin"]);
    if (isResponse(auth)) return auth;

    const now = new Date();
    const since30 = new Date(now.getTime() - 30 * 86400000);
    const [totalEvents, eventGroups, tenantEventGroups, tenants, recentEvents] = await Promise.all([
      db.widgetInteractionEvent.count(),
      db.widgetInteractionEvent.groupBy({ by: ["event"], _count: { _all: true } }),
      db.widgetInteractionEvent.groupBy({ by: ["tenantId", "event"], _count: { _all: true } }),
      db.tenant.findMany({ select: { id: true, name: true, slug: true, status: true, deletedAt: true } }),
      db.widgetInteractionEvent.findMany({
        where: { createdAt: { gte: since30 } },
        select: { event: true, sessionId: true, createdAt: true, metaJson: true },
      }),
    ]);

    const countMap = new Map<string, number>();
    for (const g of eventGroups) countMap.set(g.event, g._count._all);
    const total = totalEvents;

    const sessionIds = new Set(recentEvents.map((e) => e.sessionId).filter(Boolean));
    const localKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    const dailyMap = new Map<string, { total: number; opens: number; interactions: number }>();
    for (const ev of recentEvents) {
      const key = localKey(ev.createdAt);
      const row = dailyMap.get(key) || { total: 0, opens: 0, interactions: 0 };
      row.total += 1;
      if (ev.event === "widget_open") row.opens += 1;
      if (INTERACTION_EVENTS.has(ev.event)) row.interactions += 1;
      dailyMap.set(key, row);
    }
    const daily = Array.from({ length: 30 }, (_, i) => {
      const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (29 - i), 12);
      const key = localKey(d);
      const row = dailyMap.get(key) || { total: 0, opens: 0, interactions: 0 };
      return { date: key, ...row };
    });

    const actionCounts = new Map<string, number>();
    for (const ev of recentEvents) {
      if (ev.event !== "mascot_action") continue;
      let action = "";
      try {
        action = String(JSON.parse(ev.metaJson || "{}").action || "");
      } catch {}
      if (action) actionCounts.set(action, (actionCounts.get(action) || 0) + 1);
    }
    const actions = Array.from(actionCounts.entries())
      .map(([action, count]) => ({ action, count }))
      .sort((a, b) => b.count - a.count);

    const tenantMap = new Map<string, { total: number; opens: number; pokes: number; drags: number; throws: number; drops: number; actions: number; voiceHolds: number }>();
    for (const g of tenantEventGroups) {
      const row = tenantMap.get(g.tenantId) || { total: 0, opens: 0, pokes: 0, drags: 0, throws: 0, drops: 0, actions: 0, voiceHolds: 0 };
      const c = g._count._all;
      row.total += c;
      if (g.event === "widget_open") row.opens += c;
      if (g.event === "mascot_poke") row.pokes += c;
      if (g.event === "mascot_drag_start") row.drags += c;
      if (g.event === "mascot_throw") row.throws += c;
      if (g.event === "mascot_drop") row.drops += c;
      if (g.event === "mascot_action") row.actions += c;
      if (g.event === "voice_hold") row.voiceHolds += c;
      tenantMap.set(g.tenantId, row);
    }
    const byTenant = tenants
      .filter((t) => t.deletedAt === null && t.status !== "deleted")
      .map((t) => ({
        id: t.id,
        name: t.name,
        slug: t.slug,
        ...(tenantMap.get(t.id) || { total: 0, opens: 0, pokes: 0, drags: 0, throws: 0, drops: 0, actions: 0, voiceHolds: 0 }),
      }))
      .sort((a, b) => b.total - a.total);

    const byEvent = Array.from(countMap.entries())
      .map(([event, count]) => ({ event, count }))
      .sort((a, b) => b.count - a.count);

    return NextResponse.json({
      totals: {
        total,
        last30: recentEvents.length,
        sessions30: sessionIds.size,
        opens: countMap.get("widget_open") || 0,
        closes: countMap.get("widget_close") || 0,
        clicks: countMap.get("launcher_click") || 0,
        pokes: countMap.get("mascot_poke") || 0,
        drags: countMap.get("mascot_drag_start") || 0,
        throws: countMap.get("mascot_throw") || 0,
        drops: countMap.get("mascot_drop") || 0,
        actions: countMap.get("mascot_action") || 0,
        voiceHolds: countMap.get("voice_hold") || 0,
      },
      byEvent,
      byTenant,
      daily,
      actions,
    });
  } catch (e) {
    return handleRouteError(e, "admin/widget-analytics");
  }
}
