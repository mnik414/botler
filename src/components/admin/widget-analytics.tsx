"use client";

import { WidgetAnalyticsPanel } from "@/components/widget/widget-analytics-view";

export function AdminWidgetAnalytics() {
  return <WidgetAnalyticsPanel endpoint="/api/admin/widget-analytics" showTenantTable />;
}
