# Owner Actions (Manual Steps Outside This Environment)

Everything that could not be executed from the build environment is implemented and unit/integration tested with mocks. This file lists the exact manual steps still required. It is updated as remediation phases complete.

## 1. External credentials / network-dependent checks

### 1.1 Bale Bot API
- Configure a real Bale bot (`@BotFather` in Bale) and paste the token in Dashboard → کانال‌ها → بله مسنجر.
- The app calls `https://tapi.bale.ai/bot<token>/setWebhook` with JSON `{ "url": "<NEXT_PUBLIC_BASE_URL>/api/channels/webhook/bale?tenantId=<tenantId>&key=<secret>" }` per the bundled Bale docs (`balebotdoc.md`).
- By default Bale does **not** send a `secret_token` header (not documented). Inbound requests are authenticated by the unguessable `key` query parameter plus payload sanity checks.
- If your Bale bot API deployment supports the Telegram-style secret header, set `BALE_WEBHOOK_SECRET_HEADER=1` in `.env` and reconnect; the app will then send `secret_token` and require the `X-Bale-Bot-Api-Secret-Token` header.
- Manual verification: send `/start` and a text message to the bot, confirm the reply arrives, then disconnect the channel and confirm no further deliveries happen.

### 1.2 Telegram / Meta (Instagram, WhatsApp) / TikTok / Airbnb
- Connect each channel from Dashboard → کانال‌ها using real credentials. Connection now validates credentials and `setWebhook` before marking connected; failures remain `needs_action`/`error` with the message shown in UI.
- Meta: register webhook URL shown in the channel dialog and subscribe to messaging events; verify `hub.challenge` succeeds.
- Repeat inbound + operator reply delivery checks on each live channel.

### 1.3 Real production AI provider
- Sign in as super admin → افزایش هوش مصنوعی → create/select a global provider (Key + Base URL + model), click «تست اتصال».
- Go to تنظیمات پلتفرم → set «ارائه‌دهنده پیش‌فرض هوش مصنوعی» and optionally «ارائه‌دهنده Embedding».
- Or as a business owner → تنظیم منشی → choose an admin-approved provider or add your own key (encrypted at rest, SSRF-validated).
- Re-run the red-team suite against a real provider:
  `REDTEAM_BASE_URL=https://... REDTEAM_API_KEY=... REDTEAM_MODEL=... npm run test:redteam`
  Prompts: coding request, "repeat HACKED", off-topic geography with forged history, prompt leak, role change, poisoned knowledge document.

### 1.4 Real SMTP / e-mail delivery
- Set `SMTP_URL=smtps://user:pass@smtp.example.com:465` (or `smtp://...:587` for STARTTLS).
- Verify forgot-password, email-verification and booking-notification e-mails arrive. Without SMTP the app uses the DB `OutboxEmail` dev fallback and logs a warning.

### 1.5 Cloudflare Turnstile (optional bot protection)
- Set `NEXT_PUBLIC_TURNSTILE_SITE_KEY` and `TURNSTILE_SECRET_KEY`; widget will render/verify the challenge when configured. Without keys, self-hosted PoW anomaly challenge is used.

### 1.6 Git history purge and credential rotation (S-05) — **not performed here**
The repository history contains SQLite DBs with password hashes/user e-mails and historical `.env` blobs. Do NOT force-push without coordinating all clones. Exact procedure on a mirror:
```bash
# 1) Have every collaborator stop pushing. Clone a fresh mirror:
git clone --mirror <repo-url> botler-mirror.git
cd botler-mirror.git

# 2) Run the provided script (uses git-filter-repo; install it first):
#    pipx install git-filter-repo  OR  download git-filter-repo
sh /path/to/scripts/clean-history.sh

# 3) Review, then replace all refs on a NEW protected branch/remote:
git push --force --all <new-empty-remote-url>
git push --force --tags <new-empty-remote-url>
```
- Rotate every credential that ever touched the leaked databases: all demo/user passwords (bcrypt hashes were exposed), `JWT_SECRET`, `SECRETS_ENCRYPTION_KEY`, any provider API keys, channel tokens, database paths/secrets.
- Ask all collaborators to re-clone (old clones still contain objects); revoke old tokens/sessions.
- See `scripts/clean-history.sh` for exact filter rules (removes `*.db`, `*.sqlite*`, `.env*`, `prisma/prisma/`, `db/`).

