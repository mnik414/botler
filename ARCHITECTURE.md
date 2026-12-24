# Architecture Overview — Botler (باتلر)

## Runtime
- **Next.js 16 App Router** standalone build (`output: "standalone"`). One client SPA page (`/`) with views (landing/marketplace/pricing/login/signup/dashboard/admin/operator/…), plus a server-rendered SEO business page `/[slug]`, `sitemap.ts`, `robots.ts`, and `src/proxy.ts` (Node runtime proxy for headers/CSRF/logging).
- **Database**: Prisma + SQLite by default (`connection_limit=1`, WAL). Additive migration `0003_remediation` + `0004_client_ip` + `0005_widget_install` preserve existing rows. PostgreSQL variant: `prisma/schema.postgresql.prisma` + `prisma/postgres/0001_init.sql`.
- **Background work**: `src/lib/ingestion-worker.ts` — DB-backed `IngestionJob` queue with in-process worker scheduled from `src/instrumentation.ts` (every 15s + immediate schedule on enqueue), retries with exponential backoff, dead-letter alerts. Periodic `src/lib/health-check.ts` channel verification (30 min). No Redis required; `REDIS_URL` optionally moves rate limits to Redis.

## Request security pipeline (`src/proxy.ts`)
1. Request ID (`x-request-id`) + structured JSON log for API calls.
2. CSRF/Origin check for mutating `/api/*` when auth cookie present: Origin/Referer must match host; `x-csrf-token` must equal `csrf` double-submit cookie (exceptions: signed webhooks).
3. Security headers on pages: CSP with `frame-ancestors 'none'`; `X-Frame-Options: DENY`; embed route `/?embed=1&tenantId=` gets `frame-ancestors` from tenant `allowedDomainsJson` (or `*` in legacy unrestricted mode).
4. Cookie/token session verification in `src/lib/auth.ts`: JWT carries `sid`; `AuthSession` row checked for revocation/expiry; `tokenVersion` checks; impersonation claims validated against the original admin session.

## AI / RAG pipeline
```
widget/channel → /api/chat (or /api/chat/stream SSE) / webhook
  ├─ rate-limit store (memory/Redis) + daily caps + widget token/PoW + quota check
  ├─ reserveMessages / reserveConversations (atomic SQL conditional update)
  ├─ load server-side conversation history (never trust client history)
  ├─ runReceptionist (src/lib/ai-engine.ts)
  │    ├─ injection / smalltalk / coding guards
  │    ├─ hybrid retrieve (src/lib/rag.ts): BM25 + cosine over per-tenant KnowledgeEmbedding via RRF
  │    ├─ retrieval gate → scope refusal when no source passes calibrated threshold
  │    ├─ sanitize untrusted knowledge, strong business-only system prompt
  │    ├─ resolveProviderChain (tenant → global default → global fallbacks)
  │    └─ callLLMWithFallback: safeRequest (SSRF + DNS pin) → timeout → retries/backoff → circuit breaker (DB health state) → output guard
  ├─ on any AI failure: release reservations, raise alert, return 503 (no quota, no fake 200/handoff)
  ├─ persist messages, side effects (lead/booking/growth), unanswered report, handoff state
  └─ recordUsage with effective model
```
Embeddings are generated at ingestion time when an admin selects an embedding provider (OpenAI-compatible `/embeddings` or Ollama `/api/embed`).

## Ingestion
- Upload: bounded streaming multipart read (`readFormLimited`) → auth → magic-byte check → `KnowledgeItem(status=queued)` + `IngestionJob(upload, payload base64)`.
- Website: URL + SSRF validation → `IngestionJob(website)` → safe crawler (`src/lib/crawler.ts`: DNS-pinned requests, robots.txt, same-host, caps, text cleaning, dedupe) → scheduled recrawl jobs.
- Worker: extraction (`src/lib/file-extract.ts`; PDF worker path resolved explicitly; DOCX via mammoth after ZIP validation; XLSX via in-repo ZIP+XML reader; CSV/TXT encodings), chunking with overlap/Persian normalization, embeddings, status/progress updates, retries/alerts.
- Cache invalidation via `invalidateKnowledgeCache(tenantId)` on every CRUD/job completion.

