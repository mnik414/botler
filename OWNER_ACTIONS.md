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
