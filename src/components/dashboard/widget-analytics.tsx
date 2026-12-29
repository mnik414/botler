"use client";

import { WidgetAnalyticsPanel } from "@/components/widget/widget-analytics-view";

export function WidgetAnalyticsTab({ tenantId }: { tenantId: string }) {
  return <WidgetAnalyticsPanel endpoint={`/api/tenants/${tenantId}/widget-analytics`} />;
}
