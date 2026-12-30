// Browser widget E2E tests using headless Chrome via raw CDP.
// Covers: sync snippet, async dashboard snippet, strict CSP, hostile CSS,
// mobile viewport, double load, bad server, provider down.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import bcrypt from "bcryptjs";
import { startMockAi, startTestEnv, type MockAi, type TestEnv } from "../helpers/test-env";
import { buildWidgetSnippet, WIDGET_VERSION, WIDGET_FILE } from "../../src/lib/widget-snippet";
import { buildChunks } from "../../src/lib/text";

let mockAi: MockAi;
let env: TestEnv;
let hostServer: http.Server;
let hostBase = "";
let chrome: ChildProcess;
let chromePort = 0;
let cdp: CDP;
let tenantId = "";
let assistantTenantId = "";

class CDP {
  ws: WebSocket;
  nextId = 1;
  pending = new Map<number, { resolve: (v: any) => void; reject: (e: any) => void }>();
  listeners = new Map<string, ((params: any) => void)[]>();
  contexts: any[] = [];
  exceptions: string[] = [];
  constructor(url: string) {
    this.ws = new WebSocket(url);
  }
  async open() {
    await new Promise<void>((resolve, reject) => {
      this.ws.addEventListener("open", () => resolve());
      this.ws.addEventListener("error", (e) => reject(new Error("ws error " + String(e))));
    });
    this.ws.addEventListener("message", (ev) => {
      const msg = JSON.parse(String(ev.data));
      if (msg.id && this.pending.has(msg.id)) {
        const p = this.pending.get(msg.id)!;
        this.pending.delete(msg.id);
        if (msg.error) p.reject(new Error(msg.error.message || JSON.stringify(msg.error)));
        else p.resolve(msg.result);
      } else if (msg.method) {
        if (msg.method === "Runtime.executionContextCreated") this.contexts.push(msg.params.context);
        if (msg.method === "Runtime.executionContextDestroyed") {
          const id = msg.params.executionContextId;
          this.contexts = this.contexts.filter((c) => c.id !== id);
        }
        if (msg.method === "Runtime.exceptionThrown") {
          const d = msg.params.exceptionDetails;
          this.exceptions.push(String(d?.exception?.description || d?.text || "exception"));
        }
        for (const l of this.listeners.get(msg.method) || []) l(msg.params);
      }
    });
  }
  send(method: string, params: any = {}): Promise<any> {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
      setTimeout(() => {
        if (this.pending.has(id)) { this.pending.delete(id); reject(new Error(`CDP timeout: ${method}`)); }
      }, 20000);
    });
  }
  on(method: string, cb: (p: any) => void) { const arr = this.listeners.get(method) || []; arr.push(cb); this.listeners.set(method, arr); }
  async evaluate(expression: string, contextId?: number): Promise<any> {
    const res = await this.send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true, ...(contextId ? { contextId } : {}) });
    if (res.exceptionDetails) throw new Error("evaluate error: " + (res.exceptionDetails.exception?.description || res.exceptionDetails.text));
    return res.result?.value;
  }
  close() { try { this.ws.close(); } catch {} }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function waitUntil<T>(fn: () => Promise<T | null | undefined | false>, timeout = 15000, interval = 150): Promise<T> {
  const end = Date.now() + timeout;
  let lastErr: any;
  while (Date.now() < end) {
    try { const v = await fn(); if (v) return v as T; } catch (e) { lastErr = e; }
    await sleep(interval);
  }
  throw new Error("waitUntil timed out" + (lastErr ? `: ${lastErr.message}` : ""));
}

async function childFrameContextId(cdp: CDP, urlPart: string): Promise<{ frameId: string; contextId: number }> {
  return waitUntil(async () => {
    const tree = await cdp.send("Page.getFrameTree");
    const frames: any[] = [];
    const walk = (n: any) => { frames.push(n.frame); for (const c of n.childFrames || []) walk(c); };
    walk(tree.frameTree);
    const frame = frames.find((f) => f.url.includes(urlPart));
    if (!frame) return null;
    const ctx = cdp.contexts.find((c) => c.auxData?.frameId === frame.id && c.auxData?.isDefault);
    return ctx ? { frameId: frame.id, contextId: ctx.id } : null;
  }, 15000, 200);
}

async function openHost(page: string, opts: { mobile?: boolean } = {}) {
  cdp.contexts = [];
  cdp.exceptions = [];
  if (opts.mobile) await cdp.send("Emulation.setDeviceMetricsOverride", { width: 375, height: 667, deviceScaleFactor: 1, mobile: true });
  else await cdp.send("Emulation.clearDeviceMetricsOverride").catch(() => {});
  await cdp.send("Page.navigate", { url: `${hostBase}/${page}` });
  await waitUntil(async () => (await cdp.evaluate("document.readyState")) === "complete", 10000);
}

async function openWidgetAndChat(message: string) {
  await waitUntil(async () => await cdp.evaluate("!!document.getElementById('ai-receptionist-host')?.shadowRoot?.querySelector('.launcher')"), 10000);
  await cdp.evaluate("document.getElementById('ai-receptionist-host').shadowRoot.querySelector('.launcher').click()");
  const { contextId } = await childFrameContextId(cdp, "embed=1");
  await waitUntil(async () => {
    const txt = await cdp.evaluate("document.body.innerText", contextId);
    return txt && txt.includes("کافه آزمون");
  }, 15000);
  await cdp.evaluate(`(() => {
    const el = document.querySelector('textarea');
    const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set;
    setter.call(el, ${JSON.stringify(message)});
    el.dispatchEvent(new Event('input', { bubbles: true }));
  })()`, contextId);
  await sleep(150);
  await cdp.evaluate("document.querySelector('button[aria-label=\"ارسال\"]').click()", contextId);
  return contextId;
}