## Page assistant & voice
```
host page loader (public/widget-<hash>.js)
  ├─ shadow-DOM launcher: tap open / hold≥350ms PTT / HUD (recording|transcribing|thinking|speaking, notices, confirm, undo)
  ├─ capture DOM snapshot (visible viewport HTML outline, controls, scrollables, text) — never persisted server-side
  ├─ execute validated declarative steps (no eval/fetch/storage/navigation) with before-state rollback + undoSteps
  └─ postMessage bridge (source+origin checked): snapshot / action-execute / action-undo / policy / state / ptt gestures
widget iframe (chat-widget.tsx)
  ├─ /api/chat + /api/chat/stream with `assistant: { snapshot?, continuation?, voiceMode }`
  │    → src/lib/page-assistant.ts (JSON contract {reply, summary, replyLanguage, action}) → provider chain
  │    → action steps never persisted or streamed as deltas; commit endpoint stores final text only
  ├─ conditional confirmation, action loop, undo stack, /api/chat commit & continuation (no duplicate user message/quota)
  ├─ browser SpeechRecognition fallback or MediaRecorder → POST /api/widget/transcribe (private provider, voiceMinutes quota)
  └─ browser speechSynthesis read-aloud (markdown stripped, replyLanguage BCP-47)
Policy: platform settings `assistant` (kill switch/caps/STT provider) ∩ plan flag `pageActions` + voiceMinutes ∩ tenant widget settings → `src/lib/assistant-policy.ts`
```
Wire protocol/types/validators live in `src/lib/assistant-protocol.ts` (the host loader mirrors the same allow-list/limits); same-page variants use `src/lib/widget-dom.ts`; speech helpers in `src/lib/speech-transcript.ts`.

## Channels
- Adapters (`src/lib/channel-adapters.ts`) declare credential fields and implement `verifyCredentials`, `setWebhook`, `sendMessage` (chunked + 429/5xx backoff), `verifyWebhook`, `parseIncomingMessages`.
- Connect validates credentials and webhook setup before `connected`; failures persisted with status/error.
- Webhook route verifies signature/secret on raw bounded body **before** JSON parse, checks tenant status/quota (returns 403/429 instead of silent 200), enforces conversation/message quotas, stores reply before sending, retries outbound up to 3 attempts then dead-letters with admin alert. `ProcessedEvent` unique `(tenantId, platform, eventKey)` + stored reply resend avoids re-billing.
- Operator replies (`/api/conversations`) deliver via widget history polling or channel adapters with per-message `deliveryStatus`/`deliveryError` and retry action.

## Data model highlights
New models: `AuthSession`, `VerificationToken`, `OutboxEmail`, `RateLimitBucket`, `KnowledgeEmbedding`, `IngestionJob`, `AuditLog`, `Alert`, `Notification`, `UnansweredQuestion`, `SupportTicket`, `Announcement`, `WidgetInstall`. Additive columns on Tenant (allowedDomains, widgetSettings, hours, social, language, requestedPlanCode, deletedAt), User (emailVerifiedAt, 2FA, deletedAt, lastLoginAt), AiProvider (health/circuit/lastError/priority), KnowledgeItem (error/progress/version), Conversation/Message (unread, delivery status, clientIp), Invoice (note/paymentRef/provider/confirmed), ProcessedEvent (attempts/error/updatedAt), ChannelConnection (unique tenantId+platform, lastErrorAt).

## Single sources of truth
- `src/lib/plans.ts` — plan seed, self-serve codes, tax, billing cycles.
- `src/lib/referral.ts`, `src/lib/botler.ts`, `src/lib/branding.ts`, `src/lib/business-types.ts`, `src/lib/pricing.ts`.
- `src/lib/widget-snippet.ts` — widget embed snippet + content hash/version.
- `src/lib/tenant-settings.ts` — widget settings/domain parsing + PoW.
- Enforced by `scripts/check-duplication.mjs` in CI.

