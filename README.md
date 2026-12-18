# Butler (باتلر) — AI Receptionist Platform

A multi-tenant AI receptionist SaaS for businesses: embeddable chat widget, Messenger channels (Telegram, Bale, Instagram, WhatsApp, TikTok), hybrid RAG knowledge base (PDF/DOCX/XLSX/CSV/TXT/URL crawling), lead & booking capture, human handoff with real delivery, manual invoice billing with admin confirmation, and full admin/owner/operator dashboards.

> Security: never commit `.env`, `*.db`, secrets or keys. `.gitignore`/`.dockerignore` and CI's secret scan enforce this. If history contains leaked DBs, follow `OWNER_ACTIONS.md §1.6` and `scripts/clean-history.sh` (history rewrite + credential rotation are manual, coordinated operations).

---

## Quick start (local)

```bash
cp .env.example .env
# Set DATABASE_URL, JWT_SECRET (>=32 chars), SECRETS_ENCRYPTION_KEY, NEXT_PUBLIC_BASE_URL
npm install
npx prisma generate
npx prisma migrate deploy
npm run db:seed        # optional demo data (refuses production unless ALLOW_PROD_SEED=1)
npm run dev            # http://localhost:3000
```

Production standalone:

```bash
npm run build
npm start
```

Quality gates:

```bash
npm run typecheck
npm run lint                    # 0 errors
npm run test                    # unit + security tests
npm run build
npx prisma validate
npx prisma migrate diff --from-schema-datasource prisma/schema.prisma --to-schema-datamodel prisma/schema.prisma --exit-code
npm run verify:duplication
npm run verify:secrets
npm run audit:deps
npm run test:integration        # standalone server + mock AI/channel/website + temp DB
npm run test:redteam            # deterministic prompt-injection suite
npm run test:dev-pdf            # PDF ingestion against next dev
npm run test:e2e                # headless Chrome/CDP widget hosts (sync/async/CSP/CSS/mobile/double/bad-provider)
npm run test:load               # concurrent public requests smoke
```

`test:integration`, `test:e2e`, `test:dev-pdf`, `test:load` require `npm run build` first (they start the production standalone server). Browser tests need Google Chrome/Chromium (`CHROME_BIN` overrides the binary).

## Environment variables

