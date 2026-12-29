// Pluggable LLM provider layer with runtime SSRF validation, timeouts, retry
// with exponential backoff, circuit breaker and ordered fallback chain.
import { safeRequest, SafeHttpError, validateBaseUrl, isPrivateHostname, isPrivateIp } from "@/lib/safe-http";
import { decryptSecret } from "@/lib/crypto";
import { db } from "@/lib/db";
import { logger } from "@/lib/logger";

export { validateBaseUrl, isPrivateHostname, isPrivateIp };

export type ProviderType = "openai" | "anthropic" | "gemini" | "openrouter" | "custom" | "ollama" | "zai" | "opencode";

export interface LLMToolDefinition {
  name: string;
  description: string;
  /** JSON Schema for the tool arguments object. */
  parameters: Record<string, any>;
}

export interface LLMToolCall {
  id: string;
  name: string;
  /** JSON-encoded arguments object. */
  arguments: string;
}

export interface CallLLMOptions {
  temperature?: number;
  maxTokens?: number;
  timeoutMs?: number;
  /** Stable session identifier for providers that require one (OpenCode Console/Go). */
  sessionId?: string;
  tools?: LLMToolDefinition[];
  toolChoice?: "auto" | "none" | { name: string };
}

export interface AiProviderConfig {
  id: string;
  type: ProviderType;
  apiKey: string;
  baseUrl: string;
  model: string;
  timeoutMs?: number;
}

export interface LLMMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export interface LLMResult {
  content: string;
  tokens: number;
  model?: string;
  providerId?: string;
  toolCalls?: LLMToolCall[];
}

export class LLMError extends Error {
  code: string;
  status?: number;
  retryable: boolean;
  providerId?: string;
  constructor(message: string, code: string, opts: { status?: number; retryable?: boolean; providerId?: string } = {}) {
    super(message);
    this.code = code;
    this.status = opts.status;
    this.retryable = opts.retryable ?? false;
    this.providerId = opts.providerId;
  }
}

export const DEFAULT_BASE_URLS: Record<ProviderType, string> = {
  openai: "https://api.openai.com/v1",
  anthropic: "https://api.anthropic.com/v1",
  gemini: "https://generativelanguage.googleapis.com/v1beta",
  openrouter: "https://openrouter.ai/api/v1",
  custom: "",
  ollama: "http://127.0.0.1:11434/v1",
  zai: "https://api.z.ai/api/paas/v4",
  // OpenCode Console / Go (OpenAI-compatible). Pay-as-you-go can override to
  // https://opencode.ai/inference/openai/v1 with a custom base URL.
  opencode: "https://opencode.ai/inference/go/openai/v1",
};

function isOpenCodeInferenceUrl(url: string): boolean {
  try {
    const u = new URL(url);
    return u.protocol === "https:" && (u.hostname === "opencode.ai" || u.hostname.endsWith(".opencode.ai")) && u.pathname.startsWith("/inference/");
  } catch {
    return false;
  }
}

function openCodeSessionId(providerId?: string, explicit?: string): string {
  if (explicit && explicit.trim()) return explicit.trim().slice(0, 200);
  const safe = String(providerId || "default").replace(/[^A-Za-z0-9_-]/g, "").slice(0, 80) || "default";
  return `ses_botler_${safe}`;
}

export function defaultBaseUrl(type: string): string {
  return (DEFAULT_BASE_URLS as any)[type] || "";
}

export function timeoutMs(): number {
  const n = Number(process.env.LLM_TIMEOUT_MS || 20000);
  return Number.isFinite(n) ? Math.max(3000, Math.min(n, 60000)) : 20000;
}

const CIRCUIT_THRESHOLD = Math.max(1, Number(process.env.LLM_CIRCUIT_THRESHOLD || 3));
const CIRCUIT_OPEN_MS = Math.max(5000, Number(process.env.LLM_CIRCUIT_SECONDS || 60) * 1000);
const MAX_RETRIES = Math.max(0, Math.min(Number(process.env.LLM_MAX_RETRIES ?? 2), 4));

function parseJsonSafe(res: { text: string }, providerLabel: string): any {
  try {
    return JSON.parse(res.text);
  } catch {
    throw new LLMError(`${providerLabel} پاسخ JSON نامعتبر برگرداند`, "INVALID_RESPONSE", { retryable: true });
  }
}

