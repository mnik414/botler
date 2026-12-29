import { db } from "@/lib/db";
import type { WidgetAnalyticsData, WidgetAnalyticsTenantRow } from "@/lib/widget-analytics-types";

/** Widget interaction telemetry is low-value and automatically pruned after this window. */
export const WIDGET_EVENT_RETENTION_DAYS = 30;

const DAY_MS = 86_400_000;
const OPPORTUNISTIC_CLEANUP_INTERVAL_MS = 60 * 60_000;

const INTERACTION_EVENTS = new Set([
  "mascot_poke",
  "mascot_drag_start",
  "mascot_drop",
  "mascot_throw",
  "mascot_action",
  "voice_hold",
]);

export function widgetEventRetentionCutoff(now: Date = new Date()): Date {
  return new Date(now.getTime() - WIDGET_EVENT_RETENTION_DAYS * DAY_MS);
}

/** Delete WidgetInteractionEvent rows older than the retention window. */
export async function cleanupWidgetInteractionEvents(now: Date = new Date()): Promise<number> {
  const cutoff = widgetEventRetentionCutoff(now);
  const result = await db.widgetInteractionEvent.deleteMany({
    where: { createdAt: { lt: cutoff } },
  });
  return result.count;
}

let lastOpportunisticCleanupAt = 0;

/**
 * Best-effort guard for the ingestion route: at most one cleanup per hour per
 * process. The instrumentation scheduler still guarantees cleanup every 6h.
 */
export async function maybeCleanupWidgetInteractionEvents(nowMs: number = Date.now()): Promise<number> {
  if (nowMs - lastOpportunisticCleanupAt < OPPORTUNISTIC_CLEANUP_INTERVAL_MS) return 0;
  lastOpportunisticCleanupAt = nowMs;
  try {
    const removed = await cleanupWidgetInteractionEvents(new Date(nowMs));
    if (removed > 0) {
      console.log(`[widget-analytics] cleaned up ${removed} interaction events older than ${WIDGET_EVENT_RETENTION_DAYS} days`);
    }
    return removed;
  } catch (e) {
    console.error("[widget-analytics] cleanup failed", e);
    return 0;
  }
}

function emptyTenantRow(id: string, name: string, slug: string): WidgetAnalyticsTenantRow {
  return {
    id,
    name,
    slug,
    total: 0,
    opens: 0,
    pokes: 0,
    drags: 0,
    throws: 0,
    drops: 0,
    actions: 0,
    voiceHolds: 0,
  };
}

function localDayKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export async function getWidgetAnalytics(opts: {
  tenantId?: string;
  includeByTenant?: boolean;
  now?: Date;
} = {}): Promise<WidgetAnalyticsData> {
  const now = opts.now ?? new Date();
  const since = widgetEventRetentionCutoff(now);

  const tenantsPromise = opts.includeByTenant
    ? db.tenant.findMany({ select: { id: true, name: true, slug: true, status: true, deletedAt: true } })
    : Promise.resolve([] as Array<{ id: string; name: string; slug: string; status: string; deletedAt: Date | null }>);

  const [events, tenants] = await Promise.all([
    db.widgetInteractionEvent.findMany({
      where: {
        createdAt: { gte: since },
        ...(opts.tenantId ? { tenantId: opts.tenantId } : {}),
      },
      select: { tenantId: true, event: true, sessionId: true, createdAt: true, metaJson: true },
    }),
    tenantsPromise,
  ]);

  const sessionIds = new Set<string>();
  const eventCounts = new Map<string, number>();
  const actionCounts = new Map<string, number>();
  const dailyMap = new Map<string, { total: number; opens: number; interactions: number }>();
  const tenantRows = new Map<string, WidgetAnalyticsTenantRow>();

  for (const ev of events) {
    if (ev.sessionId) sessionIds.add(ev.sessionId);
    eventCounts.set(ev.event, (eventCounts.get(ev.event) || 0) + 1);

    const dayKey = localDayKey(ev.createdAt);
    const day = dailyMap.get(dayKey) || { total: 0, opens: 0, interactions: 0 };
    day.total += 1;
    if (ev.event === "widget_open") day.opens += 1;
    if (INTERACTION_EVENTS.has(ev.event)) day.interactions += 1;
    dailyMap.set(dayKey, day);

    if (ev.event === "mascot_action") {
      let action = "";
      try {
        action = String(JSON.parse(ev.metaJson || "{}").action || "");
      } catch {}
      if (action) actionCounts.set(action, (actionCounts.get(action) || 0) + 1);
    }

    if (opts.includeByTenant) {
      const row = tenantRows.get(ev.tenantId) || emptyTenantRow(ev.tenantId, "", "");
      row.total += 1;
      if (ev.event === "widget_open") row.opens += 1;
      if (ev.event === "mascot_poke") row.pokes += 1;
      if (ev.event === "mascot_drag_start") row.drags += 1;
      if (ev.event === "mascot_throw") row.throws += 1;
      if (ev.event === "mascot_drop") row.drops += 1;
      if (ev.event === "mascot_action") row.actions += 1;
      if (ev.event === "voice_hold") row.voiceHolds += 1;
      tenantRows.set(ev.tenantId, row);
    }
  }

  const daily = Array.from({ length: WIDGET_EVENT_RETENTION_DAYS }, (_, i) => {
    const d = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate() - (WIDGET_EVENT_RETENTION_DAYS - 1 - i),
      12,
    );
    const key = localDayKey(d);
    const row = dailyMap.get(key) || { total: 0, opens: 0, interactions: 0 };
    return { date: key, ...row };
  });

  const byEvent = Array.from(eventCounts.entries())
    .map(([event, count]) => ({ event, count }))
    .sort((a, b) => b.count - a.count);

  const actions = Array.from(actionCounts.entries())
    .map(([action, count]) => ({ action, count }))
    .sort((a, b) => b.count - a.count);

  const byTenant = opts.includeByTenant
    ? tenants
        .filter((t) => t.deletedAt === null && t.status !== "deleted")
        .map((t) => {
          const row = tenantRows.get(t.id);
          return row ? { ...row, name: t.name, slug: t.slug } : emptyTenantRow(t.id, t.name, t.slug);
        })
        .sort((a, b) => b.total - a.total)
    : [];

  return {
    retentionDays: WIDGET_EVENT_RETENTION_DAYS,
    totals: {
      total: events.length,
      sessions: sessionIds.size,
      opens: eventCounts.get("widget_open") || 0,
      closes: eventCounts.get("widget_close") || 0,
      clicks: eventCounts.get("launcher_click") || 0,
      pokes: eventCounts.get("mascot_poke") || 0,
      drags: eventCounts.get("mascot_drag_start") || 0,
      throws: eventCounts.get("mascot_throw") || 0,
      drops: eventCounts.get("mascot_drop") || 0,
      actions: eventCounts.get("mascot_action") || 0,
      voiceHolds: eventCounts.get("voice_hold") || 0,
    },
    byEvent,
    byTenant,
    daily,
    actions,
  };
}
