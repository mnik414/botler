# NEW WORK LOG — Plans, Payments, Brand, UI/UX Review, SEO

Branch: `feat/plans-payments-ux-seo` (from `fix/audit-remediation` @ `1efd48d`) · Started 2026-12-19

Resume from the first item whose status is not DONE.

| Phase | Item | Status | Commit | How verified |
|---|---|---|---|---|
| A | Clean checkout gate run (fresh clone + npm ci + 16 gates) | DONE | — (baseline `1efd48d`) | VERIFICATION.md §1; all gates exit 0 |
| A | Targeted re-verification of 40 findings (all Critical/High + sampled Med/Low) | DONE | — | VERIFICATION.md §2 |
| A | Webhook key redaction in logger/errors + test + proxy log guidance | DONE | 0b44b07 | unit + integration Test 16 |
| A | Admin 2FA recovery codes + admin recovery CLI + UI + docs | DONE | 0b44b07 | integration Test 16 |
| A | SSE stream error status propagation + streaming tests | DONE | 0b44b07 | integration Test 16; E2E 1 |
| A | Legacy widget snippet/URL regression tests | DONE | 0b44b07 | E2E 9 + integration Test 16 |
| A | Migration on copy of dev DB data preservation | DONE | 0b44b07 | VERIFICATION.md §3 |
| A | VERIFICATION.md written | DONE | (this commit) | file present |
| B | Prisma additive migration: plans fields, snapshots, invoices, cards, events, subscriptions | IN PROGRESS | | |
| B | Seed conversion of current plans → DB rows; remove hard-coded plan data + duplication guard | TODO | | |
| B | Admin Plans CRUD/archive/duplicate/reorder/preview/apply-to-subscribers | TODO | | |
| B | Remove USDT rate usage/settings/display; legacy invoices readable | TODO | | |
| B | Card-to-card payment settings admin + validation/audit | TODO | | |
| B | Checkout flow + secure receipt upload/serve + notifications | TODO | | |
| B | Admin Payments queue/review/approve idempotent/reject/expire + printable invoice | TODO | | |
| B | Auto-expire job + renewal/upgrade/downgrade rules | TODO | | |
| B | Phase B tests (unit/integration/browser) | TODO | | |
| C | Brand Botler/باتلر + botler.help everywhere; docs/env | TODO | | |
| C | Brand SVG assets, favicons, PWA icons, OG images, dynamic OG route | TODO | | |
| C | Illustrations/empty states/channel icons | TODO | | |
| D | Demo data + automated screenshot inventory before | TODO | | |
| D | Screenshot review loops + fixes + axe a11y | TODO | | |
| D | UI_REVIEW.md + test:visual + baseline screenshots | TODO | | |
| E | SSR marketing pages + guides/articles + structured data | TODO | | |
| E | robots/sitemap/llms/security.txt/metadata/verification env | TODO | | |
| E | SEO test + Lighthouse report + SEO_REPORT.md | TODO | | |
| Final | Docs update (README/ARCHITECTURE/DECISIONS/OWNER_ACTIONS/.env.example) + full gates + FINAL_REPORT_2.md | TODO | | |
