# UI Review — Screenshot-Driven Pass

Date: 2026-12-19 · Branch: `feat/plans-payments-ux-seo` · Scope: Phases C/D (Botler rebrand + full rendered UI/UX/accessibility review)

## 1. Method

- **Real production build**: every screenshot is taken from the Next.js standalone production server (`npm run build` → `.next/standalone/server.js`) with a fresh migrated SQLite DB and realistic Persian demo fixtures (`tests/helpers/ui-fixtures.ts`): populated cafe tenant, empty long-name storefront, clinic tenant, platform tenant, suspended/deleted tenants, payment cards, invoices in every status with a real receipt image, leads, bookings, conversations, notifications and transactional e-mails.
- **Inventory harness**: `scripts/ui-review-capture.ts` visits **73 page/state targets** at **375×667, 768×1024, 1440×900** in **light and dark** themes, plus **3 transactional e-mail previews** (desktop light/dark) → **444 screenshots per pass** (152 desktop / 146 tablet / 146 mobile; 222 light / 222 dark). It records horizontal overflow, broken images, uncaught exceptions, console errors and a manifest.
- **Automated assertions**: `tests/visual.test.ts` (`npm run test:visual`) renders every key public, auth, checkout, owner and admin screen at mobile+desktop × light+dark, re-runs `axe-core` (WCAG 2 A/AA + 2.1 A/AA) and fails on any serious/critical violation, 375px horizontal overflow, broken image, console error or exception. `UPDATE_VISUAL_BASELINE=1` refreshes the 52 regression baselines in `docs/ui-review/baseline/`.
- **Inspection**: rendered output reviewed page-by-page through contact sheets and full-size crops across all three viewports and both themes. Findings were fixed and recaptured until clean.

## 2. Evidence map

| Path | Contents |
|---|---|
| `docs/ui-review/before/` | 442 WebP screenshots from the first review pass (+ `manifest.json`: 20 overflow rows, 2 capture timeouts, 0 broken images/console errors) |
| `docs/ui-review/after/` | Final 444 WebP screenshots (0 overflow, 0 broken images, 0 console errors, 0 exceptions), `inventory.json`, `capture-logs.txt` |
| `docs/ui-review/compare/` | 10 labelled before/after side-by-side boards (start here) |
| `docs/ui-review/baseline/` | 52 current regression baselines saved by `npm run test:visual` for 13 key pages × 4 configurations |
| `scripts/ui-review-capture.ts` | Repeatable capture harness (`UI_ONLY`, `UI_VIEWPORTS`, `UI_THEMES`, `UI_OUT_DIR`) |
| `tests/visual.test.ts` | Automated overflow/imagery/console/axe assertions + baseline capture |

> The before pass is retained as evidence of the issues found; its two `login-2fa` desktop timeouts were a harness problem (repeated admin logins hit the login rate limit) and were fixed in the harness by using a unique forwarded IP per capture.

## 3. Findings and fixes (before → after)

### 3.1 Layout & responsive (blocking overflow)

| # | Finding (before) | Fix | Before → after evidence |
|---|---|---|---|
| 1 | `/marketplace` overflowed **+352px** at 375px (cards/hero pushed off-screen; page appeared blank with content to the right) | Added `min-w-0`, single-column mobile grid and `break-words` containment in the marketplace cards | `compare/marketplace-mobile-light.jpg`; `before/light/375x667/marketplace.webp` → `after/light/375x667/marketplace.webp` |
| 2 | Legacy `/?view=widget-demo` overflowed **+524px** at 375px and **+146px** at 768px (tables/panels fixed widths) | Responsive stacking, `min-w-0` and scroll-contained wrappers for tenant list and preview panes | `compare/widget-demo-mobile-light.jpg`; `before/light/375x667/widget-demo.webp` → `after/light/375x667/widget-demo.webp` |
| 3 | Long tenant name/storefront `/demo-empty` overflowed **+380px** at 375px and +2px at 768px (unconstrained CSS grid child + unbroken title text) | `min-w-0` on grid columns, `grid-cols-1` base, `w-full min-w-0` chat wrapper, `break-words` on H1 | `compare/tenant-empty-mobile-light.jpg`; `before/light/375x667/tenant-empty-longname.webp` → `after/light/375x667/tenant-empty-longname.webp` |
| 4 | Legacy `/login` (and signup/auth states) overflowed **+26px** at 768px; desktop-style nav crowded the tablet header | Site header nav collapses below `lg`, theme toggle hidden on phones, CTA `whitespace-nowrap`, footer/nav wrapping | `compare/login-tablet-light.jpg`; `before/light/768x1024/login.webp` → `after/light/768x1024/login.webp` |
| 5 | Mobile home hero H1 wrapped into four heavy lines and the secondary CTA was covered by the floating assistant pill | Fluid mobile H1 (`1.65rem` → `3.15rem`, `leading-[1.5]`), compact mobile header, and `LazyAssistant` now reveals only after scroll (>240px) on phones (immediate on ≥640px) | `compare/home-mobile-light.jpg`; `before/light/375x667/home.webp` → `after/light/375x667/home.webp` |
| 6 | Checkout header/summary collapsed poorly on phones/tablets (logo/public shell header spacing, cramped status cards) | Unified `PublicShell` header wrapping, responsive checkout grid/summary ordering, full-width actions | `compare/checkout-pending-mobile-light.jpg`; `before/light/375x667/checkout-pending.webp` → `after/light/375x667/checkout-pending.webp` |
| 7 | Tablet admin/owner shells and dense tables scrolled the whole page horizontally | Scroll-contained `Table` wrapper (`overflow-x-auto`, focusable `tabIndex=0`, `role=region`, `aria-label`), grid columns `min-w-0`, responsive admin/owner sidebars and mobile sheet navigation | `after/light/768x1024/admin-overview.webp`, `after/light/768x1024/owner-overview.webp`, `after/light/375x667/admin-payments.webp` |

