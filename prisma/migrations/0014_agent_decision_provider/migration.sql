-- Optional per-tenant provider used for cheap decision-model calls (e.g. Gemini Decision 2).
ALTER TABLE "Agent" ADD COLUMN "decisionProviderId" TEXT;