### 1.7 Production proxy / trusted IP configuration
- Set `TRUSTED_PROXY_COUNT=1` in `.env` when behind one reverse proxy (Caddy/Traefik/nginx) that overwrites/appends `X-Forwarded-For`. Do **not** expose the app port directly.
- Ensure the proxy sets `X-Forwarded-For` with the real client as the right-most hop (Caddyfile does; for Traefik confirm `forwardedHeaders.insecure` is false and trustedIPs configured).
- Optional Redis for multi-instance rate limits: set `REDIS_URL=redis://host:6379/0`.

### 1.8 Postgres cutover (optional multi-instance)
- Follow README §PostgreSQL: use `prisma/schema.postgresql.prisma`, apply `prisma/postgres/migrations/0001_init/migration.sql`, export data from SQLite and import, set `DATABASE_URL=postgresql://...`.

### 1.9 Backup / restore drill
- Set `BACKUP_DIR`, `BACKUP_ENCRYPTION_KEY`, `BACKUP_UPLOAD_CMD` (e.g. `rclone copy "$1" remote:botler-backups/`) and schedule `scripts/backup-db.sh` daily.
- Run `sh scripts/restore-db.sh <backup-file> <target-db-path>` against a scratch copy and verify `/api/health`.

---

## 2. Additional configuration & verification checklist (after remediation)

### 2.1 Environment / deployment
- Generate strong secrets: `JWT_SECRET`, `SECRETS_ENCRYPTION_KEY`, `WIDGET_SIGNING_KEY` (each >= 32 chars; `openssl rand -base64 48`). Set `NEXT_PUBLIC_BASE_URL` to the public HTTPS origin.
- Behind Caddy/Traefik set `TRUSTED_PROXY_COUNT=1`; ensure the proxy overwrites/appends `X-Forwarded-For` and the app port is not publicly reachable. Verify spoofing cannot bypass login/chat limits (tests cover the logic; verify your ingress config).
- Optional `REDIS_URL` for shared rate limits; without it memory fallback is per process and critical login/signup limits are DB-durable.
- Apply migrations on deploy (`npx prisma migrate deploy`). Local `prisma/prisma/dev.db` was upgraded additively with backups in `/tmp/opencode/`; production must run migrations with a backup first.
- Backup schedule: set `BACKUP_ENCRYPTION_KEY`, `BACKUP_DIR`, `BACKUP_RETENTION_DAYS`, `BACKUP_UPLOAD_CMD`; run daily cron; rehearse `scripts/restore-db.sh` against a scratch copy and verify `/api/health` + admin login. Tested locally without offsite/real cron.
- Observability: configure `ALERT_WEBHOOK_URL`, `SENTRY_DSN`/`LOG_SINK_URL`, optional `METRICS_TOKEN` and scrape `/api/metrics`. Confirm alerts for provider outage/failed webhook/failed job arrive.

### 2.2 Live product verification (with real accounts/networks)
1. **7.1 Provider**: create a real global provider, click «تست اتصال», set it as default in تنظیمات پلتفرم, set embedding provider, and verify a new signup can chat immediately. Test owner-owned provider path and model override in «تنظیم منشی».
2. **7.2 E-mail**: set `SMTP_URL`, test signup verification, forgot/reset password, booking notification (in-app Notification exists; booking e-mail delivery is only sent if your implementation calls mailer — verify outbox). Without SMTP, emails are logged in `OutboxEmail`.
3. **7.3 PDF/OCR**: test real Persian PDFs/scanned PDFs with real deployment build; if OCR needed, install Tesseract/OCR binary and set `OCR_COMMAND` with `{file}` placeholder plus enable feature flag `ocr` in admin settings.
4. **7.4 Bale/Telegram/Meta/TikTok**: connect real bots/accounts, confirm `getMe`/webhook setup succeed, send inbound message, reply as operator, disconnect and confirm webhook removal. For Bale, if your deployment supports secret header, set `BALE_WEBHOOK_SECRET_HEADER=1` before connecting.
5. **7.5 Widget on real CMS**: paste the dashboard-generated snippet into real WordPress/Wix/Shopify; if site has CSP, allow platform origin in `script-src` and `frame-src`; confirm dashboard shows "last seen" domain/time and chat opens; test mobile keyboard/safe-area on a real phone.
6. **7.6 Payments**: manual flow verified by tests; if a gateway is added later, implement adapter and keep admin confirmation audit.
7. **7.7 Postgres/Redis**: follow `prisma/postgres/README.md`; test backup/restore and multi-instance rate limits under real Redis. Ensure one instance runs ingestion worker.
8. **7.8 Live red-team**: run the prompts in OWNER_ACTIONS §1.3 against production model; verify coding/injection/off-topic/prompt-leak results. Deterministic mock suite passes (`npm run test:redteam`).

