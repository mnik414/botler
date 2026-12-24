# Botler (باتلر) — منشی هوشمند هوش مصنوعی کسب‌وکارها

A multi-tenant AI receptionist SaaS for businesses: embeddable chat widget, Messenger channels (Telegram, Bale, Instagram, WhatsApp, TikTok), hybrid RAG knowledge base (PDF/DOCX/XLSX/CSV/TXT/URL crawling), lead & booking capture, human handoff with real delivery, manual invoice billing with admin confirmation, and full admin/owner/operator dashboards.

> Security: never commit `.env`, `*.db`, secrets or keys. `.gitignore`/`.dockerignore` and CI's secret scan enforce this. If history contains leaked DBs, follow `OWNER_ACTIONS.md §1.6` and `scripts/clean-history.sh` (history rewrite + credential rotation are manual, coordinated operations).

---

## Quick start (local)

```bash
cp .env.example .env
# Set DATABASE_URL, JWT_SECRET (>=32 chars), SECRETS_ENCRYPTION_KEY, NEXT_PUBLIC_SITE_URL=https://botler.help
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
| `NEXT_PUBLIC_SITE_URL` | yes (prod) | Canonical public origin (`https://botler.help`) used for widget snippet host, webhooks, e-mail links, metadata/canonical/OG, sitemap and robots. `NEXT_PUBLIC_BASE_URL` is kept as a legacy alias. |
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

OpenCode Console/Go is supported as provider type `opencode` (`oc_sk_...`): default base URL is `https://opencode.ai/inference/go/openai/v1` (Go) with the required per-conversation `x-opencode-session` header sent automatically; override the base URL to `https://opencode.ai/inference/openai/v1` for pay-as-you-go. Free-tier models are rejected outside OpenCode; use Go or paid models.

## RAG / ingestion

- Hybrid retrieval: Persian-normalized BM25 + per-tenant embeddings (`KnowledgeEmbedding` table) fused with reciprocal-rank fusion + calibrated threshold. Without an embedding provider it falls back to improved lexical retrieval; the active mode is shown to owners. Vector DB can replace the embedding store behind `src/lib/rag.ts`.
- Ingestion is a DB-backed job queue with in-process worker: statuses `queued / processing / succeeded / failed`, progress, retries with backoff, error messages visible in owner UI, dead-letter admin alerts.
- PDFs work in dev and the standalone production build (explicit `pdf.worker.mjs` path + `outputFileTracingIncludes`). Distinct messages for corrupt vs scanned/empty vs server errors.
- Uploads are body-size limited **before** full parsing, magic-byte validated, zip-bomb checked; `xlsx@0.18.5` is replaced by the in-repo ZIP+XML reader (`src/lib/xlsx-reader.ts`).
- Website source uses a safe background crawler: SSRF/DNS pinning, private-IP blocking, robots.txt, same-domain only, depth/page/size/time caps, content-type checks, dedupe, recrawl scheduling, HTML-to-text cleaning.
- Knowledge edit/update/reindex + immediate cache invalidation.

## Auth & security

- JWT cookie sessions stored in `AuthSession` (revocable), bcrypt cost 12, CSRF double-submit cookie + Origin checks in `src/proxy.ts`.
- E-mail verification, one-time expiring password reset/verification tokens, optional TOTP 2FA for all roles (including super_admin), session list/revoke, admin-initiated password reset.
- New signups start on the dedicated internal trial plan (`trial`, non-public/non-self-serve) for 14 days until e-mail verification; verification moves to the configured `trial_plan` (default auto = the trial plan) for the normal 30-day verified trial.
- Rate limiting: trusted-proxy IP derivation, store interface (memory default / Redis via `REDIS_URL`), DB-durable buckets for login & signup, per-IP+account composite login throttle (no global account lockout).
- Global CSP `frame-ancestors 'none'` + `X-Frame-Options: DENY` except the widget embed route, which computes `frame-ancestors` from the tenant's allowed domains (or `*` in legacy unrestricted mode).
- Bounded request bodies everywhere; webhook signatures verified **before** JSON parsing.

