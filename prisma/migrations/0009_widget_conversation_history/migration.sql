-- Per-visitor conversation history for the embeddable widget.
-- visitorId is an opaque, random identity derived only from a signed visitor
-- token (never trusted from the request body directly).
ALTER TABLE "Conversation" ADD COLUMN "visitorId" TEXT;

CREATE INDEX "Conversation_tenantId_visitorId_updatedAt_idx"
  ON "Conversation"("tenantId", "visitorId", "updatedAt");