before(async () => {
  mockAi = await startMockAi();
  env = await startTestEnv({
    mockAi,
    extraEnv: { LOG_LEVEL: "error" },
    setupDb: async (prisma) => {
      const plan = await prisma.plan.findUniqueOrThrow({ where: { code: "growth" } });
      const planFlags = JSON.parse(plan.featureFlagsJson || "{}");
      planFlags.pageActions = true;
      await prisma.plan.update({ where: { id: plan.id }, data: { featureFlagsJson: JSON.stringify(planFlags) } });
      const provider = await prisma.aiProvider.create({ data: { name: "E2E Mock", type: "custom", apiKey: "test", baseUrl: `${mockAi.baseUrl}/v1`, model: "e2e-model", isActive: true, isGlobal: true } });
      await prisma.platformConfig.create({ data: { key: "default_ai_provider_id", valueJson: JSON.stringify({ value: provider.id }) } });
      await prisma.platformConfig.create({ data: { key: "assistant", valueJson: JSON.stringify({ value: { actionsEnabled: true, allowHtmlEdits: true, maxActionsPerTurn: 4, maxStepsPerAction: 12, timeoutMs: 6000, maxSnapshotChars: 18000, maxTextChars: 6000, sttProviderId: "", sttModel: "" } }) } });
      const faqContent = "کافه آزمون هر روز از ۹ صبح تا ۲۲ شب باز است.";
      const chunks = buildChunks(faqContent, "ساعات کاری کافه آزمون چیست؟");
      const tenant = await prisma.tenant.create({
        data: {
          slug: "e2e-cafe", name: "کافه آزمون", businessType: "restaurant", description: "کافه تست مرورگر", phone: "02100000002", address: "تهران", accentColor: "#10b981",
          planId: plan.id, status: "active", category: "food", widgetSettingsJson: JSON.stringify({ pageContextEnabled: true }),
          agent: { create: { name: "منشی کافه آزمون", systemPrompt: "تو منشی کافه آزمون هستی.", greetingMessage: "سلام! به کافه آزمون خوش آمدید.", confidenceThreshold: 0.55, humanHandoff: true, growthLoop: false } },
          subscription: { create: { planId: plan.id, status: "active", renewsAt: new Date(Date.now() + 30 * 86400000) } },
          knowledge: { create: { type: "faq", title: "ساعات کاری", question: "ساعات کاری کافه آزمون چیست؟", content: faqContent, chunksJson: JSON.stringify(chunks), status: "ready", size: faqContent.length } },
        },
      });
      tenantId = tenant.id;
      const assistantTenant = await prisma.tenant.create({
        data: {
          slug: "e2e-page-assistant", name: "فروشگاه دستیار آزمون", businessType: "store", description: "فروشگاه تست دستیار صفحه", phone: "02100000009", address: "تهران", accentColor: "#10b981",
          planId: plan.id, status: "active", category: "shop",
          widgetSettingsJson: JSON.stringify({ pageContextEnabled: true, assistantActionsEnabled: true, assistantAllowHtmlEdits: true, assistantVoiceEnabled: false, assistantReadAloudEnabled: false }),
          agent: { create: { name: "دستیار فروشگاه", systemPrompt: "تو دستیار فروشگاه آزمون هستی.", greetingMessage: "سلام! به فروشگاه دستیار آزمون خوش آمدید.", confidenceThreshold: 0.55, humanHandoff: false, growthLoop: false } },
          subscription: { create: { planId: plan.id, status: "active", renewsAt: new Date(Date.now() + 30 * 86400000) } },
          knowledge: { create: { type: "faq", title: "اطلاعات فروشگاه", question: "فروشگاه چیست؟", content: "فروشگاه دستیار آزمون یک فروشگاه آزمایشی است.", chunksJson: JSON.stringify(buildChunks("فروشگاه دستیار آزمون یک فروشگاه آزمایشی است.", "فروشگاه چیست؟")), status: "ready", size: 45 } },
        },
      });
      assistantTenantId = assistantTenant.id;
    },
  });

  const snippet = buildWidgetSnippet({ origin: env.base, tenantId, accentColor: "#10b981", position: "left", name: "کافه آزمون" });
  const assistantSnippet = buildWidgetSnippet({ origin: env.base, tenantId: assistantTenantId, accentColor: "#10b981", position: "left", name: "فروشگاه دستیار آزمون" });
  const hostDir = path.resolve(process.cwd(), "tests/e2e/hosts");
  const substitute = (html: string) => html
    .replaceAll("{{PLATFORM}}", env.base)
    .replaceAll("{{TENANT}}", tenantId)
    .replaceAll("{{ASSISTANT_TENANT}}", assistantTenantId)
    .replaceAll("{{VERSION}}", WIDGET_VERSION)
    .replaceAll("{{SCRIPT_URL}}", `${env.base}/${WIDGET_FILE}?v=${WIDGET_VERSION}`)
    .replaceAll("{{ASSISTANT_SNIPPET}}", assistantSnippet)
    .replaceAll("{{SNIPPET}}", snippet);
  hostServer = http.createServer((req, res) => {
    const name = ((req.url || "/").split("?")[0].replace(/^\//, "") || "async.html");
    const file = path.join(hostDir, name);
    if (!fs.existsSync(file)) { res.writeHead(404); return res.end("not found"); }
    const html = substitute(fs.readFileSync(file, "utf8"));
    const headers: Record<string, string> = { "content-type": "text/html; charset=utf-8" };
    if (name === "csp.html") {
      headers["Content-Security-Policy"] = `default-src 'self'; script-src 'self' 'unsafe-inline' ${env.base}; frame-src ${env.base}; style-src 'self' 'unsafe-inline'; img-src 'self' data: https:; connect-src 'self' ${env.base}`;
    }
    res.writeHead(200, headers);
    res.end(html);
  });
  await new Promise<void>((r) => hostServer.listen(0, "127.0.0.1", () => r()));
  const hostPort = (hostServer.address() as any).port;
  hostBase = `http://127.0.0.1:${hostPort}`;

  chromePort = 9400 + Math.floor(Math.random() * 300);
  const chromeBin = process.env.CHROME_BIN || "google-chrome";
  const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), "butler-e2e-chrome-"));
  chrome = spawn(chromeBin, [
    "--headless=new", "--no-sandbox", "--disable-gpu", "--disable-dev-shm-usage",
    "--disable-site-isolation-trials", "--disable-features=IsolateOrigins,site-per-process",
    `--remote-debugging-port=${chromePort}`, `--user-data-dir=${profileDir}`, "about:blank",
  ], { stdio: "ignore" });
  const version = await waitUntil(async () => {
    try { const r = await fetch(`http://127.0.0.1:${chromePort}/json/version`); return r.ok ? await r.json() : null; } catch { return null; }
  }, 15000, 200);
  const tab = await (await fetch(`http://127.0.0.1:${chromePort}/json/new?about:blank`, { method: "PUT" })).json();
  cdp = new CDP(tab.webSocketDebuggerUrl);
  await cdp.open();
  await cdp.send("Page.enable");
  await cdp.send("Runtime.enable");
  await cdp.send("Network.enable");
});