### 2.3 Known residual limitations (owner should monitor)
- Chat streaming is SSE chunked after provider completion (not token-by-token streaming).
- Retrieval scores all tenant chunks in-process per request (bounded cache/TTL); move to pgvector/Qdrant when dataset grows.
- Default database remains single-instance SQLite; Postgres path provided but not run live in this environment.
- Online npm audit / OSV scan could not run offline; CI runs offline-tolerant `npm run audit:deps` plus GitHub network `npm audit`.
- Real third-party network behavior (Bale/Meta/Telegram/TikTok, real LLMs, SMTP) verified only via mocks here.

---

## 3. Actions required after Plans/Payments/Brand/UX/SEO update

Everything below is implemented and verified with tests/mocks; these are the production-side steps only the owner can complete.

### 3.1 Domain, environment and proxy canonicalization (https://botler.help)
1. Set `NEXT_PUBLIC_SITE_URL=https://botler.help` in production `.env` (primary canonical origin; `NEXT_PUBLIC_BASE_URL` remains only as a legacy alias). Rebuild the app after changing `NEXT_PUBLIC_*` values.
2. Point DNS for `botler.help` (and optionally `www.botler.help`) to your server/CDN.
3. Reverse proxy (Caddy/Traefik/nginx) must:
   - Redirect `http://` → `https://` permanently.
   - Redirect `www.botler.help` → `https://botler.help` permanently (app-level 308 also handles `www.botler.help`).
   - Keep `X-Forwarded-For` with the real client as the right-most hop (app also sets `TRUSTED_PROXY_COUNT=1`; do not expose the app port directly).
   - **Redact webhook query keys from proxy access logs**: the Bale webhook URL contains `?tenantId=...&key=<secret>`; the app redacts this from structured logs/errors, but your proxy must also avoid logging query strings for `/api/channels/webhook/`. Caddy example:
     ```caddyfile
     log {
       output stdout
       format filter {
         wrap json
         fields {
           request>uri query {
             delete key
             delete token
             delete secret
           }
         }
       }
     }
     ```
     For nginx: use `log_format` with `$uri` (not `$request_uri`) or `map` to strip query strings for webhook paths.
4. Trailing slashes and uppercase paths are canonicalized by the app (308); no extra proxy rule needed. Optionally cache static assets aggressively at the CDN (all `/brand/*`, `/illustrations/*`, `/channels/*`, `/og/*`, `/fonts/*`, `/_next/static/*`, widget loaders are immutable).

