-- CreateTable
CREATE TABLE "InvoiceEvent" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "invoiceId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "actorRole" TEXT NOT NULL DEFAULT 'system',
    "actorId" TEXT NOT NULL DEFAULT '',
    "message" TEXT NOT NULL DEFAULT '',
    "metadataJson" TEXT NOT NULL DEFAULT '{}',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "InvoiceEvent_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "Invoice" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "PaymentCard" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "cardNumber" TEXT NOT NULL,
    "holderName" TEXT NOT NULL,
    "bankName" TEXT NOT NULL DEFAULT '',
    "iban" TEXT NOT NULL DEFAULT '',
    "active" BOOLEAN NOT NULL DEFAULT true,
    "isPrimary" BOOLEAN NOT NULL DEFAULT false,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "note" TEXT NOT NULL DEFAULT '',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_Invoice" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "invoiceNumber" TEXT,
    "tenantId" TEXT NOT NULL,
    "planId" TEXT NOT NULL,
    "subtotal" INTEGER NOT NULL DEFAULT 0,
    "tax" INTEGER NOT NULL DEFAULT 0,
    "amount" INTEGER NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'IRT',
    "usdtRate" REAL,
    "usdtAmount" REAL,
    "billingCycle" TEXT NOT NULL DEFAULT 'monthly',
    "months" INTEGER NOT NULL DEFAULT 1,
    "status" TEXT NOT NULL DEFAULT 'pending_payment',
    "paymentRef" TEXT NOT NULL DEFAULT '',
    "trackingNumber" TEXT NOT NULL DEFAULT '',
    "paidAt" DATETIME,
    "paymentProvider" TEXT NOT NULL DEFAULT 'manual',
    "note" TEXT NOT NULL DEFAULT '',
    "rejectionReason" TEXT NOT NULL DEFAULT '',
    "confirmedBy" TEXT NOT NULL DEFAULT '',
    "confirmedAt" DATETIME,
    "reviewedBy" TEXT NOT NULL DEFAULT '',
    "reviewedAt" DATETIME,
    "fulfilledAt" DATETIME,
    "planSnapshotJson" TEXT NOT NULL DEFAULT '{}',
    "expiresAt" DATETIME,
    "receiptFile" TEXT NOT NULL DEFAULT '',
    "receiptMime" TEXT NOT NULL DEFAULT '',
    "receiptSha256" TEXT NOT NULL DEFAULT '',
    "receiptUploadedAt" DATETIME,
    "receiptAttempts" INTEGER NOT NULL DEFAULT 0,
    "payerCardLast4" TEXT NOT NULL DEFAULT '',
    "paymentDate" DATETIME,
    "displayedCardMasked" TEXT NOT NULL DEFAULT '',
    "periodStart" DATETIME NOT NULL,
    "periodEnd" DATETIME NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Invoice_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Invoice_planId_fkey" FOREIGN KEY ("planId") REFERENCES "Plan" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
INSERT INTO "new_Invoice" ("amount", "billingCycle", "confirmedAt", "confirmedBy", "createdAt", "currency", "id", "months", "note", "paidAt", "paymentProvider", "paymentRef", "periodEnd", "periodStart", "planId", "status", "subtotal", "tax", "tenantId", "usdtAmount", "usdtRate") SELECT "amount", "billingCycle", "confirmedAt", "confirmedBy", "createdAt", "currency", "id", "months", "note", "paidAt", "paymentProvider", "paymentRef", "periodEnd", "periodStart", "planId", "status", "subtotal", "tax", "tenantId", "usdtAmount", "usdtRate" FROM "Invoice";
DROP TABLE "Invoice";
ALTER TABLE "new_Invoice" RENAME TO "Invoice";
CREATE UNIQUE INDEX "Invoice_invoiceNumber_key" ON "Invoice"("invoiceNumber");
CREATE INDEX "Invoice_tenantId_idx" ON "Invoice"("tenantId");
CREATE INDEX "Invoice_tenantId_status_idx" ON "Invoice"("tenantId", "status");
CREATE INDEX "Invoice_createdAt_idx" ON "Invoice"("createdAt");
CREATE INDEX "Invoice_status_expiresAt_idx" ON "Invoice"("status", "expiresAt");
CREATE INDEX "Invoice_receiptSha256_idx" ON "Invoice"("receiptSha256");
CREATE TABLE "new_Plan" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "code" TEXT NOT NULL,
    "slug" TEXT,
    "name" TEXT NOT NULL,
    "nameEn" TEXT NOT NULL DEFAULT '',
    "description" TEXT NOT NULL,
    "priceMonthly" INTEGER NOT NULL,
    "originalPrice" INTEGER,
    "billingPeriod" TEXT NOT NULL DEFAULT 'monthly',
    "customPeriodDays" INTEGER,
    "trialEnabled" BOOLEAN NOT NULL DEFAULT false,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "isPublic" BOOLEAN NOT NULL DEFAULT true,
    "selfServe" BOOLEAN NOT NULL DEFAULT true,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "ctaText" TEXT NOT NULL DEFAULT 'خرید پلن',
    "archivedAt" DATETIME,
    "messageLimit" INTEGER NOT NULL,
    "conversationLimit" INTEGER NOT NULL,
    "voiceMinutes" INTEGER NOT NULL,
    "tokenLimit" INTEGER NOT NULL,
    "knowledgeItemsLimit" INTEGER NOT NULL DEFAULT -1,
    "knowledgeStorageMb" INTEGER NOT NULL DEFAULT -1,
    "channelsLimit" INTEGER NOT NULL DEFAULT -1,
    "operatorsLimit" INTEGER NOT NULL DEFAULT -1,
    "domainsLimit" INTEGER NOT NULL DEFAULT -1,
    "uploadSizeMb" INTEGER NOT NULL DEFAULT -1,
    "featuresJson" TEXT NOT NULL DEFAULT '[]',
    "featureFlagsJson" TEXT NOT NULL DEFAULT '{}',
    "popular" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);