| Variable | Required | Purpose |
|---|---|---|
| `DATABASE_URL` | yes | SQLite `file:...` (default) or PostgreSQL URL with the PG schema path. |
| `JWT_SECRET` | yes (prod) | >= 32 chars. Signs session tokens; boot validation fails fast in production. |
| `SECRETS_ENCRYPTION_KEY` | recommended | AES-256-GCM key for provider API keys / channel credentials / 2FA secrets. Falls back to `JWT_SECRET` (set separately so JWT rotation doesn't lock secrets). |
| `WIDGET_SIGNING_KEY` | recommended | HMAC key for widget session tokens & PoW challenges. Falls back to `SECRETS_ENCRYPTION_KEY`/`JWT_SECRET`. |
| `NEXT_PUBLIC_BASE_URL` | yes (prod) | Public origin used for webhooks, e-mail links, canonical metadata. |
| `TRUSTED_PROXY_COUNT` | yes behind proxy | Number of trusted reverse proxies appending to `X-Forwarded-For` (production default 0 → ignores spoofable headers; set 1 behind Caddy/Traefik). `TRUSTED_REAL_IP_HEADER=1` optionally trusts `X-Real-IP` from a trusted proxy. |
| `REDIS_URL` | optional | Shared rate-limit store for multi-instance deployments (dependency-free RESP client). Memory store used otherwise; critical login/signup limits are DB-durable. |
| `SMTP_URL` | optional | `smtps://user:pass@smtp.example:465` or `smtp://...:587`. Without it, e-mails go to the `OutboxEmail` table + logs (dev fallback). |
| `LLM_TIMEOUT_MS` | optional | Provider call timeout (default 20000ms; admin setting also configurable, capped 60s). |
| `LLM_MAX_RETRIES`, `LLM_CIRCUIT_THRESHOLD`, `LLM_CIRCUIT_SECONDS` | optional | Retry/backoff and circuit-breaker tuning. |
| `ALLOW_PRIVATE_AI_BASE_URL=1` | dev/test only | Allows private/HTTP AI provider base URLs (e.g., local Ollama/tests). Never use in production. |
| `CRAWLER_ALLOW_PRIVATE=1` | test only | Allows crawler to reach localhost test sites. |
| `OCR_COMMAND`, feature flag `ocr` | optional | OCR hook: command receives `{file}` placeholder; stdout is extracted text. Default disabled → scanned PDFs return a clear "OCR not enabled" error. |
| `TELEGRAM_API_BASE`, `BALE_API_BASE` | test only | Override platform API bases for mock-server integration tests. |
| `TURNSTILE_SECRET_KEY` / `NEXT_PUBLIC_TURNSTILE_SITE_KEY` | optional | Cloudflare Turnstile bot protection when enabled via feature flag; otherwise self-hosted PoW on anomalies. |
| `ALERT_WEBHOOK_URL` | optional | Receives JSON alert callbacks (provider outage, failed webhooks/jobs). Admin e-mails are also sent via mailer. |
| `SENTRY_DSN`, `LOG_SINK_URL`, `LOG_LEVEL` | optional | Error-tracking/log sink hooks in structured JSON logger. |
| `METRICS_TOKEN` | optional | Bearer token for `/api/metrics` (`/api/metrics` is open if unset). |
| `BACKUP_DIR`, `BACKUP_RETENTION_DAYS`, `BACKUP_ENCRYPTION_KEY`, `BACKUP_UPLOAD_CMD` | optional | Backup script options (see below). |
| `ALLOW_PROD_SEED=1` | explicit opt-in | Allows `db:seed` with demo credentials in production. |

## AI providers (out of the box)

No silent broken default (the old `z-ai-web-dev-sdk`/`.z-ai-config` dependency is removed). Resolution chain for every chat call:

1. Agent's selected provider (`Agent.aiProviderId`, must be active and owned by the tenant or global)
2. Tenant-owned active providers (ordered by priority)
3. Admin-configured global default (`PlatformConfig.default_ai_provider_id`)
4. Other active global providers (priority order)

If no provider is configured the API returns `503 {code:"AI_NOT_CONFIGURED"}` and consumes **no quota**; admins see an alert and owners see a clear warning in «تنظیم منشی». Provider calls use runtime SSRF validation + DNS pinning, timeouts, retries with exponential backoff, a DB-backed circuit breaker and ordered fallback. Model override: `Agent.modelOverride` (empty = provider's model). TokenUsageLog records the effective model.

Admins configure global providers and defaults in **پنل مدیریت → موتور هوش مصنوعی / تنظیمات پلتفرم**. Business owners can add/select/test their own encrypted provider in **تنظیم منشی → ارائه‌دهنده هوش مصنوعی** (never global, keys never returned).

## RAG / ingestion

- Hybrid retrieval: Persian-normalized BM25 + per-tenant embeddings (`KnowledgeEmbedding` table) fused with reciprocal-rank fusion + calibrated threshold. Without an embedding provider it falls back to improved lexical retrieval; the active mode is shown to owners. Vector DB can replace the embedding store behind `src/lib/rag.ts`.
- Ingestion is a DB-backed job queue with in-process worker: statuses `queued / processing / succeeded / failed`, progress, retries with backoff, error messages visible in owner UI, dead-letter admin alerts.
- PDFs work in dev and the standalone production build (explicit `pdf.worker.mjs` path + `outputFileTracingIncludes`). Distinct messages for corrupt vs scanned/empty vs server errors.
- Uploads are body-size limited **before** full parsing, magic-byte validated, zip-bomb checked; `xlsx@0.18.5` is replaced by the in-repo ZIP+XML reader (`src/lib/xlsx-reader.ts`).
- Website source uses a safe background crawler: SSRF/DNS pinning, private-IP blocking, robots.txt, same-domain only, depth/page/size/time caps, content-type checks, dedupe, recrawl scheduling, HTML-to-text cleaning.
- Knowledge edit/update/reindex + immediate cache invalidation.

## Auth & security

- JWT cookie sessions stored in `AuthSession` (revocable), bcrypt cost 12, CSRF double-submit cookie + Origin checks in `src/proxy.ts`.
- E-mail verification, one-time expiring password reset/verification tokens, TOTP 2FA (mandatory for super_admin; optional for owners), session list/revoke, admin-initiated password reset.
- New signups start on a 14-day Starter-size trial until e-mail verification; verification upgrades to the normal 30-day trial plan (`trial_plan` admin setting, default Starter).
- Rate limiting: trusted-proxy IP derivation, store interface (memory default / Redis via `REDIS_URL`), DB-durable buckets for login & signup, per-IP+account composite login throttle (no global account lockout).
- Global CSP `frame-ancestors 'none'` + `X-Frame-Options: DENY` except the widget embed route, which computes `frame-ancestors` from the tenant's allowed domains (or `*` in legacy unrestricted mode).
- Bounded request bodies everywhere; webhook signatures verified **before** JSON parsing.

## Widget

Single snippet generator: `src/lib/widget-snippet.ts` (used by Dashboard → نصب ویجت, channels, demo, docs). The loader is content-hashed (`public/widget-<hash>.js`), tiny, async-safe with a queue stub, Shadow-DOM isolated, lazy-creates the iframe on first click, mobile-safe (`dvh`, safe-area), and records install health (`/api/widget/ping`) shown in the dashboard. `/api/chat` requires a short-lived signed widget session token issued by `/api/widget/session` after Origin/Referer allow-list validation (tenants without domains stay in unrestricted mode with a dashboard warning). Per-session/IP/tenant daily caps, new-conversation caps, anomaly PoW challenge, optional Turnstile. Widget replies use SSE (`/api/chat/stream`) with progressive rendering; operator replies are delivered via server-backed history polling (widget) or channel adapters (messengers). Sources/confidence are hidden by default (owner opt-in).

## Channels

Connect flow validates credentials and sets the webhook before marking `connected`; failures stay `needs_action`/`error` with messages visible in UI. Telegram/Bale/Bale docs implementation: Bale `setWebhook` sends only documented `url`; inbound authenticated via an unguessable per-tenant `key` query param plus optional secret header (`BALE_WEBHOOK_SECRET_HEADER=1`). Outbound replies chunk long messages and retry 429/5xx with backoff; failed deliveries retry up to 3 attempts then dead-letter with admin alert. Webhook idempotency is tenant-scoped; retries resend stored reply without re-running the LLM. Periodic channel health checks (also manual in admin Health).

## Billing

Self-serve checkout creates a pending invoice (tax/cycles in `src/lib/plans.ts`). Payment is manual: admin **پرداخت‌ها** confirms paid/failed/pending with `paymentRef` + `note`, invoice detail/print, audit log, and atomic plan activation (subscription active, renewsAt extended, usage reset only on plan change/new period). Export CSV from owner billing/admin payments. Payment provider field is stored and ready for a future gateway adapter.

## Admin & owner features

- Admin: users (create/suspend/restore/role/password reset), businesses with drill-down (knowledge, channels, providers, usage, invoices, jobs, widget installs, alerts), plan change/trial extension/soft-delete/restore, safe 15-min audited impersonation with banner, payments, plans, revenue, tokens, AI providers, global settings (default/embedding provider, trial plan, limits, flags, payment instructions, USDT override, prompts), system health (DB/queue/providers/channels/disk/alerts + manual check), audit log, conversations moderation, support tickets & announcements.
- Owner: dashboard with live overview/usage warnings, profile edit + logo upload + hours/social, knowledge edit/reindex, bookings UI with status, unanswered questions → FAQ conversion, satisfaction ratings, analytics with accurate trends/channels/date windows, notifications, team/operators with password reset, channels, agent/provider/model/lead settings, billing/invoices export, referral, widget install + install health, security (2FA + sessions).
- Dedicated public business page at `/<slug>` is server-rendered with per-tenant metadata/OpenGraph/canonical, sitemap/robots, friendly not-found/suspended states.

## Backups & restore

```bash
# create consistent WAL-safe backup (optional encryption + retention + offsite hook)
BACKUP_DIR=backups BACKUP_ENCRYPTION_KEY="..." BACKUP_RETENTION_DAYS=14 \
  BACKUP_UPLOAD_CMD='rclone copy "$1" remote:butler-backups/' sh scripts/backup-db.sh

# restore to a target path (creates pre-restore backup if target exists)
BACKUP_ENCRYPTION_KEY="..." sh scripts/restore-db.sh backups/db-....sqlite.gz.enc /path/to/target.db
```
Restore drill is documented in OWNER_ACTIONS.md (run against a scratch copy and verify `/api/health`).

## PostgreSQL (optional multi-instance)

See `prisma/postgres/README.md` and `prisma/schema.postgresql.prisma` + `prisma/postgres/0001_init.sql`. For multi-instance: set `REDIS_URL`, run the ingestion worker on at least one instance, and configure `TRUSTED_PROXY_COUNT`.

## Project structure

| Path | Purpose |
|---|---|
| `src/app/api/**` | Next.js route handlers (APIs listed by `find src/app/api -name route.ts`) |
| `src/lib/**` | Auth/session, quota, rate-limit store, providers, RAG, crawler, ingestion worker, mailer, logger, alerts, single-source constants (`plans`, `branding`, `widget-snippet`, `tenant-settings`) |
| `src/proxy.ts` | Security headers, CSP/frame-ancestors, CSRF/Origin checks, request IDs/logging |
| `src/components/**` | Public site, widget, owner/operator/admin dashboards (Persian RTL, dark mode) |
| `prisma/**` | SQLite schema/migrations (0001–0005), seed, PostgreSQL schema + init SQL |
| `tests/**` | Unit/security, integration, red-team, dev-PDF, browser E2E (`tests/e2e/hosts`), load smoke, fixtures |
| `scripts/**` | backup/restore, secret scan, duplication guard, dependency audit, history-cleaning instructions |

See `ARCHITECTURE.md`, `DECISIONS.md`, `OWNER_ACTIONS.md`, `REMEDIATION_LOG.md`, and `REMEDIATION_REPORT.md`.