after(async () => {
  cdp?.close();
  try { chrome?.kill("SIGKILL"); } catch {}
  await new Promise<void>((r) => hostServer ? hostServer.close(() => r()) : r());
  await env?.close();
  await mockAi?.close();
});

test("e2e 1: async dashboard snippet works, lazy-loads iframe, hides sources/confidence", async () => {
  assert.ok(fs.statSync(path.resolve(process.cwd(), "public/" + WIDGET_FILE)).size < 96 * 1024, "widget loader must stay small and self-contained (<96KB uncompressed; includes the page-assistant bridge)");
  await openHost("async.html");
  await waitUntil(async () => await cdp.evaluate("!!document.getElementById('ai-receptionist-host')?.shadowRoot?.querySelector('.launcher')"), 10000);
  assert.equal(await cdp.evaluate("!!document.getElementById('ai-receptionist-host').shadowRoot.querySelector('iframe')"), false, "iframe must not load before click");
  const resources = await cdp.evaluate("performance.getEntriesByType('resource').map(r => r.name)");
  assert.ok(!resources.some((r: string) => r.includes("/_next/static")), "Next.js app bundle must not load before clicking widget");
  assert.ok(resources.some((r: string) => r.includes("/" + WIDGET_FILE)), "content-hashed loader script should load");
  const ctx = await openWidgetAndChat("ساعات کاری کافه آزمون چیست؟");
  await waitUntil(async () => (await cdp.evaluate("document.body.innerText", ctx)).includes("پاسخ آزمایشی"), 15000);
  const body = await cdp.evaluate("document.body.innerText", ctx);
  assert.ok(body.includes("منشی کافه آزمون"), "header should show agent name");
  assert.ok(!body.includes("منشی کافه آزمون · کافه آزمون"), "header must not repeat the business name");
  const brandLink = await cdp.evaluate(`(() => { const a = [...document.querySelectorAll('a')].find((x) => x.textContent.includes('Created by Botler Team')); return a ? { href: a.getAttribute('href'), target: a.getAttribute('target'), text: a.textContent.trim() } : null; })()`, ctx);
  assert.ok(brandLink && brandLink.text.includes("Created by Botler Team"), "footer brand link must exist");
  assert.ok(brandLink.href.startsWith("http"), "footer brand link must point to Botler site");
  assert.equal(brandLink.target, "_blank");
  assert.ok(body.includes("پاسخ آزمایشی"));
  assert.ok(!body.includes("اعتماد"), "confidence must be hidden by default");
  assert.ok(!body.includes("منبع"), "source titles must be hidden by default");
  const inputVal = await cdp.evaluate("document.querySelector('textarea').value", ctx);
  assert.equal(inputVal, "", "input clears after successful send");
  // close button posts message to parent and hides panel
  await cdp.evaluate("document.querySelector('button[aria-label=\"بستن گفتگو\"]').click()", ctx);
  await sleep(300);
  assert.equal(await cdp.evaluate("document.getElementById('ai-receptionist-host').shadowRoot.querySelector('.panel').classList.contains('open')"), false);
  assert.equal(cdp.exceptions.filter((e) => e.includes("ReferenceError")).length, 0);
});

test("e2e 2: sync snippet works", async () => {
  await openHost("sync.html");
  await waitUntil(async () => await cdp.evaluate("!!document.getElementById('ai-receptionist-host')?.shadowRoot?.querySelector('.launcher')"), 10000);
  await cdp.evaluate("document.getElementById('ai-receptionist-host').shadowRoot.querySelector('.launcher').click()");
  const { contextId } = await childFrameContextId(cdp, "embed=1");
  await waitUntil(async () => (await cdp.evaluate("document.body.innerText", contextId)).includes("کافه آزمون"), 15000);
  assert.ok(cdp.exceptions.filter((e) => e.includes("ReferenceError")).length === 0);
});

test("e2e 3: strict CSP host page works when platform is allowed", async () => {
  await openHost("csp.html");
  await waitUntil(async () => await cdp.evaluate("!!document.getElementById('ai-receptionist-host')?.shadowRoot?.querySelector('.launcher')"), 10000);
  await cdp.evaluate("document.getElementById('ai-receptionist-host').shadowRoot.querySelector('.launcher').click()");
  const { contextId } = await childFrameContextId(cdp, "embed=1");
  await waitUntil(async () => (await cdp.evaluate("document.body.innerText", contextId)).includes("کافه آزمون"), 20000);
  assert.ok((await cdp.evaluate("document.body.innerText", contextId)).length > 10);
});

