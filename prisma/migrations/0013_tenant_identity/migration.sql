-- Per-tenant site identity integration and verified visitor identities.
CREATE TABLE "TenantIdentityConfig" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "endpointPath" TEXT NOT NULL DEFAULT '/api/botler/identity',
    "secretEncrypted" TEXT NOT NULL DEFAULT '',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "TenantIdentityConfig_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "TenantIdentityConfig_tenantId_key" ON "TenantIdentityConfig"("tenantId");

CREATE TABLE "WidgetVisitorIdentity" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT NOT NULL,
    "visitorId" TEXT NOT NULL,
    "phone" TEXT NOT NULL DEFAULT '',
    "name" TEXT NOT NULL DEFAULT '',
    "customerId" TEXT NOT NULL DEFAULT '',
    "activePlanJson" TEXT NOT NULL DEFAULT '',
    "verifiedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "WidgetVisitorIdentity_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "WidgetVisitorIdentity_tenantId_visitorId_key" ON "WidgetVisitorIdentity"("tenantId", "visitorId");
CREATE INDEX "WidgetVisitorIdentity_tenantId_phone_idx" ON "WidgetVisitorIdentity"("tenantId", "phone");

CREATE TABLE "WidgetIdentityNonce" (
    "jti" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "WidgetIdentityNonce_createdAt_idx" ON "WidgetIdentityNonce"("createdAt");
