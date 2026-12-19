# Independent Re-Verification — Audit Remediation (Phase A)

Date: 2026-12-19 · Verified commit: `1efd48d` (`fix/audit-remediation`) from a clean local clone `/tmp/opencode/verify-repo` (fresh `git clone --no-hardlinks`, no copied `node_modules`, no copied DB, `npm ci` exit 0) · Follow-up fixes on `feat/plans-payments-ux-seo` commit `0b44b07`.

## 1. Clean-checkout gate run

Environment: Node v22.23.0, npm 10.9.8, `DATABASE_URL=file:./prisma/ci.db`, strong test `JWT_SECRET`/`SECRETS_ENCRYPTION_KEY`, `NEXT_PUBLIC_BASE_URL=http://127.0.0.1:3000`, fresh `npm ci` (564 packages, exit 0).

| Gate | Command | Result | Evidence |
|---|---|---|---|
| Prisma generate | `npx prisma generate` | **PASS** (exit 0) | generated client |
| Prisma validate | `npx prisma validate` | **PASS** (exit 0) | schema valid |
| Migrations deploy | `npx prisma migrate deploy` | **PASS** (exit 0) | 5 baseline migrations applied cleanly |
| Migration drift | `npx prisma migrate diff --from-schema-datasource prisma/schema.prisma --to-schema-datamodel prisma/schema.prisma --exit-code` | **PASS** (exit 0, no diff) | schema/migrations in sync |
| Duplication guard | `npm run verify:duplication` | **PASS** | single-source constants OK |
| Secret scan | `npm run verify:secrets` | **PASS** | no tracked DB/env/secrets |
| Dependency audit | `npm run audit:deps` | **PASS** | no banned/vulnerable packages |
| Typecheck | `npm run typecheck` | **PASS** (0 errors) | tsc clean |
| Lint | `npm run lint` | **PASS** (0 errors, 124 warnings) | warnings only, pre-existing |
| Unit/security tests | `npm run test` | **PASS** 29/29 | node:test |
| Production build | `npm run build` | **PASS** | standalone build |
| Integration tests | `npm run test:integration` | **PASS** 16/16 | production standalone server + temp DB + mock providers/site |
| Red-team suite | `npm run test:redteam` | **PASS** 5/5 | deterministic mock provider |
| Dev-server PDF | `npm run test:dev-pdf` | **PASS** | next dev PDF upload |
| Browser widget E2E | `npm run test:e2e` | **PASS** 8/8 | headless Chrome/CDP |
| Load smoke | `npm run test:load` | **PASS** | concurrent chat smoke |

After Phase A fixes (`0b44b07`): typecheck PASS, lint PASS (0 errors), unit PASS 31/31 (new redaction + recovery-code tests), build PASS, integration PASS 17/17 (new Phase A test), E2E PASS 9/9 (new legacy-snippet test).

## 2. Targeted finding re-verification (44 findings; all Critical/High + sampled Medium/Low)

Method: read the implementation source AND execute a targeted automated check (unit, integration, E2E, or script output). "Test N" refers to `tests/integration.test.ts` story number.