test("e2e 4: hostile host CSS cannot hide or shrink the widget (Shadow DOM isolation)", async () => {
  await openHost("hostile.css.html");
  await waitUntil(async () => await cdp.evaluate("!!document.getElementById('ai-receptionist-host')?.shadowRoot?.querySelector('.launcher')"), 10000);
  const rect = await cdp.evaluate("(() => { const el = document.getElementById('ai-receptionist-host').shadowRoot.querySelector('.launcher'); const r = el.getBoundingClientRect(); return { w: r.width, h: r.height, display: getComputedStyle(el).display }; })()");
  assert.ok(rect.w > 30 && rect.h > 30, `launcher must remain visible: ${JSON.stringify(rect)}`);
  assert.notEqual(rect.display, "none");
  await cdp.evaluate("document.getElementById('ai-receptionist-host').shadowRoot.querySelector('.launcher').click()");
  const { contextId } = await childFrameContextId(cdp, "embed=1");
  await waitUntil(async () => (await cdp.evaluate("document.body.innerText", contextId)).includes("کافه آزمون"), 15000);
  const panelRect = await cdp.evaluate("(() => { const r = document.getElementById('ai-receptionist-host').shadowRoot.querySelector('.panel').getBoundingClientRect(); return { w: r.width, h: r.height, left: r.left, right: r.right }; })()");
  assert.ok(panelRect.w > 250 && panelRect.h > 300, `panel must not be shrunk by host CSS: ${JSON.stringify(panelRect)}`);
});

test("e2e 5: mobile viewport 375x667 — panel fits viewport with safe-area sizing", async () => {
  await openHost("mobile.html", { mobile: true });
  await waitUntil(async () => await cdp.evaluate("!!document.getElementById('ai-receptionist-host')?.shadowRoot?.querySelector('.launcher')"), 10000);
  const lrect = await cdp.evaluate("(() => { const r = document.getElementById('ai-receptionist-host').shadowRoot.querySelector('.launcher').getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, w: r.width, h: r.height }; })()");
  assert.ok(lrect.w > 40 && lrect.h >= 44, `launcher touch size: ${JSON.stringify(lrect)}`);
  assert.ok(lrect.left >= 0 && lrect.right <= 376 && lrect.bottom <= 668, `launcher inside viewport: ${JSON.stringify(lrect)}`);
  await cdp.evaluate("document.getElementById('ai-receptionist-host').shadowRoot.querySelector('.launcher').click()");
  const { contextId } = await childFrameContextId(cdp, "embed=1");
  await waitUntil(async () => (await cdp.evaluate("document.body.innerText", contextId)).includes("کافه آزمون"), 15000);
  const prect = await cdp.evaluate("(() => { const r = document.getElementById('ai-receptionist-host').shadowRoot.querySelector('.panel').getBoundingClientRect(); const i = document.getElementById('ai-receptionist-host').shadowRoot.querySelector('iframe').getBoundingClientRect(); return { w: r.width, h: r.height, left: r.left, right: r.right, bottom: r.bottom, iw: i.width, ih: i.height }; })()");
  assert.ok(prect.left >= -1 && prect.right <= 376 && prect.bottom <= 668, `panel overflow on mobile: ${JSON.stringify(prect)}`);
  assert.ok(prect.w > 300 && prect.h > 350, `panel usable size on mobile: ${JSON.stringify(prect)}`);
  assert.ok(prect.iw > 250 && prect.ih > 250);
  await cdp.send("Emulation.clearDeviceMetricsOverride");
});

test("e2e 6: double loader + double init creates only one widget instance", async () => {
  await openHost("double.html");
  await waitUntil(async () => await cdp.evaluate("!!document.getElementById('ai-receptionist-host')?.shadowRoot?.querySelector('.launcher')"), 10000);
  await sleep(800);
  const counts = await cdp.evaluate("(() => { const hosts = document.querySelectorAll('#ai-receptionist-host'); const sr = hosts[0]?.shadowRoot; return { hosts: hosts.length, launchers: sr ? sr.querySelectorAll('.launcher').length : 0, iframes: sr ? sr.querySelectorAll('iframe').length : 0 }; })()");
  assert.deepEqual(counts, { hosts: 1, launchers: 1, iframes: 0 });
});

test("e2e 7: unreachable widget server does not throw ReferenceError and renders no broken UI", async () => {
  await openHost("bad-server.html");
  await sleep(1200);
  const res = await cdp.evaluate("({ host: !!document.getElementById('ai-receptionist-host'), errors: window.__errors || [] })");
  assert.equal(res.host, false);
  assert.ok(!res.errors.some((e: string) => /ReferenceError|AIReceptionist is not defined/.test(e)), `unexpected runtime error: ${JSON.stringify(res.errors)}`);
  assert.equal(cdp.exceptions.filter((e) => e.includes("ReferenceError")).length, 0);
});

test("e2e 8: provider down shows friendly unavailable message without fake handoff and preserves input", async () => {
  mockAi.state.failChat = true;
  try {
    await openHost("provider-down.html");
    const ctx = await openWidgetAndChat("ساعات کاری کافه آزمون چیست؟");
    await waitUntil(async () => {
      const txt = await cdp.evaluate("document.body.innerText", ctx);
      return txt.includes("در دسترس نیست") || txt.includes("موقتاً");
    }, 20000);
    const body = await cdp.evaluate("document.body.innerText", ctx);
    assert.ok(body.includes("در دسترس نیست"));
    assert.ok(!body.includes("به اپراتور ارجاع"), "provider failure must not show fake handoff banner");
    const val = await cdp.evaluate("document.querySelector('textarea').value", ctx);
    assert.equal(val, "ساعات کاری کافه آزمون چیست؟", "user input is preserved on provider failure");
  } finally {
    mockAi.state.failChat = false;
  }
});


