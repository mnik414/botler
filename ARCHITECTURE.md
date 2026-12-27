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

### Launcher styles & animated mascot
- `widgetSettings.launcherStyle` selects `classic` (legacy pill), `round` (default for new tenants), `logo` (static logo/mark), or `mascot` (animated character). Existing tenants without the field keep `classic`.
- `widgetSettings.launcherSize` is a universal FAB size percentage (`50`–`150`, default `100`) exposed in the business dashboard for every launcher style. The loader scales classic/round/logo CSS dimensions and mascot size from it (mascot stays at least 48 px), reports the scaled size to smart placement, and remounts on config change. Legacy `avatar.size` (`sm|md|lg`) remains the mascot base size for backward compatibility.
- `Public POST /api/widget/config` includes `launcherSize`; `/api/widget/session` returns the full parsed widget settings so direct/mounted widgets apply the same scale.
- `Public POST /api/widget/config` bootstraps the launcher appearance and voice capability with CORS + the same allowed-domain check (never private settings). The host loader lazy-loads the content-hashed `widget-avatar-<hash>.js` runtime only for mascots; failures fall back to the round button.
- Mascot runtime (`src/lib/avatar/`): one shared SVG face/body rig with four characters (Pip, Mochi, Bolt, Sprout), palette normalizer, spring/physics controller, moods, particles, optional sound, drag/throw, idle/roam, nap, hello/wave paw animation and nine actions. Characters are generated from pure specs and bundled by `scripts/build-avatar.mjs` (run automatically via `prebuild`); the dashboard preview and chat header import the same engine directly. The loader is minified into its content-hashed `widget-<hash>.js` by `scripts/build-widget.mjs` (also in `prebuild`); legacy hashed loader URLs are kept as forwarding shims to the current loader.
- Chat panel opens bottom-anchored at the page edge. With a mascot launcher, the character hops in one smooth arc to a perch on the panel's top edge (tap = poke, drag disabled while perched, hold-to-record still works) and returns to its placed point on close. Non-mascot styles hide the launcher while the panel is open. When the launcher is a mascot, the chat header shows the business logo if available (or no avatar image) instead of duplicating the mascot portrait.
- Hold-to-record stays on every launcher style (existing 350 ms hold + voice policy/quota). Drag starts only when the pointer moves before the hold threshold; admin can disable drag but never repurpose hold for something else. Voice-disabled holds show the existing notice instead of a stuck recording state.
- Mascot chat actions use the deterministic whole-message play-intent detector (`src/lib/avatar-intent.ts`, e.g. «برقص» / "do a little dance") so business questions containing the same words still reach the AI/RAG pipeline. `/api/chat` answers allowed play commands with a scripted reply + validated `assistantAvatar` cue after quota reservation and normal message persistence; the iframe forwards cues to the host loader. Disabled actions are never returned.
- Admin lives in Dashboard → Widget (`src/components/dashboard/avatar-settings.tsx`): launcher style cards, live interactive preview, four characters, colourways/custom body colour, size, and Calm/Playful/Full-freedom/Custom presets with per-action allow-list, roam range, idle energy, chatter, nap timeout, sounds/volume and AI-action toggle. "Full freedom" remains bounded by the fixed action allow-list, viewport, reduced-motion, voice policy and page-assistant permissions.

### Smart FAB placement (optional AI)
- `widgetSettings.smartPlacementEnabled` + `smartPlacementMode` (`smooth` | `hide`), both admin-controlled and default off. Placement is strictly limited to the four canonical corners: `top-left`, `top-right`, `bottom-left`, `bottom-right`. Free viewport points and edge/interior candidates are not accepted.
- Before the first reveal (or on SPA path changes via wrapped `pushState`/`replaceState` + `popstate`/`hashchange`, plus significant resizes), the loader captures a compact, sanitized layout outline — viewport, FAB size, and only fixed/sticky (non-moving) regions and controls such as sticky headers, bottom sheets, cookie banners, dialogs and floating buttons (never input values, passwords or file fields). Scrollable in-flow content is ignored. It then asks `POST /api/widget/placement` with a short-lived signed placement ticket from `/api/widget/config`.
- The server sanitizes the layout, scores all four corners against the fixed/sticky obstacles only (lower overlap risk wins; ties prefer the right side for right-handed reach, then the bottom corner), and sends only those four corners to the configured AI provider (tenant agent provider chain). AI replies are validated to be one of the allowed corners and rejected/overridden if they would overlap fixed UI while a clearer corner exists or choose a left corner when the right side is equally clear; the deterministic corner heuristic remains the fallback. Results are cached by tenant + SHA-256 of the canonical layout in `WidgetPlacementCache` (15 min TTL for heuristic fallbacks, indefinite for AI choices) plus a small in-memory cache; the loader also caches by layout signature in memory/localStorage, so identical HTML never repeats the AI call. If the AI is unavailable or slow (3.4 s loader timeout), the heuristic chooses immediately and the widget never stays hidden.
- `smooth` keeps the FAB visible and moves it (engine hop/travel for mascots, FLIP/Web Animation for static buttons); `hide` hides it at route start and reveals it at the new corner after resolution. Path changes with identical layout reuse the cache; no new AI call.
- Mobile URL-bar stability: bottom-docked mascot corners and chat perches use native `position: fixed; bottom` anchoring (while the loader keeps panel geometry stable), so Android/iOS browser toolbar show/hide keeps the FAB pinned to the visible page border without resize-event flicker or a gap. The mascot runtime still tracks the raw visible viewport for hops/actions, and orientation/real resizes reflow normally.
- Horizontal preference: smart placement always prefers the right side for right-handed reach; left corners are chosen only when both right corners are blocked or have higher fixed-UI overlap. An explicit manual `position: left|right` setting still controls non-smart placement.
- Fixed UI rule: if a fixed bottom sheet/bar covers the bottom corners, the FAB moves to the preferred top corner even if scrollable page content has buttons or cards at the top.

### Widget identity, chat persistence & voice safety
- `/api/widget/session` sets a signed `HttpOnly` visitor cookie (`botler_widget_visitor`, `Path=/api`, `SameSite=None; Secure` on HTTPS, `Lax` on local HTTP) alongside the localStorage visitor token. `/api/widget/conversations` accepts either identity. The chat widget still uses localStorage as a fast hint, but on boot always syncs the server conversation list, restores the newest server conversation when local data is missing/stale/404, repopulates local storage, and refreshes the list on open/replies/15 s while open. Clearing localStorage therefore no longer loses the visitor's chat list or active chat while the cookie remains. (Clearing both cookies and storage loses the anonymous identity; chats are never exposed across visitors without proof of identity.)
- Hold-to-talk hardening: closing/blurring the page cancels an in-flight hold (including pending PTT before the iframe is ready), loader releases before iframe-ready cancel pending starts instead of flushing them later, dictation stop has a 5 s watchdog, server transcription has a 20 s abort timeout, and a policy effect cancels recording/speaking when voice input/read-aloud is switched off. The loader forwards `ptt-start` to the iframe even when its cached policy says voice is off so the real notice shows inside an open panel instead of sticking the recording ring.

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
