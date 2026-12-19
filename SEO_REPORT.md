# SEO Report — https://botler.help

Date: 2026-12-19 · Branch: `feat/plans-payments-ux-seo` · Canonical origin: `https://botler.help` (`NEXT_PUBLIC_SITE_URL`; legacy `NEXT_PUBLIC_BASE_URL` alias retained)

## 1. What was implemented

### Metadata & rendering
- Root metadata (`src/app/layout.tsx`): `metadataBase` from runtime `getSiteUrl()`, title template `%s | باتلر (Botler)`, unique Persian title + 140–160 character description per public page, canonical URLs, OpenGraph/Twitter cards with 1200×630 dynamic OG images, `applicationName`, manifest, complete favicon/apple/mask-icon set, `lang="fa"`, `dir="rtl"`, viewport-fit=cover, light/dark `theme-color`, verification hooks driven by env (`GOOGLE_SITE_VERIFICATION`, `BING_SITE_VERIFICATION`, `YANDEX_VERIFICATION`), optional privacy analytics via `NEXT_PUBLIC_ANALYTICS_SRC` (off by default).
- All public marketing pages and tenant pages are server-rendered (root `dynamic = "force-dynamic"` so runtime site URL and DB plans are always current). A single `<h1>` per public page with semantic `<header>`, `<nav>`, `<main id="main-content">`, `<section>`, `<article>`, `<footer>`.
- Public SSR routes: `/` (Home), `/features`, `/how-it-works`, `/pricing` (from the DB Plan table), `/channels`, `/use-cases`, `/faq`, `/about`, `/contact`, `/privacy`, `/terms`, `/guides`, `/guides/[slug]` (4 original Persian guides), `/marketplace`, and per-tenant `/<slug>`. Legacy `/?view=...` SPA routes remain functional for existing flows; `/?view=pricing|marketplace` 308-redirect to canonical routes.
- Brand rename completed to Botler / باتلر everywhere in UI/docs/emails/widget text; original logo/wordmarks, favicons (`favicon.ico`, 16/32/48 PNG, apple-touch 180, PWA 192/512, maskable), `site.webmanifest`, safari-pinned-tab SVG, channel glyphs, illustrations and static default `/og/og-default.png` are generated from original SVGs (`scripts/generate-brand-assets.mjs`).
- Dynamic OG/Twitter images at `/api/og?title=…&subtitle=…&eyebrow=…&kind=page|tenant` rendered at 1200×630 PNG using `@resvg/resvg-js` with bundled Vazirmatn fonts. Reason: `next/og` (Satori) produced broken/disconnected Persian shaping; resvg preserves correct Persian joining (decision D49).

### Indexing control
- `robots.ts` (dynamic, runtime site URL): allows public pages; disallows `/api/`, `/checkout/`, `/login`, `/signup`, and private `/?view=dashboard|admin|operator|login|signup|verify-email|reset-password|widget-demo|track` and `/?embed=1`; references sitemap + host.
- `sitemap.ts` (dynamic): 13 marketing pages + guides (with guide `dateModified` lastmod) + public tenant pages filtered by `status=active`, `deletedAt=null`, `indexable=true`, excluding the platform tenant; tenant `lastModified` uses `Tenant.updatedAt`.
- Private routes return `X-Robots-Tag: noindex, nofollow` from proxy (API, embed, checkout, login/signup, private view params) and in next.config headers; auth pages also set meta robots noindex. Private/checkout routes are not in the sitemap.
- Tenant owner controls: `indexable` (default true) and `publicFaqEnabled` (default false) switches in پروفایل کسب‌وکار. Non-indexable tenants get `meta robots noindex`, are excluded from sitemap, and FAQ JSON-LD only appears when opted in.
- Suspended/deleted/missing tenants return HTTP 404 (no soft 404); excluded from sitemap.
- Canonicalization: `www.botler.help → https://botler.help` (308), HTTP→HTTPS redirect when behind proxy, lowercase path redirect (308), trailing-slash redirect (308) built-in. Reverse-proxy rules documented in `OWNER_ACTIONS.md`.
- `llms.txt` (`/llms.txt`) and `/.well-known/security.txt` present; `public/robots.txt` removed in favour of dynamic route.

### Structured data (validated by `npm run test:seo`)
- Home: `Organization` + `WebSite` graph (no fake `SearchAction`).
- Pricing: `SoftwareApplication` + `Offer` list generated from DB public plans (`price` = stored Toman × 10 in IRR, `priceCurrency: "IRR"`) + `FAQPage` + `BreadcrumbList`.
- FAQ: `FAQPage`; inner pages: `BreadcrumbList`; guides: `Article` (+ FAQPage when FAQ present) with author/publisher/logo/dates.
- Tenant pages: `LocalBusiness` using only owner-provided data (name/description/phone/address/hours/website/social), `BreadcrumbList`, and `FAQPage` only when the owner opted in.