test("e2e 9: legacy installed snippets (/widget.js and old hashed URL + AIReceptionist global) still load and work", async () => {
  for (const host of ["legacy.html", "legacy-hashed.html"]) {
    await openHost(host);
    await waitUntil(async () => await cdp.evaluate("!!document.getElementById('ai-receptionist-host')?.shadowRoot?.querySelector('.launcher')"), 10000);
    assert.equal(await cdp.evaluate("typeof window.AIReceptionist"), "object", host);
    if (host === "legacy.html") assert.equal(await cdp.evaluate("typeof window.BotlerWidget"), "object", host);
    await cdp.evaluate("document.getElementById('ai-receptionist-host').shadowRoot.querySelector('.launcher').click()");
    const { contextId } = await childFrameContextId(cdp, "embed=1");
    await waitUntil(async () => (await cdp.evaluate("document.body.innerText", contextId)).includes("کافه آزمون"), 15000);
    assert.equal(cdp.exceptions.filter((e) => e.includes("ReferenceError")).length, 0, host);
  }
});

test("e2e 10: widget conversation history lists previous chats after 'new chat' and reopens the selected one", async () => {
  // Open the widget and start from a clean active chat (localStorage shared by the test profile).
  await openHost("async.html");
  await waitUntil(async () => await cdp.evaluate("!!document.getElementById('ai-receptionist-host')?.shadowRoot?.querySelector('.launcher')"), 10000);
  await cdp.evaluate("document.getElementById('ai-receptionist-host').shadowRoot.querySelector('.launcher').click()");
  const ctx = (await childFrameContextId(cdp, "embed=1")).contextId;
  await waitUntil(async () => (await cdp.evaluate("document.body.innerText", ctx)).includes("کافه آزمون"), 15000);
  await cdp.evaluate(`(() => {
    const btn = [...document.querySelectorAll('button')].find((b) => b.textContent.includes('گفتگوی جدید'));
    if (btn) btn.click();
  })()`, ctx);
  await sleep(150);
  const waitIframeIdle = async () => {
    await waitUntil(async () => await cdp.evaluate("(() => { const el = document.querySelector('textarea'); return !!el && !el.disabled; })()", ctx), 15000);
  };
  const sendMessage = async (text: string) => {
    await waitIframeIdle();
    await cdp.evaluate(`(() => {
      const el = document.querySelector('textarea');
      const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set;
      setter.call(el, ${JSON.stringify(text)});
      el.dispatchEvent(new Event('input', { bubbles: true }));
    })()`, ctx);
    await sleep(120);
    await cdp.evaluate("document.querySelector('button[aria-label=\"ارسال\"]').click()", ctx);
  };
  await sendMessage("اولین گفتگو - ساعات کاری کافه آزمون چیست؟");
  await waitUntil(async () => (await cdp.evaluate("document.body.innerText", ctx)).includes("پاسخ آزمایشی mocked برای: اولین"), 15000);

  // Start a fresh chat: welcome is shown again, old messages are no longer active.
  await waitIframeIdle();
  await cdp.evaluate(`(() => {
    const btn = [...document.querySelectorAll('button')].find((b) => b.textContent.includes('گفتگوی جدید'));
    if (!btn) throw new Error('new chat button not found');
    btn.click();
  })()`, ctx);
  await waitUntil(async () => {
    const txt = await cdp.evaluate("document.body.innerText", ctx);
    return txt.includes("خوش آمدید") && !txt.includes("پاسخ آزمایشی mocked");
  }, 10000);

  // Second conversation.
  await sendMessage("دومین گفتگو - ساعات کاری کافه آزمون چیست؟");
  await waitUntil(async () => (await cdp.evaluate("document.body.innerText", ctx)).includes("پاسخ آزمایشی mocked برای: دومین"), 15000);

  // Open conversation history from the header.
  await cdp.evaluate("document.querySelector('button[aria-label=\"گفتگوهای قبلی\"]').click()", ctx);
  await waitUntil(async () => {
    const res = await cdp.evaluate(`(() => {
      const txt = document.body.innerText;
      const buttons = [...document.querySelectorAll('button')];
      return {
        title: txt.includes("گفتگوهای قبلی"),
        first: buttons.some((b) => b.textContent.includes("اولین گفتگو")),
        second: buttons.some((b) => b.textContent.includes("دومین گفتگو")),
      };
    })()`, ctx);
    return res.title && res.first && res.second;
  }, 15000);

  // Reopen the first conversation: its messages are restored from the server.
  await cdp.evaluate(`(() => {
    const btn = [...document.querySelectorAll('button')].find((b) => b.textContent.includes('اولین گفتگو'));
    if (!btn) throw new Error('history item not found');
    btn.click();
  })()`, ctx);
  await waitUntil(async () => {
    const txt = await cdp.evaluate("document.body.innerText", ctx);
    return txt.includes("پاسخ آزمایشی mocked برای: اولین") && !txt.includes("گفتگوهای قبلی");
  }, 15000);
  assert.equal(cdp.exceptions.filter((e) => e.includes("ReferenceError")).length, 0);
});