## Widget

Single snippet generator: `src/lib/widget-snippet.ts` (used by Dashboard → نصب ویجت, channels, demo, docs). The loader is content-hashed (`public/widget-<hash>.js`), tiny, async-safe with a queue stub, Shadow-DOM isolated, lazy-creates the iframe on first click, mobile-safe (`dvh`, safe-area), and records install health (`/api/widget/ping`) shown in the dashboard. `/api/chat` requires a short-lived signed widget session token issued by `/api/widget/session` after Origin/Referer allow-list validation (tenants without domains stay in unrestricted mode with a dashboard warning). Per-session/IP/tenant daily caps, new-conversation caps, anomaly PoW challenge, optional Turnstile. Widget replies use SSE (`/api/chat/stream`) with progressive rendering; operator replies are delivered via server-backed history polling (widget) or channel adapters (messengers). Sources/confidence are hidden by default (owner opt-in). The session also issues a long-lived signed, tenant-scoped `visitorToken` stored in the widget's localStorage; conversations are linked to its opaque `visitorId`, and the header's history button lists/reopens that visitor's earlier chats via `GET /api/widget/conversations` (so «گفتگوی جدید» no longer discards earlier conversations; legacy active conversations are claimed with their `trackToken`). **Visible page context (opt-in per tenant)**: Dashboard → نصب ویجت has a `pageContextEnabled` permission toggle (default off). When enabled, the host loader captures only the text currently visible in the viewport of the page the visitor is on and hands it to the widget iframe over origin/source-checked `postMessage`; `/api/chat` validates the owner opt-in and allowed-domain URL, sanitizes/limits the untrusted text (stripped HTML, prompt-injection lines neutralized), upserts a `page` knowledge item per URL (shown in the owner's Knowledge tab), and includes the visible section as high-priority `<page_context>` reference data so questions like «قیمت این محصول چنده؟» are answered from that same section. **Botler's own site assistant**: every marketing page renders `LazyAssistant` (and the SPA/public views render the Botler assistant via `/api/public/assistant`); that endpoint self-heals/creates the platform-owned `botler` tenant + agent and syncs a complete, plan-aware knowledge base (`src/lib/botler-knowledge.ts` — features, channels, live DB pricing/limits, trial, card-to-card payment, widget install, page context, dashboard, security/privacy, guides, FAQs and support) keyed by a fingerprint so pricing/plan changes refresh it automatically and legacy 7-FAQ installs upgrade without duplicates.

### Page assistant & voice chat (opt-in, plan-gated)

The widget can go beyond Q&A — with strict multi-layer opt-in — and act on the visitor's page and talk with them:

