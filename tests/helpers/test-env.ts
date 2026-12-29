// Shared test harness: temp SQLite DB + migrations, mock AI/website/channel
// servers, and the production standalone Next server.
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import http from "node:http";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";

export interface MockAiState {
  requests: any[];
  embeddings: any[];
  sendCalls: any[];
  failChat: boolean;
  replyOverride: string | null;
  toolCallsOverride: Array<{ id?: string; name: string; arguments?: any }> | null;
  failSend: boolean;
  setWebhookCalls: any[];
  sttCalls: any[];
  sttReplyText: string | null;
  failStt: boolean;
}

export interface MockAi {
  port: number;
  baseUrl: string;
  state: MockAiState;
  close: () => Promise<void>;
}

export async function startMockAi(): Promise<MockAi> {
  const state: MockAiState = { requests: [], embeddings: [], sendCalls: [], failChat: false, replyOverride: null, toolCallsOverride: null, failSend: false, setWebhookCalls: [], sttCalls: [], sttReplyText: null, failStt: false };
  const server = http.createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      const url = req.url || "";
      const send = (status: number, obj: any) => {
        res.writeHead(status, { "content-type": "application/json" });
        res.end(JSON.stringify(obj));
      };
      if (url.endsWith("/audio/transcriptions")) {
        state.sttCalls.push({ bytes: body.length });
        if (state.failStt) return send(500, { error: { message: "mock stt down" } });
        return send(200, { text: state.sttReplyText ?? "سلام این یک پیام صوتی آزمایشی است" });
      }
      let parsed: any = {};
      try { parsed = body ? JSON.parse(body) : {}; } catch {}
      if (url.endsWith("/chat/completions")) {
        state.requests.push(parsed);
        if (state.failChat || url.startsWith("/bad/")) return send(500, { error: { message: "mock provider down" } });
        const lastUser = [...(parsed.messages || [])].reverse().find((m: any) => m.role === "user")?.content || "";
        const toolNames: string[] = Array.isArray(parsed.tools)
          ? parsed.tools.map((t: any) => t?.function?.name || t?.name).filter(Boolean)
          : [];
        const toolResponse = (calls: Array<{ id?: string; name: string; arguments?: any }>) => {
          const tool_calls = calls.map((tc, i) => ({
            id: tc.id || `call_${i}`,
            type: "function",
            function: {
              name: tc.name,
              arguments: typeof tc.arguments === "string" ? tc.arguments : JSON.stringify(tc.arguments ?? {}),
            },
          }));
          return send(200, { choices: [{ message: { role: "assistant", content: "", tool_calls } }], usage: { total_tokens: 42 } });
        };
        if (state.toolCallsOverride !== null) {
          return toolResponse(state.toolCallsOverride);
        }
        // Backward-compatible auto tool simulation: when a test supplies an
        // action-plan replyOverride, route it through the same native tool calls
        // the production model uses.
        let overrideObj: any = null;
        if (state.replyOverride) {
          try { overrideObj = JSON.parse(state.replyOverride); } catch {}
        }
        if (overrideObj && toolNames.includes("request_visible_page") && !toolNames.includes("page_action") && (overrideObj.action !== undefined || overrideObj.steps)) {
          return toolResponse([{ id: "call_request_page", name: "request_visible_page", arguments: { reason: "action" } }]);
        }
        if (overrideObj && toolNames.includes("page_action")) {
          const args: any = {
            reply: typeof overrideObj.reply === "string" ? overrideObj.reply : "",
            summary: typeof overrideObj.summary === "string" ? overrideObj.summary : "",
            replyLanguage: typeof overrideObj.replyLanguage === "string" ? overrideObj.replyLanguage : "",
            action: overrideObj.action !== undefined ? overrideObj.action : null,
          };
          return toolResponse([{ id: "call_page_action", name: "page_action", arguments: args }]);
        }
        const content = state.replyOverride !== null ? state.replyOverride : /MOCK_FAIL/.test(lastUser) ? "" : `پاسخ آزمایشی mocked برای: ${String(lastUser).slice(0, 30)}`;
        return send(200, { choices: [{ message: { role: "assistant", content } }], usage: { total_tokens: 42 } });
      }
      if (url.endsWith("/embeddings")) {
        state.embeddings.push(parsed);
        const inputs: string[] = Array.isArray(parsed.input) ? parsed.input : [String(parsed.input || "")];
        const stop = new Set(["از","در","به","و","تا","هر","روز","است","هست","را","با","برای","این","آن","یک","چیست","کجاست","چیه","چطور","چقدر","من","تو","ما","شما","های","می","شود"]);
        const data = inputs.map((text, index) => {
          const vec = new Array(32).fill(0);
          const toks = String(text).toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, " ").split(/\s+/).filter((t) => t.length > 1 && !stop.has(t));
          for (const tok of toks) {
            let h = 2166136261;
            for (let i = 0; i < tok.length; i++) { h ^= tok.charCodeAt(i); h = Math.imul(h, 16777619); }
            vec[(h >>> 0) % 32] += 1;
          }
          const norm = Math.sqrt(vec.reduce((s, v) => s + v * v, 0)) || 1;
          return { index, embedding: vec.map((v) => v / norm) };
        });
        return send(200, { data });
      }
      if (/^\/bot[^/]+\/getMe/.test(url)) {
        if (url.includes("BAD")) return send(200, { ok: false, description: "Unauthorized" });
        return send(200, { ok: true, result: { id: 1, username: "mock_bot", first_name: "Mock" } });
      }
      if (/^\/bot[^/]+\/setWebhook/.test(url)) {
        state.setWebhookCalls.push({ url, body: parsed });
        if (url.includes("BAD")) return send(200, { ok: false, description: "Bad webhook" });
        return send(200, { ok: true, result: true });
      }
      if (/^\/bot[^/]+\/deleteWebhook/.test(url)) return send(200, { ok: true, result: true });
      if (/^\/bot[^/]+\/sendMessage/.test(url)) {
        state.sendCalls.push({ url, body: parsed });
        if (state.failSend) return send(200, { ok: false, description: "mock send failure" });
        return send(200, { ok: true, result: { message_id: state.sendCalls.length } });
      }
      return send(404, { ok: false, error: "not found" });
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
  const port = (server.address() as any).port;
  return { port, baseUrl: `http://127.0.0.1:${port}`, state, close: () => new Promise((r) => server.close(() => r())) };
}