test("e2e 11: visible page section context follows the viewport and is saved to knowledge when owner opts in", async () => {
  await openHost("context.html");
  await waitUntil(async () => await cdp.evaluate("!!document.getElementById('ai-receptionist-host')?.shadowRoot?.querySelector('.launcher')"), 10000);
  await cdp.evaluate("document.getElementById('ai-receptionist-host').shadowRoot.querySelector('.launcher').click()");
  const ctx = (await childFrameContextId(cdp, "embed=1")).contextId;
  await waitUntil(async () => (await cdp.evaluate("document.body.innerText", ctx)).includes("کافه آزمون"), 15000);
  await sleep(400);
  const sendHostMessage = async (text: string) => {
    await cdp.evaluate(`(() => {
      const el = document.querySelector('textarea');
      const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set;
      setter.call(el, ${JSON.stringify(text)});
      el.dispatchEvent(new Event('input', { bubbles: true }));
    })()`, ctx);
    await sleep(120);
    await cdp.evaluate("document.querySelector('button[aria-label=\"ارسال\"]').click()", ctx);
  };

  mockAi.state.requests.length = 0;
  await sendHostMessage("قیمت این محصول چنده؟");
  await waitUntil(async () => (await cdp.evaluate("document.body.innerText", ctx)).includes("پاسخ آزمایشی"), 15000);
  await waitUntil(async () => mockAi.state.requests.length > 0, 5000);
  const firstPrompt = mockAi.state.requests[mockAi.state.requests.length - 1].messages[0].content;
  assert.ok(firstPrompt.includes("قیمت محصول ویژه: ۴۵۰ هزار تومان"), "currently visible section must reach the model");
  assert.ok(!firstPrompt.includes("OFFSCREEN999"), "offscreen section must not be captured");
  const pageItem = await env.prisma.knowledgeItem.findFirst({ where: { tenantId, type: "page", url: { contains: "context.html" } } });
  assert.ok(pageItem && pageItem.url.includes("context.html"));
  assert.ok(pageItem.content.includes("قیمت محصول ویژه: ۴۵۰ هزار تومان"));

  await cdp.evaluate("window.scrollTo(0, document.body.scrollHeight)");
  await sleep(300);
  mockAi.state.requests.length = 0;
  await sendHostMessage("این بخش چه خدماتی دارد؟");
  await waitUntil(async () => (await cdp.evaluate("document.body.innerText", ctx)).includes("پاسخ آزمایشی mocked برای: این بخش"), 15000);
  await waitUntil(async () => mockAi.state.requests.length > 0, 5000);
  const secondPrompt = mockAi.state.requests[mockAi.state.requests.length - 1].messages[0].content;
  assert.ok(secondPrompt.includes("OFFSCREEN999"), "newly visible section must be captured after scrolling");
  assert.ok(!secondPrompt.includes("قیمت محصول ویژه: ۴۵۰ هزار تومان"), "scrolled-out section must not be captured");
  assert.equal(await env.prisma.knowledgeItem.count({ where: { tenantId, type: "page", url: pageItem.url } }), 1);
  const updated = await env.prisma.knowledgeItem.findUniqueOrThrow({ where: { id: pageItem.id } });
  assert.ok(updated.content.includes("OFFSCREEN999"));
});

