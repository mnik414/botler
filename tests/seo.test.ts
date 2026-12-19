// Automated technical + on-page SEO test against the production build.
// Verifies metadata, canonical URLs, robots/noindex, sitemap, JSON-LD,
// OG images, internal links, headings/descriptions, status codes and
// public-tenant indexability controls. Run: npm run test:seo
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { startMockAi, startTestEnv, seedAdmin, type MockAi, type TestEnv } from "./helpers/test-env";
import { seedUiFixtures, type UiFixtureIds } from "./helpers/ui-fixtures";
import { planToSnapshot } from "../src/lib/plans";

let mockAi: MockAi;
let env: TestEnv;
let ids: UiFixtureIds;
const fetched = new Map<string, { status: number; headers: Headers; text: string }>();

async function get(pathOrUrl: string, init?: RequestInit) {
  const url = pathOrUrl.startsWith("http") ? pathOrUrl : env.base + pathOrUrl;
  const res = await fetch(url, { redirect: "manual", ...init });
  const text = await res.text();
  return { status: res.status, headers: res.headers, text };
}

function decodeHtml(s: string): string {
  return s
    .replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCharCode(parseInt(n, 16)));
}

function parseHead(html: string) {
  const title = decodeHtml((html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || "").trim());
  const meta = (name: string, attr: "name" | "property" = "name") => {
    const re = new RegExp(`<meta[^>]*${attr}=["']${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}["'][^>]*content=["']([^"']*)["'][^>]*>`, "i");
    const alt = new RegExp(`<meta[^>]*content=["']([^"']*)["'][^>]*${attr}=["']${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}["'][^>]*>`, "i");
    const m = html.match(re) || html.match(alt);
    return m ? decodeHtml(m[1]) : "";
  };
  const canonical = (html.match(/<link[^>]*rel=["']canonical["'][^>]*href=["']([^"']+)["'][^>]*>/i)?.[1] || html.match(/<link[^>]*href=["']([^"']+)["'][^>]*rel=["']canonical["'][^>]*>/i)?.[1] || "");
  const h1s = [...html.matchAll(/<h1[^>]*>([\s\S]*?)<\/h1>/gi)].map((m) => m[1].replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim());
  const jsonLdRaw = [...html.matchAll(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)].map((m) => m[1]);
  const jsonLd: any[] = [];
  for (const raw of jsonLdRaw) {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) jsonLd.push(...parsed);
    else if (parsed["@graph"]) jsonLd.push(...parsed["@graph"]);
    else jsonLd.push(parsed);
  }
  const links = [...html.matchAll(/<a[^>]*href=["']([^"']+)["'][^>]*>/gi)].map((m) => decodeHtml(m[1]));
  const imgs = [...html.matchAll(/<img\b[^>]*>/gi)].map((m) => m[0]);
  return { title, description: meta("description"), robots: meta("robots"), ogTitle: meta("og:title", "property"), ogImage: meta("og:image", "property"), ogType: meta("og:type", "property"), twitterCard: meta("twitter:card"), canonical, h1s, jsonLd, links, imgs, htmlTag: html.match(/<html[^>]*>/i)?.[0] || "" };
}

// Local recursive structured-data validator (subset for the schema types used on the site).
function validateJsonLd(nodes: any[], page: string) {
  const allowedTypes = new Set(["Organization", "WebSite", "SoftwareApplication", "Offer", "FAQPage", "Question", "Answer", "BreadcrumbList", "ListItem", "LocalBusiness", "Article", "PostalAddress", "ImageObject", "Country", "Person"]);
  const seenTypes = new Set<string>();
  const errs: string[] = [];
  const walk = (node: any) => {
    if (!node || typeof node !== "object") return;
    if (Array.isArray(node)) return node.forEach(walk);
    if (node["@context"]) assert.equal(node["@context"], "https://schema.org", `${page}: @context`);
    const type = node["@type"];
    if (type) {
      assert.ok(allowedTypes.has(type), `${page}: unexpected @type ${type}`);
      seenTypes.add(type);
      if (type === "Organization" || type === "LocalBusiness") {
        assert.ok(node.name, `${page}: ${type} requires name`);
        assert.ok(node.url, `${page}: ${type} requires url`);
      }
      if (type === "WebSite") { assert.ok(node.url && node.name, `${page}: WebSite requires url/name`); }
      if (type === "SoftwareApplication") {
        assert.ok(node.name && node.applicationCategory, `${page}: SoftwareApplication needs name/applicationCategory`);
        assert.ok(Array.isArray(node.offers) && node.offers.length > 0, `${page}: SoftwareApplication needs offers`);
      }
      if (type === "Offer") {
        assert.ok(Number.isFinite(Number(node.price)) && Number(node.price) >= 0, `${page}: Offer price invalid`);
        assert.equal(node.priceCurrency, "IRR", `${page}: Offer currency must be IRR`);
        assert.ok(node.url, `${page}: Offer needs url`);
      }
      if (type === "Question") { assert.ok(node.name, `${page}: Question name`); assert.ok(node.acceptedAnswer?.text, `${page}: Question answer`); }
      if (type === "Answer") { assert.ok(node.text, `${page}: Answer text`); }
      if (type === "BreadcrumbList") {
        assert.ok(Array.isArray(node.itemListElement) && node.itemListElement.length >= 2, `${page}: BreadcrumbList needs >= 2 items`);
        for (const it of node.itemListElement) { assert.ok(it.name && it.item && Number.isFinite(it.position), `${page}: ListItem fields`); }
      }
      if (type === "Article") { assert.ok(node.headline && node.datePublished && node.author && node.publisher, `${page}: Article fields`); }
    }
    for (const [k, v] of Object.entries(node)) {
      if (k === "@context") continue;
      if (v && typeof v === "object") walk(v);
    }
  };
  walk(nodes);
  return { types: seenTypes, errs };
}

async function fetchPage(path: string) {
  if (!fetched.has(path)) fetched.set(path, await get(path));
  return fetched.get(path)!;
}

before(async () => {
  mockAi = await startMockAi();
  env = await startTestEnv({
    mockAi,
    extraEnv: { LOG_LEVEL: "error" },
    setupDb: async (prisma, ctx) => {
      await seedAdmin(prisma, "admin@test.local", "AdminPass123!");
      ids = await seedUiFixtures(prisma, ctx, { adminEmail: "admin@test.local", adminPassword: "AdminPass123!" });
      // A deleted tenant must be 404 and absent from the sitemap.
      const plan = await prisma.plan.findUniqueOrThrow({ where: { code: "starter" } });
      await prisma.tenant.create({
        data: {
          slug: "demo-deleted", name: "کسب‌وکار حذف‌شده", businessType: "store", planId: plan.id, status: "deleted", deletedAt: new Date(),
          agent: { create: { name: "منشی" } },
          subscription: { create: { planId: plan.id, status: "active", renewsAt: new Date(Date.now() + 10 * 86400000), planSnapshotJson: JSON.stringify(planToSnapshot(plan)) } },
        },
      });
    },
  });
});

after(async () => {
  await env?.close();
  await mockAi?.close();
});

test("robots.txt, sitemap.xml, llms.txt and security.txt are valid", async () => {
  const robots = await get("/robots.txt");
  assert.equal(robots.status, 200);
  assert.ok(robots.text.includes("Sitemap: " + env.base + "/sitemap.xml") || robots.text.includes("Sitemap: https://botler.help/sitemap.xml"));
  assert.ok(/Disallow:\s*\/api\//.test(robots.text));
  assert.ok(/Disallow:\s*\/checkout\//.test(robots.text));
  assert.ok(/Disallow:\s*\/\?view=dashboard/.test(robots.text));
  const sitemap = await get("/sitemap.xml");
  assert.equal(sitemap.status, 200);
  assert.ok(sitemap.headers.get("content-type")?.includes("xml"));
  const locs = [...sitemap.text.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => decodeHtml(m[1]));
  assert.ok(locs.length >= 18, "sitemap should list marketing, guides and indexable tenants");
  assert.ok(locs.some((u) => /\/pricing$/.test(u)));
  assert.ok(locs.some((u) => /\/guides\/add-ai-chatbot-to-website$/.test(u)));
  assert.ok(locs.some((u) => /\/demo-cafe$/.test(u)), "indexable active tenant must be in sitemap");
  assert.ok(locs.some((u) => /\/demo-clinic$/.test(u)));
  assert.ok(!locs.some((u) => /\/demo-empty$/.test(u)), "tenant with indexable=false must be excluded");
  assert.ok(!locs.some((u) => /\/demo-suspended$/.test(u)), "suspended tenant must be excluded");
  assert.ok(!locs.some((u) => /\/demo-deleted$/.test(u)), "deleted tenant must be excluded");
  assert.ok(!locs.some((u) => /\/login|\/signup|\/checkout|\/admin|\/api\//.test(u)), "private/auth routes must not be in sitemap");
  assert.ok(!locs.some((u) => u.includes("view=")), "no query/duplicate routes in sitemap");
  const lastmods = [...sitemap.text.matchAll(/<lastmod>([^<]+)<\/lastmod>/g)].map((m) => m[1]);
  assert.ok(lastmods.length >= locs.length / 2);
  for (const lm of lastmods.slice(0, 5)) assert.ok(!Number.isNaN(Date.parse(lm)), `invalid lastmod ${lm}`);
  const llms = await get("/llms.txt");
  assert.equal(llms.status, 200);
  assert.ok(llms.text.includes("باتلر") && llms.text.includes("https://botler.help"));
  const sec = await get("/.well-known/security.txt");
  assert.equal(sec.status, 200);
  assert.ok(sec.text.includes("Contact: mailto:support@botler.help"));
});

test("every sitemap URL is 200, indexable, has unique title/description, one H1, canonical, OG/Twitter and valid JSON-LD", async () => {
  const sitemap = await get("/sitemap.xml");
  const locs = [...sitemap.text.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => decodeHtml(m[1]));
  const titles = new Map<string, string>();
  const descs = new Map<string, string>();
  const publicPaths: string[] = [];
  for (const loc of locs) {
    const url = new URL(loc);
    const path = url.pathname;
    assert.equal(url.origin, env.base, `sitemap URL origin should match canonical site URL (${loc})`);
    publicPaths.push(path);
    const res = await fetchPage(path);
    assert.equal(res.status, 200, `sitemap URL ${loc} must return 200`);
    assert.ok(!/noindex/i.test(res.headers.get("x-robots-tag") || ""), `${loc} must not have noindex header`);
    const caseInsensitive = path.includes("/demo-empty");
    const head = parseHead(res.text);
    assert.ok(head.htmlTag.includes('lang="fa"') && head.htmlTag.includes('dir="rtl"'), `${loc}: html lang/dir`);
    assert.ok(head.title.length > 5, `${loc}: title missing`);
    if (path !== "/") assert.ok(head.title.includes("باتلر (Botler)"), `${loc}: title template must include باتلر (Botler) — got "${head.title}"`);
    assert.ok(!titles.has(head.title), `${loc}: duplicate title with ${titles.get(head.title)} — "${head.title}"`);
    titles.set(head.title, path);
    assert.ok(head.description.length >= 140 && head.description.length <= 160, `${loc}: description length ${head.description.length} must be 140-160 — "${head.description}"`);
    assert.ok(!descs.has(head.description), `${loc}: duplicate description with ${descs.get(head.description)}`);
    descs.set(head.description, path);
    assert.ok(!/noindex/i.test(head.robots), `${loc}: meta robots must allow indexing`);
    assert.ok(head.canonical.startsWith(env.base), `${loc}: canonical must be absolute (${head.canonical})`);
    assert.equal(new URL(head.canonical).pathname, path, `${loc}: canonical path mismatch (${head.canonical})`);
    assert.ok(head.ogTitle && head.ogImage, `${loc}: OpenGraph title/image missing`);
    assert.ok(head.twitterCard === "summary_large_image", `${loc}: twitter card missing`);
    assert.ok(head.h1s.length === 1, `${loc}: expected exactly one H1, got ${head.h1s.length}`);
    assert.ok(head.jsonLd.length > 0, `${loc}: JSON-LD missing`);
    const v = validateJsonLd(head.jsonLd, path);
    // images alt text
    for (const img of head.imgs) assert.ok(/\balt=/.test(img), `${loc}: <img> without alt: ${img.slice(0, 120)}`);
    // og image exists and returns an image
    const ogUrl = head.ogImage.startsWith("http") ? head.ogImage : env.base + head.ogImage;
    const og = await fetch(ogUrl);
    assert.equal(og.status, 200, `${loc}: OG image ${ogUrl} must return 200`);
    assert.ok((og.headers.get("content-type") || "").startsWith("image/"), `${loc}: OG image content-type ${og.headers.get("content-type")}`);
    const ogBuf = Buffer.from(await og.arrayBuffer());
    assert.ok(ogBuf.length > 5000, `${loc}: OG image too small`);
    // static default OG exists too
  }
  // Dedicated structured-data expectations
  const home = parseHead((await fetchPage("/")).text);
  const homeTypes = validateJsonLd(home.jsonLd, "/").types;
  assert.ok(homeTypes.has("Organization") && homeTypes.has("WebSite"), "home must have Organization + WebSite");
  assert.ok(!home.jsonLd.some((n: any) => JSON.stringify(n).includes("SearchAction")), "no fake SearchAction without real site search");
  const pricing = parseHead((await fetchPage("/pricing")).text);
  const pv = validateJsonLd(pricing.jsonLd, "/pricing").types;
  assert.ok(pv.has("SoftwareApplication") && pv.has("Offer") && pv.has("FAQPage") && pv.has("BreadcrumbList"));
  const sa: any = pricing.jsonLd.find((n: any) => n["@type"] === "SoftwareApplication");
  const rows = await env.prisma.plan.findMany({ where: { archivedAt: null, isActive: true, isPublic: true }, orderBy: [{ sortOrder: "asc" }, { priceMonthly: "asc" }] });
  assert.equal(sa.offers.length, rows.length, "Offer count must match DB public plans");
  for (const plan of rows) {
    const offer = sa.offers.find((o: any) => o.name === plan.name);
    assert.ok(offer, `Offer for DB plan ${plan.name} missing`);
    assert.equal(Number(offer.price), plan.priceMonthly * 10, "Offer price must be DB price in Rial (Toman x10)");
    assert.equal(offer.priceCurrency, "IRR");
  }
  const faq = parseHead((await fetchPage("/faq")).text);
  assert.ok(validateJsonLd(faq.jsonLd, "/faq").types.has("FAQPage"));
  const guide = parseHead((await fetchPage("/guides/add-ai-chatbot-to-website")).text);
  assert.ok(validateJsonLd(guide.jsonLd, "/guide").types.has("Article"));
  const tenant = parseHead((await fetchPage("/demo-cafe")).text);
  const tv = validateJsonLd(tenant.jsonLd, "/demo-cafe").types;
  assert.ok(tv.has("LocalBusiness") && tv.has("BreadcrumbList") && tv.has("FAQPage"), "tenant page with FAQ opt-in has LocalBusiness/Breadcrumb/FAQ");
  const tenantNoFaq = parseHead((await fetchPage("/demo-empty")).text);
  assert.ok(!validateJsonLd(tenantNoFaq.jsonLd, "/demo-empty").types.has("FAQPage"), "FAQ JSON-LD must only appear when owner opted in");
  // internal links on all public pages resolve (no broken links)
  const linkSet = new Set<string>();
  for (const p of publicPaths) {
    const h = parseHead((await fetchPage(p)).text);
    for (const href of h.links) {
      if (!href.startsWith("/") || href.startsWith("//")) continue;
      const clean = href.split("#")[0].split("?")[0];
      if (!clean || clean.startsWith("/api/") || clean.startsWith("/_next/")) continue;
      linkSet.add(clean);
    }
  }
  for (const link of linkSet) {
    const r = await fetchPage(link);
    assert.ok(r.status >= 200 && r.status < 400, `broken internal link ${link} -> ${r.status}`);
  }
});

test("private routes and auth/checkout pages are noindex (header + meta), suspended/deleted tenants 404, no soft 404", async () => {
  const privates = ["/login", "/signup", `/checkout/${ids.checkoutPendingId}`, "/?view=dashboard", "/?view=admin", "/?view=operator", `/?embed=1&tenantId=${ids.botlerTenantId}`, "/?view=widget-demo", "/api/plans"];
  for (const p of privates) {
    const r = await get(p);
    assert.ok(/noindex/i.test(r.headers.get("x-robots-tag") || ""), `${p}: X-Robots-Tag noindex missing (got ${r.headers.get("x-robots-tag")})`);
    if (!p.startsWith("/api/")) {
      const head = parseHead(r.text);
      if (head.robots) assert.ok(/noindex/i.test(head.robots), `${p}: meta robots noindex missing`);
    }
  }
  assert.equal((await get("/demo-empty")).status, 200);
  assert.ok(/noindex/i.test(parseHead((await get("/demo-empty")).text).robots), "tenant with indexable=false must have noindex meta");
  for (const p of ["/demo-suspended", "/demo-deleted", "/this-page-does-not-exist"]) {
    const r = await get(p);
    assert.ok([404, 410].includes(r.status), `${p} must return 404/410, got ${r.status}`);
  }
  const checker = await get("/api/health");
  assert.equal(checker.status, 200);
  // canonicalization: trailing slash + uppercase path
  const slash = await get("/pricing/");
  assert.ok([301, 308].includes(slash.status), `trailing slash should redirect (got ${slash.status})`);
  assert.equal(slash.headers.get("location"), "/pricing");
  const upper = await get("/Pricing");
  assert.equal(upper.status, 308);
  assert.equal(upper.headers.get("location"), "/pricing");
  // traffic/analytics script is off by default
  const homeHtml = (await get("/")).text;
  assert.ok(!/plausible|googletagmanager|google-analytics/i.test(homeHtml), "analytics must be off by default");
});

test("brand assets, icons, manifest, static SEO files and dynamic OG endpoint work", async () => {
  for (const asset of ["/favicon.ico", "/favicon-16x16.png", "/favicon-32x32.png", "/apple-touch-icon.png", "/android-chrome-192x192.png", "/android-chrome-512x512.png", "/maskable-icon-512x512.png", "/site.webmanifest", "/brand/botler-mark.svg", "/brand/botler-logo-horizontal-light.svg", "/brand/botler-logo-horizontal-dark.svg", "/brand/botler-logo-stacked-light.svg", "/brand/botler-logo-stacked-dark.svg", "/brand/safari-pinned-tab.svg", "/og/og-default.png", "/illustrations/hero-chat.svg"]) {
    const r = await get(asset);
    assert.equal(r.status, 200, `asset ${asset} must exist`);
  }
  const manifest = JSON.parse((await get("/site.webmanifest")).text);
  assert.equal(manifest.short_name, "باتلر");
  assert.equal(manifest.dir, "rtl");
  assert.ok(manifest.icons.some((i: any) => i.sizes === "512x512"));
  assert.ok(manifest.icons.some((i: any) => i.purpose === "maskable"));
  const html = (await get("/")).text;
  assert.ok(html.includes("manifest") && html.includes("favicon") && html.includes("apple-touch-icon"));
  assert.ok(html.includes('name="theme-color"'));
  assert.ok(html.includes("og-default") || html.includes("/api/og"));
  const og = await get("/api/og?title=" + encodeURIComponent("تست عنوان فارسی") + "&subtitle=" + encodeURIComponent("زیرعنوان آزمایشی"));
  assert.equal(og.status, 200);
  assert.ok((og.headers.get("content-type") || "").startsWith("image/png"));
  const bytes = Buffer.from(await (await fetch(env.base + "/api/og?title=Test&subtitle=Sub")).arrayBuffer());
  assert.ok(bytes.length > 5000);
});