function normalizeContent(raw: unknown): string {
  if (typeof raw === "string") return raw.trim();
  if (Array.isArray(raw)) {
    return raw.map((p: any) => (typeof p === "string" ? p : typeof p?.text === "string" ? p.text : "")).join("").trim();
  }
  return "";
}

function statusToError(label: string, status: number, body: string): LLMError {
  const retryable = status === 408 || status === 409 || status === 425 || status === 429 || status >= 500;
  let msg = `${label} API error ${status}`;
  if (status === 400 && /not a valid model|model.*not.*found|invalid model/i.test(body)) msg = "شناسه مدل انتخاب‌شده برای این ارائه‌دهنده معتبر نیست.";
  else if (status === 401 || status === 403) msg = "کلید API ارائه‌دهنده نامعتبر یا بدون دسترسی است.";
  else if (status === 429) msg = "سهمیه/نرخ ارائه‌دهنده موقتاً پر است.";
  else if (status >= 500) msg = "ارائه‌دهنده هوش مصنوعی موقتاً در دسترس نیست.";
  return new LLMError(msg, `PROVIDER_${status}`, { status, retryable });
}

async function providerRequest(url: string, init: { method: string; headers: Record<string, string>; body: string | Buffer | Uint8Array }, timeout: number, providerId: string) {
  try {
    return await safeRequest(url, { ...init, timeoutMs: timeout, maxBytes: 2 * 1024 * 1024 });
  } catch (e: any) {
    if (e instanceof SafeHttpError) {
      throw new LLMError(e.message, e.code, { retryable: e.retryable, status: e.status, providerId });
    }
    throw new LLMError(e?.message || "network error", "NETWORK_ERROR", { retryable: true, providerId });
  }
}

function normalizeToolArguments(raw: unknown): string {
  if (typeof raw === "string") return raw;
  try { return JSON.stringify(raw ?? {}); } catch { return "{}"; }
}

async function callOpenAICompatible(provider: AiProviderConfig, messages: LLMMessage[], opts: CallLLMOptions): Promise<LLMResult> {
  const base = (provider.baseUrl || defaultBaseUrl(provider.type === "custom" ? "openai" : provider.type) || defaultBaseUrl("openai")).replace(/\/+$/, "");
  const url = `${base}/chat/completions`;
  const payload: Record<string, any> = {
    model: provider.model,
    messages,
    temperature: opts.temperature ?? 0.4,
    max_tokens: opts.maxTokens ?? 700,
  };
  if (opts.tools && opts.tools.length) {
    payload.tools = opts.tools.map((t) => ({
      type: "function",
      function: { name: t.name, description: t.description, parameters: t.parameters },
    }));
    if (opts.toolChoice === "none") payload.tool_choice = "none";
    else if (opts.toolChoice && typeof opts.toolChoice === "object") {
      payload.tool_choice = { type: "function", function: { name: opts.toolChoice.name } };
    } else payload.tool_choice = "auto";
  }
  const body = JSON.stringify(payload);
  const headers: Record<string, string> = { "Content-Type": "application/json", Authorization: `Bearer ${provider.apiKey}` };
  if (isOpenCodeInferenceUrl(url)) {
    // OpenCode Go requires a stable per-conversation session header.
    headers["x-opencode-session"] = openCodeSessionId(provider.id, opts.sessionId);
    headers["User-Agent"] = "botler/0.2.0";
  }
  const res = await providerRequest(url, {
    method: "POST",
    headers,
    body,
  }, opts.timeoutMs || timeoutMs(), provider.id);
  if (res.status < 200 || res.status >= 300) throw statusToError("OpenAI-compatible", res.status, res.text);
  const data = parseJsonSafe(res, "OpenAI-compatible");
  const message = data?.choices?.[0]?.message || {};
  const content = normalizeContent(message.content);
  const rawToolCalls = Array.isArray(message.tool_calls) ? message.tool_calls : [];
  const toolCalls: LLMToolCall[] = rawToolCalls
    .map((t: any, i: number) => ({
      id: String(t?.id || `call_${i}`),
      name: String(t?.function?.name || t?.name || ""),
      arguments: normalizeToolArguments(t?.function?.arguments ?? t?.arguments),
    }))
    .filter((t: LLMToolCall) => !!t.name);
  if (!content && toolCalls.length === 0) throw new LLMError("پاسخ خالی از ارائه‌دهنده", "EMPTY_RESPONSE", { retryable: true });
  const inputEst = Math.ceil(messages.reduce((s, m) => s + m.content.length, 0) / 4);
  const extraChars = toolCalls.reduce((s, t) => s + t.name.length + t.arguments.length, 0);
  const tokens = typeof data?.usage?.total_tokens === "number" && data.usage.total_tokens > 0
    ? data.usage.total_tokens
    : inputEst + Math.ceil((content.length + extraChars) / 4);
  return { content, tokens, model: provider.model, providerId: provider.id, ...(toolCalls.length ? { toolCalls } : {}) };
}