export async function startMockSite(): Promise<{ url: string; port: number; close: () => Promise<void> }> {
  const server = http.createServer((req, res) => {
    const pathname = (req.url || "/").split("?")[0];
    if (pathname === "/robots.txt") {
      res.writeHead(200, { "content-type": "text/plain" });
      return res.end("User-agent: *\nDisallow: /private\n");
    }
    if (pathname === "/") {
      res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      return res.end(`<!doctype html><html lang="fa"><head><title>Mock Site</title></head><body><h1>کافه آزمایشی</h1><p>ساعات کاری ما هر روز از ۹ صبح تا ۱۰ شب است و پارکینگ رایگان داریم.</p><a href="/about">درباره ما</a><a href="/private">محرمانه</a></body></html>`);
    }
    if (pathname === "/about") {
      res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      return res.end(`<!doctype html><html lang="fa"><head><title>درباره ما</title></head><body><p>آدرس ما خیابان آزمون شماره ۱۲ است و ارسال رایگان داریم.</p></body></html>`);
    }
    if (pathname === "/private") {
      res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      return res.end(`<html><body><p>SECRET-PRIVATE-CONTENT should not be crawled because robots.txt disallows it.</p></body></html>`);
    }
    res.writeHead(404, { "content-type": "text/plain" });
    res.end("not found");
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
  const port = (server.address() as any).port;
  return { url: `http://127.0.0.1:${port}`, port, close: () => new Promise((r) => server.close(() => r())) };
}

export interface TestEnv {
  base: string;
  port: number;
  dbPath: string;
  dbUrl: string;
  receiptsDir: string;
  prisma: PrismaClient;
  proc: ChildProcess;
  logs: string[];
  mockAi: MockAi;
  mockSite: { url: string; port: number; close: () => Promise<void> };
  close: () => Promise<void>;
}

export async function startTestEnv(opts: { mockAi: MockAi; mockSite?: { url: string; port: number; close: () => Promise<void> }; extraEnv?: Record<string, string>; setupDb?: (prisma: PrismaClient, ctx: { receiptsDir: string; dbPath: string }) => Promise<void> } ): Promise<TestEnv> {
  const standalone = path.resolve(process.cwd(), ".next/standalone/server.js");
  if (!fs.existsSync(standalone)) throw new Error("Production build not found. Run `npm run build` before integration tests.");
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "butler-it-"));
  const dbPath = path.join(tmpDir, "test.db");
  const dbUrl = `file:${dbPath}`;
  const receiptsDir = path.join(tmpDir, "receipts");
  const migrate = spawnSync("npx", ["prisma", "migrate", "deploy"], {
    env: { ...process.env, DATABASE_URL: dbUrl },
    encoding: "utf8",
  });
  if (migrate.status !== 0) throw new Error("migrate deploy failed: " + migrate.stderr + migrate.stdout);

  const prisma = new PrismaClient({ datasourceUrl: dbUrl });
  // Seed base plans from the seed catalogue (runtime reads plans only from DB).
  const { PLAN_SEED } = await import("../../prisma/seed-data");
  for (const p of PLAN_SEED) {
    await prisma.plan.upsert({
      where: { code: p.code },
      create: {
        code: p.code, slug: p.slug, name: p.name, nameEn: p.nameEn, description: p.description,
        priceMonthly: p.priceMonthly, originalPrice: p.originalPrice, billingPeriod: p.billingPeriod,
        customPeriodDays: p.customPeriodDays, trialEnabled: p.trialEnabled, isActive: p.isActive,
        isPublic: p.isPublic, selfServe: p.selfServe, sortOrder: p.sortOrder, ctaText: p.ctaText,
        messageLimit: p.messageLimit, conversationLimit: p.conversationLimit, voiceMinutes: p.voiceMinutes,
        tokenLimit: p.tokenLimit, knowledgeItemsLimit: p.knowledgeItemsLimit, knowledgeStorageMb: p.knowledgeStorageMb,
        channelsLimit: p.channelsLimit, operatorsLimit: p.operatorsLimit, domainsLimit: p.domainsLimit,
        uploadSizeMb: p.uploadSizeMb, featuresJson: p.featuresJson, featureFlagsJson: p.featureFlagsJson, popular: p.popular,
      },
      update: {},
    });
  }
  if (opts.setupDb) await opts.setupDb(prisma, { receiptsDir, dbPath });

  const port = 3400 + Math.floor(Math.random() * 2000);
  const base = `http://127.0.0.1:${port}`;
  const logs: string[] = [];
  const proc = spawn(process.execPath, [standalone], {
    cwd: process.cwd(),
    env: {
      ...process.env,
      NODE_ENV: "production",
      PORT: String(port),
      HOSTNAME: "127.0.0.1",
      DATABASE_URL: dbUrl,
      JWT_SECRET: "integration-test-jwt-secret-0123456789abcdef0123456789",
      SECRETS_ENCRYPTION_KEY: "integration-test-enc-key-0123456789abcdef0123456789",
      WIDGET_SIGNING_KEY: "integration-test-widget-key-0123456789abcdef",
      NEXT_PUBLIC_BASE_URL: base,
      TRUSTED_PROXY_COUNT: "1",
      ALLOW_PRIVATE_AI_BASE_URL: "1",
      CRAWLER_ALLOW_PRIVATE: "1",
      TELEGRAM_API_BASE: opts.mockAi.baseUrl,
      BALE_API_BASE: opts.mockAi.baseUrl,
      LLM_MAX_RETRIES: "1",
      LLM_CIRCUIT_THRESHOLD: "2",
      RECEIPTS_DIR: receiptsDir,
      ...(opts.extraEnv || {}),
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  proc.stdout?.on("data", (d) => logs.push(String(d)));
  proc.stderr?.on("data", (d) => logs.push(String(d)));

  const deadline = Date.now() + 30_000;
  let ready = false;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${base}/api/health`);
      if (res.ok) { ready = true; break; }
    } catch {}
    if (proc.exitCode !== null) break;
    await new Promise((r) => setTimeout(r, 250));
  }
  if (!ready) {
    proc.kill("SIGKILL");
    throw new Error("Server did not become ready. Logs:\n" + logs.join("").slice(-4000));
  }
  return {
    base, port, dbPath, dbUrl, receiptsDir, prisma, proc, logs,
    mockAi: opts.mockAi,
    mockSite: opts.mockSite || { url: "", port: 0, close: async () => {} },
    close: async () => {
      try { proc.kill("SIGTERM"); } catch {}
      await new Promise((r) => setTimeout(r, 400));
      try { if (proc.exitCode === null) proc.kill("SIGKILL"); } catch {}
      await prisma.$disconnect().catch(() => {});
      try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch {}
    },
  };
}

export function totpNow(secret: string): string {
  const B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = 0, value = 0; const bytes: number[] = [];
  for (const ch of secret.replace(/=+$/g, "").toUpperCase()) {
    const idx = B32.indexOf(ch);
    if (idx < 0) continue;
    value = (value << 5) | idx; bits += 5;
    if (bits >= 8) { bytes.push((value >>> (bits - 8)) & 255); bits -= 8; }
  }
  const counter = Math.floor(Date.now() / 30000);
  const buf = Buffer.alloc(8);
  buf.writeUInt32BE(Math.floor(counter / 0x100000000), 0); buf.writeUInt32BE(counter >>> 0, 4);
  const mac = crypto.createHmac("sha1", Buffer.from(bytes)).update(buf).digest();
  const off = mac[mac.length - 1] & 0x0f;
  const code = (((mac[off] & 0x7f) << 24) | (mac[off + 1] << 16) | (mac[off + 2] << 8) | mac[off + 3]) % 1000000;
  return String(code).padStart(6, "0");
}

export async function seedAdmin(prisma: PrismaClient, email = "admin@test.local", password = "AdminPass123!") {
  const hash = await bcrypt.hash(password, 4);
  return prisma.user.create({
    data: { email, name: "Test Admin", passwordHash: hash, role: "super_admin", emailVerifiedAt: new Date() },
  });
}

let ipCounter = 10;
export function nextIp(): string {
  ipCounter++;
  return `203.0.113.${(ipCounter % 200) + 1}`;
}

export class TestClient {
  base: string;
  ip: string;
  token = "";
  csrf = "";
  constructor(base: string, ip = nextIp()) { this.base = base; this.ip = ip; }
  cookieHeader(): string {
    return [this.token ? `token=${this.token}` : "", this.csrf ? `csrf=${this.csrf}` : ""].filter(Boolean).join("; ");
  }
  async raw(path: string, opts: { method?: string; body?: any; headers?: Record<string, string>; form?: FormData; ip?: string; redirect?: RequestRedirect } = {}) {
    const headers: Record<string, string> = {
      "x-forwarded-for": opts.ip || this.ip,
      ...(this.cookieHeader() ? { cookie: this.cookieHeader() } : {}),
      ...(this.csrf ? { "x-csrf-token": this.csrf } : {}),
      ...(opts.headers || {}),
    };
    let body: any;
    if (opts.form) body = opts.form;
    else if (opts.body !== undefined) { headers["content-type"] = headers["content-type"] || "application/json"; body = typeof opts.body === "string" ? opts.body : JSON.stringify(opts.body); }
    const res = await fetch(this.base + path, { method: opts.method || (body !== undefined ? "POST" : "GET"), headers, body, redirect: opts.redirect || "manual" });
    const setCookies = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
    for (const sc of setCookies) {
      const [pair] = sc.split(";");
      const [k, ...v] = pair.split("=");
      const val = v.join("=");
      if (k === "token") this.token = val;
      if (k === "csrf") this.csrf = val;
    }
    const text = await res.text();
    let json: any = null;
    try { json = JSON.parse(text); } catch {}
    return { status: res.status, headers: res.headers, text, json };
  }
  get(path: string, opts: any = {}) { return this.raw(path, { ...opts, method: "GET" }); }
  post(path: string, body: any, opts: any = {}) { return this.raw(path, { ...opts, method: "POST", body }); }
  patch(path: string, body: any, opts: any = {}) { return this.raw(path, { ...opts, method: "PATCH", body }); }
  delete(path: string, opts: any = {}) { return this.raw(path, { ...opts, method: "DELETE" }); }
  async login(email: string, password: string, totp?: string) {
    return this.post("/api/auth/login", { email, password, ...(totp ? { totp } : {}) });
  }
  async loginAdmin(email: string, password: string) {
    const r = await this.login(email, password);
    if (r.status !== 200) throw new Error(`admin login failed: ${r.status} ${r.text}`);
    return r;
  }
}

export async function uploadFile(client: TestClient, token: string, filePath: string, opts: { tenantId: string; title?: string; type?: string; filename?: string } = {} as any) {
  const buf = fs.readFileSync(filePath);
  const form = new FormData();
  form.append("tenantId", opts.tenantId);
  form.append("title", opts.title || path.basename(filePath));
  if (opts.type) form.append("type", opts.type);
  form.append("file", new Blob([new Uint8Array(buf)]), opts.filename || path.basename(filePath));
  return client.raw("/api/knowledge/upload", { method: "POST", form });
}

export async function waitFor<T>(fn: () => Promise<T | null | undefined | false>, timeoutMs = 15000, intervalMs = 150): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const v = await fn();
    if (v) return v as T;
    await new Promise((r) => setTimeout(r, intervalMs));
  }
  throw new Error("waitFor timed out");
}
