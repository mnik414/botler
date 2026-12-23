-- Guided chat flows, pinned FAQ start buttons and per-message actions.
CREATE TABLE "ChatFlow" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT NOT NULL,
    "name" TEXT NOT NULL DEFAULT '',
    "isActive" BOOLEAN NOT NULL DEFAULT false,
    "nodesJson" TEXT NOT NULL DEFAULT '{}',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "ChatFlow_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "ChatFlow_tenantId_idx" ON "ChatFlow"("tenantId");
CREATE INDEX "ChatFlow_tenantId_isActive_idx" ON "ChatFlow"("tenantId", "isActive");

ALTER TABLE "KnowledgeItem" ADD COLUMN "isPinned" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "KnowledgeItem" ADD COLUMN "pinOrder" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "Conversation" ADD COLUMN "flowStateJson" TEXT NOT NULL DEFAULT '{}';
ALTER TABLE "Message" ADD COLUMN "actionsJson" TEXT NOT NULL DEFAULT '[]';