| ID | Severity | What was checked | How verified | Result |
|---|---|---|---|---|
| W-01 | Critical | Single async-safe snippet generator; old global kept | Read `src/lib/widget-snippet.ts`; security test "single-source widget snippet"; E2E 1/2/9 | PASS |
| W-02 | Critical/High | Signed widget session required by `/api/chat`; tenant/origin binding | Read `src/app/api/widget/session/route.ts` + `src/app/api/chat/route.ts`; Test 5: no token 401 `WIDGET_TOKEN_INVALID`, cross-tenant 403, evil origin 403 | PASS |
| W-03 | High | Tiny content-hashed loader, Shadow DOM, lazy iframe | `stat` loader <30KB; E2E 1 asserts no iframe and no `_next` bundle before click; hashed file == `public/widget.js` | PASS |
| W-04 | Medium | Hostile CSS isolation / CSP host support | E2E 3 (strict CSP host) and E2E 4 (hostile CSS cannot shrink launcher/panel) | PASS |
| W-05 | Medium | Widget settings persisted & applied | Test 13 updates position/bubbleText/showSources/quickQuestions and asserts session response; E2E reads widget session | PASS |
| W-06 | Medium | Conversation/trackToken persisted per tenant | Read `chat-widget.tsx` localStorage key + history endpoint; E2E chat + history run | PASS |
| W-07 | Medium | Public chat hides sources/confidence by default | Test 6 both default hidden + opt-in visible; E2E 1 asserts "اعتماد"/"منبع" absent | PASS |
| W-08 | Medium | Clear provider/suspension/quota errors; install health | E2E 7 (bad server no ReferenceError), E2E 8 (provider down friendly error), Test 5 widget ping inserts `WidgetInstall` | PASS |
| W-09 | Low | Mobile widget layout / dvh safe-area | Read loader CSS (`100dvh`, `env(safe-area-inset-*)`); E2E 5 at 375×667 bounds check | PASS |
| C-01 | High | Channel connect validates credentials & setWebhook | Test 10: bad token → 400 `CREDENTIALS_INVALID` stays `needs_action`, good token connected + `setWebhook` called | PASS |
| C-02 | High | Bale per bundled docs, unguessable key query param | Read `channel-adapters.ts` + webhook route; Test 10 Bale key; new Phase A log redaction check (unit + Test 16) confirms key never in server logs | PASS (fixed log redaction) |
| C-03 | High | Operator replies actually delivered (widget + channels) | Test 9 widget history polling + handoff resolve; Test 10 Telegram `sendMessage` via stored encrypted creds; operator delivery status | PASS |
| C-04 | Medium | Webhook quota/status (no silent 200) | Test 10: second conversation returns 429; suspended tenant returns 403 | PASS |
| C-05 | Medium | Retry/dead-letter + alert without re-calling LLM | Test 10: three failed deliveries → status `failed`, attempts 3, critical alert, LLM call count unchanged | PASS |
| C-06 | Medium | Webhook signature/secret verified on raw body before JSON parse | Test 10: wrong secret + invalid JSON → 403 (not 400); valid secret + invalid JSON → 400; chunking unit test | PASS |
| C-07 | Medium | Unique `(tenantId, platform)` + real statuses; widget/voice rejected | Migration `0003` unique index; Test 10 widget connect 400; bad credentials status needs_action | PASS |
| R-01 | Critical | PDF extraction works in dev & prod with worker path | Clean `test:dev-pdf` PASS; Test 11 EN/FA/corrupt/scanned PDF fixtures; `next.config.ts` tracing includes worker | PASS |
| R-02 | High | Hybrid BM25 + embeddings + RRF, per-tenant isolation | Read `src/lib/rag.ts`; Test 6 embedding rows created & retrieval grounded; Test 10/11 cross-tenant isolation assertions | PASS |
| R-03 | High | Safe crawler (robots, DNS pin, caps) | Test 11 crawls mock site respecting robots.txt/private page excluded; unit SSRF tests | PASS |
| R-04 | Medium | DB-backed ingestion queue/progress/retry | Read `ingestion-job` schema/worker; Test 11 polls job status/progress; admin health queue | PASS |
| R-05 | Medium | Bounded uploads, magic bytes, ZIP limits, in-repo XLSX | Unit/security zip-bomb + XLSX Persian cell tests; Test 11 corrupt/oversize uploads; `audit:deps` no `xlsx` | PASS |
| R-07 | Medium | Knowledge cache invalidation on CRUD | Test 11 edit/delete/reindex reflected in subsequent retrieval | PASS |
| A-01 | Critical | No broken `.z-ai-config` default; central provider chain | Read `llm-providers.ts`/`ai-engine.ts`; Test 7 `AI_NOT_CONFIGURED` 503 when no provider, Test 8 fallback chain | PASS |
| A-03 | High | Effective model override actually sent & logged | Test 7 asserts mock request model + `TokenUsageLog.model` equals effective selection | PASS |
| A-04 | High | Timeout/retries/circuit breaker/fallback + alert | Test 8 failing primary falls back to global default; Test 7 provider outage raises alert; unit config bounds | PASS |
| A-05 | High | Prompt injection/off-topic/coding guards + output guard | Red-team suite 5/5; Test 6 refusals without LLM call; `sanitizeUntrusted` unit | PASS |
| A-06 | High | Client history ignored; server history loaded by conversation | Red-team 3 forged history refused; Test 6 server history; code read `chat/route.ts` | PASS |
| A-09 | Medium | SSE streaming works in widget | New Test 16: `/api/chat/stream` returns SSE `meta`→`delta`→`done` with full reply; invalid token returns real 401 JSON (fixed stream route to propagate error statuses); E2E widget renders streamed reply | PASS (fixed) |
| S-01 | High | Trusted-proxy IP only; durable buckets | Unit `clientIp` spoof tests; Test 3 spoofed X-Real-IP throttled 429, durable buckets in DB, other IP not locked | PASS |
| S-02 | High | Widget token/domain binding, daily/session caps, PoW/Turnstile | Test 5 origin checks/token mismatch/unrestricted warning; unit PoW; rate-limit settings read | PASS |
| S-03 | High | Lead PII oracle removed | Test 6/8 asserts public chat returns only `{detected,saved}` booleans, no lead name/ID | PASS |
| S-06 | Low/High | CSRF double-submit + Origin validation | Test 1 evil Origin 403, missing token 403; code read `src/proxy.ts` + `src/lib/csrf.ts` | PASS |
| S-07 | Medium | Global frame-ancestors none, embed allow-list | Read proxy CSP computation + `tenant-settings.ts`; E2E CSP host; unit frame ancestors | PASS |
| S-09 | Medium | Runtime SSRF validation + DNS pinning | Unit `validateBaseUrl`/`safeRequest` blocked private/metadata IPv4/IPv6; integration uses private mock only via explicit env | PASS |
| S-10 | Medium | Bounded request bodies everywhere | Unit `readBodyLimited` 413; Test 10 signature-before-parse; code review of routes | PASS |
| S-11 | Medium | Reset/verify single-use tokens, TOTP 2FA, sessions, mailer outbox | Test 2 verifies tokens single-use, session revoke, reset flow, mandatory admin 2FA; new Test 16 recovery codes + CLI | PASS (recovery added) |
| AD-01 | Critical | Admin payments UI wired to real API | Read `src/components/admin/payments.tsx` + `/api/admin/invoices/[id]`; Test 12 confirm paid/failed/pending + audit + CSV | PASS (expanded in Phase B) |
| AD-04 | Medium | Real health/queue/alerts API | Test 14 health, alerts resolve, audit, admin settings; code read health route | PASS |
| D-05 | High | Single effective model source | `Agent.modelOverride || provider.model`; Test 7 request/log assertions | PASS |
| D-08 | Low | Branding single source, Botler hidden from tenant/admin tables | Read `src/lib/branding.ts`; duplication guard passes; tests/stats exclude botler tenant | PASS |
| Q-04 | High | Structured JSON logs + request IDs + alerts hooks | Read `logger.ts`, `alerts.ts`, proxy request log; Phase A adds redaction (new unit + Test 16) | PASS (redaction added) |
| Q-06 | Medium | Backup/restore script drill | Ran `backup-db.sh` on `/tmp/opencode/dev-copy.db` → gzip integrity ok; `restore-db.sh` restored to `/tmp/opencode/restored.db`; Tenant=7, Invoice=16 | PASS |
| S-12 | Low | Public API minimization/status codes | Test 4: `/api/health` exactly `{ok:true}`, `/api/ready` status only, public tenant projection excludes website/status/plan, track requires+honors tenantId | PASS |
| Q-02 | Medium | Vulnerable deps removed/audit script | `audit:deps` PASS; package list no `xlsx`; in-repo XLSX reader tests | PASS |