INSERT INTO "new_Plan" ("code", "conversationLimit", "createdAt", "description", "featuresJson", "id", "messageLimit", "name", "popular", "priceMonthly", "tokenLimit", "updatedAt", "voiceMinutes") SELECT "code", "conversationLimit", "createdAt", "description", "featuresJson", "id", "messageLimit", "name", "popular", "priceMonthly", "tokenLimit", "updatedAt", "voiceMinutes" FROM "Plan";
DROP TABLE "Plan";
ALTER TABLE "new_Plan" RENAME TO "Plan";
CREATE UNIQUE INDEX "Plan_code_key" ON "Plan"("code");
CREATE UNIQUE INDEX "Plan_slug_key" ON "Plan"("slug");
CREATE TABLE "new_Subscription" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT NOT NULL,
    "planId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'active',
    "startedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "renewsAt" DATETIME NOT NULL,
    "messageUsage" INTEGER NOT NULL DEFAULT 0,
    "conversationUsage" INTEGER NOT NULL DEFAULT 0,
    "voiceUsage" INTEGER NOT NULL DEFAULT 0,
    "tokenUsage" INTEGER NOT NULL DEFAULT 0,
    "planSnapshotJson" TEXT NOT NULL DEFAULT '',
    "pendingPlanId" TEXT,
    "pendingPlanSnapshotJson" TEXT NOT NULL DEFAULT '',
    "pendingEffectiveAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Subscription_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Subscription_planId_fkey" FOREIGN KEY ("planId") REFERENCES "Plan" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
INSERT INTO "new_Subscription" ("conversationUsage", "createdAt", "id", "messageUsage", "planId", "renewsAt", "startedAt", "status", "tenantId", "tokenUsage", "updatedAt", "voiceUsage") SELECT "conversationUsage", "createdAt", "id", "messageUsage", "planId", "renewsAt", "startedAt", "status", "tenantId", "tokenUsage", "updatedAt", "voiceUsage" FROM "Subscription";
DROP TABLE "Subscription";
ALTER TABLE "new_Subscription" RENAME TO "Subscription";
CREATE UNIQUE INDEX "Subscription_tenantId_key" ON "Subscription"("tenantId");
CREATE INDEX "Subscription_tenantId_idx" ON "Subscription"("tenantId");
CREATE TABLE "new_Tenant" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "slug" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "businessType" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "website" TEXT NOT NULL DEFAULT '',
    "instagram" TEXT NOT NULL DEFAULT '',
    "whatsapp" TEXT NOT NULL DEFAULT '',
    "phone" TEXT NOT NULL DEFAULT '',
    "address" TEXT NOT NULL DEFAULT '',
    "logoUrl" TEXT NOT NULL DEFAULT '',
    "accentColor" TEXT NOT NULL DEFAULT '#10b981',
    "category" TEXT NOT NULL DEFAULT 'service',
    "allowedDomainsJson" TEXT NOT NULL DEFAULT '[]',
    "widgetSettingsJson" TEXT NOT NULL DEFAULT '{}',
    "hours" TEXT NOT NULL DEFAULT '',
    "socialJson" TEXT NOT NULL DEFAULT '{}',
    "language" TEXT NOT NULL DEFAULT 'fa',
    "requestedPlanCode" TEXT NOT NULL DEFAULT '',
    "planId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'active',
    "deletedAt" DATETIME,
    "indexable" BOOLEAN NOT NULL DEFAULT true,
    "publicFaqEnabled" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Tenant_planId_fkey" FOREIGN KEY ("planId") REFERENCES "Plan" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_Tenant" ("accentColor", "address", "allowedDomainsJson", "businessType", "category", "createdAt", "deletedAt", "description", "hours", "id", "instagram", "language", "logoUrl", "name", "phone", "planId", "requestedPlanCode", "slug", "socialJson", "status", "updatedAt", "website", "whatsapp", "widgetSettingsJson") SELECT "accentColor", "address", "allowedDomainsJson", "businessType", "category", "createdAt", "deletedAt", "description", "hours", "id", "instagram", "language", "logoUrl", "name", "phone", "planId", "requestedPlanCode", "slug", "socialJson", "status", "updatedAt", "website", "whatsapp", "widgetSettingsJson" FROM "Tenant";
