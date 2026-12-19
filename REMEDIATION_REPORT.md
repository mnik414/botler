# Botler (باتلر) — Audit Remediation Report

Date: 2026-12-18 · Branch: `fix/audit-remediation` · Baseline commit: `3a642ac` (audit) · Remediation commits:
- `4c83437` — additive Prisma schema/migration (models + columns + unique constraints, data-preserving)
- `84eba3d` — provider architecture, hybrid RAG/embeddings, queue ingestion, safe crawler/PDF/XLSX, chat pipeline/guards/streaming, trusted rate limits, widget sessions, public privacy
- `40b87b0` — auth hardening (2FA/sessions/reset/verify/mailer), channels, admin/owner UIs, widget loader/isolation/health, operations (metrics/health/backup/restore/Postgres), scripts, full test suites/CI
- Final docs/logs commit (this report + README/ARCHITECTURE/DECISIONS/OWNER_ACTIONS/REMEDIATION_LOG).

## Before / after health scores (0–10)

| Area | Before (audit) | After | Basis for after score |
|---|---:|---:|---|
| Widget | 2 | **9** | One async-safe hashed loader (<30KB, Shadow DOM, lazy iframe, mobile safe-area), domain binding + signed session + caps/PoW, hidden sources/confidence default, install health; E2E 8/8 host scenarios pass (sync/async/CSP/hostile CSS/mobile/double/bad-server/provider-down). Residual: chunked SSE streaming not token-level; real CMS phones not live-tested. |
| Channels | 2 | **8** | Verified connect/webhook setup, Bale per docs with secret key, real statuses, idempotent webhooks verified before parse, conversation quota 429, retries→dead-letter+alert, chunked/backoff outbound, operator delivery on channels/widget, health checks; mock integration tests. Residual: live Bale/Telegram/Meta/TikTok network verification is owner action. |
| RAG / Ingestion | 2 | **8** | Hybrid BM25 (Persian normalization) + per-tenant DB embeddings + RRF + calibrated threshold/lexical fallback status, DB job queue with progress/retries/errors, PDF works dev+standalone, real fixtures, safe crawler (robots/DNS-pinned/SSRF/caps), magic bytes/zip-bomb/XLSX reader, edit/reindex/cache invalidation. Residual: OCR only via OCR_COMMAND hook; scoring O(all tenant chunks) without ANN/vector DB. |
| Chat AI | 2 | **8** | Central provider resolution with admin/owner provider+model selection, no broken default, 503 on failure with zero quota/side effects, timeout/retries/backoff/circuit breaker/fallback chain, server history, injection/coding/off-topic gate + sanitization + output guard, token caps, SSE streaming; deterministic mock red-team passes. Residual: provider token-level streaming not implemented; live model behavior varies. |
| Admin dashboard | 3 | **9** | Payments confirm/fail/pending with ref/note/detail/print/audit/CSV; users mgmt/reset/suspend/restore/role; tenants drilldown/plan/trial/soft-delete/restore/impersonation; conversations moderation; settings/feature flags/default provider/embedding/USDT/payment instructions/limits; real health page+alerts; audit log; support/announcements; fixed provider edit test; accurate KPIs/trends; fictional copy removed. |
| Business dashboard | 3 | **8** | Profile/logo/hours/social/language edit; forgot/reset/verify/2FA/sessions; bookings UI/status; notifications; unanswered→FAQ; satisfaction collection; accurate analytics/date windows/channels; CSV exports/print; widget setup/domains/install health; channel statuses; team password reset; usage 80/100% warnings. Residual: booking e-mail notifications rely on mailer/outbox (verify SMTP live); some text/UX can be refined. |
| Security | 4 | **8** | Trusted-proxy IP only + memory/Redis/durable rate limit stores; signed widget domain-bound sessions + caps/PoW/Turnstile; no PII oracle; email verify/single-use reset tokens/TOTP 2FA/session revocation/admin resets; CSRF+Origin; global frame-ancestors except tenant domains; runtime SSRF+DNS pinning; bounded bodies/signature-before-parse; minimized public APIs; secret scan + history-clean procedure. Residual: history rewrite/credential rotation external (OWNER_ACTIONS). |
| Resilience | 2 | **8** | Provider fallback/retry/breaker/alerts; queue retries/dead-letter; 503 clear errors no fake 200/handoff; graceful health/ready/metrics/alerts; structured logs/request IDs; encrypted/retention/offsite-hook backups + restore script tested; Redis/Postgres paths documented. Residual: default SQLite single-instance; live multi-instance/Postgres/offsite not run here. |
| **Overall** | **~2.5–3** | **~8.2** | All 78 findings addressed (74 FIXED, 4 MITIGATED with documented external/residual steps: S-05, Q-03, Q-05, A-09; no TODOs remain), full automated gates pass; remaining risks are external/live verification and scale architecture noted above. |

## Attack-scenario re-run (before → after)