## 3. Specifically required verifications

| Requirement | Check performed | Result / action |
|---|---|---|
| Bale webhook key in query string never in logs/metrics/errors/proxy access logs | Read `src/proxy.ts` (logs `pathname` only, never query), `src/lib/logger.ts`, webhook route. Found logger/Sentry/console error did not redact strings. Added `src/lib/redact.ts` applied to logger fields/line, Sentry payload, `handleRouteError` and webhook error path; added unit test and integration Test 16 sends webhook with secret `key` and asserts server stdout/stderr logs do not contain it. Caddy/reverse-proxy log redaction step added to OWNER_ACTIONS.md. | **PASS after fix** |
| Admin 2FA recovery codes + documented admin-recovery CLI | Implemented `RecoveryCode` model + additive migration `0006_recovery_codes`; 8 single-use hashed recovery codes issued at mandatory admin enrollment (and owner 2FA enable), displayed once in UI; recovery-code login path with audit; CLI `scripts/admin-recovery.mjs` (`list`, `unlock`, `disable-2fa --confirm`, `NEW_PASSWORD=… reset-password --confirm`) writes audit log and never prints secrets; documented in OWNER_ACTIONS.md; Test 16 proves enrollment codes, single-use login, CLI disable, audit, re-enrollment. | **PASS (new)** |
| SSE/streaming behaves correctly in widget | Read `src/app/api/chat/stream/route.ts` + `chat-widget.tsx`. Found inner 401/429/503 were served as 200 SSE `error` events, preventing widget token refresh. Changed route to propagate real HTTP status/body; success streams ordered SSE events. New integration Test 16 asserts 401 JSON for bad token and `meta`/`delta`/`done` SSE for valid request; widget handles JSON fallback and retries on 401; E2E 1 exercises widget streaming render. | **PASS after fix** |
| Old installed widget snippets still load | Kept legacy global `window.AIReceptionist`, `/widget.js`, and old content-hashed URL `/widget-517d840926.js` (retained old file). New hash `/widget-1d46821a73.js`; added `window.BotlerWidget` alias. New E2E 9 loads legacy sync `/widget.js` host and old hashed URL host from real Chrome and opens widget; Test 16 fetches all three script URLs. | **PASS** |
| Migrations on a COPY of current dev DB preserve data | Copied `prisma/prisma/dev.db` to `/tmp/opencode/dev-copy.db`; recorded row counts of all 31 tables; ran `prisma migrate deploy` applying only `0006_recovery_codes`; diff shows only new `RecoveryCode` table (0 rows), all existing counts unchanged (`Agent 7, AiProvider 4, Booking 1, Conversation 7, Invoice 16, KnowledgeItem 20, Lead 1, Message 24, Plan 4, PlatformConfig 2, Referral 6, Subscription 6, Tenant 7, TokenUsageLog 10, User 12`). Original dev DB untouched. Backup/restore drill passed. | **PASS** |

