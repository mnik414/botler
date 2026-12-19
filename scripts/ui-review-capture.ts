// Screenshot-driven UI review harness. Captures the complete rendered page
// inventory (marketing, auth, owner dashboard, admin, checkout, tenant pages,
// widget, error states) at mobile/tablet/desktop in light/dark mode.
// Usage: npx tsx scripts/ui-review-capture.ts [outDir]
// Env filters: UI_VIEWPORTS="375x667,1440x900" UI_THEMES="light,dark" UI_ONLY="home,pricing"
import fs from "node:fs";
import path from "node:path";
import { startMockAi, startTestEnv, seedAdmin, TestClient, type MockAi, type TestEnv } from "../tests/helpers/test-env";
import { seedUiFixtures, type UiFixtureIds } from "../tests/helpers/ui-fixtures";
import { launchChrome, type ChromeSession, type CDP } from "../tests/helpers/chrome";

const OUT_DIR = path.resolve(process.argv[2] || process.env.UI_OUT_DIR || "/tmp/opencode/ui-review/capture");
const VIEWPORTS = (process.env.UI_VIEWPORTS || "375x667,768x1024,1440x900").split(",").map((v) => {
  const [w, h] = v.split("x").map(Number);
  return { width: w, height: h, mobile: w <= 500 };
});
const THEMES = (process.env.UI_THEMES || "light,dark").split(",");
const ONLY = (process.env.UI_ONLY || "").split(",").map((s) => s.trim()).filter(Boolean);

interface Ctx {
  env: TestEnv;
  ids: UiFixtureIds;
  cdp: CDP;
  clients: Record<"owner" | "empty" | "admin" | "operator" | "clinic", TestClient>;
}

interface Target {
  name: string;
  path: string;
  auth?: keyof Ctx["clients"] | "none";
  tab?: { dashboardTab?: string; adminTab?: string };
  waitText?: string;
  waitMs?: number;
  prep?: (cdp: CDP, ctx: Ctx) => Promise<void>;
  post?: (cdp: CDP) => Promise<void>;
  viewports?: string[];
  themes?: string[];
}

async function clickText(cdp: CDP, text: string, selector = "button, a, [role=button], summary") {
  const ok = await cdp.evaluate(`(() => {
    const els = [...document.querySelectorAll(${JSON.stringify(selector)})];
    const el = els.find(e => (e.textContent || "").trim().includes(${JSON.stringify(text)}) && !e.disabled);
    if (!el) return false;
    el.click();
    return true;
  })()`);
  if (!ok) throw new Error("clickText not found: " + text);
}

