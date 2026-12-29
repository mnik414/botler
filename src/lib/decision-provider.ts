// Cheap decision-model integration (Gemini Decision 2, Jev, etc.) using the
// Decisions API variants exposed by OpenCode Go/Console, OpenRouter, Google AI
// Studio and OpenAI-compatible gateways.
import { db } from "@/lib/db";
import { decryptSecret } from "@/lib/crypto";
import { logger } from "@/lib/logger";
import { safeRequest, SafeHttpError } from "@/lib/safe-http";
import { isDecisionModelName } from "@/lib/decision-models";

export interface DecisionProvider {
  id: string;
  type: string;
  apiKey: string;
  baseUrl: string;
  model: string;
}

export interface DecisionQuestion {
  type: "noul" | "choice" | "score";
  instructions: string;
  criteria?: Record<string, string> | string[];
}

export interface DecisionAnswer {
  type: "noul" | "choice" | "score" | "refusal" | string;
  noul?: number;
  choice?: string;
  score?: number;
  confidence?: number;
  probabilities?: Record<string, number> | Array<{ value?: string | number; probability?: number }>;
}

export interface DecisionResponse {
  answers: Record<string, DecisionAnswer>;
  tokens: number;
  model: string;
  providerId: string;
}

export class DecisionError extends Error {
  code: string;
  status?: number;
  constructor(message: string, code = "DECISION_ERROR", status?: number) {
    super(message);
    this.name = "DecisionError";
    this.code = code;
    this.status = status;
  }
}

function defaultBase(type: string): string {
  switch (type) {
    case "opencode": return "https://opencode.ai/inference/go/openai/v1";
    case "openrouter": return "https://openrouter.ai/api/v1";
    case "gemini": return "https://generativelanguage.googleapis.com/v1beta";
    case "openai": return "https://api.openai.com/v1";
    default: return "";
  }
}

export function decisionApiSupported(provider: Pick<DecisionProvider, "type">): boolean {
  return ["opencode", "openrouter", "gemini", "openai", "custom"].includes(provider.type);
}

function decryptProvider(p: any): DecisionProvider | null {
  if (!p || !decisionApiSupported(p)) return null;
  const apiKey = decryptSecret(p.apiKey || "");
  if (!apiKey && p.type !== "ollama") return null;
  return {
    id: p.id,
    type: p.type,
    apiKey,
    baseUrl: (p.baseUrl || defaultBase(p.type)).replace(/\/+$/, ""),
    model: String(p.model || "").trim(),
  };
}

/**
 * Resolve the decision provider for a tenant:
 * 1) explicit Agent.decisionProviderId (active, owned by tenant or global)
 * 2) auto-detected active tenant/global provider whose model looks like a decision model.
 */
export async function resolveDecisionProvider(tenantId: string): Promise<DecisionProvider | null> {
  const agent = await db.agent.findUnique({
    where: { tenantId },
    select: { decisionProviderId: true },
  }).catch(() => null);
  if (agent?.decisionProviderId) {
    const p = await db.aiProvider.findUnique({ where: { id: agent.decisionProviderId } }).catch(() => null);
    if (p && p.isActive && (p.isGlobal || p.tenantId === tenantId)) {
      const cfg = decryptProvider(p);
      if (cfg) return cfg;
    } else if (p) {
      logger.warn("decision provider unavailable/inactive — falling back", { tenantId, providerId: p.id });
    }
  }
  const providers = await db.aiProvider.findMany({
    where: { isActive: true, OR: [{ tenantId }, { isGlobal: true }] },
    orderBy: [{ priority: "desc" }, { createdAt: "asc" }],
    take: 50,
  }).catch(() => []);
  const auto = providers.find((p) => isDecisionModelName(p.model) && decisionApiSupported(p));
  return auto ? decryptProvider(auto) : null;
}

function questionTextWithCriteria(q: DecisionQuestion): string {
  let instructions = String(q.instructions || "").trim();
  if (q.type === "noul" && q.criteria && !Array.isArray(q.criteria)) {
    const c = q.criteria as Record<string, string>;
    const yes = c.true ?? c.true_description ?? c.yes;
    const no = c.false ?? c.false_description ?? c.no;
    if (yes || no) {
      instructions += `\nTrue means: ${yes || "the statement holds"}.\nFalse means: ${no || "the statement does not hold"}.`;
    }
  }
  return instructions;
}

function openAiQuestion(name: string, q: DecisionQuestion): Record<string, unknown> {
  const instructions = questionTextWithCriteria(q);
  if (q.type === "noul") {
    return { type: "predicate", name, instructions };
  }
  if (q.type === "choice") {
    const criteria = q.criteria && !Array.isArray(q.criteria) ? q.criteria : {};
    return {
      type: "choice",
      name,
      instructions,
      choices: Object.entries(criteria).map(([value, description]) => ({ value, description: String(description || "") })),
    };
  }
  const levels = Array.isArray(q.criteria) ? q.criteria : [];
  return {
    type: "score",
    name,
    instructions,
    levels: levels.map((description, i) => ({ label: String(i + 1), description: String(description || "") })),
  };
}