### Performance / Core Web Vitals
- `next/font` Vazirmatn (arabic+latin subset, `display: swap`, preload, fallback) self-hosted by Next.
- Marketing pages are server components; client JS limited to a theme toggle and deferred lazy assistant (dynamic import after idle/interaction). Illustrations use explicit dimensions/alt text, SVGs marked `unoptimized` (no unnecessary image optimizer), hero priority. Static assets immutable caching (brand/illustrations/channels/og/fonts/widget loaders). Reduced-motion support and visible focus styles.
- Lighthouse run via `npm run test:lighthouse` (`scripts/lighthouse-audit.ts`) against the final production build with realistic fixtures (saved in `docs/seo/lighthouse-summary.json`):

| Page | Mode | Performance | Accessibility | Best Practices | SEO | LCP (ms) | CLS | TBT (ms) | Speed Index (ms) |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|
| `/` | mobile | 91 | 100 | 100 | 100 | 3311 | 0 | 116 | 1330 |
| `/` | desktop | 100 | 100 | 100 | 100 | 718 | 0 | 0 | 256 |
| `/pricing` | mobile | 92 | 100 | 100 | 100 | 3326 | 0 | 54 | 1167 |
| `/pricing` | desktop | 100 | 100 | 100 | 100 | 731 | 0 | 3 | 290 |
| `/features` | mobile | 97 | 100 | 100 | 100 | 2559 | 0 | 43 | 1055 |
| `/features` | desktop | 100 | 100 | 100 | 100 | 677 | 0 | 0 | 251 |
| `/faq` | mobile | 94 | 100 | 100 | 100 | 3159 | 0 | 48 | 1050 |
| `/guides/add-ai-chatbot-to-website` | mobile | 94 | 100 | 100 | 100 | 3136 | 0 | 51 | 1112 |
| `/demo-cafe` | mobile | 93 | 100 | 100 | 100 | 3230 | 0 | 46 | 1040 |

Targets: mobile Performance ≥ 85, Accessibility ≥ 95, Best Practices ≥ 95, SEO ≥ 95 — **all met on the final build** (tenant page accessibility is 100 after adding `#main-content` as skip-link target; see `tests/visual.test.ts` and `UI_REVIEW.md`).

## 2. Automated SEO verification (`npm run test:seo`)

`tests/seo.test.ts` starts the production standalone server against a fresh migrated/fixture DB and verifies:

1. **robots / sitemap / llms / security.txt**: sitemap URL, disallow rules for API/checkout/dashboard, XML content type, sitemap includes marketing + guides + active indexable tenants, excludes non-indexable/suspended/deleted tenants and private/auth/query routes, valid `lastmod`.
2. **Every sitemap URL**: HTTP 200, no `X-Robots-Tag: noindex`, `lang="fa" dir="rtl"`, unique title including `باتلر (Botler)` template, unique 140–160 char description, indexable meta robots, absolute canonical matching the URL path, OG title/image, `summary_large_image` Twitter card, exactly one H1, local recursive JSON-LD schema validation (Organization/WebSite/SoftwareApplication/Offer/FAQPage/BreadcrumbList/LocalBusiness/Article), every `<img>` has `alt`, OG image fetch returns 200 `image/*` > 5KB, all internal links resolve (<400).
   - Dedicated assertions: Home Organization+WebSite & no fake SearchAction; Pricing Offer count/prices match DB plans (Toman × 10 IRR); FAQPage on `/faq`; Article on guide; LocalBusiness+Breadcrumb+FAQ on opted-in tenant; no FAQ JSON-LD when not opted in.
3. **Private/noindex/status codes**: `/login`, `/signup`, `/checkout/[id]`, `/?view=dashboard`, `/?view=admin`, `/?view=operator`, embed, widget-demo, `/api/plans` all return `X-Robots-Tag: noindex, nofollow` (and auth meta robots), `/demo-empty` noindex, `/demo-suspended`, `/demo-deleted`, unknown path return 404, `/pricing/` and `/Pricing` 308 canonical redirects, analytics absent by default.
4. **Brand assets & dynamic OG**: favicon/ICO/PNG/PWA/maskable/manifest/logo variants/safari pinned tab/static OG/hero illustration exist, manifest RTL/Persian/sizes, theme-color + manifest links in HTML, `/api/og` returns 200 `image/png` > 5KB.

Final result: **4/4 tests pass** (production build). `test:seo` is wired into CI (`.github/workflows/ci.yml`).

## 3. Screenshot-driven visual review

See `UI_REVIEW.md` and `docs/ui-review/` for the complete rendered inventory (375×667, 768×1024, 1440×900 in light/dark, before/after) plus the automated `npm run test:visual`/axe results.

## 4. Owner actions after deploy

See `OWNER_ACTIONS.md` §3.1 and §3.4: set `NEXT_PUBLIC_SITE_URL=https://botler.help`, configure HTTPS/www→apex redirects, verify Search Console/Bing/Yandex env codes, submit sitemap, review tenant index/FAQ toggles, optionally enable privacy-friendly analytics, and validate real crawler previews for `/api/og` and tenant pages.
