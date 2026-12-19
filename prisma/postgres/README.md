# PostgreSQL schema (optional multi-instance path)

The default runtime uses SQLite for single-instance deployments. For horizontal scaling:

1. Provision PostgreSQL (v14+) and create a database.
2. Apply `0001_init.sql` (generated from `prisma/schema.postgresql.prisma`):
   ```bash
   psql "$DATABASE_URL" -f prisma/postgres/0001_init.sql
   ```
3. Copy or regenerate the Prisma client against the Postgres schema:
   ```bash
   npx prisma generate --schema prisma/schema.postgresql.prisma
   ```
   In deployment, swap `prisma/schema.prisma`'s datasource provider to `postgresql` (or point your build at the postgresql schema) and set `DATABASE_URL=postgresql://user:pass@host:5432/botler`.
4. Migrate existing SQLite data (run on a maintenance window with a backup):
   - Export tables in dependency order (`Plan`, `Tenant`, `User`, `AiProvider`, `Agent`, `KnowledgeItem`, `KnowledgeEmbedding`, `Conversation`, `Message`, `Lead`, `Booking`, `Subscription`, `Invoice`, `TokenUsageLog`, `ProcessedEvent`, `Referral`, `InternalLead`, `PlatformConfig`, `ChannelConnection`, `AuthSession`, `VerificationToken`, `OutboxEmail`, `RateLimitBucket`, `IngestionJob`, `AuditLog`, `Alert`, `Notification`, `UnansweredQuestion`, `SupportTicket`, `Announcement`, `WidgetInstall`) with a small export/import script using Prisma clients for both URLs.
   - Timestamps are stored as `DateTime` in both; booleans/JSON strings map 1:1.
5. Multi-instance settings: set `REDIS_URL` for shared rate limiting (in-memory store is per process fallback), keep the DB-backed ingestion queue/worker enabled on at least one instance, and configure `TRUSTED_PROXY_COUNT` for your ingress.

The application's health checks work on Postgres too (`_prisma_migrations` table is created by `prisma migrate`); if you apply `0001_init.sql` manually, also run `npx prisma migrate resolve --applied 0001_init` with the Postgres schema configured so `/api/ready` sees migrations.
