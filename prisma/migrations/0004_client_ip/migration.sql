-- Track client IP on widget conversations/messages for abuse caps and PoW decisions
-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_Conversation" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT NOT NULL,
    "endUserName" TEXT NOT NULL DEFAULT 'مهمان',
    "endUserPhone" TEXT NOT NULL DEFAULT '',
    "endUserEmail" TEXT NOT NULL DEFAULT '',
    "channel" TEXT NOT NULL DEFAULT 'widget',
    "status" TEXT NOT NULL DEFAULT 'ai',
    "confidence" REAL NOT NULL DEFAULT 0,
    "satisfaction" INTEGER NOT NULL DEFAULT 0,
    "messageCount" INTEGER NOT NULL DEFAULT 0,
    "leadCaptured" BOOLEAN NOT NULL DEFAULT false,
    "satisfactionComment" TEXT NOT NULL DEFAULT '',
    "operatorUnread" INTEGER NOT NULL DEFAULT 0,
    "lastOperatorReadAt" DATETIME,
    "handoffAt" DATETIME,
    "operatorId" TEXT,
    "senderKey" TEXT,
    "trackToken" TEXT,
    "clientIp" TEXT NOT NULL DEFAULT '',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Conversation_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Conversation_operatorId_fkey" FOREIGN KEY ("operatorId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_Conversation" ("channel", "confidence", "createdAt", "endUserEmail", "endUserName", "endUserPhone", "handoffAt", "id", "lastOperatorReadAt", "leadCaptured", "messageCount", "operatorId", "operatorUnread", "satisfaction", "satisfactionComment", "senderKey", "status", "tenantId", "trackToken", "updatedAt") SELECT "channel", "confidence", "createdAt", "endUserEmail", "endUserName", "endUserPhone", "handoffAt", "id", "lastOperatorReadAt", "leadCaptured", "messageCount", "operatorId", "operatorUnread", "satisfaction", "satisfactionComment", "senderKey", "status", "tenantId", "trackToken", "updatedAt" FROM "Conversation";
DROP TABLE "Conversation";
ALTER TABLE "new_Conversation" RENAME TO "Conversation";
CREATE UNIQUE INDEX "Conversation_senderKey_key" ON "Conversation"("senderKey");
CREATE UNIQUE INDEX "Conversation_trackToken_key" ON "Conversation"("trackToken");
CREATE INDEX "Conversation_tenantId_idx" ON "Conversation"("tenantId");
CREATE INDEX "Conversation_status_idx" ON "Conversation"("status");
CREATE INDEX "Conversation_createdAt_idx" ON "Conversation"("createdAt");
CREATE INDEX "Conversation_tenantId_updatedAt_idx" ON "Conversation"("tenantId", "updatedAt");
CREATE TABLE "new_Message" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "conversationId" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "confidence" REAL NOT NULL DEFAULT 0,
    "tokens" INTEGER NOT NULL DEFAULT 0,
    "sourcesJson" TEXT NOT NULL DEFAULT '[]',
    "handoff" BOOLEAN NOT NULL DEFAULT false,
    "clientKey" TEXT,
    "deliveryStatus" TEXT NOT NULL DEFAULT '',
    "deliveryError" TEXT NOT NULL DEFAULT '',
    "deliveredAt" DATETIME,
    "channelPlatform" TEXT NOT NULL DEFAULT '',
    "externalRecipient" TEXT NOT NULL DEFAULT '',
    "clientIp" TEXT NOT NULL DEFAULT '',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Message_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "Conversation" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_Message" ("channelPlatform", "clientKey", "confidence", "content", "conversationId", "createdAt", "deliveredAt", "deliveryError", "deliveryStatus", "externalRecipient", "handoff", "id", "role", "sourcesJson", "tokens") SELECT "channelPlatform", "clientKey", "confidence", "content", "conversationId", "createdAt", "deliveredAt", "deliveryError", "deliveryStatus", "externalRecipient", "handoff", "id", "role", "sourcesJson", "tokens" FROM "Message";
DROP TABLE "Message";
ALTER TABLE "new_Message" RENAME TO "Message";
CREATE INDEX "Message_conversationId_idx" ON "Message"("conversationId");
CREATE INDEX "Message_conversationId_createdAt_idx" ON "Message"("conversationId", "createdAt");
CREATE INDEX "Message_role_idx" ON "Message"("role");
CREATE UNIQUE INDEX "Message_conversationId_clientKey_key" ON "Message"("conversationId", "clientKey");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