## Plans, payments & billing (Phase B)
- `Plan` extended with slug/nameEn/price/originalPrice/billingPeriod/customPeriodDays/trialEnabled/isActive/isPublic/selfServe/sortOrder/ctaText/archivedAt; enforced limits (`knowledgeItemsLimit`, `knowledgeStorageMb`, `channelsLimit`, `operatorsLimit`, `domainsLimit`, `uploadSizeMb`) and `featureFlagsJson` (humanHandoff, bookings, leadCapture, export, customBranding, apiAccess, prioritySupport). Enforced in `/api/knowledge*`, `/api/channels`, `/api/tenants/[id]/operators`, `/api/tenants/[id]`, `/api/bookings`, `/api/export`, `/api/agent`, `/api/ai-providers`, `/api/chat` via `src/lib/plan-guards.ts` + `src/lib/entitlements.ts`.
- `Subscription` carries `planSnapshotJson` and scheduled downgrade fields (`pendingPlanId`, `pendingPlanSnapshotJson`, `pendingEffectiveAt`). `Invoice` carries `invoiceNumber`, `planSnapshotJson`, `expiresAt`, receipt metadata (`receiptFile/Mime/Sha256/UploadedAt/Attempts`, payer last4/paymentDate), review fields and `displayedCardMasked`. New models: `InvoiceEvent` (timeline), `PaymentCard` (Luhn/IBAN; no CVV/expiry/PIN/OTP columns), `RecoveryCode` (hashed single-use 2FA recovery codes).
- Allocation/renewal logic lives in `src/lib/billing-fulfillment.ts` (atomic idempotent claim + transaction). Receipt processing in `src/lib/receipts.ts` (sharp decode/re-encode, magic bytes, EXIF strip, random file under `data/receipts`). Notification/audit/events in `src/lib/invoices.ts`. Auto-expiry runs in the ingestion worker tick (`expirePendingInvoices`).
- Admin APIs: `/api/admin/plans` (CRUD/duplicate/reorder/apply-to-subscribers/archive), `/api/admin/payment-cards` (+`[id]`), `/api/admin/invoices` (+`[id]`, `/counts`). Owner APIs: `/api/billing/checkout`, `/api/billing/invoices/[id]`, `/api/billing/invoices/[id]/receipt` (POST upload, GET authenticated serve), `/api/public/settings`. `/api/billing/usdt-rate` returns 410 deprecated.
- UI: Admin Plans (live preview/sortable/cards/editor), Payment Settings, Payments queue/review dialog; owner Billing tab + `/checkout/[id]` page; signup selects DB plans; legacy `/checkout`.

## Brand, SEO & marketing (Phases C/E)
- Branding: `src/lib/branding.ts` (`getSiteUrl()` runtime-read `NEXT_PUBLIC_SITE_URL` → legacy `NEXT_PUBLIC_BASE_URL` → `https://botler.help`), `BotlerLogo`/`BotlerMark`, `public/brand/*` SVG wordmarks, generated `favicon.ico`/PNGs/PWA manifest/OG default (`scripts/generate-brand-assets.mjs`), original channel glyphs (`public/channels/*`), empty-state/404/500/hero illustrations (`public/illustrations/*`).
- Marketing SSR routes: `/`, `/features`, `/how-it-works`, `/pricing` (DB plans + SoftwareApplication/Offer JSON-LD), `/channels`, `/use-cases`, `/faq` (FAQPage), `/about`, `/contact`, `/privacy`, `/terms`, `/guides` + `/guides/[slug]` (Article JSON-LD, static content in `src/lib/content/guides.ts`), `/marketplace`. `MarketingShell` header/footer, native `<details>` nav/FAQ, theme toggle, deferred `LazyAssistant`.
- SEO: `src/lib/seo.ts` (normalized 140–160 char descriptions, per-page OG URLs, Breadcrumb/FAQ JSON-LD), layout metadata/icons/verification/theme-color, root dynamic rendering for runtime site URL, `robots.ts`/`sitemap.ts` (DB-indexable tenants only), `llms.txt`, `.well-known/security.txt`, proxy canonical redirects (`www`/http/lowercase) + `X-Robots-Tag: noindex,nofollow` on private/API/auth/embed routes. `/api/og` uses resvg + Vazirmatn. Public tenant page `/[slug]` is server-rendered with owner `indexable`/`publicFaqEnabled` toggles, 404 for suspended/deleted, LocalBusiness/FAQ/Breadcrumb JSON-LD, and Botler links.
