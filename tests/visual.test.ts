// Automated visual/accessibility smoke test: renders key public, auth,
// checkout, owner-dashboard and admin screens at mobile + desktop, light +
// dark, asserts no runtime/console errors, no horizontal overflow at 375px,
// no broken images and zero serious/critical axe-core violations.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { startMockAi, startTestEnv, seedAdmin, TestClient, type MockAi, type TestEnv } from "./helpers/test-env";
import { seedUiFixtures, type UiFixtureIds } from "./helpers/ui-fixtures";
import { launchChrome, type ChromeSession, type CDP } from "./helpers/chrome";

const AXE_SOURCE = fs.readFileSync(path.resolve(process.cwd(), "node_modules/axe-core/axe.min.js"), "utf8");
const UPDATE_BASELINE = process.env.UPDATE_VISUAL_BASELINE === "1";
const BASELINE_DIR = path.resolve(process.cwd(), "docs/ui-review/baseline");

let mockAi: MockAi;
let env: TestEnv;
let ids: UiFixtureIds;
let chrome: ChromeSession;
let owner: TestClient;
let admin: TestClient;
let emptyOwner: TestClient;

interface PageSpec {
  name: string;
  path: string;
  auth: "owner" | "admin" | "empty" | "none";
  tab?: { dashboardTab?: string; adminTab?: string };
  waitText?: string;
  prep?: (cdp: CDP) => Promise<void>;
  mobile?: boolean;
  desktop?: boolean;
  dark?: boolean;
  light?: boolean;
  axe?: boolean;
  saveBaseline?: boolean;
  allowedOverflow?: boolean;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function setCookies(cdp: CDP, client: TestClient | null) {
  await cdp.clearCookies();
  if (!client) return;
  await cdp.setCookie("token", client.token, env.base);
  await cdp.setCookie("csrf", client.csrf, env.base);
}

async function openPage(spec: PageSpec, vp: { width: number; height: number; mobile: boolean }, theme: "light" | "dark") {
  const { cdp } = chrome;
  const client = spec.auth === "owner" ? owner : spec.auth === "admin" ? admin : spec.auth === "empty" ? emptyOwner : null;
  await setCookies(cdp, client);
  await cdp.setViewport(vp.width, vp.height, vp.mobile);
  const store = JSON.stringify({ state: { activeTenantId: null, activeTenantSlug: null, dashboardTab: spec.tab?.dashboardTab || "overview", adminTab: spec.tab?.adminTab || "overview" }, version: 0 });
  const script = `try{localStorage.setItem('theme', ${JSON.stringify(theme)});localStorage.setItem('ai-receptionist', ${JSON.stringify(store)});}catch(e){}`;
  const added = await cdp.send("Page.addScriptToEvaluateOnNewDocument", { source: script });
  await cdp.navigate(env.base + spec.path);
  await cdp.send("Page.removeScriptToEvaluateOnNewDocument", { identifier: added.identifier });
  if (theme === "dark") await cdp.evaluate("document.documentElement.classList.add('dark')");
  if (spec.waitText) await cdp.waitFor(async () => (await cdp.evaluate("document.body.innerText || ''")).includes(spec.waitText!), 12000).catch(() => {});
  if (spec.prep) await spec.prep(cdp);
  await sleep(550);
  // load lazy images
  await cdp.evaluate("window.scrollTo(0, document.body.scrollHeight)");
  await sleep(350);
  await cdp.evaluate("window.scrollTo(0, 0)");
  await sleep(150);
}

async function runAxe(cdp: CDP) {
  await cdp.evaluate(AXE_SOURCE);
  return await cdp.evaluate(`axe.run(document, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"] }, rules: { "color-contrast": { enabled: true } } }).then(r => r.violations.map(v => ({ id: v.id, impact: v.impact, help: v.help, nodes: v.nodes.slice(0, 4).map(n => ({ target: n.target, html: (n.html || "").slice(0, 180), summary: (n.failureSummary || "").slice(0, 220) })) })))`);
}

before(async () => {
  mockAi = await startMockAi();
  env = await startTestEnv({
    mockAi,
    extraEnv: { LOG_LEVEL: "error" },
    setupDb: async (prisma, ctx) => {
      await seedAdmin(prisma, "admin@test.local", "AdminPass123!");
      ids = await seedUiFixtures(prisma, ctx, { adminEmail: "admin@test.local", adminPassword: "AdminPass123!" });
    },
  });
  owner = new TestClient(env.base);
  admin = new TestClient(env.base);
  emptyOwner = new TestClient(env.base);
  assert.equal((await owner.login(ids.cafeOwnerEmail, ids.ownerPassword)).status, 200);
  assert.equal((await emptyOwner.login(ids.emptyOwnerEmail, ids.ownerPassword)).status, 200);
  await admin.loginAdmin(ids.adminEmail, ids.adminPassword);
  chrome = await launchChrome();
});

after(async () => {
  await chrome?.close();
  await env?.close();
  await mockAi?.close();
});

function buildPages(ids: UiFixtureIds): PageSpec[] {
  return [
  { name: "home", path: "/", auth: "none", waitText: "منشی هوشمند", saveBaseline: true },
  { name: "pricing", path: "/pricing", auth: "none", waitText: "پلن مناسب کسب‌وکار", saveBaseline: true },
  { name: "features", path: "/features", auth: "none", waitText: "امکانات منشی هوشمند باتلر" },
  { name: "how-it-works", path: "/how-it-works", auth: "none", waitText: "چهار قدم" },
  { name: "channels", path: "/channels", auth: "none", waitText: "کانال‌های مشتریان" },
  { name: "use-cases", path: "/use-cases", auth: "none", waitText: "هر نوع کسب‌وکار" },
  { name: "faq", path: "/faq", auth: "none", waitText: "سوالات متداول" },
  { name: "guides", path: "/guides", auth: "none", waitText: "راهنمای عملی" },
  { name: "guide-article", path: "/guides/add-ai-chatbot-to-website", auth: "none", waitText: "چت‌بات هوش مصنوعی" },
  { name: "about", path: "/about", auth: "none", waitText: "درباره باتلر" },
  { name: "contact", path: "/contact", auth: "none", waitText: "تماس با ما" },
  { name: "privacy", path: "/privacy", auth: "none", waitText: "حریم خصوصی" },
  { name: "terms", path: "/terms", auth: "none", waitText: "شرایط استفاده" },
  { name: "marketplace", path: "/marketplace", auth: "none", waitText: "کسب‌وکارهایی" },
  { name: "tenant-page", path: "/demo-cafe", auth: "none", waitText: "کافه رستوران بامداد", saveBaseline: true },
  { name: "tenant-longname", path: "/demo-empty", auth: "none", waitText: "فروشگاه اینترنتی نمونه" },
  { name: "not-found", path: "/page-does-not-exist-xyz", auth: "none", waitText: "این صفحه پیدا نشد", saveBaseline: true },
  { name: "login", path: "/login", auth: "none", waitText: "ورود به حساب", saveBaseline: true },
  { name: "signup", path: "/signup", auth: "none", waitText: "نوع کسب‌وکار", saveBaseline: true },
  { name: "checkout-pending", path: `/checkout/${ids.checkoutPendingId}`, auth: "owner", waitText: "مبلغ دقیق قابل پرداخت", saveBaseline: true },
  { name: "checkout-submitted", path: `/checkout/${ids.checkoutSubmittedId}`, auth: "owner", waitText: "در انتظار بررسی مدیر" },
  { name: "checkout-rejected", path: `/checkout/${ids.checkoutRejectedId}`, auth: "owner", waitText: "رسید شما رد شد" },
  { name: "checkout-paid", path: `/checkout/${ids.checkoutPaidId}`, auth: "owner", waitText: "پرداخت تأیید شد" },
  { name: "owner-overview", path: "/?view=dashboard", auth: "owner", tab: { dashboardTab: "overview" }, waitText: "نمای کلی", saveBaseline: true },
  { name: "owner-knowledge", path: "/?view=dashboard", auth: "owner", tab: { dashboardTab: "knowledge" }, waitText: "پایگاه دانش" },
  { name: "owner-conversations", path: "/?view=dashboard", auth: "owner", tab: { dashboardTab: "conversations" }, waitText: "گفتگو" },
  { name: "owner-leads", path: "/?view=dashboard", auth: "owner", tab: { dashboardTab: "leads" }, waitText: "لید" },
  { name: "owner-billing", path: "/?view=dashboard", auth: "owner", tab: { dashboardTab: "billing" }, waitText: "اشتراک و صورتحساب" },
  { name: "owner-profile", path: "/?view=dashboard", auth: "owner", tab: { dashboardTab: "profile" }, waitText: "پروفایل کسب‌وکار" },
  { name: "owner-channels", path: "/?view=dashboard", auth: "owner", tab: { dashboardTab: "channels" }, waitText: "اتصال کانال‌ها" },
  { name: "owner-widget", path: "/?view=dashboard", auth: "owner", tab: { dashboardTab: "widget" }, waitText: "نصب ویجت" },
  { name: "owner-analytics", path: "/?view=dashboard", auth: "owner", tab: { dashboardTab: "analytics" }, waitText: "تحلیل‌ها" },
  { name: "owner-security", path: "/?view=dashboard", auth: "owner", tab: { dashboardTab: "security" }, waitText: "امنیت حساب" },
  { name: "owner-empty-overview", path: "/?view=dashboard", auth: "empty", tab: { dashboardTab: "overview" }, waitText: "نمای کلی" },
  { name: "owner-empty-knowledge", path: "/?view=dashboard", auth: "empty", tab: { dashboardTab: "knowledge" }, waitText: "پایگاه دانش", saveBaseline: true },
  { name: "owner-empty-leads", path: "/?view=dashboard", auth: "empty", tab: { dashboardTab: "leads" }, waitText: "لیدها" },
  { name: "admin-overview", path: "/?view=admin", auth: "admin", tab: { adminTab: "overview" }, waitText: "نمای کلی", saveBaseline: true },
  { name: "admin-payments", path: "/?view=admin", auth: "admin", tab: { adminTab: "payments" }, waitText: "صف بررسی پرداخت", saveBaseline: true },
  { name: "admin-plans", path: "/?view=admin", auth: "admin", tab: { adminTab: "plans" }, waitText: "مدیریت پلن‌ها", saveBaseline: true },
  { name: "admin-payment-settings", path: "/?view=admin", auth: "admin", tab: { adminTab: "payment-settings" }, waitText: "اطلاعات کارت و پرداخت" },
  { name: "admin-settings", path: "/?view=admin", auth: "admin", tab: { adminTab: "settings" }, waitText: "تنظیمات پلتفرم" },
  { name: "admin-health", path: "/?view=admin", auth: "admin", tab: { adminTab: "health" }, waitText: "سلامت سیستم" },
  { name: "admin-tenants", path: "/?view=admin", auth: "admin", tab: { adminTab: "tenants" }, waitText: "مدیریت کسب‌وکارها" },
  { name: "admin-users", path: "/?view=admin", auth: "admin", tab: { adminTab: "users" }, waitText: "مدیریت کاربران" },
  { name: "admin-payment-detail", path: "/?view=admin", auth: "admin", tab: { adminTab: "payments" }, waitText: "صف بررسی پرداخت", prep: async (cdp) => {
      await cdp.waitFor(async () => (await cdp.evaluate("document.body.innerText")).includes("BL-20261219-REV001"), 8000);
      await cdp.evaluate(`(() => { const rows = [...document.querySelectorAll('tr')]; const row = rows.find(r => r.textContent.includes('BL-20261219-REV001')); const b = row && [...row.querySelectorAll('button')].find(x => x.textContent.includes('بررسی')); if (b) b.click(); })()`);
      await cdp.waitFor(async () => (await cdp.evaluate("document.body.innerText")).includes("اطلاعات اعلامی پرداخت‌کننده"), 8000);
      await sleep(300);
    }, saveBaseline: true },
  ];
}

test("visual + accessibility smoke across key pages and states", { timeout: 300000 }, async () => {
  const configs: { vp: { width: number; height: number; mobile: boolean }; theme: "light" | "dark" }[] = [
    { vp: { width: 375, height: 667, mobile: true }, theme: "light" },
    { vp: { width: 1440, height: 900, mobile: false }, theme: "light" },
    { vp: { width: 375, height: 667, mobile: true }, theme: "dark" },
    { vp: { width: 1440, height: 900, mobile: false }, theme: "dark" },
  ];
  const failures: string[] = [];
  if (UPDATE_BASELINE) fs.mkdirSync(BASELINE_DIR, { recursive: true });
  const only = (process.env.VISUAL_ONLY || "").split(",").map((s) => s.trim()).filter(Boolean);
  const PAGES = buildPages(ids).filter((p) => !only.length || only.some((o) => p.name.includes(o)));
  const activeConfigs = process.env.VISUAL_LIGHT_ONLY === "1" ? configs.filter((c) => c.theme === "light") : configs;
  for (const spec of PAGES) {
    for (const cfg of activeConfigs) {
      const label = `${spec.name} ${cfg.vp.width}x${cfg.vp.height} ${cfg.theme}`;
      try {
        await openPage(spec, cfg.vp, cfg.theme);
        const { cdp } = chrome;
        const metrics = await cdp.evaluate(`({
          sw: document.documentElement.scrollWidth,
          cw: document.documentElement.clientWidth,
          broken: [...document.images].filter(i => i.complete && i.naturalWidth === 0 && i.getBoundingClientRect().width > 0).map(i => i.currentSrc || i.src),
          h1: document.querySelectorAll('h1').length,
          emptyButtons: [...document.querySelectorAll('button')].filter(b => !(b.textContent||'').trim() && !b.getAttribute('aria-label') && !b.getAttribute('title')).length
        })`);
        if (cfg.vp.width === 375 && metrics.sw - metrics.cw > 1 && !spec.allowedOverflow) {
          failures.push(`[overflow] ${label}: +${metrics.sw - metrics.cw}px`);
        }
        if (metrics.broken.length) failures.push(`[broken-image] ${label}: ${metrics.broken.join(", ")}`);
        if (cdp.exceptions.length) failures.push(`[exception] ${label}: ${cdp.exceptions.slice(0, 2).join(" | ")}`);
        if (cdp.consoleErrors.length) failures.push(`[console] ${label}: ${cdp.consoleErrors.slice(0, 2).join(" | ")}`);
        if (cfg.theme === "light" && spec.axe !== false) {
          const violations: any[] = await runAxe(cdp);
          const serious = violations.filter((v) => v.impact === "serious" || v.impact === "critical");
          if (serious.length) {
            failures.push(`[axe] ${label}: ` + serious.map((v) => `${v.id}(${v.nodes.length}) ${v.nodes[0]?.target?.join(" ")} :: ${v.nodes[0]?.summary?.split("\n")[0]}`).join(" || "));
          }
        }
        if (UPDATE_BASELINE && spec.saveBaseline) {
          const raw = await cdp.send("Page.captureScreenshot", { format: "png", captureBeyondViewport: false });
          const buf = Buffer.from(raw.data, "base64");
          const dir = path.join(BASELINE_DIR, cfg.theme, `${cfg.vp.width}x${cfg.vp.height}`);
          fs.mkdirSync(dir, { recursive: true });
          await sharp(buf).webp({ quality: 62 }).toFile(path.join(dir, `${spec.name}.webp`));
        }
      } catch (e: any) {
        failures.push(`[error] ${label}: ${e?.message || e}`);
      }
    }
  }
  if (failures.length) {
    console.error(failures.join("\n"));
    assert.fail(`${failures.length} visual/a11y issue(s):\n${failures.slice(0, 25).join("\n")}`);
  }
});