DROP TABLE "Tenant";
ALTER TABLE "new_Tenant" RENAME TO "Tenant";
CREATE UNIQUE INDEX "Tenant_slug_key" ON "Tenant"("slug");
CREATE INDEX "Tenant_businessType_idx" ON "Tenant"("businessType");
CREATE INDEX "Tenant_category_idx" ON "Tenant"("category");
CREATE INDEX "Tenant_status_idx" ON "Tenant"("status");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE INDEX "InvoiceEvent_invoiceId_createdAt_idx" ON "InvoiceEvent"("invoiceId", "createdAt");

-- CreateIndex
CREATE INDEX "PaymentCard_active_sortOrder_idx" ON "PaymentCard"("active", "sortOrder");

-- ────────────────────────────────────────────────────────────
-- Data-preserving backfill (Phase B): seed existing plans/subscriptions/invoices
-- ────────────────────────────────────────────────────────────
UPDATE "Plan" SET "slug" = "code" WHERE "slug" IS NULL;
UPDATE "Plan" SET "selfServe" = false WHERE "code" = 'enterprise';
UPDATE "Plan" SET "sortOrder" = CASE "code" WHEN 'starter' THEN 10 WHEN 'growth' THEN 20 WHEN 'business' THEN 30 WHEN 'enterprise' THEN 40 ELSE 100 END WHERE "sortOrder" = 0;
UPDATE "Plan" SET "featureFlagsJson" = '{"humanHandoff":true,"bookings":true,"export":true,"customBranding":true,"apiAccess":true,"prioritySupport":false}' WHERE "featureFlagsJson" = '{}';

UPDATE "Subscription" SET "planSnapshotJson" = (
  SELECT json_object(
    'id', p."id", 'code', p."code", 'slug', p."slug", 'name', p."name", 'nameEn', p."nameEn",
    'description', p."description", 'price', p."priceMonthly", 'originalPrice', p."originalPrice",
    'billingPeriod', p."billingPeriod", 'customPeriodDays', p."customPeriodDays", 'currency', 'IRT',
    'messageLimit', p."messageLimit", 'conversationLimit', p."conversationLimit",
    'voiceMinutes', p."voiceMinutes", 'tokenLimit', p."tokenLimit",
    'knowledgeItemsLimit', p."knowledgeItemsLimit", 'knowledgeStorageMb', p."knowledgeStorageMb",
    'channelsLimit', p."channelsLimit", 'operatorsLimit', p."operatorsLimit",
    'domainsLimit', p."domainsLimit", 'uploadSizeMb', p."uploadSizeMb",
    'featuresJson', p."featuresJson", 'featureFlagsJson', p."featureFlagsJson",
    'ctaText', p."ctaText", 'popular', p."popular"
  ) FROM "Plan" p WHERE p."id" = "Subscription"."planId"
) WHERE "planSnapshotJson" = '';

UPDATE "Invoice" SET "invoiceNumber" = 'INV-' || upper(substr("id", -8)) WHERE "invoiceNumber" IS NULL;
UPDATE "Invoice" SET "planSnapshotJson" = (
  SELECT json_object(
    'id', p."id", 'code', p."code", 'slug', p."slug", 'name', p."name", 'nameEn', p."nameEn",
    'description', p."description", 'price', p."priceMonthly", 'originalPrice', p."originalPrice",
    'billingPeriod', p."billingPeriod", 'customPeriodDays', p."customPeriodDays", 'currency', 'IRT',
    'messageLimit', p."messageLimit", 'conversationLimit', p."conversationLimit",
    'voiceMinutes', p."voiceMinutes", 'tokenLimit', p."tokenLimit",
    'knowledgeItemsLimit', p."knowledgeItemsLimit", 'knowledgeStorageMb', p."knowledgeStorageMb",
    'channelsLimit', p."channelsLimit", 'operatorsLimit', p."operatorsLimit",
    'domainsLimit', p."domainsLimit", 'uploadSizeMb', p."uploadSizeMb",
    'featuresJson', p."featuresJson", 'featureFlagsJson', p."featureFlagsJson",
    'ctaText', p."ctaText", 'popular', p."popular"
  ) FROM "Plan" p WHERE p."id" = "Invoice"."planId"
) WHERE "planSnapshotJson" = '{}';