async function callAnthropic(provider: AiProviderConfig, messages: LLMMessage[], opts: CallLLMOptions): Promise<LLMResult> {
  const base = (provider.baseUrl || defaultBaseUrl("anthropic")).replace(/\/+$/, "");
  const url = `${base}/messages`;
  const systemMsg = messages.filter((m) => m.role === "system").map((m) => m.content).join("\n\n");
  const convo = messages.filter((m) => m.role !== "system").map((m) => ({ role: m.role, content: m.content }));
  while (convo.length && convo[0].role === "assistant") convo.shift();
  const payload: Record<string, any> = {
    model: provider.model,
    max_tokens: opts.maxTokens ?? 700,
    temperature: opts.temperature ?? 0.4,
    system: systemMsg || undefined,
    messages: convo,
  };
  if (opts.tools && opts.tools.length) {
    payload.tools = opts.tools.map((t) => ({
      name: t.name,
      description: t.description,
      input_schema: t.parameters,
    }));
    if (opts.toolChoice === "none") payload.tool_choice = { type: "none" };
    else if (opts.toolChoice && typeof opts.toolChoice === "object") {
      payload.tool_choice = { type: "tool", name: opts.toolChoice.name };
    } else payload.tool_choice = { type: "auto" };
  }
  const body = JSON.stringify(payload);
  const res = await providerRequest(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-api-key": provider.apiKey, "anthropic-version": "2023-06-01" },
    body,
  }, opts.timeoutMs || timeoutMs(), provider.id);
  if (res.status < 200 || res.status >= 300) throw statusToError("Anthropic", res.status, res.text);
  const data = parseJsonSafe(res, "Anthropic");
  const blocks = Array.isArray(data?.content) ? data.content : [];
  const content = normalizeContent(blocks.filter((b: any) => b?.type === "text").map((b: any) => b?.text || "").join(""));
  const toolCalls: LLMToolCall[] = blocks
    .filter((b: any) => b?.type === "tool_use" && b?.name)
    .map((b: any, i: number) => ({
      id: String(b.id || `call_${i}`),
      name: String(b.name),
      arguments: normalizeToolArguments(b.input),
    }));
  if (!content && toolCalls.length === 0) throw new LLMError("پاسخ خالی از ارائه‌دهنده", "EMPTY_RESPONSE", { retryable: true });
  const extraChars = toolCalls.reduce((s, t) => s + t.name.length + t.arguments.length, 0);
  const tokens = (data?.usage?.input_tokens ?? 0) + (data?.usage?.output_tokens ?? Math.ceil((content.length + extraChars) / 4));
  return { content, tokens, model: provider.model, providerId: provider.id, ...(toolCalls.length ? { toolCalls } : {}) };
}