function buildTargets(ids: UiFixtureIds): Target[] {
  const base: Target[] = [
    { name: "home", path: "/", auth: "none", waitText: "منشی هوشمند" },
    { name: "features", path: "/features", auth: "none" },
    { name: "how-it-works", path: "/how-it-works", auth: "none" },
    { name: "pricing", path: "/pricing", auth: "none", waitText: "پلن مناسب کسب‌وکار" },
    { name: "channels", path: "/channels", auth: "none" },
    { name: "use-cases", path: "/use-cases", auth: "none" },
    { name: "faq", path: "/faq", auth: "none" },
    { name: "about", path: "/about", auth: "none" },
    { name: "contact", path: "/contact", auth: "none" },
    { name: "privacy", path: "/privacy", auth: "none" },
    { name: "terms", path: "/terms", auth: "none" },
    { name: "guides", path: "/guides", auth: "none" },
    { name: "guide-article", path: "/guides/add-ai-chatbot-to-website", auth: "none" },
    { name: "marketplace", path: "/marketplace", auth: "none" },
    { name: "login", path: "/login", auth: "none", waitText: "ورود به حساب" },
    { name: "login-forgot", path: "/login", auth: "none", waitText: "ورود به حساب", prep: async (cdp) => { await clickText(cdp, "رمز عبور را فراموش کردید"); await new Promise((r) => setTimeout(r, 250)); } },
    { name: "login-2fa", path: "/login", auth: "none", waitText: "ورود به حساب", prep: async (cdp) => {
        await cdp.send("Network.setExtraHTTPHeaders", { headers: { "x-forwarded-for": `203.0.113.${20 + Math.floor(Math.random() * 200)}` } });
        await cdp.evaluate(`(() => {
          const set = (id, val) => { const el = document.getElementById(id); const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; setter.call(el, val); el.dispatchEvent(new Event('input', { bubbles: true })); };
          set('email', ${JSON.stringify(ids.adminEmail)}); set('password', ${JSON.stringify(ids.adminPassword)});
        })()`);
        await clickText(cdp, "ورود", "button[type=submit]");
        await cdp.waitFor(async () => (await cdp.evaluate("document.body.innerText")).includes("کد ۶ رقمی ورود دو مرحله‌ای"), 6000);
      } },
    { name: "signup-step1", path: "/signup", auth: "none", waitText: "نوع کسب‌وکار" },
    { name: "signup-plan", path: "/signup", auth: "none", waitText: "نوع کسب‌وکار", prep: async (cdp) => {
        // pick first business type card and advance to plan step
        await cdp.evaluate(`(() => { const btns = [...document.querySelectorAll('button')].filter(b => /کافه|رستوران|فروشگاه|کلینیک/.test(b.textContent || "")); if (btns[0]) btns[0].click(); })()`);
        await new Promise((r) => setTimeout(r, 200));
        await clickText(cdp, "ادامه", "button").catch(async () => { await cdp.evaluate(`(() => { const b = [...document.querySelectorAll('button')].find(b => (b.textContent||'').includes('بعدی') || (b.textContent||'').includes('مرحله بعد')); if (b) b.click(); })()`); });
        await new Promise((r) => setTimeout(r, 350));
        await cdp.evaluate(`(() => { const ins = [...document.querySelectorAll('input')]; for (const [i,v] of [[0,'کافه آزمون'],[1,'02188123456']]) { if (ins[i]) { const s = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set; s.call(ins[i], v); ins[i].dispatchEvent(new Event('input',{bubbles:true})); } } })()`);
        await new Promise((r) => setTimeout(r, 150));
        await cdp.evaluate(`(() => { const b = [...document.querySelectorAll('button')].find(b => (b.textContent||'').includes('ادامه') || (b.textContent||'').includes('بعدی') || (b.textContent||'').includes('مرحله بعد')); if (b) b.click(); })()`);
        await new Promise((r) => setTimeout(r, 400));
      } },
    { name: "tenant-cafe", path: "/demo-cafe", auth: "none", waitText: "کافه رستوران بامداد" },
    { name: "tenant-clinic", path: "/demo-clinic", auth: "none", waitText: "کلینیک تخصصی نور" },
    { name: "tenant-empty-longname", path: "/demo-empty", auth: "none", waitText: "فروشگاه اینترنتی نمونه" },
    { name: "not-found", path: "/this-page-does-not-exist-xyz", auth: "none", waitText: "این صفحه پیدا نشد" },
    { name: "suspended-tenant-404", path: "/demo-suspended", auth: "none", waitText: "این صفحه پیدا نشد" },
    { name: "checkout-pending", path: `/checkout/${ids.checkoutPendingId}`, auth: "owner", waitText: "مبلغ دقیق قابل پرداخت" },
    { name: "checkout-submitted", path: `/checkout/${ids.checkoutSubmittedId}`, auth: "owner", waitText: "در انتظار بررسی مدیر" },
    { name: "checkout-rejected", path: `/checkout/${ids.checkoutRejectedId}`, auth: "owner", waitText: "رسید شما رد شد" },
    { name: "checkout-paid", path: `/checkout/${ids.checkoutPaidId}`, auth: "owner", waitText: "پرداخت تأیید شد" },
    { name: "checkout-unauth", path: `/checkout/${ids.checkoutPendingId}`, auth: "none", waitText: "برای مشاهده این فاکتور وارد شوید" },
    { name: "checkout-wrong-tenant", path: `/checkout/${ids.checkoutPendingId}`, auth: "empty", waitText: "فاکتور یافت نشد" },
    { name: "widget-demo", path: "/?view=widget-demo", auth: "none", waitText: "ویجت" },
    { name: "widget-legacy-embed", path: `/?embed=1&tenantId=${ids.botlerTenantId}`, auth: "none", waitText: "منشی" },
  ];

  const ownerTabs = [
    ["overview", "نمای کلی"], ["knowledge", "پایگاه دانش"], ["conversations", "گفتگو"], ["leads", "لید"],
    ["bookings", "رزرو"], ["unanswered", "سوالات بی‌پاسخ"], ["notifications", "اعلان"], ["operators", "اپراتور"],
    ["profile", "پروفایل"], ["agent", "تنظیم منشی"], ["channels", "کانال"], ["analytics", "تحلیل"],
    ["billing", "اشتراک"], ["referral", "معرفی"], ["widget", "نصب ویجت"], ["security", "امنیت"],
  ];
  for (const [tab, wait] of ownerTabs) {
    base.push({ name: `owner-${tab}`, path: "/?view=dashboard", auth: "owner", tab: { dashboardTab: tab }, waitText: wait });
  }
  for (const [tab, wait] of [["overview", "نمای کلی"], ["knowledge", "پایگاه دانش"], ["leads", "لید"], ["billing", "اشتراک"], ["profile", "پروفایل"]] as const) {
    base.push({ name: `owner-empty-${tab}`, path: "/?view=dashboard", auth: "empty", tab: { dashboardTab: tab }, waitText: wait });
  }
  base.push({ name: "operator-dashboard", path: "/?view=operator", auth: "operator", waitText: "اپراتور" });

  const adminTabs = [
    ["overview", "نمای کلی"], ["tenants", "کسب‌وکار"], ["users", "کاربران"], ["conversations", "گفتگو"],
    ["leads", "لید"], ["payments", "پرداخت"], ["payment-settings", "اطلاعات کارت"], ["plans", "تعرفه"],
    ["revenue", "درآمد"], ["tokens", "توکن"], ["ai-providers", "هوش مصنوعی"], ["settings", "تنظیمات"],
    ["health", "سلامت"], ["audit", "Audit"], ["support", "پشتیبانی"], ["security", "امنیت"],
  ];
  for (const [tab, wait] of adminTabs) {
    base.push({ name: `admin-${tab}`, path: "/?view=admin", auth: "admin", tab: { adminTab: tab }, waitText: wait });
  }
  base.push({
    name: "admin-payment-detail", path: "/?view=admin", auth: "admin", tab: { adminTab: "payments" }, waitText: "صف بررسی پرداخت",
    prep: async (cdp) => {
      await cdp.waitFor(async () => (await cdp.evaluate("document.body.innerText")).includes("BL-20261219-REV001"), 8000);
      await cdp.evaluate(`(() => { const rows = [...document.querySelectorAll('tr')]; const row = rows.find(r => r.textContent.includes('BL-20261219-REV001')); const b = row && [...row.querySelectorAll('button')].find(x => x.textContent.includes('بررسی')); if (b) b.click(); })()`);
      await cdp.waitFor(async () => (await cdp.evaluate("document.body.innerText")).includes("اطلاعات اعلامی پرداخت‌کننده"), 8000);
      await new Promise((r) => setTimeout(r, 350));
    },
  });
  base.push({
    name: "admin-plan-editor", path: "/?view=admin", auth: "admin", tab: { adminTab: "plans" }, waitText: "مدیریت پلن‌ها",
    prep: async (cdp) => { await clickText(cdp, "پلن جدید"); await new Promise((r) => setTimeout(r, 300)); },
  });
  base.push({
    name: "admin-card-editor", path: "/?view=admin", auth: "admin", tab: { adminTab: "payment-settings" }, waitText: "اطلاعات کارت و پرداخت",
    prep: async (cdp) => { await clickText(cdp, "کارت جدید"); await new Promise((r) => setTimeout(r, 300)); },
  });
  return base;
}