function normalizeOpenAiAnswers(answers: any): Record<string, DecisionAnswer> {
  const out: Record<string, DecisionAnswer> = {};
  if (Array.isArray(answers)) {
    for (const a of answers) {
      if (!a || typeof a !== "object") continue;
      const name = typeof a.name === "string" ? a.name : "";
      if (!name) continue;
      if (a.type === "refusal") {
        out[name] = { type: "refusal", confidence: typeof a.confidence === "number" ? a.confidence : undefined };
      } else if (a.type === "predicate" || a.type === "noul") {
        const noul = typeof a.probability === "number" ? a.probability : typeof a.noul === "number" ? a.noul : undefined;
        out[name] = {
          type: "noul",
          ...(typeof noul === "number" ? { noul } : {}),
          ...(typeof a.confidence === "number" ? { confidence: a.confidence } : {}),
        };
      } else if (a.type === "choice") {
        out[name] = {
          type: "choice",
          ...(typeof a.choice === "string" ? { choice: a.choice } : {}),
          ...(a.probabilities !== undefined ? { probabilities: a.probabilities } : {}),
          ...(typeof a.confidence === "number" ? { confidence: a.confidence } : {}),
        };
      } else if (a.type === "score") {
        out[name] = {
          type: "score",
          ...(typeof a.score === "number" ? { score: a.score } : {}),
          ...(a.probabilities !== undefined ? { probabilities: a.probabilities } : {}),
          ...(typeof a.confidence === "number" ? { confidence: a.confidence } : {}),
        };
      }
    }
  } else if (answers && typeof answers === "object") {
    for (const [name, a] of Object.entries(answers)) {
      if (!a || typeof a !== "object") continue;
      out[name] = a as DecisionAnswer;
    }
  }
  return out;
}

function extractTokens(usage: any): number {
  if (!usage || typeof usage !== "object") return 0;
  for (const k of ["total_tokens", "total_input_tokens", "input_tokens"]) {
    if (typeof usage[k] === "number" && usage[k] > 0) return Math.round(usage[k]);
  }
  return 0;
}

export async function callDecisionProvider(
  provider: DecisionProvider,
  input: string,
  questions: Record<string, DecisionQuestion>,
  opts: { timeoutMs?: number } = {},
): Promise<DecisionResponse> {
  if (!decisionApiSupported(provider)) {
    throw new DecisionError("این نوع ارائه‌دهنده از Decisions API پشتیبانی نمی‌کند", "DECISION_UNSUPPORTED");
  }
  const base = (provider.baseUrl || defaultBase(provider.type)).replace(/\/+$/, "");
  const url = /\/decisions$/.test(base) ? base : `${base}/decisions`;
  const model = provider.model || "";
  if (!model) throw new DecisionError("مدل تصمیم‌گیری مشخص نشده است", "DECISION_MODEL_MISSING");

  const headers: Record<string, string> = { "Content-Type": "application/json" };
  let body: Record<string, unknown>;
  let format: "openai" | "map";
  const mapQuestions: Record<string, unknown> = {};
  for (const [name, q] of Object.entries(questions)) {
    if (q.type === "noul") {
      mapQuestions[name] = { type: "noul", instructions: questionTextWithCriteria(q) };
    } else {
      mapQuestions[name] = q;
    }
  }

  if (provider.type === "gemini") {
    headers["x-goog-api-key"] = provider.apiKey;
    body = { model, input, questions: mapQuestions };
    format = "map";
  } else if (provider.type === "openrouter") {
    headers["Authorization"] = `Bearer ${provider.apiKey}`;
    body = { model, state: input, questions: mapQuestions };
    format = "map";
  } else if (provider.type === "openai") {
    headers["Authorization"] = `Bearer ${provider.apiKey}`;
    body = {
      model,
      input,
      questions: Object.entries(questions).map(([name, q]) => openAiQuestion(name, q)),
    };
    format = "openai";
  } else if (provider.type === "opencode") {
    headers["Authorization"] = `Bearer ${provider.apiKey}`;
    body = {
      model,
      input,
      questions: Object.entries(questions).map(([name, q]) => openAiQuestion(name, q)),
    };
    format = "openai";
  } else {
    // custom OpenAI-compatible gateway exposing /decisions
    headers["Authorization"] = `Bearer ${provider.apiKey}`;
    body = {
      model,
      input,
      questions: Object.entries(questions).map(([name, q]) => openAiQuestion(name, q)),
    };
    format = "openai";
  }

  let res;
  try {
    res = await safeRequest(url, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
      timeoutMs: Math.max(3000, opts.timeoutMs || 8000),
      maxBytes: 512 * 1024,
    });
  } catch (e: any) {
    if (e instanceof SafeHttpError) throw new DecisionError(e.message, e.code, e.status);
    throw new DecisionError(e?.message || "خطای شبکه در مدل تصمیم‌گیری", "DECISION_NETWORK");
  }
  if (res.status < 200 || res.status >= 300) {
    let message = `Decisions API error ${res.status}`;
    try {
      const err = JSON.parse(res.text);
      const m = err?.error?.message || err?.message || err?.type;
      if (m) message = String(m);
    } catch {}
    throw new DecisionError(message.slice(0, 500), `DECISION_${res.status}`, res.status);
  }
  let data: any;
  try { data = JSON.parse(res.text); } catch {
    throw new DecisionError("پاسخ Decisions API نامعتبر است", "DECISION_INVALID_RESPONSE");
  }
  const answers = normalizeOpenAiAnswers(format === "openai" ? data?.answers : data?.answers);
  if (!answers || Object.keys(answers).length === 0) {
    throw new DecisionError("پاسخ Decisions API خالی است", "DECISION_EMPTY_RESPONSE");
  }
  return {
    answers,
    tokens: extractTokens(data?.usage),
    model: typeof data?.model === "string" && data.model ? data.model : model,
    providerId: provider.id,
  };
}