async function callGemini(provider: AiProviderConfig, messages: LLMMessage[], opts: CallLLMOptions): Promise<LLMResult> {
  const base = (provider.baseUrl || defaultBaseUrl("gemini")).replace(/\/+$/, "");
  const url = `${base}/models/${encodeURIComponent(provider.model)}:generateContent`;
  const systemMsg = messages.filter((m) => m.role === "system").map((m) => m.content).join("\n\n");
  const convo = messages.filter((m) => m.role !== "system").map((m) => ({ role: m.role === "assistant" ? "model" : "user", parts: [{ text: m.content }] }));
  while (convo.length && convo[0].role === "model") convo.shift();
  const body: any = {
    contents: convo,
    generationConfig: { temperature: opts.temperature ?? 0.4, maxOutputTokens: opts.maxTokens ?? 700 },
  };
  if (systemMsg) body.systemInstruction = { parts: [{ text: systemMsg }] };
  if (opts.tools && opts.tools.length) {
    body.tools = [{
      functionDeclarations: opts.tools.map((t) => ({
        name: t.name,
        description: t.description,
        parameters: t.parameters,
      })),
    }];
    if (opts.toolChoice === "none") body.toolConfig = { functionCallingConfig: { mode: "NONE" } };
    else if (opts.toolChoice && typeof opts.toolChoice === "object") {
      body.toolConfig = { functionCallingConfig: { mode: "ANY", allowedFunctionNames: [opts.toolChoice.name] } };
    } else body.toolConfig = { functionCallingConfig: { mode: "AUTO" } };
  }
  const res = await providerRequest(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": provider.apiKey },
    body: JSON.stringify(body),
  }, opts.timeoutMs || timeoutMs(), provider.id);
  if (res.status < 200 || res.status >= 300) throw statusToError("Gemini", res.status, res.text);
  const data = parseJsonSafe(res, "Gemini");
  const parts = data?.candidates?.[0]?.content?.parts || [];
  const content = normalizeContent(parts.map((p: any) => p?.text || "").join(""));
  const toolCalls: LLMToolCall[] = parts
    .filter((p: any) => p?.functionCall && p.functionCall.name)
    .map((p: any, i: number) => ({
      id: `call_${i}_${String(p.functionCall.name)}`,
      name: String(p.functionCall.name),
      arguments: normalizeToolArguments(p.functionCall.args),
    }));
  if (!content && toolCalls.length === 0) throw new LLMError("پاسخ خالی از ارائه‌دهنده", "EMPTY_RESPONSE", { retryable: true });
  const extraChars = toolCalls.reduce((s, t) => s + t.name.length + t.arguments.length, 0);
  const tokens = data?.usageMetadata?.totalTokenCount ?? Math.ceil((content.length + extraChars) / 4);
  return { content, tokens, model: provider.model, providerId: provider.id, ...(toolCalls.length ? { toolCalls } : {}) };
}

async function callProviderOnce(provider: AiProviderConfig, messages: LLMMessage[], opts: CallLLMOptions = {}): Promise<LLMResult> {
  switch (provider.type) {
    case "anthropic":
      return callAnthropic(provider, messages, opts);
    case "gemini":
      return callGemini(provider, messages, opts);
    case "openai":
    case "openrouter":
    case "custom":
    case "ollama":
    case "zai":
    case "opencode":
    default:
      return callOpenAICompatible(provider, messages, opts);
  }
}

function sleep(ms: number) { return new Promise((r) => setTimeout(r, ms)); }

async function markSuccess(providerId: string, model?: string) {
  if (!providerId || providerId === "test") return;
  try {
    await db.aiProvider.updateMany({
      where: { id: providerId },
      data: { failureCount: 0, circuitOpenUntil: null, healthState: "healthy", lastError: "", lastTestOk: true, lastTestedAt: new Date() },
    });
  } catch {}
}

async function markFailure(providerId: string, err: LLMError) {
  if (!providerId || providerId === "test") return;
  try {
    const p = await db.aiProvider.findUnique({ where: { id: providerId }, select: { failureCount: true } });
    const count = (p?.failureCount || 0) + 1;
    const openUntil = count >= CIRCUIT_THRESHOLD ? new Date(Date.now() + CIRCUIT_OPEN_MS) : null;
    await db.aiProvider.update({
      where: { id: providerId },
      data: {
        failureCount: count,
        lastError: (err.message || err.code).slice(0, 500),
        healthState: openUntil ? "down" : count >= 2 ? "degraded" : "healthy",
        circuitOpenUntil: openUntil,
        lastTestedAt: new Date(),
        lastTestOk: false,
      },
    }).catch(() => {});
  } catch {}
}

export function providerIsCircuitOpen(provider: AiProviderConfig & { circuitOpenUntil?: Date | null }): boolean {
  return !!provider.circuitOpenUntil && new Date(provider.circuitOpenUntil).getTime() > Date.now();
}

// Call a single provider with timeout/retry/backoff and health tracking.
export async function callProvider(provider: AiProviderConfig, messages: LLMMessage[], opts: CallLLMOptions & { retries?: number } = {}): Promise<LLMResult> {
  const maxRetries = opts.retries ?? MAX_RETRIES;
  let lastErr: LLMError | null = null;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      const result = await callProviderOnce(provider, messages, opts);
      await markSuccess(provider.id, result.model);
      return result;
    } catch (e: any) {
      const err = e instanceof LLMError ? e : new LLMError(e?.message || "provider error", "PROVIDER_ERROR", { retryable: true, providerId: provider.id });
      if (!err.providerId) err.providerId = provider.id;
      lastErr = err;
      if (!err.retryable || attempt === maxRetries) break;
      const delay = Math.min(4000, 250 * 2 ** attempt) + Math.floor(Math.random() * 100);
      await sleep(delay);
    }
  }
  await markFailure(provider.id, lastErr!);
  throw lastErr!;
}

