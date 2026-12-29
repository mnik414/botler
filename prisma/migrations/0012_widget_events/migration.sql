-- Privacy-safe interaction telemetry for the widget FAB/mascot.
CREATE TABLE "WidgetInteractionEvent" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL DEFAULT '',
    "event" TEXT NOT NULL,
    "path" TEXT NOT NULL DEFAULT '',
    "metaJson" TEXT NOT NULL DEFAULT '{}',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "WidgetInteractionEvent_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "WidgetInteractionEvent_tenantId_createdAt_idx" ON "WidgetInteractionEvent"("tenantId", "createdAt");
CREATE INDEX "WidgetInteractionEvent_event_createdAt_idx" ON "WidgetInteractionEvent"("event", "createdAt");
CREATE INDEX "WidgetInteractionEvent_sessionId_idx" ON "WidgetInteractionEvent"("sessionId");
CREATE INDEX "WidgetInteractionEvent_createdAt_idx" ON "WidgetInteractionEvent"("createdAt");