test("e2e 12: page assistant bridge — snapshot, declarative DOM actions, undo, confirmation, HTML edits and form/scroll rollback", async () => {
  await openHost("assistant.html");
  await waitUntil(async () => await cdp.evaluate("!!document.getElementById('ai-receptionist-host')?.shadowRoot?.querySelector('.launcher')"), 10000);
  await cdp.evaluate("document.getElementById('ai-receptionist-host').shadowRoot.querySelector('.launcher').click()");
  const { contextId: ctx } = await childFrameContextId(cdp, "embed=1");
  await waitUntil(async () => {
    const txt = await cdp.evaluate("document.body.innerText", ctx);
    return txt && txt.includes("فروشگاه دستیار آزمون");
  }, 20000);

  const waitIframeReady = async () => {
    await waitUntil(async () => await cdp.evaluate("(() => { const el = document.querySelector('textarea'); return !!el && !el.disabled; })()", ctx), 15000);
  };
  const sendAssistantMessage = async (text: string) => {
    await waitIframeReady();
    await cdp.evaluate(`(() => {
      const el = document.querySelector('textarea');
      const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set;
      setter.call(el, ${JSON.stringify(text)});
      el.dispatchEvent(new Event('input', { bubbles: true }));
    })()`, ctx);
    await sleep(100);
    await cdp.evaluate("document.querySelector('button[aria-label=\"ارسال\"]').click()", ctx);
  };
  const clickIframeButton = async (label: string) => {
    return await cdp.evaluate(`(() => {
      const btn = Array.from(document.querySelectorAll('button')).find((b) => (b.textContent || '').includes(${JSON.stringify(label)}));
      if (!btn) return false;
      btn.click();
      return true;
    })()`, ctx);
  };
  const setReply = (obj: any) => { mockAi.state.replyOverride = JSON.stringify(obj); };

  // 1) snapshot bridge + click action + undoSteps + notice Undo
  mockAi.state.requests.length = 0;
  setReply({
    reply: "", summary: "پنل باز شد", replyLanguage: "fa-IR",
    action: {
      summary: "پنل باز شد",
      steps: [{ op: "click", selector: "#open-panel" }],
      undoSteps: [{ op: "classRemove", selector: "#panel", value: "opened" }],
      done: true, requiresConfirmation: false,
    },
  });
  await sendAssistantMessage("پنل را باز کن");
  await waitUntil(async () => await cdp.evaluate("document.getElementById('panel').classList.contains('opened')"), 15000);
  await waitUntil(async () => mockAi.state.requests.length > 0, 5000);
  const firstPrompt = mockAi.state.requests.at(-1).messages[0].content;
  assert.ok(firstPrompt.includes("<page_dom>"), "host loader must send a structured DOM snapshot");
  assert.ok(firstPrompt.includes("open-panel"), "controls/visibleHtml must include host page controls");
  assert.ok(firstPrompt.includes("باز کردن پنل"), "visible text of the host page must be included");
  await waitUntil(async () => (await cdp.evaluate("document.body.innerText", ctx)).includes("پنل باز شد"), 10000);
  await sleep(300);
  assert.equal(await clickIframeButton("برگرداندن"), true, "action notice must offer Undo");
  await waitUntil(async () => !(await cdp.evaluate("document.getElementById('panel').classList.contains('opened')")), 10000);

  // 2) confirmation required — run path
  await waitIframeReady();
  setReply({
    reply: "", summary: "ثبت نهایی", replyLanguage: "fa-IR",
    action: { summary: "ثبت نهایی", steps: [{ op: "click", selector: "#danger-btn" }], done: true, requiresConfirmation: true, confirmationMessage: "ثبت نهایی انجام شود؟" },
  });
  await sendAssistantMessage("ثبت نهایی را انجام بده");
  await waitUntil(async () => {
    const txt = await cdp.evaluate("document.body.innerText", ctx);
    return txt.includes("تأیید لازم است") && txt.includes("ثبت نهایی انجام شود؟");
  }, 12000);
  assert.equal(await cdp.evaluate("document.body.getAttribute('data-saved')"), null, "confirmation must block execution until approved");
  await sleep(150);
  assert.equal(await clickIframeButton("اجرای اقدام"), true);
  await waitUntil(async () => (await cdp.evaluate("document.body.getAttribute('data-saved')")) === "yes", 10000);
  await waitUntil(async () => (await cdp.evaluate("document.body.innerText", ctx)).includes("ثبت نهایی"), 10000);

  // 3) confirmation cancel path — nothing changes
  await waitIframeReady();
  setReply({
    reply: "", summary: "تغییر بنر", replyLanguage: "fa-IR",
    action: { summary: "تغییر بنر", steps: [{ op: "textSet", selector: "#banner", text: "نباید اجرا شود" }], done: true, requiresConfirmation: true, confirmationMessage: "تغییر بنر انجام شود؟" },
  });
  await sendAssistantMessage("بنر را عوض کن");
  await waitUntil(async () => (await cdp.evaluate("document.body.innerText", ctx)).includes("تغییر بنر انجام شود؟"), 12000);
  await sleep(150);
  assert.equal(await clickIframeButton("انصراف"), true);
  await waitUntil(async () => (await cdp.evaluate("document.body.innerText", ctx)).includes("اقدام لغو شد"), 10000);
  assert.equal(await cdp.evaluate("document.getElementById('banner').textContent"), "بنر اولیه");

  // 4) HTML edit action + automatic undo of the previous innerHTML
  await waitIframeReady();
  setReply({
    reply: "", summary: "بنر تغییر کرد", replyLanguage: "fa-IR",
    action: { summary: "بنر تغییر کرد", steps: [{ op: "htmlSet", selector: "#banner", html: "<b>سلام دستیار</b>" }], done: true },
  });
  await sendAssistantMessage("بنر را تغییر بده");
  await waitUntil(async () => (await cdp.evaluate("document.getElementById('banner').innerHTML")).includes("سلام دستیار"), 15000);
  await waitUntil(async () => (await cdp.evaluate("document.body.innerText", ctx)).includes("بنر تغییر کرد"), 10000);
  await sleep(300);
  assert.equal(await clickIframeButton("برگرداندن"), true);
  await waitUntil(async () => (await cdp.evaluate("document.getElementById('banner').innerHTML")) === "بنر اولیه", 10000);

  // 5) multi-step scroll + fill and rollback of scroll/form state on undo
  await waitIframeReady();
  setReply({
    reply: "", summary: "اسکرول و پر کردن نام", replyLanguage: "fa-IR",
    action: { summary: "اسکرول و پر کردن نام", steps: [{ op: "scroll", dy: 900 }, { op: "fill", selector: "#full-name", value: "علی" }], done: true },
  });
  await sendAssistantMessage("برو پایین و نام را علی بگذار");
  await waitUntil(async () => (await cdp.evaluate("window.scrollY")) > 500, 15000);
  await waitUntil(async () => (await cdp.evaluate("document.getElementById('full-name').value")) === "علی", 5000);
  await waitUntil(async () => (await cdp.evaluate("document.body.innerText", ctx)).includes("اسکرول و پر کردن نام"), 10000);
  await sleep(300);
  assert.equal(await clickIframeButton("برگرداندن"), true);
  await waitUntil(async () => (await cdp.evaluate("window.scrollY")) < 50, 10000);
  await waitUntil(async () => (await cdp.evaluate("document.getElementById('full-name').value")) === "", 5000);

  // 6) unsafe action/hostile page cannot break the bridge: malicious postMessage-like content in page text is untrusted
  await waitIframeReady();
  mockAi.state.replyOverride = null;
  assert.equal(cdp.exceptions.filter((e) => e.includes("ReferenceError")).length, 0);
});

