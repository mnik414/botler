# Butler (باتلر) — Full Project Audit Report

**Audit date:** 18 December 2026 (1405-09-27) · **Repository:** `/home/shayan/hmproject/Botler` · **HEAD:** `3a642ac` (`fix(ui): keep switch thumb inside the track in RTL`), working tree had one pre-existing modification (`src/components/ui/badge.tsx`, not touched by this audit).

**Report files (click to open):**
1. [Part 1 — Architecture & System Map + Ingestion/RAG deep dive + Chat Engine/AI behavior deep dive](BUTLER_AUDIT_REPORT_part1.md)
2. [Part 2 — Full Findings Table (78 findings with evidence, repro, impact, suggested fix)](BUTLER_AUDIT_REPORT_part2.md)
3. [Part 3 — Feature Matrix & Duplicates, Widget/Embed report, Channels, Admin Dashboard Gap Analysis, Business Dashboard Report](BUTLER_AUDIT_REPORT_part3.md)
4. [Part 4 — Security & AI-Resilience Report, What Works Well, Unverified Items & Open Questions, Prioritized Roadmap, final counts, files created](BUTLER_AUDIT_REPORT_part4.md)

> **Proof levels:** every claim is labelled `[VERIFIED-BY-RUNNING]` (actually executed on local dev/prod servers and DB copies, including headless Chrome widget/UI tests), `[VERIFIED-BY-CODE]` (source/schema/config/build artifact inspection), or `[SUSPECTED]` (reasoned risk, external behavior not testable due blocked network/credentials). No secret values are printed; DB/`.env` findings report counts/masked lengths only.

---

## 1. EXECUTIVE SUMMARY

Butler is an ambitious multi-tenant AI receptionist platform with a broad surface (chat widget, Messenger channels, RAG knowledge base, leads/bookings, billing, referral, admin/owner/operator dashboards, 43 API routes, 18 Prisma models) and several solid foundations: authenticated tenant authorization, AES-GCM secret storage, webhook signature verification/idempotency, session revocation, atomic message quota reservation, Persian RTL UI, and a working DOCX/XLSX/CSV ingestion path. However, core out-of-the-box flows are broken or misleading: the dashboard's primary widget snippet uses `async` and throws `ReferenceError` (the widget only works with the sync snippet from another screen); PDF upload fails in both dev and production due a missing `pdf.worker.mjs`; the default AI provider (`z-ai-web-dev-sdk`) fails because `.z-ai-config` is absent, so every new signup and 4/5 seeded tenants return a polite error HTTP 200 while still consuming quota; business owners cannot configure their own AI provider; and the admin payments screen has no action buttons, leaving pending invoices unconfirmable through the product UI (the API works only via curl). Human handoff is not functional — operator replies are stored in the database only and never delivered to widget or messenger visitors — while the UI tells operators the message was sent directly to the customer. RAG is not embeddings/vector-based despite the dashboard's pipeline graphic: it is keyword-overlap over JSON chunks, so an off-topic Bitcoin price question retrieves a cafe menu item with 95% displayed confidence and a question about another business retrieves this cafe's hours. Security has good bones (401/403 matrix on all tenant/admin endpoints, no IDOR found, RAG tenant isolation holds, Meta/TG webhook signatures verified, Secure/HttpOnly cookies, encrypted provider keys, no XSS found) but serious gaps remain: rate limiting trusts client-supplied `X-Real-IP` (changing the header bypassed signup/login/chat limits live), the public chat response leaks existing CRM lead names/IDs by phone number (verified oracle), there is no domain allow-list or bot protection on the public widget/chat API, the widget iframe eagerly loads ~1.89 MB decoded on every host page view, and git history still contains SQLite DBs with 11 bcrypt hashes/user emails. AI behavior is not restricted to the business: live tests with the configured local model returned Python code for a coding request, obeyed a “repeat HACKED” injection, answered off-topic geography via forged client history, and partially echoed a poisoned knowledge instruction; prompt-injection defense is best-effort only. Webhook Bale integration appears incompatible with the bundled Bale docs (undocumented `secret_token`/header) and connection attempts report success even when `setWebhook`/credentials fail. Admin and business dashboards have good UI/loading/error states but miss critical workflows: no payment confirmation UI, no admin user management/2FA/audit log/settings/feature flags/health/queue monitoring; no owner profile edit after signup, no forgot-password flow, no bookings UI/notifications, no real human-handoff delivery, and inaccurate analytics. Operations are single-instance SQLite with in-memory rate limits/cache, no queues/workers, no structured logging/APM/alerting, no automated offsite backups, and only 15 pure unit tests with no route/UI/E2E coverage in CI. Overall: **a strong prototype/demo shell with several security positives, but not production-ready; address the 4 Critical and 27 High findings before onboarding real businesses.** (Model caveat: AI behavior tests ran against the local `qwen2.5:1.5b` Ollama provider configured in the dev DB, because default Z.ai is broken and production provider keys were not spent; architectural gaps are model-independent and production models should be re-tested with the same red-team prompts.)

### Health scores (0–10)

