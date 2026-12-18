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