// Legacy-compatible entry point: call a single provider (or throw AI_NOT_CONFIGURED).
export async function callLLM(provider: AiProviderConfig | null, messages: LLMMessage[], opts: CallLLMOptions = {}): Promise<LLMResult> {
  if (!provider) throw new LLMError("ارائه‌دهنده هوش مصنوعی پیکربندی نشده است", "AI_NOT_CONFIGURED", { retryable: false });
  return callProvider(provider, messages, opts);
}

// Ordered fallback chain with circuit breaker.
export async function callLLMWithFallback(
  chain: Array<AiProviderConfig & { name?: string; circuitOpenUntil?: Date | null }>,
  messages: LLMMessage[],
  opts: CallLLMOptions = {}
): Promise<LLMResult> {
  if (!chain.length) throw new LLMError("ارائه‌دهنده هوش مصنوعی پیکربندی نشده است", "AI_NOT_CONFIGURED", { retryable: false });
  const errors: string[] = [];
  for (const provider of chain) {
    if (providerIsCircuitOpen(provider)) {
      errors.push(`${provider.id}: circuit open`);
      continue;
    }
    try {
      return await callProvider(provider, messages, opts);
    } catch (e: any) {
      errors.push(`${provider.id}: ${e?.code || e?.message}`);
      logger.warn("provider attempt failed", { providerId: provider.id, type: provider.type, model: provider.model, error: e?.message, code: e?.code });
    }
  }
  throw new LLMError("سرویس هوش مصنوعی موقتاً در دسترس نیست. لطفاً کمی بعد تلاش کنید.", "AI_UNAVAILABLE", { retryable: false });
}

