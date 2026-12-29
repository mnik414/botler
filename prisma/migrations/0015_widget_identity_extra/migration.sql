-- Per-customer extra context from the site identity endpoint (assistant phone, plans, ...).
ALTER TABLE "WidgetVisitorIdentity" ADD COLUMN "extraText" TEXT NOT NULL DEFAULT '';
