// Browser E2E for the card-to-card checkout flow: owner checkout page renders
// DB plan/card, uploads a receipt photo, sees waiting state; admin opens the
// payments queue detail and approves; plan activates exactly once.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import bcrypt from "bcryptjs";
import sharp from "sharp";
import { startMockAi, startTestEnv, seedAdmin, TestClient, waitFor, type MockAi, type TestEnv } from "../helpers/test-env";
import { launchChrome, setFileInput, type ChromeSession } from "../helpers/chrome";
import { formatCardNumberFa } from "../../src/lib/payment-cards";

let mockAi: MockAi;
let env: TestEnv;
let chrome: ChromeSession;
let admin: TestClient;
let owner: TestClient;
let secondOwner: TestClient;
let invoiceId = "";
let invoiceNumber = "";
let cardNumber = "";
let tenantId = "";
let tmpDir = "";

before(async () => {
  mockAi = await startMockAi();
  env = await startTestEnv({
    mockAi,
    extraEnv: { LOG_LEVEL: "error" },
    setupDb: async (prisma) => {
      await seedAdmin(prisma);
      const starter = await prisma.plan.findUniqueOrThrow({ where: { code: "starter" } });
      const growth = await prisma.plan.findUniqueOrThrow({ where: { code: "growth" } });
      const mkTenant = async (slug: string, name: string, email: string) => {
        const t = await prisma.tenant.create({
          data: {
            slug, name, businessType: "store", description: "فروشگاه آزمون مرورگر", phone: "02112345678", address: "تهران",
            planId: starter.id, status: "active", requestedPlanCode: "growth",
            agent: { create: { name: "منشی آزمون", systemPrompt: "تو منشی فروشگاه هستی.", greetingMessage: "سلام", humanHandoff: true } },
            subscription: { create: { planId: starter.id, status: "active", renewsAt: new Date(Date.now() + 30 * 86400000), planSnapshotJson: JSON.stringify({ id: starter.id, code: starter.code, slug: starter.slug, name: starter.name, description: starter.description, price: starter.priceMonthly, billingPeriod: "monthly", messageLimit: starter.messageLimit, conversationLimit: starter.conversationLimit, voiceMinutes: starter.voiceMinutes, tokenLimit: starter.tokenLimit, knowledgeItemsLimit: starter.knowledgeItemsLimit, knowledgeStorageMb: starter.knowledgeStorageMb, channelsLimit: starter.channelsLimit, operatorsLimit: starter.operatorsLimit, domainsLimit: starter.domainsLimit, uploadSizeMb: starter.uploadSizeMb, features: [], featureFlags: { humanHandoff: true, bookings: true, export: true, customBranding: false, apiAccess: false, prioritySupport: false }, ctaText: "شروع", popular: false }) } },
            referral: { create: { code: `E2E${slug.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8)}` } },
          },
        });
        await prisma.user.create({ data: { email, name: "مالک آزمون", passwordHash: await bcrypt.hash("OwnerPass123!", 4), role: "business_owner", tenantId: t.id, emailVerifiedAt: new Date() } });
        return { tenant: t, growth };
      };
      await mkTenant("e2e-pay-shop", "فروشگاه پرداخت مرورگر", "pay-e2e@test.local");
      await mkTenant("e2e-pay-other", "فروشگاه دیگر", "pay-e2e-other@test.local");
    },
  });
  admin = new TestClient(env.base);
  await admin.loginAdmin("admin@test.local", "AdminPass123!");
  owner = new TestClient(env.base);
  assert.equal((await owner.login("pay-e2e@test.local", "OwnerPass123!")).status, 200);
  secondOwner = new TestClient(env.base);
  assert.equal((await secondOwner.login("pay-e2e-other@test.local", "OwnerPass123!")).status, 200);
  const me = await owner.get("/api/auth/me");
  tenantId = me.json.tenant.id;

  // Admin adds a valid bank card
  cardNumber = "6037991234567893";
  const card = await admin.post("/api/admin/payment-cards", { cardNumber, holderName: "مریم کریمی", bankName: "بانک ملی", iban: "IR820540102680020817909002", active: true, isPrimary: true, note: "واریز کارت‌به‌کارت" });
  assert.equal(card.status, 201, card.text);

  // Owner picks the Growth plan → invoice created
  const growth = await env.prisma.plan.findUniqueOrThrow({ where: { code: "growth" } });
  const co = await owner.post("/api/billing/checkout", { tenantId, planId: growth.id });
  assert.equal(co.status, 200, co.text);
  invoiceId = co.json.invoiceId;
  invoiceNumber = co.json.invoiceNumber;
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "botler-pay-e2e-"));

  chrome = await launchChrome();
});