export async function getEmbeddings(provider: AiProviderConfig, inputs: string[], timeout = 20000): Promise<number[][]> {
  if (!inputs.length) return [];
  const clean = inputs.map((t) => String(t || "").slice(0, 8000));
  // Native Ollama endpoint fallback for ollama/custom providers whose base URL points at Ollama.
  const base = (provider.baseUrl || defaultBaseUrl(provider.type)).replace(/\/+$/, "");
  try {
    const res = await providerRequest(`${base}/embeddings`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${provider.apiKey}` },
      body: JSON.stringify({ model: provider.model, input: clean }),
    }, timeout, provider.id);
    if (res.status >= 200 && res.status < 300) {
      const data = parseJsonSafe(res, "Embeddings");
      const arr = data?.data;
      if (Array.isArray(arr) && arr.length === clean.length) {
        return arr.map((d: any) => (Array.isArray(d?.embedding) ? d.embedding : []));
      }
      if (Array.isArray(data?.embeddings)) return data.embeddings;
    } else if (res.status !== 404) {
      throw statusToError("Embeddings", res.status, res.text);
    }
  } catch (e) {
    if (e instanceof LLMError && !e.retryable && e.code === "SSRF_BLOCKED") throw e;
    // fall through to Ollama native endpoint
  }
  const root = base.replace(/\/v1$/, "");
  const res2 = await providerRequest(`${root}/api/embed`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ model: provider.model, input: clean }),
  }, timeout, provider.id);
  if (res2.status < 200 || res2.status >= 300) throw statusToError("Ollama embeddings", res2.status, res2.text);
  const data2 = parseJsonSafe(res2, "Ollama embeddings");
  if (Array.isArray(data2?.embeddings)) return data2.embeddings;
  if (Array.isArray(data2?.embedding)) return [data2.embedding];
  throw new LLMError("پاسخ embedding نامعتبر است", "INVALID_EMBEDDING", { retryable: false });
}

// OpenAI-compatible speech-to-text (/audio/transcriptions). Only called from
// the widget transcribe route for the platform-configured STT provider.
export async function transcribeAudio(
  provider: AiProviderConfig,
  audio: Buffer,
  mime: string,
  filename: string,
  opts: { model?: string; timeoutMs?: number } = {},
): Promise<{ text: string; model: string }> {
  const base = (provider.baseUrl || defaultBaseUrl(provider.type === "custom" ? "openai" : provider.type) || defaultBaseUrl("openai")).replace(/\/+$/, "");
  const url = `${base}/audio/transcriptions`;
  const model = (opts.model || provider.model || "whisper-1").trim().slice(0, 120);
  const boundary = `----botler${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`;
  const safeFilename = filename.replace(/[^\w.\-]/g, "_").slice(0, 80) || "voice.webm";
  const parts: Buffer[] = [];
  const field = (name: string, value: string) =>
    parts.push(Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="${name}"\r\n\r\n${value}\r\n`));
  field("model", model);
  field("response_format", "json");
  parts.push(Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${safeFilename}"\r\nContent-Type: ${mime}\r\n\r\n`));
  parts.push(audio);
  parts.push(Buffer.from(`\r\n--${boundary}--\r\n`));
  const body = Buffer.concat(parts);
  const res = await providerRequest(
    url,
    {
      method: "POST",
      headers: {
        "Content-Type": `multipart/form-data; boundary=${boundary}`,
        Authorization: `Bearer ${provider.apiKey}`,
      },
      body,
    },
    opts.timeoutMs || Math.max(timeoutMs(), 30000),
    provider.id,
  );
  if (res.status < 200 || res.status >= 300) throw statusToError("Speech-to-text", res.status, res.text);
  const data = parseJsonSafe(res, "Speech-to-text");
  const text = typeof data?.text === "string" ? data.text.trim() : "";
  if (!text) throw new LLMError("متن گفتار تشخیص داده نشد", "EMPTY_TRANSCRIPTION", { retryable: false, providerId: provider.id });
  return { text: text.slice(0, 4000), model };
}

export async function testProvider(provider: AiProviderConfig): Promise<{ ok: boolean; reply: string; error?: string }> {
  try {
    const messages: LLMMessage[] = [
      { role: "system", content: "You are a connection test. Reply with exactly: OK" },
      { role: "user", content: "ping" },
    ];
    // 96 tokens leaves room for reasoning models that emit reasoning_content before the answer.
    const result = await callProvider(provider, messages, { temperature: 0, maxTokens: 96, retries: 0 });
    return { ok: !!result.content, reply: result.content.slice(0, 200) };
  } catch (e: any) {
    return { ok: false, reply: "", error: e?.message || String(e) };
  }
}

export const PROVIDER_TYPES: { code: ProviderType; label: string; desc: string; defaultModel: string; needsBaseUrl: boolean; needsKey: boolean; supportsEmbeddings?: boolean }[] = [
  { code: "openai", label: "OpenAI", desc: "GPT-4o, GPT-4o-mini و مدل‌های OpenAI", defaultModel: "gpt-4o-mini", needsBaseUrl: false, needsKey: true, supportsEmbeddings: true },
  { code: "openrouter", label: "OpenRouter", desc: "دسترسی به مدل‌های متعدد از طریق OpenRouter", defaultModel: "openai/gpt-4o-mini", needsBaseUrl: false, needsKey: true, supportsEmbeddings: true },
  { code: "anthropic", label: "Anthropic (Claude)", desc: "Claude 3.5 Sonnet, Haiku", defaultModel: "claude-3-5-sonnet-20241022", needsBaseUrl: false, needsKey: true },
  { code: "gemini", label: "Google Gemini", desc: "Gemini 1.5/2.0 Flash و Pro", defaultModel: "gemini-1.5-flash", needsBaseUrl: false, needsKey: true, supportsEmbeddings: true },
  { code: "ollama", label: "Ollama (محلی / سازگار)", desc: "مدل‌های محلی Ollama یا endpoint سازگار", defaultModel: "llama3.1", needsBaseUrl: true, needsKey: false, supportsEmbeddings: true },
  { code: "custom", label: "سازگار با OpenAI (سفارشی)", desc: "هر endpoint سازگار با OpenAI", defaultModel: "gpt-4o-mini", needsBaseUrl: true, needsKey: true, supportsEmbeddings: true },
  { code: "zai", label: "Z.ai (کلید API)", desc: "ارائه‌دهنده Z.ai با کلید واقعی", defaultModel: "glm-4.6", needsBaseUrl: false, needsKey: true },
  { code: "opencode", label: "OpenCode (Go / Console)", desc: "OpenCode Console / Go (کلید oc_sk_...) — برای Pay-as-you-go آدرس پایه را به https://opencode.ai/inference/openai/v1 تغییر دهید", defaultModel: "glm-5.3-flash", needsBaseUrl: false, needsKey: true, supportsEmbeddings: true },
];
