-- Cached AI-selected FAB placement per tenant + page layout fingerprint.
CREATE TABLE "WidgetPlacementCache" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT NOT NULL,
    "fingerprint" TEXT NOT NULL,
    "path" TEXT NOT NULL DEFAULT '',
    "placement" TEXT NOT NULL,
    "source" TEXT NOT NULL DEFAULT 'ai',
    "reason" TEXT NOT NULL DEFAULT '',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "WidgetPlacementCache_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "WidgetPlacementCache_tenantId_fingerprint_key" ON "WidgetPlacementCache"("tenantId", "fingerprint");
CREATE INDEX "WidgetPlacementCache_tenantId_updatedAt_idx" ON "WidgetPlacementCache"("tenantId", "updatedAt");