- **Gating (off by default, every layer can only tighten):** platform kill switch/caps in Admin → App Settings → «دستیار صفحه و گفتار صوتی» (`assistant.actionsEnabled`, `assistant.allowHtmlEdits`, max actions/steps/snapshot/timeout, optional STT provider), plan feature flag `pageActions` + `voiceMinutes` quota, and per-tenant widget switches in Dashboard → نصب ویجت (`assistantActionsEnabled`, `assistantAllowHtmlEdits`, `assistantVoiceEnabled`, `assistantReadAloudEnabled`, `assistantVoiceLang`). `/api/widget/session` returns the effective `assistantPolicy` + `serverStt`.
- **Structured DOM context & declarative actions (no eval):** the host loader captures only the visible viewport (text, compact visible HTML, controls incl. offscreen, scrollables, viewport) and bridges it to the iframe over source/origin-checked `postMessage`. The model replies with strict JSON `{reply, summary, replyLanguage, action}` where `action.steps`/`action.undoSteps` are allow-listed declarative ops (`scroll`, `click`, `fill`, `select`, `check`, `focus`, `waitFor`, `sleep`, `read`, and HTML/CSS edits `htmlSet`, `htmlAppend`, `create`, `textSet`, `styleSet`, `attrSet`, `classAdd`, `classRemove`, `remove`). No network/storage/cookie/navigation/eval APIs, no passwords/file/hidden inputs, no widget-own DOM; HTML edits require separate platform+tenant opt-in and are sanitized/rejected if unsafe. Plans execute in the host loader with rollback of scroll/form/tab state, optional inverse steps for Undo, confirmation for side effects, multi-step continuation (`done:false`), and never store scripts/snapshots in the DB (final human-readable summary is committed after execution/cancel).
- **Voice:** hold the launcher ≥350ms to talk (slide away to cancel, release to send); browser dictation fallback (with on-screen privacy notice) or private server STT via `POST /api/widget/transcribe` (signed widget token + allowed origin + rate limits + plan voice-minute quota, audio discarded after transcription, provider configured by admin as OpenAI-compatible `/audio/transcriptions`). Informational replies are spoken with browser `speechSynthesis` (voice-initiated + read-aloud enabled); action-only replies stay silent; confirmation questions are spoken. The Shadow-DOM HUD shows listening/transcribing/thinking/speaking, notices with Undo and confirmation prompts.
- **Tests:** `tests/unit.test.ts` covers policy/plan validation/HTML safety/transcript merging, `tests/integration.test.ts` covers policy gating, action/continuation/commit/stream, HTML-edit rules and STT auth/quota, and `tests/e2e/widget.test.ts` (host `assistant.html`) covers the snapshot bridge, DOM actions, undo, confirmation and rollback in real Chrome.

## Channels

Connect flow validates credentials and sets the webhook before marking `connected`; failures stay `needs_action`/`error` with messages visible in UI. Telegram/Bale/Bale docs implementation: Bale `setWebhook` sends only documented `url`; inbound authenticated via an unguessable per-tenant `key` query param plus optional secret header (`BALE_WEBHOOK_SECRET_HEADER=1`). Outbound replies chunk long messages and retry 429/5xx with backoff; failed deliveries retry up to 3 attempts then dead-letter with admin alert. Webhook idempotency is tenant-scoped; retries resend stored reply without re-running the LLM. Periodic channel health checks (also manual in admin Health).

## Plans & billing (DB-driven, card-to-card)

