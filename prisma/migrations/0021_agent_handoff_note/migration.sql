-- Optional per-business extra note appended to human-handoff replies.
ALTER TABLE "Agent" ADD COLUMN "handoffNote" TEXT NOT NULL DEFAULT '';
