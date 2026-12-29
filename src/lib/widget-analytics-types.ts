export interface WidgetAnalyticsTotals {
  total: number;
  sessions: number;
  opens: number;
  closes: number;
  clicks: number;
  pokes: number;
  drags: number;
  throws: number;
  drops: number;
  actions: number;
  voiceHolds: number;
}

export interface WidgetAnalyticsTenantRow {
  id: string;
  name: string;
  slug: string;
  total: number;
  opens: number;
  pokes: number;
  drags: number;
  throws: number;
  drops: number;
  actions: number;
  voiceHolds: number;
}

export interface WidgetAnalyticsData {
  retentionDays: number;
  totals: WidgetAnalyticsTotals;
  byEvent: { event: string; count: number }[];
  byTenant: WidgetAnalyticsTenantRow[];
  daily: { date: string; total: number; opens: number; interactions: number }[];
  actions: { action: string; count: number }[];
}