- **Single source of truth**: the `Plan` table. Admin **تعرفه‌ها و پلن‌ها** creates/edits/duplicates/reorders/archives plans with Persian/English names, slug, price in Toman (global display currency Toman/Rial), original price/discount badge, billing period (monthly/quarterly/yearly/custom days), trial flag, visibility/active/self-serve flags, sort order, CTA text, enforced quotas (messages, conversations, voice minutes, tokens, knowledge sources/storage, channels, operators, widget domains, upload size) and capability flags (human handoff, bookings, lead capture, export, custom branding, API access, priority support). Everything (landing, pricing, signup, checkout, dashboard, enforcement, emails) reads the DB; `npm run verify:duplication` fails CI on hard-coded plan data.
- **Immutable snapshots**: invoice creation stores `planSnapshotJson` (price, period, limits, feature flags). Subscriptions keep their own snapshot until renewal; same-plan renewal extends from current renewal date, upgrades start immediately with a new period/reset usage, downgrades are scheduled for renewal. Admin has an explicit confirmed action to apply a plan's current limits to existing subscribers (audited).
- **No USDT/Tether**: rate endpoint/UI/conversion logic removed; legacy `usdtRate`/`usdtAmount` columns stay deprecated and old invoices remain readable/confirmable.
- **Card-to-card checkout**: owner picks a plan → invoice (`pending_payment`, expiry default 48h) → checkout page shows plan summary, exact amount/copy, primary bank card/copy (Luhn-validated, optional IBAN validated), payment instructions and countdown → owner uploads a receipt photo (JPEG/PNG/WebP only, magic-byte + decode validation, max size/dimensions, re-encoded with sharp to WebP stripping EXIF, random filename under `data/receipts/` outside `public/`, SHA-256 duplicate detection across invoices) → status `receipt_submitted` → admin reviews in **پرداخت‌ها** (queue badge, filters/search, detail with receipt zoom/rotate/download, duplicate warning, timeline, audit) → approve (idempotent; concurrent approvals activate/extend once), reject with mandatory reason (owner can re-upload), request new receipt, expire. Unpaid invoices auto-expire through the worker tick. Approval sends in-app notification + outbox/email, resets/updates quotas and provides a printable invoice/receipt.
- **Payment card settings**: admin **اطلاعات کارت و پرداخت** manages cards, primary card, instructions, VAT/tax rate percent (default 9%), expiry hours and receipt max size with masked audit entries. Tax rate is stored in platform settings (`tax_rate`) and applies only to newly issued invoices; existing invoices keep their stored tax amount and display their effective percent. CVV2/expiry/PIN/OTP fields do not exist and are rejected by the API. Backups/restores include the receipts archive.
- **Recovery & safety**: optional 2FA issues single-use hashed recovery codes; `node scripts/admin-recovery.mjs` can unlock/disable 2FA/reset password for a super_admin with confirmation + audit. Webhook query keys are redacted from structured logs/error sinks.
- **Manual email verification**: when outbound email is unavailable, super admin can verify a business owner's email from **مدیریت کسب‌وکارها → جزئیات کسب‌وکار → تأیید ایمیل کسب‌وکار** (`POST /api/admin/tenants/[id]/verify-email`) or **مدیریت کاربران → تأیید ایمیل**. It marks the owner's `emailVerifiedAt`, invalidates pending verification tokens, applies the configured verified-trial plan/duration via `applyVerifiedTrial`, and writes an audit log entry.
- **Legacy aliases**: old widget snippets/global `AIReceptionist`, old hashed loader URLs (`/widget.js`, `/widget-<oldhash>.js`) keep working; brand is Botler/باتلر at `https://botler.help`.

## Admin & owner features

- Admin: users (create/suspend/restore/role/password reset), businesses with drill-down (knowledge, channels, providers, usage, invoices, jobs, widget installs, alerts), plan change/trial extension/soft-delete/restore, safe 15-min audited impersonation with banner, **payments review queue** (receipt detail/zoom/duplicate warning/approve/reject/expire/request-receipt), **plans CRUD** with live preview/reorder/archive/duplicate/apply-to-subscribers, **payment card settings**, revenue, tokens, AI providers, global settings (default/embedding provider, trial plan, limits, flags, prompts), system health (DB/queue/providers/channels/disk/alerts + manual check), audit log, conversations moderation, support tickets & announcements.
- Owner: dashboard with live overview/usage warnings, profile edit + logo upload + hours/social + public-page index/FAQ opt-in toggles, knowledge edit/reindex, bookings UI with status, unanswered questions → FAQ conversion, satisfaction ratings, analytics with accurate trends/channels/date windows, notifications, team/operators with password reset, channels, agent/provider/model/lead settings, billing/plans/checkout/receipts, referral, widget install + install health, security (2FA + recovery codes + sessions).
- Dedicated public business page at `/<slug>` is server-rendered with per-tenant metadata/OpenGraph/canonical, owner-controlled indexability (default indexable, opt-out), optional FAQ highlights, LocalBusiness/FAQ/Breadcrumb JSON-LD, sitemap/robots and 404 for suspended/deleted tenants.
- **Marketing/SEO**: server-rendered Persian pages (`/features`, `/how-it-works`, `/pricing` DB-driven, `/channels`, `/use-cases`, `/faq`, `/about`, `/contact`, `/privacy`, `/terms`, `/guides`, `/guides/[slug]`, `/marketplace`), structured data validated by `npm run test:seo`, dynamic OG images (`/api/og` rendered with resvg + Vazirmatn for correct Persian shaping), sitemap/robots, `llms.txt`, `.well-known/security.txt`, brand assets/manifest/favicons, noindex private routes and verified Lighthouse targets. Screenshot-driven UI review evidence lives in `UI_REVIEW.md` and `docs/ui-review/`.