## 4. Remaining Phase A observations

- Lint has 124 pre-existing warnings (unused imports in tests/components), 0 errors.
- Real external network integrations (live Bale/Telegram/Meta, real LLM, SMTP, Search Console) remain owner-verified steps in `OWNER_ACTIONS.md`.
- Documentation still used the old "Butler" spelling in places; addressed in Phase C brand pass (remaining occurrences are legacy fixture text/globals noted below).


## 5. Final Phase A–E re-verification snapshot (2026-12-19, after Phases B–E)

Re-run on the final `feat/plans-payments-ux-seo` tree (build includes migrations 0001–0007 and all Phase B–E changes):

| Gate | Final result |
|---|---|
| `npm run typecheck` | PASS (exit 0) |
| `npm run lint` | PASS (0 errors, warnings only) |
| `npm run build` | PASS (standalone production build) |
| `npm run test` | PASS 34/34 |
| `npm run test:integration` | PASS 20/20 |
| `npm run test:redteam` | PASS 5/5 |
| `npm run test:dev-pdf` | PASS 1/1 (isolated `.next-devpdf` dist dir; works even with a developer `next dev` running) |
| `npm run test:e2e` | PASS 10/10 |
| `npm run test:load` | PASS 1/1 |
| `npm run test:seo` | PASS 4/4 |
| `npm run test:visual` | PASS 1/1 (light+dark, mobile+desktop, axe serious/critical = 0) |
| `npm run test:lighthouse` | PASS 9/9 pages within targets (`docs/seo/lighthouse-summary.json`) |
| `npm run verify:duplication` | PASS |
| `npm run verify:secrets` | PASS (after staging all files, including new assets/docs) |
| `npm run audit:deps` | PASS (offline npm audit skipped; local banned-package checks OK) |
| Fresh temp DB `prisma migrate deploy` + `prisma migrate diff --exit-code` | PASS (0 drift; PostgreSQL schema validates) |
| Screenshot capture evidence | `docs/ui-review/after/` 444 screenshots, 0 overflow/broken/console/exception after recaptures |

Notes:
- Legacy identifiers intentionally kept: widget global `window.AIReceptionist`, loader `/widget.js` + old hashed files, Bale webhook URL format, deprecated `Invoice.usdtRate`/`usdtAmount` columns, and the legacy fixture string `Hello Butler PDF 123` used by PDF extraction tests.
- The local developer SQLite DB used by a pre-existing `next dev -p 3000` process was not migrated during this work; run `npx prisma migrate deploy` against your local `DATABASE_URL` before using `npm run dev` (all migrations were verified on fresh DBs and on copies, never on the original dev DB).
- Live external integrations (real bank transfer, SMTP, Bale/Telegram/Meta, real LLM, Search Console) require owner credentials and are documented in `OWNER_ACTIONS.md`.