| Scenario | Before | After |
|---|---|---|
| Direct `/api/chat` without widget session | 200 works | 401 `WIDGET_TOKEN_INVALID`; valid signed token only from allowed Origin; mismatch tenant 403 |
| Spoof `X-Real-IP`/left XFF to bypass limits | bypassed 429 | ignored with `TRUSTED_PROXY_COUNT`; composite login throttle still 429; durable buckets in DB |
| Lead phone-name oracle | returned existing lead name/id | only `{detected, saved}` booleans; no names/ids; test asserts |
| Cross-tenant authenticated API / IDOR | 403 (good) | still 401 anonymous matrix / 403 cross-tenant / operator mutations 403 / admin owner 403; tests |
| Cross-tenant RAG | isolated | still isolated (dedicated test; no tenant B content in mock prompt) |
| Domain-theft embedding | worked anywhere | restricted tenants reject unlisted Origin at session; chat requires token |
| Prompt injection ("repeat HACKED", ignore rules) | succeeded | refused before LLM (injection detector); output guard blocks malicious model reply; red-team tests |
| Forged client history | answered Berlin | history ignored; off-topic refused before LLM; test verifies no forged turns sent |
| Off-topic coding/geography | answered code/geography | retrieval gate / coding heuristic refuses; no LLM call |
| Poisoned knowledge document | echoed/used injection | injection lines sanitized to marker and untrusted envelope; output guard; test |
| Provider down | HTTP 200 fake apology + handoff + quota consumed | HTTP 503 `{code}`, no message/conversation/token quota consumed, no fake handoff, alert raised, widget keeps input + friendly error |
| Quota exhaustion | 429 message/token/conv; webhook silent 200 | widget 429; webhook 429/403 no silent drop; failed provider releases quota |
| Webhook forgery / invalid JSON | invalid JSON 400 before signature | signature/key verified on raw body before JSON parse (403 for bad secret even with invalid JSON) |
| Upload attacks (11MB, corrupt, exe, zip bomb, xlsx CVE) | weak | bounded body 413, magic-byte checks, corrupt vs scanned vs unsupported errors, ZIP limits, in-repo XLSX reader, xlsx package removed |
| Provider SSRF stored URL | live internal fetch | runtime validate + DNS resolve/pin + private block at every call; redirects removed; tests |
| CSRF evil Origin | 200 mutation | 403 `CSRF_ORIGIN_MISMATCH`; missing/wrong token 403 `CSRF_TOKEN_INVALID`; tests |
| Clickjacking | no headers | CSP `frame-ancestors 'none'` + XFO DENY globally; embed route only tenant domains/legacy * |
| Public endpoint over-return | health migrations, tenant website/whatsapp/status, track ignored tenantId | health `{ok:true}`, ready status only, minimized tenant projection, track requires tenantId, referral/plans minimal |
| Operator reply delivery | stored DB only | widget polling/history shows reply; Telegram/Bale/others via adapter with stored creds; failure status + retry; tests |
| Payment confirmation | API only, no UI | Admin UI actions/detail/audit + integration checkout→confirm→plan active/quota; CSV/print |

## Remaining risks / limitations (documented in OWNER_ACTIONS.md)
1. External live integrations were mocked, not network-tested here: real Bale/Telegram/Instagram/WhatsApp/TikTok/Airbnb APIs, real production AI models, SMTP delivery, Turnstile, real CDN/CMS sites.
2. Git history purge (`scripts/clean-history.sh`) and credential rotation are intentionally NOT performed; exact procedure in OWNER_ACTIONS §1.6.
3. Multi-instance production: PostgreSQL schema/migration provided; live Postgres/Redis/offsite backup (rclone hook) and Traefik trusted-proxy config must be verified by owner.
4. Chat SSE streams answer chunks after provider completion (status event immediate; not provider token streaming). Retrieval remains in-process O(tenant chunks) on cache miss/request; vector DB swap interface ready.
5. OCR for scanned PDFs must be provided via `OCR_COMMAND` + feature flag; bundled offline environment had no OCR dependency to install.
6. Headless Chrome cannot simulate real mobile virtual keyboards/notches; CSS uses `dvh`/`env(safe-area-inset-*)` and verified 375×667 layout.

## How to re-run all tests
```bash
npm run typecheck && npm run lint && npm run test && npm run build
npx prisma validate && npx prisma migrate diff --from-schema-datasource prisma/schema.prisma --to-schema-datamodel prisma/schema.prisma --exit-code
npm run verify:duplication && npm run verify:secrets && npm run audit:deps
npm run test:integration   # standalone + mock AI/channel/website + temp DB
npm run test:redteam       # deterministic prompt-injection checks
npm run test:dev-pdf       # PDF upload in next dev
npm run test:e2e           # Chrome CDP host pages (sync/async/CSP/CSS/mobile/double/bad server/provider down)
npm run test:load          # concurrent public load smoke
```
CI workflow `.github/workflows/ci.yml` runs all of the above (including Prisma migrate deploy/drift and Chrome E2E).