export interface PageActionDecision {
  probability: number;
  confidence?: number;
  tokens: number;
  model: string;
  providerId: string;
}

export async function decidePageAction(provider: DecisionProvider, message: string): Promise<PageActionDecision | null> {
  const res = await callDecisionProvider(
    provider,
    String(message || "").slice(0, 4000),
    {
      is_page_action: {
        type: "noul",
        instructions:
          "The input is a user's message to a website assistant. Does the user ask the assistant to perform or continue an action on the current web page? Examples of actions: click/tap an element, scroll, fill or type in a form field, select an option, check a checkbox, open/close a menu/tab/modal, edit HTML/text/style, add/remove/hide an element, or continue such a task. Answer true for any such action request. Answer false for normal informational questions (pricing, hours, services, diet/plan questions), greetings, or general chat that do not ask to interact with the page.",
        criteria: {
          true_description: "The user explicitly asks to interact with or modify something on the current web page (click, scroll, fill, select, open/close, edit, remove, hide, etc.).",
          false_description: "The user is asking a question, greeting, discussing business/services/prices/plans, or otherwise requesting information only.",
        },
      },
    },
    { timeoutMs: 8000 },
  );
  const a = res.answers.is_page_action;
  if (!a || a.type === "refusal" || typeof a.noul !== "number") return null;
  return {
    probability: Math.max(0, Math.min(1, a.noul)),
    confidence: typeof a.confidence === "number" ? a.confidence : undefined,
    tokens: res.tokens,
    model: res.model,
    providerId: res.providerId,
  };
}

export interface PlacementDecision {
  choice: string;
  confidence?: number;
  tokens: number;
  model: string;
  providerId: string;
}

export async function decidePlacementCorner(
  provider: DecisionProvider,
  input: string,
  choices: Record<string, string>,
): Promise<PlacementDecision | null> {
  const res = await callDecisionProvider(
    provider,
    input,
    {
      placement_corner: {
        type: "choice",
        instructions:
          "Choose the best corner for placing a floating assistant button on this web page. Avoid fixed UI elements, controls, and important content; prefer the side stated as preferred when clear. The choices are corner IDs: top-left, top-right, bottom-left, bottom-right (or candidate IDs/labels in the state). Pick the single best option.",
        criteria: choices,
      },
    },
    { timeoutMs: 8000 },
  );
  const a = res.answers.placement_corner;
  if (!a || a.type === "refusal" || typeof a.choice !== "string" || !a.choice) return null;
  return {
    choice: a.choice,
    confidence: typeof a.confidence === "number" ? a.confidence : undefined,
    tokens: res.tokens,
    model: res.model,
    providerId: res.providerId,
  };
}

export async function testDecisionProvider(provider: DecisionProvider): Promise<{ ok: boolean; reply: string; error?: string }> {
  try {
    const res = await callDecisionProvider(
      provider,
      "This is a connectivity test for a decision model.",
      {
        connectivity_test: {
          type: "noul",
          instructions: "Is this message a connectivity test for a decision model?",
        },
      },
      { timeoutMs: 10000 },
    );
    const a = res.answers.connectivity_test;
    const p = a && typeof a.noul === "number" ? a.noul : null;
    if (p === null) return { ok: false, reply: "", error: "پاسخ مدل تصمیم‌گیری نامعتبر است" };
    return { ok: true, reply: `Decision API OK — p=${p.toFixed(2)} (${res.model || provider.model})` };
  } catch (e: any) {
    return { ok: false, reply: "", error: e?.message || String(e) };
  }
}