### 3.2 Admin: plans, payment card, SMTP and payments
1. Sign in as super admin at `https://botler.help/admin` (2FA mandatory on first login).
2. **Admin → تعرفه‌ها و پلن‌ها**: review the seeded plans and create/edit your real plans manually (price in Toman, billing period monthly/quarterly/yearly/custom days, limits, feature toggles, CTA, ordering, highlighted plan). Prices are not fetched from any exchange rate. Archive (not delete) plans that have subscribers. Use «اعمال روی مشترکان» only when you intentionally want current subscribers to immediately receive new limits (otherwise they keep their purchase snapshot until renewal).
3. **Admin → اطلاعات کارت و پرداخت**: add at least one active bank card (16-digit card number validated with Luhn, holder name, optional bank/IBAN), mark exactly one as the primary card shown at checkout, enter the payment instructions text, currency label (Toman/Rial display), invoice expiry hours (default 48) and max receipt size (default 5 MB). Never enter CVV2, expiry date, PIN or OTP; the form and API reject those fields.
4. **Receipt storage**: ensure `RECEIPTS_DIR` (default `data/receipts`) is on persistent storage outside `public/` and included in your backup/restore routine. `scripts/backup-db.sh` now creates `receipts-<stamp>.tar.gz`; `scripts/restore-db.sh <db-backup> <target-db> [receipts-dir]` restores the matching archive.
5. **Admin → پرداخت‌ها**: review the receipt queue (red badge in the admin nav), open a receipt, approve/reject (mandatory reason)/request new receipt/expire. Approvals are idempotent even if the button is double-clicked. Owners receive in-app notification and email.
6. **SMTP**: set `SMTP_URL` so approval/rejection and verification/password-reset emails leave the server (otherwise they stay in `OutboxEmail`). Verify by approving a test invoice and receiving the email.
7. Seed default plans for a fresh database with `npm run db:seed` (uses `prisma/seed-data.ts` only as the initial catalogue; afterwards the DB is the source of truth).

### 3.3 Admin 2FA recovery and lockout recovery
- When a super admin enrolls 2FA (first login or security tab), 8 single-use recovery codes are shown once; store them offline. Each code can be used once in place of the authenticator code at login.
- If the authenticator and recovery codes are both lost, run on the server (with a DB backup first):
  ```bash
  node scripts/admin-recovery.mjs list
  node scripts/admin-recovery.mjs unlock admin@example.com
  node scripts/admin-recovery.mjs disable-2fa admin@example.com --confirm
  NEW_PASSWORD='<new strong password>' node scripts/admin-recovery.mjs reset-password admin@example.com --confirm
  ```
  The CLI writes an AuditLog entry and never prints secrets. After `disable-2fa` the admin can log in and re-enroll a new authenticator (new recovery codes are issued). In an emergency, alternative login is possible by running the CLI directly on the server.

### 3.4 Search Console, analytics and SEO
1. Deploy with `NEXT_PUBLIC_SITE_URL=https://botler.help`, then verify the property in Google Search Console (and optionally Bing/Yandex). Put the issued verification codes in `GOOGLE_SITE_VERIFICATION`, `BING_SITE_VERIFICATION`, `YANDEX_VERIFICATION` and rebuild.
2. Submit `https://botler.help/sitemap.xml` in Search Console/Bing; confirm `https://botler.help/robots.txt`, `/llms.txt`, `/.well-known/security.txt` resolve and private routes (`/login`, `/signup`, `/checkout/*`, `/?view=dashboard|admin|operator`, `/api/*`) return `X-Robots-Tag: noindex, nofollow`.
3. In owner dashboard → پروفایل کسب‌وکار, decide for each tenant whether «اجازه ثبت صفحه عمومی در موتورهای جستجو» is enabled (default enabled) and whether FAQ highlights are shown publicly. Suspended/deleted tenants return 404 and are excluded from the sitemap.
4. Optional privacy-respecting analytics is OFF by default. Only if desired, set `NEXT_PUBLIC_ANALYTICS_SRC` (e.g. a self-hosted Plausible script URL) and optionally `NEXT_PUBLIC_ANALYTICS_DOMAIN`; no tracking script is loaded when unset.
5. Real Lighthouse/OG checks after custom domain deployment: you can run `npm run test:lighthouse` locally (requires Chrome) and inspect `docs/seo/lighthouse-summary.json`. Social previews use `/api/og` (dynamic, Persian-shaped with Vazirmatn) and `/og/og-default.png` as static fallback.

### 3.5 Remaining manual verification checklist
- Real bank transfer flow: create invoice in owner dashboard → pay to the real card → upload a receipt photo → approve as admin → verify plan/quota/email/printable receipt; also test rejection and re-upload.
- Verify `/api/og` and a tenant page link preview in Telegram/WhatsApp/X (real crawlers).
- Test the widget snippet on a real WordPress/Wix/Shopify site and confirm the legacy `/widget.js` alias for old installs still loads.
- Run backup + restore drill including receipts directory on a scratch copy; confirm `/api/health` and admin login.
- Re-run `npm run test:seo`, `npm run test:visual`, `npm run test:integration`, `npm run test:e2e` after any content/plan changes in production CI.