after(async () => {
  await chrome?.close();
  await env?.close();
  await mockAi?.close();
  try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch {}
});

test("browser checkout: DB card + amount render, receipt uploads with preview, waiting state; admin approves in payments UI", async () => {
  const { cdp } = chrome;
  await cdp.setViewport(390, 844, true);
  await cdp.setCookie("token", owner.token, env.base);
  await cdp.setCookie("csrf", owner.csrf, env.base);
  await cdp.navigate(`${env.base}/checkout/${invoiceId}`);

  await cdp.waitFor(async () => (await cdp.evaluate("document.body.innerText")).includes("مبلغ دقیق قابل پرداخت"));
  const body = await cdp.evaluate("document.body.innerText");
  assert.ok(body.includes(formatCardNumberFa(cardNumber)), "checkout must display the admin-entered card number");
  assert.ok(body.includes("مریم کریمی"), "card holder name must be shown");
  assert.ok(body.includes("بانک ملی"), "bank name must be shown");
  assert.ok(body.includes(invoiceNumber), "invoice number must be shown");
  assert.ok(body.includes("مهلت پرداخت"), "countdown must be shown");
  assert.ok(body.includes("گراث"), "DB plan name must be shown");
  assert.ok(body.includes("راهنمای پرداخت"), "payment instructions must be shown");
  assert.ok(!body.includes("USDT") && !body.includes("تتر"), "USDT pricing UI must be gone");
  // Horizontal overflow check at mobile width
  const overflow = await cdp.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth");
  assert.ok(overflow <= 1, `checkout page has horizontal overflow: ${overflow}px`);

  // Pick a real PNG receipt via the file input
  const imgPath = path.join(tmpDir, "receipt.png");
  await sharp({ create: { width: 640, height: 420, channels: 3, background: { r: 242, g: 235, b: 220 } } })
    .composite([{ input: Buffer.from('<svg width="640" height="420"><rect x="20" y="20" width="600" height="380" fill="none" stroke="#10b981" stroke-width="6"/><text x="70" y="220" font-size="42" fill="#111">BROWSER RECEIPT</text></svg>'), top: 0, left: 0 }])
    .png().toFile(imgPath);
  await setFileInput(cdp, 'input[type="file"]', imgPath);
  await cdp.waitFor(async () => !!(await cdp.evaluate("!!document.querySelector('img[alt=\"پیش‌نمایش رسید پرداخت\"]')")), 10000);
  // Fill optional fields
  await cdp.evaluate(`(() => {
    const set = (id, val) => { const el = document.getElementById(id); const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; setter.call(el, val); el.dispatchEvent(new Event('input', { bubbles: true })); };
    set('trackingNumber', 'UI-TRK-7788');
    set('payerCardLast4', '4321');
  })()`);
  await cdp.evaluate(`(() => { const b = [...document.querySelectorAll('button')].find(x => x.textContent.includes('ثبت و ارسال رسید')); if (b) b.click(); return !!b; })()`);
  await cdp.waitFor(async () => (await cdp.evaluate("document.body.innerText")).includes("در انتظار بررسی مدیر"), 20000);
  const inv = await waitFor(async () => {
    const row = await env.prisma.invoice.findUnique({ where: { id: invoiceId } });
    return row?.status === "receipt_submitted" ? row : null;
  }, 10000);
  assert.equal(inv.trackingNumber, "UI-TRK-7788");
  assert.equal(inv.receiptMime, "image/webp");

  // Reload and verify persisted waiting state + receipt image loads through auth route
  await cdp.navigate(`${env.base}/checkout/${invoiceId}`);
  await cdp.waitFor(async () => (await cdp.evaluate("document.body.innerText")).includes("در انتظار بررسی مدیر"));
  const imgOk = await cdp.waitFor(async () => await cdp.evaluate(`(() => { const img = document.querySelector('img[alt="رسید پرداخت ثبت‌شده"]'); return img && img.complete && img.naturalWidth > 0; })()`), 10000);
  assert.equal(imgOk, true);

  // Admin logs in via cookies, opens Payments queue, detail dialog and approves
  await cdp.clearCookies();
  await cdp.setCookie("token", admin.token, env.base);
  await cdp.setCookie("csrf", admin.csrf, env.base);
  await cdp.setViewport(1440, 900, false);
  await cdp.navigate(`${env.base}/?view=admin`);
  await cdp.waitFor(async () => (await cdp.evaluate("document.body.innerText")).includes("مدیریت"), 15000);
  await cdp.evaluate(`(() => { const b = [...document.querySelectorAll('button')].find(x => x.textContent.includes('پرداخت‌ها')); if (b) b.click(); return !!b; })()`);
  await cdp.waitFor(async () => (await cdp.evaluate("document.body.innerText")).includes("صف بررسی پرداخت"), 15000);
  // Wait for the row of our invoice and open detail
  await cdp.waitFor(async () => (await cdp.evaluate("document.body.innerText")).includes(invoiceNumber), 15000);
  await cdp.evaluate(`(() => { const rows = [...document.querySelectorAll('tr')]; const row = rows.find(r => r.textContent.includes(${JSON.stringify(invoiceNumber)})); const b = row && [...row.querySelectorAll('button')].find(x => x.textContent.includes('بررسی')); if (b) b.click(); return !!b; })()`);
  await cdp.waitFor(async () => (await cdp.evaluate("document.body.innerText")).includes("اطلاعات اعلامی پرداخت‌کننده"), 15000);
  const detailText = await cdp.evaluate("document.body.innerText");
  assert.ok(detailText.includes("UI-TRK-7788"), "tracking number visible to admin");
  assert.ok(detailText.includes("4321"), "payer card last4 visible to admin");
  assert.ok(await cdp.evaluate("!!document.querySelector('img[alt^=\"رسید پرداخت فاکتور\"]')"), "receipt image visible in admin detail");
  assert.ok(await cdp.evaluate(`[...document.querySelectorAll('button')].some(b => b.textContent.includes('تأیید پرداخت و فعال‌سازی'))`));
  await cdp.evaluate(`(() => { const b = [...document.querySelectorAll('button')].find(x => x.textContent.includes('تأیید پرداخت و فعال‌سازی')); b.click(); })()`);
  await cdp.waitFor(async () => (await cdp.evaluate("document.body.innerText")).includes("تأیید و فعال‌سازی"));
  await cdp.evaluate(`(() => { const bs = [...document.querySelectorAll('button')].filter(x => x.textContent.includes('تأیید و فعال‌سازی')); bs[bs.length - 1].click(); })()`);
  const paid = await waitFor(async () => {
    const row = await env.prisma.invoice.findUnique({ where: { id: invoiceId } });
    return row?.status === "paid" ? row : null;
  }, 15000);
  assert.ok(paid.fulfilledAt);
  const sub = await env.prisma.subscription.findUniqueOrThrow({ where: { tenantId } });
  const growth = await env.prisma.plan.findUniqueOrThrow({ where: { code: "growth" } });
  assert.equal(sub.planId, growth.id);
  assert.equal(sub.messageUsage, 0);
  assert.ok(cdp.exceptions.length === 0, `unexpected browser exceptions: ${JSON.stringify(cdp.exceptions)}`);
});