## Backups & restore

```bash
# create consistent WAL-safe backup (optional encryption + retention + offsite hook)
BACKUP_DIR=backups BACKUP_ENCRYPTION_KEY="..." BACKUP_RETENTION_DAYS=14 \
  BACKUP_UPLOAD_CMD='rclone copy "$1" remote:botler-backups/' sh scripts/backup-db.sh

# restore to a target path (creates pre-restore backup if target exists; restores matching receipts archive into [receipts-target-dir])
BACKUP_ENCRYPTION_KEY="..." sh scripts/restore-db.sh backups/db-....sqlite.gz.enc /path/to/target.db /path/to/receipts
```
Backups include a `receipts-<stamp>.tar.gz` archive of the private receipt image directory (`RECEIPTS_DIR`, default `data/receipts`), optionally encrypted with the same key.
Restore drill is documented in OWNER_ACTIONS.md (run against a scratch copy and verify `/api/health`).

## PostgreSQL (optional multi-instance)

See `prisma/postgres/README.md` and `prisma/schema.postgresql.prisma` + `prisma/postgres/0001_init.sql`. For multi-instance: set `REDIS_URL`, run the ingestion worker on at least one instance, and configure `TRUSTED_PROXY_COUNT`.

## Tests & quality gates

```bash
npm run typecheck && npm run lint && npm run test && npm run build
npx prisma validate && npx prisma migrate diff --from-schema-datasource prisma/schema.prisma --to-schema-datamodel prisma/schema.prisma --exit-code
npm run verify:duplication && npm run verify:secrets && npm run audit:deps
npm run test:integration && npm run test:redteam && npm run test:dev-pdf
npm run test:e2e            # widget hosts + browser checkout/admin approval payment flow
npm run test:visual         # screenshot/a11y smoke (mobile/desktop, light/dark, axe serious/critical = 0)
npm run test:seo            # production SEO crawl: metadata/canonical/robots/sitemap/JSON-LD/OG
npm run test:load
# optional: npm run test:lighthouse  (requires google-chrome; writes docs/seo/lighthouse-summary.json)
```

## Project structure

| Path | Purpose |
|---|---|
| `src/app/api/**` | Next.js route handlers (APIs listed by `find src/app/api -name route.ts`) |
| `src/lib/**` | Auth/session, quota, rate-limit store, providers, RAG, crawler, ingestion worker, mailer, logger, alerts, single-source constants (`plans`, `branding`, `widget-snippet`, `tenant-settings`) |
| `src/proxy.ts` | Security headers, CSP/frame-ancestors, CSRF/Origin checks, request IDs/logging |
| `src/components/**` | Public site, widget, owner/operator/admin dashboards (Persian RTL, dark mode) |
| `prisma/**` | SQLite schema/migrations (0001–0007), seed catalogue (`seed-data.ts`), PostgreSQL schema + init SQL |
| `tests/**` | Unit/security, integration, red-team, dev-PDF, browser E2E (`tests/e2e/hosts`), payment browser E2E, visual/a11y, SEO, load smoke, fixtures |
| `scripts/**` | backup/restore, secret scan, duplication guard, dependency audit, admin-recovery CLI, brand asset generator, UI review capture, Lighthouse audit, history-cleaning instructions |

See `ARCHITECTURE.md`, `DECISIONS.md`, `OWNER_ACTIONS.md`, `VERIFICATION.md`, `UI_REVIEW.md`, `SEO_REPORT.md`, `FINAL_REPORT_2.md`, `REMEDIATION_LOG.md`, and `REMEDIATION_REPORT.md`.