### 3.2 Accessibility (axe-core serious/critical → 0)

The first `npm run test:visual` run reported **88 failures** across contrast, landmarks/headings, form labels, nested interactive elements and screen-reader names. Fixes:

- **Contrast**: darkened light-theme `--primary` to `oklch(0.49 0.13 162)` so white button text passes AA; darkened tinted status/alert text (rose/amber/emerald 700–800), muted-foreground and chart/tooltip colors; darkened the chat-widget header accent for white text; inline prose links in `<p>` are underlined (`p a`) instead of relying on color alone.
- **Landmarks & skip links**: single `<main id="main-content">` and skip-link target on marketing (`MarketingShell`), tenant page (`src/app/[slug]/page.tsx`), checkout, owner dashboard, admin, operator, public shell, error and 404 screens.
- **Accessible names**: default `aria-label`s in `Switch`, `SelectTrigger` and `Progress`; icon-only buttons labelled; `Switch`/select controls in admin and owner settings labelled; logo link nesting removed so no interactive element sits inside another (`BotlerLogo`/`BotlerMark` used correctly).
- **Charts & data-viz**: charts expose `role="img"` with Persian `aria-label`; Recharts `Pie` cells labelled; chart colours meet non-text contrast.
- **Keyboard & focus**: global `:focus-visible` outline fallback, focusable table scroll regions, visible underlines, and 44px minimum tap targets on key mobile controls (header buttons, pagination, icon actions).
- **Motion**: `prefers-reduced-motion` CSS disables animations/transitions; smooth scrolling is opt-in only.
- **Dark theme**: all 222 dark screenshots reviewed; borders, muted text, cards, inputs, status badges, checkout states, admin tables and e-mails all meet contrast and remain legible (see `after/dark/`).

Result: `npm run test:visual` → **axe serious/critical = 0**, **0 overflow**, **0 broken images**, **0 console errors/exceptions**.

### 3.3 Visual polish & product UX

- Consistent **Botler/باتلر** identity across every screen: original B-mark logo + bilingual wordmark (`BotlerLogo`), favicons/PWA icons, channel glyphs, empty-state illustrations, 404/500 pages, transactional e-mail templates and the chat widget header.
- Unified KPI cards, page headers, filter bars and empty states across owner dashboard and admin (original illustration + guidance text + primary action).
- New payment surfaces reviewed in all states: admin **پرداخت‌ها** queue + review dialog (receipt zoom/rotate/download, duplicate warning, approve/reject/request receipt), **تعرفه‌ها و پلن‌ها** editor/preview/sort, **اطلاعات کارت و پرداخت**, owner billing/plans, and six checkout states (pending, submitted, rejected, paid, unauthenticated, wrong tenant).
- Checkout/status cards use semantic colours (amber pending, sky submitted, rose rejected, emerald paid) with readable text in both themes; timeline and printable receipt are clear at 375px.
- Public tenant page (`/demo-cafe`, `/demo-clinic`, `/demo-empty`) presents brand/logo/accent, hours, contact, FAQ opt-in and the embedded assistant panel cleanly at all breakpoints.
- No unlabeled icon buttons, missing image alts, broken links or overlapping fixed elements remain in the final captures.

## 4. Final verification

- `npm run test:visual` (production build, 4 configs) → **pass** (1/1 test; 0 issues).
- `npx tsx scripts/ui-review-capture.ts` final merged pass → **444/444 screenshots**, clean logs (`docs/ui-review/after/capture-logs.txt`; only the 4 pre-fix tenant-empty overflow lines remain in the historical full-pass log before its targeted recapture).
- `npm run test:seo` → **4/4 pass** (same production build; see `SEO_REPORT.md`).
- Lighthouse production audit → SEO/A11y/Best Practices/Perf targets met; details in `SEO_REPORT.md` and `docs/seo/lighthouse-summary.json`.
- Contrast/focus/tap-target decisions recorded in `DECISIONS.md` (D48–D53) and `ARCHITECTURE.md`.

## 5. How to re-run

```bash
npm run build
npm run test:visual                 # assertions only (light+dark, mobile+desktop)
UPDATE_VISUAL_BASELINE=1 npm run test:visual   # refresh baselines
UI_OUT_DIR=/tmp/ui-capture npx tsx scripts/ui-review-capture.ts
UI_ONLY=home,pricing UI_VIEWPORTS=375x667 UI_THEMES=dark npx tsx scripts/ui-review-capture.ts
```