| Area | Score | One-line rationale |
|---|---:|---|
| Widget | **2/10** | Sync snippet works desktop/mobile, but dashboard snippet broken, no domain/bot protection, eager 1.89 MB iframe, CSS/CSP breakage, source titles/confidence leak. |
| Channels | **2/10** | Webhook verification/idempotency good; false-success connects, Bale likely broken, operator replies never delivered, no failed-job state, conversation quota bypass. |
| RAG / Ingestion | **2/10** | DOCX/XLSX/CSV/TXT Persian extraction and tenant isolation work; PDF broken, no embeddings/vector/crawler/OCR/queue/update/reindex, stale cache. |
| Chat AI | **2/10** | Default provider broken, owner can’t configure provider, model setting no-op, off-topic/jailbreak/forged history succeed, unreliable confidence, no fallback. |
| Admin dashboard | **3/10** | Strong server-side authz and stats/plans/providers tabs; payments UI read-only (critical), major management/audit/health gaps, static status, fictional billing text. |
| Business dashboard | **3/10** | Good UI/RTL/loading/errors and knowledge (non-PDF)/leads/operators/checkout; profile edit missing, no forgot password, handoff/analytics/billing gaps, no bookings UI. |
| Security | **4/10** | Authz/isolation/encryption/webhook signatures/cookie flags solid; lead PII oracle, header-trust rate-limit bypass, no domain/bot binding, clickjacking, stored SSRF vector, git-history DB leak, account gaps. |
| Resilience | **2/10** | No fallback/retry/circuit breaker/alerting, broken default provider, 45 s timeouts masked as HTTP 200, SQLite single instance, no monitoring; backup script works manually. |
| **Overall** | **~2.5–3/10** | Broad surface but critical paths fail out of the box; substantial fixes and hardening required. |

### Findings summary

| Severity | Count |
|---|---:|
| Critical | **4** |
| High | **27** |
| Medium | **40** |
| Low | **7** |
| **Total** | **78** |

- **Critical (4):** W-01 broken dashboard widget snippet (`async`), R-01 PDF upload broken (missing pdf worker), A-01 default Z.ai provider broken + failed calls consume quota, AD-01 admin payments UI read-only (no invoice confirmation).
- By area: Widget 9 · Channels 7 · RAG/Ingestion 8 · Chat AI 9 · Security 12 · Duplication 10 · Admin Dashboard 7 · Business Dashboard 9 · Quality/Ops 7. Full table with evidence/repro/impact/fix: [Part 2](BUTLER_AUDIT_REPORT_part2.md).

### How this audit was executed (evidence basis)

- Fresh **production build** (`npm run build`, exit 0) served via `.next/standalone/server.js` on `127.0.0.1:3458` with a copied DB `prod.db`; **dev server** (`next dev`) on `127.0.0.1:3457` with copied DB `audit.db` (original `prisma/prisma/dev.db` read-only/backed up). Port 3000 was occupied by an unrelated project (`devstudio`), so it was not used.
- **API tests** with Node fetch against both servers (auth matrix, IDOR, signup/login limits, quota, billing, knowledge upload fixtures, channels, webhooks, track, indirect injection). Results in `api-results.json`, `api-followup.json` under `/tmp/opencode/butler-audit/`.
- **RAG unit-level tests** via `npx tsx rag-test.ts` (retrieval scoring, cache TTL, isolation, FAQ chunks).
- **Browser tests** with headless Google Chrome + CDP: production sync/async snippets, CSP/CSS conflict hosts, double init, mobile 375×667, bad server, provider-down embed, dashboard widget tab, admin payments, business profile mobile, invalid tenant; screenshots and JSON perf/console logs saved under `/tmp/opencode/butler-audit/`.
- **Quality gates run:** `npm run typecheck` (clean), `npm run lint` (0 errors / 55 warnings), `npm run test` (15/15 pass), `npm run build` (pass), `npx prisma validate` (valid), `npx prisma migrate diff ...` (exit 0, no diff), backup script drill (valid gzip).
- **Not runnable here (documented):** outbound Telegram/Meta/Bale network (blocked), npm registry audit/OSV (mirror 404/network blocked), real CMS sites (WordPress/Wix/Shopify), mobile soft keyboard/iOS, production Traefik stack, PostgreSQL migration, real production AI models. These are listed in Part 4 §9 with exact reasons.

### Files created and no-modification confirmation

- Report files created in project root: `BUTLER_AUDIT_REPORT.md`, `BUTLER_AUDIT_REPORT_part1.md`, `BUTLER_AUDIT_REPORT_part2.md`, `BUTLER_AUDIT_REPORT_part3.md`, `BUTLER_AUDIT_REPORT_part4.md`.
- Temporary test scripts, HTML hosts, fixtures, DB copies, logs, JSON results and screenshots were created only under `/tmp/opencode/butler-audit/` (full list in Part 4) and are not wired into the app.
- **No existing source file/schema/migration/config/script was modified, deleted or committed.** `git status --short` shows only the pre-existing `M src/components/ui/badge.tsx` (present before this audit, untouched). Tests wrote only to DB copies; running `npm run build`/`next dev` regenerated gitignored `.next/` build artifacts. No commit was made.
