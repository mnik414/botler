// Minimal Playwright-free Chrome DevTools Protocol driver used by E2E,
// visual-review and accessibility checks.
import { spawn, type ChildProcess } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export class CDP {
  ws: WebSocket;
  nextId = 1;
  pending = new Map<number, { resolve: (v: any) => void; reject: (e: any) => void }>();
  listeners = new Map<string, ((params: any) => void)[]>();
  contexts: any[] = [];
  exceptions: string[] = [];
  consoleErrors: string[] = [];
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
        if (msg.method === "Runtime.consoleAPICalled" && msg.params.type === "error") {
          const text = (msg.params.args || []).map((a: any) => a.value ?? a.description ?? "").join(" ");
          if (text && !/favicon|Failed to load resource/i.test(text)) this.consoleErrors.push(text);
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
      }, 25000);
    });
  }
  on(method: string, cb: (p: any) => void) { const arr = this.listeners.get(method) || []; arr.push(cb); this.listeners.set(method, arr); }
  async evaluate(expression: string, contextId?: number): Promise<any> {
    const res = await this.send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true, ...(contextId ? { contextId } : {}) });
    if (res.exceptionDetails) throw new Error("evaluate error: " + (res.exceptionDetails.exception?.description || res.exceptionDetails.text));
    return res.result?.value;
  }
  async waitFor(fn: () => Promise<any>, timeout = 15000, interval = 150): Promise<any> {
    const end = Date.now() + timeout;
    let lastErr: any;
    while (Date.now() < end) {
      try { const v = await fn(); if (v) return v; } catch (e) { lastErr = e; }
      await new Promise((r) => setTimeout(r, interval));
    }
    throw new Error("waitFor timed out" + (lastErr ? `: ${lastErr.message}` : ""));
  }
  async navigate(url: string) {
    this.contexts = [];
    this.exceptions = [];
    this.consoleErrors = [];
    await this.send("Page.navigate", { url });
    await this.waitFor(async () => (await this.evaluate("document.readyState")) === "complete", 20000);
  }
  async setViewport(width: number, height: number, mobile = false) {
    await this.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile });
  }
  async setCookie(name: string, value: string, url: string) {
    await this.send("Network.setCookie", { name, value, url, path: "/" });
  }
  async clearCookies() {
    await this.send("Network.clearBrowserCookies");
  }
  async click(selector: string, contextId?: number) {
    const ok = await this.evaluate(`(() => { const el = document.querySelector(${JSON.stringify(selector)}); if (!el) return false; el.click(); return true; })()`, contextId);
    if (!ok) throw new Error("click target not found: " + selector);
  }
  close() { try { this.ws.close(); } catch {} }
}

export interface ChromeSession {
  cdp: CDP;
  chrome: ChildProcess;
  close: () => Promise<void>;
}

export async function launchChrome(opts: { port?: number } = {}): Promise<ChromeSession> {
  const port = opts.port || 9400 + Math.floor(Math.random() * 400);
  const bin = process.env.CHROME_BIN || "google-chrome";
  const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), "botler-e2e-chrome-"));
  const chrome = spawn(bin, [
    "--headless=new", "--no-sandbox", "--disable-gpu", "--disable-dev-shm-usage",
    "--disable-site-isolation-trials", "--disable-features=IsolateOrigins,site-per-process",
    "--no-first-run", "--no-default-browser-check",
    `--remote-debugging-port=${port}`, `--user-data-dir=${profileDir}`, "about:blank",
  ], { stdio: "ignore" });
  let version: any = null;
  const deadline = Date.now() + 15000;
  while (Date.now() < deadline) {
    try { const r = await fetch(`http://127.0.0.1:${port}/json/version`); if (r.ok) { version = await r.json(); break; } } catch {}
    await new Promise((r) => setTimeout(r, 200));
  }
  if (!version) { try { chrome.kill("SIGKILL"); } catch {} throw new Error("Chrome failed to start"); }
  const tab = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: "PUT" })).json();
  const cdp = new CDP(tab.webSocketDebuggerUrl);
  await cdp.open();
  await cdp.send("Page.enable");
  await cdp.send("Runtime.enable");
  await cdp.send("Network.enable");
  await cdp.send("DOM.enable");
  await cdp.send("Log.enable").catch(() => {});
  return {
    cdp, chrome,
    close: async () => {
      cdp.close();
      try { chrome.kill("SIGKILL"); } catch {}
      await new Promise((r) => setTimeout(r, 150));
      try { fs.rmSync(profileDir, { recursive: true, force: true }); } catch {}
    },
  };
}

export async function setFileInput(cdp: CDP, selector: string, filePath: string) {
  const doc = await cdp.send("DOM.getDocument", { depth: -1 });
  const node = await cdp.send("DOM.querySelector", { nodeId: doc.root.nodeId, selector });
  if (!node?.nodeId) throw new Error("file input not found: " + selector);
  await cdp.send("DOM.setFileInputFiles", { nodeId: node.nodeId, files: [filePath] });
}