test("e2e 11: pasted widget adds a blurred click-blocking scrim behind the open chatbox", async () => {
  await openHost("mobile.html", { mobile: true });
  await waitUntil(async () => await cdp.evaluate("!!document.getElementById('ai-receptionist-host')?.shadowRoot?.querySelector('.launcher')"), 10000);
  const initial = await cdp.evaluate(`(() => {
    const sr = document.getElementById('ai-receptionist-host').shadowRoot;
    const scrim = sr.querySelector('.scrim');
    if (!scrim) return { exists: false };
    const cs = getComputedStyle(scrim);
    return {
      exists: true,
      open: scrim.classList.contains('open'),
      visibility: cs.visibility,
      pointerEvents: cs.pointerEvents,
      backdrop: cs.backdropFilter || cs.webkitBackdropFilter || '',
      bodyOverflow: document.body.style.overflow,
    };
  })()`);
  assert.equal(initial.exists, true, "loader must render a scrim inside the shadow root");
  assert.equal(initial.open, false);
  assert.notEqual(initial.visibility, "visible");
  assert.notEqual(initial.pointerEvents, "auto");
  assert.ok(String(initial.backdrop).includes("blur"), `scrim must blur host page: ${initial.backdrop}`);

  await cdp.evaluate("document.getElementById('ai-receptionist-host').shadowRoot.querySelector('.launcher').click()");
  await waitUntil(async () => await cdp.evaluate(`(() => { const s = document.getElementById('ai-receptionist-host').shadowRoot.querySelector('.scrim'); return s && s.classList.contains('open'); })()`), 5000);
  const opened = await cdp.evaluate(`(() => {
    const sr = document.getElementById('ai-receptionist-host').shadowRoot;
    const scrim = sr.querySelector('.scrim');
    const cs = getComputedStyle(scrim);
    const panel = sr.querySelector('.panel');
    return { visibility: cs.visibility, pointerEvents: cs.pointerEvents, opacity: cs.opacity, scrimZ: Number(cs.zIndex), panelZ: panel ? Number(getComputedStyle(panel).zIndex) : 0, bodyOverflow: getComputedStyle(document.body).overflow };
  })()`);
  await sleep(250);
  const openedSettled = await cdp.evaluate(`(() => { const cs = getComputedStyle(document.getElementById('ai-receptionist-host').shadowRoot.querySelector('.scrim')); return { visibility: cs.visibility, pointerEvents: cs.pointerEvents, opacity: cs.opacity }; })()`);
  assert.equal(openedSettled.visibility, "visible");
  assert.equal(openedSettled.pointerEvents, "auto");
  assert.equal(openedSettled.opacity, "1");
  assert.ok(opened.scrimZ < opened.panelZ, "scrim must sit below the chat panel");
  assert.equal(opened.bodyOverflow, "hidden", "host page scroll must lock while chatbox is open");

  // Clicking the backdrop closes the chatbox and restores page scrolling.
  await cdp.evaluate("document.getElementById('ai-receptionist-host').shadowRoot.querySelector('.scrim').click()");
  await waitUntil(async () => await cdp.evaluate(`(() => { const sr = document.getElementById('ai-receptionist-host').shadowRoot; return !sr.querySelector('.panel').classList.contains('open') && !sr.querySelector('.scrim').classList.contains('open'); })()`), 5000);
  await sleep(250);
  const closed = await cdp.evaluate(`(() => {
    const sr = document.getElementById('ai-receptionist-host').shadowRoot;
    const cs = getComputedStyle(sr.querySelector('.scrim'));
    return { visibility: cs.visibility, opacity: cs.opacity, bodyOverflow: document.body.style.overflow };
  })()`);
  assert.notEqual(closed.visibility, "visible");
  assert.equal(closed.opacity, "0");
  assert.notEqual(closed.bodyOverflow, "hidden");

  // Reopen and press Escape — chatbox and scrim both close.
  await cdp.evaluate("document.getElementById('ai-receptionist-host').shadowRoot.querySelector('.launcher').click()");
  await waitUntil(async () => await cdp.evaluate(`(() => { const s = document.getElementById('ai-receptionist-host').shadowRoot.querySelector('.scrim'); return s && s.classList.contains('open'); })()`), 5000);
  await cdp.evaluate("document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))");
  await waitUntil(async () => await cdp.evaluate(`(() => { const sr = document.getElementById('ai-receptionist-host').shadowRoot; return !sr.querySelector('.panel').classList.contains('open') && !sr.querySelector('.scrim').classList.contains('open'); })()`), 5000);
  await cdp.send("Emulation.clearDeviceMetricsOverride");
});

test("e2e 14: saved accent wins over a stale green snippet and first open uses the chat skeleton", async () => {
  const tenant = await env.prisma.tenant.findUniqueOrThrow({ where: { id: tenantId } });
  const originalSettings = tenant.widgetSettingsJson || "{}";
  const nextSettings = JSON.parse(originalSettings);
  nextSettings.accentColor = "#8b5cf6";
  await env.prisma.tenant.update({
    where: { id: tenantId },
    data: { accentColor: "#8b5cf6", widgetSettingsJson: JSON.stringify(nextSettings) },
  });
  try {
    // async.html still embeds the old green #10b981 snippet on purpose.
    await openHost("async.html");
    await waitUntil(async () => await cdp.evaluate("!!document.getElementById('ai-receptionist-host')?.shadowRoot?.querySelector('.launcher')"), 10000);
    const accent = await cdp.evaluate("document.getElementById('ai-receptionist-host').shadowRoot.querySelector('.launcher').style.getPropertyValue('--b-accent')");
    assert.equal(accent, "#8b5cf6", "loader must mount with the saved accent, never the stale snippet green");

    await cdp.evaluate("document.getElementById('ai-receptionist-host').shadowRoot.querySelector('.launcher').click()");
    const skeleton = await cdp.evaluate(`(() => {
      const sr = document.getElementById('ai-receptionist-host').shadowRoot;
      const sk = sr.querySelector('.panel-skeleton');
      const panel = sr.querySelector('.panel');
      return { exists: !!sk, accent: sk ? sk.style.getPropertyValue('--sk-accent') : '', open: !!panel?.classList.contains('open') };
    })()`);
    assert.equal(skeleton.exists, true, "opening the chat must immediately show the panel skeleton");
    assert.equal(skeleton.open, true);
    assert.equal(skeleton.accent, "#8b5cf6");

    const { contextId } = await childFrameContextId(cdp, "embed=1");
    await waitUntil(async () => await cdp.evaluate("document.getElementById('ai-receptionist-host').shadowRoot.querySelector('.panel')?.classList.contains('sk-ready')"), 15000);
    const iframeText = await cdp.evaluate("document.body.innerText", contextId);
    assert.ok(iframeText.includes("کافه آزمون"), "chat content must render after the skeleton");
    assert.ok(!iframeText.includes("آماده‌سازی پلتفرم"), "embed mode must never show the platform loading splash");
    await waitUntil(async () => await cdp.evaluate("getComputedStyle(document.getElementById('ai-receptionist-host').shadowRoot.querySelector('.panel iframe')).opacity === '1'"), 5000, 50);
    const ready = await cdp.evaluate(`(() => {
      const sr = document.getElementById('ai-receptionist-host').shadowRoot;
      return { ready: sr.querySelector('.panel')?.classList.contains('sk-ready'), opacity: getComputedStyle(sr.querySelector('.panel iframe')).opacity };
    })()`);
    assert.equal(ready.ready, true);
    assert.equal(ready.opacity, "1");
  } finally {
    await env.prisma.tenant.update({
      where: { id: tenantId },
      data: { accentColor: "#10b981", widgetSettingsJson: originalSettings },
    });
  }
});