async function setAuthCookies(cdp: CDP, env: TestEnv, client: TestClient | null) {
  await cdp.clearCookies();
  if (!client) return;
  await cdp.setCookie("token", client.token, env.base);
  await cdp.setCookie("csrf", client.csrf, env.base);
}

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const mockAi: MockAi = await startMockAi();
  let ids!: UiFixtureIds;
  const env = await startTestEnv({
    mockAi,
    extraEnv: { LOG_LEVEL: "error" },
    setupDb: async (prisma, ctx) => {
      await seedAdmin(prisma, "admin@test.local", "AdminPass123!");
      ids = await seedUiFixtures(prisma, ctx, { adminEmail: "admin@test.local", adminPassword: "AdminPass123!" });
      // add a couple of outbox emails for render review
      await prisma.outboxEmail.create({ data: { to: "owner-ui@test.local", subject: "فاکتور شما تأیید شد | باتلر (Botler)", body: "سلام مریم احمدی عزیز،\n\nپرداخت فاکتور BL-20261120-PAID1 با مبلغ ۹۷۰٬۱۰۰ تومان تأیید شد و پلن گراث برای کسب‌وکار «کافه رستوران بامداد» فعال گردید.\n\nدوره فعال: ۳۰ روز\nبرای مشاهده جزئیات وارد پنل کسب‌وکار خود شوید:\n" + "https://botler.help/?view=dashboard" } });
      await prisma.outboxEmail.create({ data: { to: "owner-ui@test.local", subject: "رسید فاکتور شما رد شد | باتلر (Botler)", body: "سلام،\n\nرسید فاکتور BL-20261210-REJ01 رد شد.\nدلیل: تصویر رسید ناخوانا است؛ لطفاً تصویر کامل و واضح بارگذاری کنید.\n\nبرای بارگذاری مجدد رسید وارد صفحه پرداخت شوید." } });
    },
  });
  let chrome: ChromeSession | null = null;
  try {
    const clients = {
      owner: new TestClient(env.base),
      empty: new TestClient(env.base),
      admin: new TestClient(env.base),
      operator: new TestClient(env.base),
      clinic: new TestClient(env.base),
    };
    if ((await clients.owner.login(ids.cafeOwnerEmail, ids.ownerPassword)).status !== 200) throw new Error("owner login failed");
    if ((await clients.empty.login(ids.emptyOwnerEmail, ids.ownerPassword)).status !== 200) throw new Error("empty login failed");
    if ((await clients.operator.login(ids.operatorEmail, ids.ownerPassword)).status !== 200) throw new Error("operator login failed");
    if ((await clients.clinic.login(ids.clinicOwnerEmail, ids.ownerPassword)).status !== 200) throw new Error("clinic login failed");
    await clients.admin.loginAdmin(ids.adminEmail, ids.adminPassword);

    chrome = await launchChrome();
    const { cdp } = chrome;
    const targets = buildTargets(ids);
    const manifest: any[] = [];
    for (const t of targets) {
      if (ONLY.length && !ONLY.some((o) => t.name.includes(o))) continue;
      for (const vp of VIEWPORTS) {
        if (t.viewports && !t.viewports.includes(`${vp.width}x${vp.height}`)) continue;
        for (const theme of THEMES) {
          if (t.themes && !t.themes.includes(theme)) continue;
          try {
            const client = t.auth && t.auth !== "none" ? clients[t.auth] : null;
            await setAuthCookies(cdp, env, client);
            await cdp.setViewport(vp.width, vp.height, vp.mobile);
            const store = JSON.stringify({ state: { activeTenantId: null, activeTenantSlug: null, dashboardTab: t.tab?.dashboardTab || "overview", adminTab: t.tab?.adminTab || "overview" }, version: 0 });
            const script = `try{localStorage.setItem('theme', ${JSON.stringify(theme)});localStorage.setItem('ai-receptionist', ${JSON.stringify(store)});}catch(e){}`;
            const added = await cdp.send("Page.addScriptToEvaluateOnNewDocument", { source: script });
            await cdp.navigate(env.base + t.path);
            await cdp.send("Page.removeScriptToEvaluateOnNewDocument", { identifier: added.identifier });
            // apply dark class immediately (theme provider does this on mount, ensure deterministic)
            if (theme === "dark") await cdp.evaluate("document.documentElement.classList.add('dark')");
            if (t.waitText) await cdp.waitFor(async () => (await cdp.evaluate("document.body.innerText || ''")).includes(t.waitText), 12000).catch(() => {});
            if (t.prep) await t.prep(cdp, { env, ids, cdp, clients });
            if (t.post) await t.post(cdp);
            await new Promise((r) => setTimeout(r, t.waitMs ?? 450));
            // wait for images in viewport
            await cdp.evaluate("Promise.all([...document.images].filter(i => { const r=i.getBoundingClientRect(); return r.top < innerHeight && r.bottom > 0; }).map(i => i.complete ? 0 : new Promise(r => { i.onload = i.onerror = r; setTimeout(r, 1500); })))").catch(() => {});
            const metrics = await cdp.evaluate("({sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth, sh: document.documentElement.scrollHeight, imgs: [...document.images].filter(i => i.complete && i.naturalWidth === 0 && i.getBoundingClientRect().width > 0).map(i => i.currentSrc || i.src), title: document.title})");
            const shot = await cdp.send("Page.captureScreenshot", { format: "jpeg", quality: 72, captureBeyondViewport: false });
            const rel = path.join(theme, `${vp.width}x${vp.height}`, `${t.name}.jpg`);
            const abs = path.join(OUT_DIR, rel);
            fs.mkdirSync(path.dirname(abs), { recursive: true });
            fs.writeFileSync(abs, Buffer.from(shot.data, "base64"));
            manifest.push({ name: t.name, path: t.path, theme, viewport: `${vp.width}x${vp.height}`, file: rel, overflowPx: Math.max(0, metrics.sw - metrics.cw), brokenImages: metrics.imgs, exceptions: [...cdp.exceptions], consoleErrors: [...cdp.consoleErrors] });
            if (metrics.sw - metrics.cw > 1) console.log(`OVERFLOW ${t.name} ${theme} ${vp.width}x${vp.height}: +${metrics.sw - metrics.cw}px`);
            if (metrics.imgs.length) console.log(`BROKEN_IMG ${t.name} ${theme} ${vp.width}x${vp.height}: ${metrics.imgs.join(",")}`);
            if (cdp.exceptions.length) console.log(`EXCEPTION ${t.name} ${theme} ${vp.width}x${vp.height}: ${cdp.exceptions.slice(0,2).join(" | ")}`);
            if (cdp.consoleErrors.length) console.log(`CONSOLE ${t.name} ${theme} ${vp.width}x${vp.height}: ${cdp.consoleErrors.slice(0,2).join(" | ")}`);
          } catch (e: any) {
            console.log(`FAIL ${t.name} ${theme} ${vp.width}x${vp.height}: ${e?.message || e}`);
            manifest.push({ name: t.name, theme, viewport: `${vp.width}x${vp.height}`, error: String(e?.message || e) });
          }
        }
      }
      console.log(`done target ${t.name}`);
    }
    fs.writeFileSync(path.join(OUT_DIR, "manifest.json"), JSON.stringify(manifest, null, 2));
    // Emails (plain text rendered in a neutral Persian HTML preview) — desktop light/dark
    const emails = await env.prisma.outboxEmail.findMany({ orderBy: { createdAt: "desc" } });
    for (const [i, mail] of emails.slice(0, 3).entries()) {
      for (const theme of THEMES) {
        const html = `<!doctype html><html lang="fa" dir="rtl"><head><meta charset="utf-8"><style>@font-face{font-family:Vazirmatn;src:url("file://${path.join(process.cwd(), "public/fonts/Vazirmatn-Regular.ttf")}") format("truetype");font-weight:400}@font-face{font-family:Vazirmatn;src:url("file://${path.join(process.cwd(), "public/fonts/Vazirmatn-Bold.ttf")}") format("truetype");font-weight:800}body{margin:0;background:${theme === "dark" ? "#0b1220" : "#f1f5f9"};font-family:Vazirmatn,Tahoma,sans-serif;padding:32px}.mail{max-width:640px;margin:auto;background:${theme === "dark" ? "#111827" : "#fff"};color:${theme === "dark" ? "#e5e7eb" : "#0f172a"};border-radius:18px;overflow:hidden;border:1px solid ${theme === "dark" ? "#1f2937" : "#e2e8f0"}}.head{background:linear-gradient(135deg,#059669,#0d9488);color:#fff;padding:22px 26px;font-weight:800;font-size:20px;display:flex;align-items:center;gap:12px}.head small{font-weight:400;opacity:.85;font-size:12px;display:block}.body{padding:26px;line-height:2.1;font-size:14px;white-space:pre-wrap}.foot{border-top:1px solid ${theme === "dark" ? "#1f2937" : "#e2e8f0"};padding:16px 26px;font-size:11px;color:#64748b}</style></head><body><div class="mail"><div class="head"><div style="width:38px;height:38px;border-radius:12px;background:rgba(255,255,255,.2);display:grid;place-items:center">B</div><div>باتلر (Botler)<small>منشی هوشمند کسب‌وکارها — botler.help</small></div></div><div class="body">${mail.body.replace(/[<>&]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;" }[c] as string))}</div><div class="foot">این ایمیل از طرف پلتفرم باتلر (Botler) ارسال شده است. نشانی رسمی: https://botler.help</div></div></body></html>`;
        const htmlPath = path.join(OUT_DIR, `email-${i}-${theme}.html`);
        fs.writeFileSync(htmlPath, html);
        await cdp.setViewport(1440, 900, false);
        await cdp.navigate("file://" + htmlPath);
        await new Promise((r) => setTimeout(r, 250));
        const shot = await cdp.send("Page.captureScreenshot", { format: "jpeg", quality: 75 });
        const rel = path.join(theme, "1440x900", `email-${i}.jpg`);
        fs.mkdirSync(path.dirname(path.join(OUT_DIR, rel)), { recursive: true });
        fs.writeFileSync(path.join(OUT_DIR, rel), Buffer.from(shot.data, "base64"));
        manifest.push({ name: `email-${i}`, theme, viewport: "1440x900", file: rel });
      }
    }
    fs.writeFileSync(path.join(OUT_DIR, "manifest.json"), JSON.stringify(manifest, null, 2));
    console.log("capture complete:", OUT_DIR, manifest.length, "screenshots");
  } finally {
    await chrome?.close();
    await env?.close();
    await mockAi?.close();
  }
}

main().catch((e) => { console.error(e); process.exit(1); });
