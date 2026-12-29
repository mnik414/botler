// Shared page-assistant protocol: policy, DOM snapshot shape, declarative
// action steps and strict validators. Safe to import on both server and client
// (no Node-only imports). The host-page loader mirrors the op allow-list and
// HTML safety rules in vanilla JS — keep both in sync (see
// tests/unit.test.ts for the shared-constant checks).

export interface AssistantPolicy {
  actionsEnabled: boolean;
  allowHtmlEdits: boolean;
  voiceInputEnabled: boolean;
  voiceReadAloudEnabled: boolean;
  /** Strictly capture only elements/text currently visible in the viewport. */
  visibleOnly: boolean;
  maxActionsPerTurn: number;
  maxStepsPerAction: number;
  timeoutMs: number;
  maxSnapshotChars: number;
  maxTextChars: number;
}

export const ASSISTANT_LIMITS = {
  maxActionsPerTurn: 10,
  defaultMaxActionsPerTurn: 4,
  maxStepsPerAction: 30,
  defaultMaxStepsPerAction: 12,
  minTimeoutMs: 1000,
  maxTimeoutMs: 30000,
  defaultTimeoutMs: 6000,
  minSnapshotChars: 4000,
  maxSnapshotChars: 30000,
  defaultSnapshotChars: 8000,
  minTextChars: 1000,
  maxTextChars: 12000,
  defaultTextChars: 3000,
  maxControls: 30,
  maxScrollables: 5,
  maxSelectorChars: 300,
  maxStepValueChars: 4000,
  maxHtmlChars: 8000,
  maxPlanChars: 24000,
  maxReplyChars: 4000,
  maxSummaryChars: 400,
  maxConfirmationChars: 300,
} as const;

export const DEFAULT_ASSISTANT_POLICY: AssistantPolicy = {
  actionsEnabled: false,
  allowHtmlEdits: false,
  voiceInputEnabled: false,
  voiceReadAloudEnabled: false,
  visibleOnly: true,
  maxActionsPerTurn: ASSISTANT_LIMITS.defaultMaxActionsPerTurn,
  maxStepsPerAction: ASSISTANT_LIMITS.defaultMaxStepsPerAction,
  timeoutMs: ASSISTANT_LIMITS.defaultTimeoutMs,
  maxSnapshotChars: ASSISTANT_LIMITS.defaultSnapshotChars,
  maxTextChars: ASSISTANT_LIMITS.defaultTextChars,
};

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n)));
}

export function normalizeAssistantPolicy(input?: Partial<AssistantPolicy> | null): AssistantPolicy {
  const p = input || {};
  return {
    actionsEnabled: p.actionsEnabled === true,
    allowHtmlEdits: p.allowHtmlEdits === true,
    voiceInputEnabled: p.voiceInputEnabled === true,
    voiceReadAloudEnabled: p.voiceReadAloudEnabled === true,
    visibleOnly: p.visibleOnly !== false,
    maxActionsPerTurn: clampInt(p.maxActionsPerTurn, 1, ASSISTANT_LIMITS.maxActionsPerTurn, ASSISTANT_LIMITS.defaultMaxActionsPerTurn),
    maxStepsPerAction: clampInt(p.maxStepsPerAction, 1, ASSISTANT_LIMITS.maxStepsPerAction, ASSISTANT_LIMITS.defaultMaxStepsPerAction),
    timeoutMs: clampInt(p.timeoutMs, ASSISTANT_LIMITS.minTimeoutMs, ASSISTANT_LIMITS.maxTimeoutMs, ASSISTANT_LIMITS.defaultTimeoutMs),
    maxSnapshotChars: clampInt(p.maxSnapshotChars, ASSISTANT_LIMITS.minSnapshotChars, ASSISTANT_LIMITS.maxSnapshotChars, ASSISTANT_LIMITS.defaultSnapshotChars),
    maxTextChars: clampInt(p.maxTextChars, ASSISTANT_LIMITS.minTextChars, ASSISTANT_LIMITS.maxTextChars, ASSISTANT_LIMITS.defaultTextChars),
  };
}

export interface AssistantViewport {
  width: number;
  height: number;
  scrollX: number;
  scrollY: number;
  pageHeight: number;
}

export interface AssistantDomSnapshot {
  title: string;
  url: string;
  viewport: AssistantViewport;
  scrollables: string[];
  visibleHtml: string;
  controls: string[];
  text: string;
  truncated: boolean;
}

export type AssistantActionStep =
  | { op: "scroll"; dx?: number; dy?: number; selector?: string; to?: "top" | "bottom" }
  | { op: "click"; selector: string; text?: string }
  | { op: "fill"; selector: string; value: string; append?: boolean }
  | { op: "select"; selector: string; value: string }
  | { op: "check"; selector: string; checked: boolean }
  | { op: "focus"; selector: string }
  | { op: "waitFor"; selector: string; timeoutMs?: number }
  | { op: "sleep"; ms: number }
  | { op: "read"; selector: string; label?: string }
  | { op: "htmlSet"; selector: string; html: string }
  | { op: "htmlAppend"; selector: string; html: string }
  | { op: "create"; selector: string; position: "append" | "prepend" | "before" | "after"; html: string }
  | { op: "textSet"; selector: string; text: string }
  | { op: "styleSet"; selector: string; property: string; value: string }
  | { op: "attrSet"; selector: string; name: string; value: string }
  | { op: "classAdd"; selector: string; value: string }
  | { op: "classRemove"; selector: string; value: string }
  | { op: "remove"; selector: string };

export type AssistantActionOp = AssistantActionStep["op"];

export const ASSISTANT_ACTION_OPS: AssistantActionOp[] = [
  "scroll", "click", "fill", "select", "check", "focus", "waitFor", "sleep", "read",
  "htmlSet", "htmlAppend", "create", "textSet", "styleSet", "attrSet", "classAdd", "classRemove", "remove",
];

export const ASSISTANT_HTML_OPS: AssistantActionOp[] = [
  "htmlSet", "htmlAppend", "create", "textSet", "styleSet", "attrSet", "classAdd", "classRemove", "remove",
];

export const ASSISTANT_STYLE_PROPERTIES = [
  "color", "background", "background-color", "border", "border-color", "border-width", "border-style",
  "border-radius", "padding", "padding-top", "padding-bottom", "padding-left", "padding-right",
  "margin", "margin-top", "margin-bottom", "margin-left", "margin-right", "font-size", "font-weight",
  "font-style", "text-align", "text-decoration", "line-height", "opacity", "display", "width", "height",
] as const;

export interface AssistantActionPlan {
  summary: string;
  steps: AssistantActionStep[];
  undoSteps?: AssistantActionStep[];
  done: boolean;
  requiresConfirmation: boolean;
  confirmationMessage?: string;
}

export interface AssistantReplyPlan {
  reply: string;
  summary: string;
  replyLanguage: string;
  action: AssistantActionPlan | null;
}

export interface AssistantStepResult {
  summary: string;
  ok: boolean;
  error?: string;
  output?: string;
}

export interface AssistantActionEvaluation {
  ok: boolean;
  summary: string;
  error?: string;
  output?: string;
  hasUndo?: boolean;
}

const UNSAFE_HTML_RE = /<\s*\/?\s*(?:script|iframe|object|embed|link|meta|base|form|svg|math|style|template)\b|\son[a-z]+\s*=|(?:javascript|vbscript|data\s*:\s*text\/html)\s*:|style\s*=\s*[^>]*\burl\s*\(|expression\s*\(/i;
const UNSAFE_CSS_VALUE_RE = /\burl\s*\(|expression\s*\(|javascript\s*:|@import/i;
const SAFE_ATTR_NAME_RE = /^(?:class|id|title|role|tabindex|lang|dir|aria-[a-z0-9-]{1,40}|data-[a-z0-9-]{1,40})$/i;
const SAFE_SELECTOR_RE = /^[^<>]{1,300}$/;
const SAFE_LANG_RE = /^[a-zA-Z]{2,3}(?:-[a-zA-Z0-9]{2,8})?$/;

function cleanString(value: unknown, max: number): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

function safeNumber(value: unknown, min: number, max: number, fallback: number): number {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

export function isSelectorValid(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0 && SAFE_SELECTOR_RE.test(value.trim());
}

export function htmlIsSafe(html: string): boolean {
  return !UNSAFE_HTML_RE.test(html);
}

export function cssValueIsSafe(value: string): boolean {
  return !UNSAFE_CSS_VALUE_RE.test(value);
}

function normalizeStep(raw: unknown): { ok: true; step: AssistantActionStep } | { ok: false; error: string } {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { ok: false, error: "گام اقدام نامعتبر است." };
  const r = raw as Record<string, unknown>;
  const op = cleanString(r.op, 30) as AssistantActionOp;
  if (!ASSISTANT_ACTION_OPS.includes(op)) return { ok: false, error: `عملیات «${op || "?"}» مجاز نیست.` };
  const needSelector = (): string | null => {
    if (!isSelectorValid(r.selector)) return null;
    const s = (r.selector as string).trim();
    try {
      // Reject selectors that cannot be parsed early (server-side cheap check).
      if (/[{};]/.test(s) && !s.includes("[")) return null;
    } catch {
      return null;
    }
    return s;
  };
  switch (op) {
    case "scroll": {
      const step: AssistantActionStep = { op: "scroll" };
      if (r.selector !== undefined) {
        const sel = needSelector();
        if (!sel) return { ok: false, error: "selector برای scroll نامعتبر است." };
        step.selector = sel;
      }
      if (r.to === "top" || r.to === "bottom") step.to = r.to;
      else {
        step.dx = Math.round(safeNumber(r.dx, -100000, 100000, 0));
        step.dy = Math.round(safeNumber(r.dy, -100000, 100000, 0));
      }
      return { ok: true, step };
    }
    case "click": {
      const sel = needSelector();
      if (!sel) return { ok: false, error: "selector برای click نامعتبر است." };
      const step: AssistantActionStep = { op: "click", selector: sel };
      if (typeof r.text === "string" && r.text.trim()) step.text = r.text.trim().slice(0, 120);
      return { ok: true, step };
    }
    case "fill": {
      const sel = needSelector();
      if (!sel) return { ok: false, error: "selector برای fill نامعتبر است." };
      const value = typeof r.value === "string" || typeof r.value === "number" ? String(r.value).slice(0, ASSISTANT_LIMITS.maxStepValueChars) : "";
      if (typeof r.value !== "string" && typeof r.value !== "number") return { ok: false, error: "مقدار fill نامعتبر است." };
      return { ok: true, step: { op: "fill", selector: sel, value, ...(r.append === true ? { append: true } : {}) } };
    }
    case "select": {
      const sel = needSelector();
      if (!sel) return { ok: false, error: "selector برای select نامعتبر است." };
      const value = cleanString(r.value, 500);
      if (!value) return { ok: false, error: "مقدار select نامعتبر است." };
      return { ok: true, step: { op: "select", selector: sel, value } };
    }
    case "check": {
      const sel = needSelector();
      if (!sel) return { ok: false, error: "selector برای check نامعتبر است." };
      return { ok: true, step: { op: "check", selector: sel, checked: r.checked === true } };
    }
    case "focus": {
      const sel = needSelector();
      if (!sel) return { ok: false, error: "selector برای focus نامعتبر است." };
      return { ok: true, step: { op: "focus", selector: sel } };
    }
    case "waitFor": {
      const sel = needSelector();
      if (!sel) return { ok: false, error: "selector برای waitFor نامعتبر است." };
      return { ok: true, step: { op: "waitFor", selector: sel, timeoutMs: Math.round(safeNumber(r.timeoutMs, 100, 8000, 3000)) } };
    }
    case "sleep":
      return { ok: true, step: { op: "sleep", ms: Math.round(safeNumber(r.ms, 0, 3000, 300)) } };
    case "read": {
      const sel = needSelector();
      if (!sel) return { ok: false, error: "selector برای read نامعتبر است." };
      const step: AssistantActionStep = { op: "read", selector: sel };
      if (typeof r.label === "string" && r.label.trim()) step.label = r.label.trim().slice(0, 120);
      return { ok: true, step };
    }
    case "htmlSet":
    case "htmlAppend": {
      const sel = needSelector();
      if (!sel) return { ok: false, error: `selector برای ${op} نامعتبر است.` };
      const html = typeof r.html === "string" ? r.html.slice(0, ASSISTANT_LIMITS.maxHtmlChars) : "";
      if (!html.trim()) return { ok: false, error: `محتوای ${op} خالی است.` };
      if (!htmlIsSafe(html)) return { ok: false, error: `محتوای HTML در ${op} ایمن نیست.` };
      return { ok: true, step: { op, selector: sel, html } as AssistantActionStep };
    }
    case "create": {
      const sel = needSelector();
      if (!sel) return { ok: false, error: "selector برای create نامعتبر است." };
      const position = r.position === "prepend" || r.position === "before" || r.position === "after" ? r.position : "append";
      const html = typeof r.html === "string" ? r.html.slice(0, ASSISTANT_LIMITS.maxHtmlChars) : "";
      if (!html.trim()) return { ok: false, error: "محتوای create خالی است." };
      if (!htmlIsSafe(html)) return { ok: false, error: "محتوای HTML در create ایمن نیست." };
      return { ok: true, step: { op: "create", selector: sel, position, html } };
    }
    case "textSet": {
      const sel = needSelector();
      if (!sel) return { ok: false, error: "selector برای textSet نامعتبر است." };
      const text = typeof r.text === "string" ? r.text.slice(0, ASSISTANT_LIMITS.maxStepValueChars) : "";
      if (typeof r.text !== "string") return { ok: false, error: "متن textSet نامعتبر است." };
      return { ok: true, step: { op: "textSet", selector: sel, text } };
    }
    case "styleSet": {
      const sel = needSelector();
      if (!sel) return { ok: false, error: "selector برای styleSet نامعتبر است." };
      const property = cleanString(r.property, 40).toLowerCase();
      const allowed = (ASSISTANT_STYLE_PROPERTIES as readonly string[]).includes(property);
      if (!allowed) return { ok: false, error: `ویژگی استایل «${property}» مجاز نیست.` };
      const value = cleanString(r.value, 200);
      if (!value || !cssValueIsSafe(value)) return { ok: false, error: "مقدار استایل نامعتبر است." };
      return { ok: true, step: { op: "styleSet", selector: sel, property, value } };
    }
    case "attrSet": {
      const sel = needSelector();
      if (!sel) return { ok: false, error: "selector برای attrSet نامعتبر است." };
      const name = cleanString(r.name, 60).toLowerCase();
      if (!SAFE_ATTR_NAME_RE.test(name)) return { ok: false, error: `نام ویژگی «${name}» مجاز نیست.` };
      const value = cleanString(r.value, 500);
      if (UNSAFE_HTML_RE.test(value) || /javascript\s*:|data\s*:\s*text\/html/i.test(value)) {
        return { ok: false, error: "مقدار ویژگی نامعتبر است." };
      }
      return { ok: true, step: { op: "attrSet", selector: sel, name, value } };
    }
    case "classAdd":
    case "classRemove": {
      const sel = needSelector();
      if (!sel) return { ok: false, error: `selector برای ${op} نامعتبر است.` };
      const value = cleanString(r.value, 200);
      if (!value || !/^[A-Za-z0-9_\-: ]{1,200}$/.test(value)) return { ok: false, error: "نام کلاس نامعتبر است." };
      return { ok: true, step: { op, selector: sel, value } };
    }
    case "remove": {
      const sel = needSelector();
      if (!sel) return { ok: false, error: "selector برای remove نامعتبر است." };
      return { ok: true, step: { op: "remove", selector: sel } };
    }
    default:
      return { ok: false, error: "عملیات اقدام مجاز نیست." };
  }
}

export function validateActionPlan(
  raw: unknown,
  policy: AssistantPolicy,
  opts: { fallbackSummary?: string } = {},
): { ok: true; plan: AssistantActionPlan } | { ok: false; error: string } {
  const p = normalizeAssistantPolicy(policy);
  if (!p.actionsEnabled) return { ok: false, error: "اقدامات صفحه توسط مدیر غیرفعال است." };
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { ok: false, error: "ساختار اقدام نامعتبر است." };
  const r = raw as Record<string, unknown>;
  const summary = cleanString(r.summary, ASSISTANT_LIMITS.maxSummaryChars) || cleanString(opts.fallbackSummary, ASSISTANT_LIMITS.maxSummaryChars) || "اقدام در صفحه";
  const normalizeSteps = (rawList: unknown): { ok: true; steps: AssistantActionStep[] } | { ok: false; error: string } => {
    const rawSteps = Array.isArray(rawList) ? rawList : [];
    if (!rawSteps.length) return { ok: false, error: "اقدام هیچ گامی ندارد." };
    if (rawSteps.length > p.maxStepsPerAction) return { ok: false, error: `تعداد گام‌های اقدام بیش از حد مجاز (${p.maxStepsPerAction}) است.` };
    const steps: AssistantActionStep[] = [];
    for (const rs of rawSteps) {
      const normalized = normalizeStep(rs);
      if (!normalized.ok) return normalized;
      if (ASSISTANT_HTML_OPS.includes(normalized.step.op) && !p.allowHtmlEdits) {
        return { ok: false, error: "ویرایش HTML/CSS/DOM توسط مدیر غیرفعال است." };
      }
      steps.push(normalized.step);
    }
    return { ok: true, steps };
  };
  if (!Array.isArray(r.steps) || !r.steps.length) return { ok: false, error: "اقدام هیچ گامی ندارد." };
  const main = normalizeSteps(r.steps);
  if (!main.ok) return main;
  const steps = main.steps;
  let undoSteps: AssistantActionStep[] | undefined;
  if (r.undoSteps !== undefined && r.undoSteps !== null) {
    if (!Array.isArray(r.undoSteps)) return { ok: false, error: "ساختار undoSteps نامعتبر است." };
    if (r.undoSteps.length) {
      const undo = normalizeSteps(r.undoSteps);
      if (!undo.ok) return { ok: false, error: `undoSteps نامعتبر است: ${undo.error}` };
      undoSteps = undo.steps;
    }
  }
  let serializedLen = 0;
  try {
    serializedLen = JSON.stringify(steps).length + (undoSteps ? JSON.stringify(undoSteps).length : 0);
  } catch {
    return { ok: false, error: "ساختار اقدام نامعتبر است." };
  }
  if (serializedLen > ASSISTANT_LIMITS.maxPlanChars) return { ok: false, error: "حجم اقدام بیش از حد مجاز است." };
  const plan: AssistantActionPlan = {
    summary,
    steps,
    ...(undoSteps ? { undoSteps } : {}),
    done: r.done !== false,
    requiresConfirmation: r.requiresConfirmation === true,
  };
  const confirmationMessage = cleanString(r.confirmationMessage, ASSISTANT_LIMITS.maxConfirmationChars);
  if (confirmationMessage) plan.confirmationMessage = confirmationMessage;
  return { ok: true, plan };
}

export function sanitizeDomSnapshot(
  raw: unknown,
  maxHtmlChars: number = ASSISTANT_LIMITS.defaultSnapshotChars,
  opts: { maxTextChars?: number; visibleOnly?: boolean } = {},
): AssistantDomSnapshot | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  const viewportRaw = r.viewport && typeof r.viewport === "object" && !Array.isArray(r.viewport) ? (r.viewport as Record<string, unknown>) : {};
  const visibleOnly = opts.visibleOnly === true;
  const maxTextCap = clampInt(opts.maxTextChars, ASSISTANT_LIMITS.minTextChars, ASSISTANT_LIMITS.maxTextChars, ASSISTANT_LIMITS.defaultTextChars);
  const visibleHtml = safeText(r.visibleHtml, 20000);
  let controls = cleanStringList(r.controls, ASSISTANT_LIMITS.maxControls, 240);
  if (visibleOnly) controls = controls.filter((c) => !/\[offscreen\]/i.test(c));
  let scrollables = cleanStringList(r.scrollables, ASSISTANT_LIMITS.maxScrollables, 240);
  if (visibleOnly) scrollables = scrollables.filter((s) => !/\[offscreen\]/i.test(s));
  const text = safeText(r.text, maxTextCap);
  if (!visibleHtml && controls.length === 0 && !text) return null;
  const htmlCap = clampInt(maxHtmlChars, 4000, 20000, ASSISTANT_LIMITS.defaultSnapshotChars);
  return {
    title: cleanString(r.title, 200),
    url: cleanString(r.url, 500),
    viewport: {
      width: Math.round(safeNumber(viewportRaw.width, 0, 100000, 0)),
      height: Math.round(safeNumber(viewportRaw.height, 0, 100000, 0)),
      scrollX: Math.round(safeNumber(viewportRaw.scrollX, -100000, 100000, 0)),
      scrollY: Math.round(safeNumber(viewportRaw.scrollY, -100000, 1000000, 0)),
      pageHeight: Math.round(safeNumber(viewportRaw.pageHeight, 0, 1000000, 0)),
    },
    scrollables,
    visibleHtml: visibleHtml.slice(0, htmlCap),
    controls,
    text,
    truncated: Boolean(r.truncated),
  };
}

function safeText(value: unknown, max: number): string {
  return typeof value === "string" ? value.slice(0, max) : "";
}

function cleanStringList(raw: unknown, maxItems: number, maxChars: number): string[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((x): x is string => typeof x === "string" && x.trim().length > 0)
    .slice(0, maxItems)
    .map((x) => x.slice(0, maxChars));
}

export function sanitizeStepResults(raw: unknown, maxSteps: number = ASSISTANT_LIMITS.maxStepsPerAction): AssistantStepResult[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .slice(-Math.max(1, maxSteps))
    .filter((x): x is Record<string, unknown> => Boolean(x) && typeof x === "object" && !Array.isArray(x))
    .map((s) => {
      const out: AssistantStepResult = {
        summary: cleanString(s.summary, 300),
        ok: Boolean(s.ok),
      };
      const error = cleanString(s.error, 500);
      if (error) out.error = error;
      const output = cleanString(s.output, 500);
      if (output) out.output = output;
      return out;
    });
}

/**
 * Lightweight discovery tool: the model calls this when it decides the user
 * wants an action on the current page. The widget then captures the visible
 * DOM snapshot and returns it as a tool result for the page-assistant call.
 */
export const REQUEST_PAGE_SNAPSHOT_TOOL = {
  name: "request_visible_page",
  description:
    "Call this tool ONLY when the user explicitly asks to interact with or modify the current web page (click, scroll, fill a form, select, check, open/close, edit HTML/text/style, remove or hide an element, etc.). Never call it for normal informational questions.",
  parameters: {
    type: "object",
    properties: {
      reason: { type: "string", description: "Short reason in the user's language for needing the page DOM." },
    },
    additionalProperties: false,
  },
} as const;

/**
 * Page-action tool for the second call: the model receives the visible-only
 * DOM snapshot and calls this tool with the same validated action-plan shape
 * used by the existing safe declarative executor.
 */
export const PAGE_ACTION_TOOL = {
  name: "page_action",
  description:
    "Perform one or more declarative actions on the current visible webpage. Call this tool for every page-action request; do not output action JSON as plain text. The action plan is validated and executed safely in the browser with confirmation/undo support.",
  parameters: {
    type: "object",
    properties: {
      reply: { type: "string", description: "Short human-readable answer for the user (may be empty for action-only turns)." },
      summary: { type: "string", description: "Short past-tense summary of the action, e.g. 'تب سوالات را باز کرد'." },
      replyLanguage: { type: "string", description: "BCP-47 language code of the reply, e.g. fa-IR." },
      action: {
        type: "object",
        description: "Declarative action plan using only the allowed ops listed in the system prompt.",
        properties: {
          summary: { type: "string" },
          steps: { type: "array", items: { type: "object" } },
          undoSteps: { type: "array", items: { type: "object" } },
          done: { type: "boolean" },
          requiresConfirmation: { type: "boolean" },
          confirmationMessage: { type: "string" },
        },
        required: ["summary", "steps"],
      },
    },
    required: ["summary", "action"],
    additionalProperties: false,
  },
} as const;

export function messageLooksLikePageAction(message: string): boolean {
  const t = String(message || "").toLowerCase().trim();
  if (!t) return false;
  const english = /(?:^|\s)(?:click|scroll|fill|type|select|choose|check|uncheck|open|close|toggle|remove|delete|hide|show|change|edit|set|replace|add|insert|inject|create|highlight|move|go to|switch|focus|clear|reset)(?:\s|$)/i.test(t);
  if (english) return true;
  // Persian page-action verbs / phrases (click, scroll, fill, open, toggle, edit, remove, etc.)
  return /(کلیک|اسکرول|پایین برو|بالا برو|برو پایین|برو بالا|پایین بکش|بالا بکش|پر کن|پرکن|تایپ کن|بنویس|وارد کن|انتخاب کن|تیک بزن|علامت بزن|باز کن|ببند|بسته کن|پنهان کن|مخفی کن|حذف کن|پاک کن|تغییر بده|عوض کن|تبدیل کن|اضافه کن|درج کن|تزریق کن|بذار|بگذار|قرار بده|برو به|فوکوس|ریست کن|پاکسازی|قرمز کن|آبی کن|سبز کن|زرد کن|رنگ کن|ویرایش کن|اصلاح کن|ثبت کن|ثبت نهایی|انجام بده|تایید کن|تأیید کن|لغو کن|بزن|بکش|html|اچ تی ام ال)/i.test(t);
}

// Extract and validate the structured assistant reply. Robust to providers
// that wrap JSON in code fences or add a sentence around it. Returns null when
// the content is not structured JSON at all (caller falls back to plain text).
export function parseAssistantReplyPlan(
  content: string,
  policy: AssistantPolicy,
): { plan: AssistantReplyPlan; droppedActionError?: string } | null {
  const raw = String(content || "").trim();
  if (!raw) return null;
  let parsed: unknown = null;
  const candidates: string[] = [];
  candidates.push(raw);
  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced) candidates.push(fenced[1].trim());
  const first = raw.indexOf("{");
  const last = raw.lastIndexOf("}");
  if (first >= 0 && last > first) candidates.push(raw.slice(first, last + 1));
  for (const c of candidates) {
    try {
      const obj = JSON.parse(c);
      if (obj && typeof obj === "object" && !Array.isArray(obj)) {
        parsed = obj;
        break;
      }
    } catch {
      /* try next candidate */
    }
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
  const obj = parsed as Record<string, unknown>;
  const hasShape = "reply" in obj || "summary" in obj || "action" in obj || "replyLanguage" in obj;
  if (!hasShape) return null;
  const p = normalizeAssistantPolicy(policy);
  const reply = cleanString(obj.reply, ASSISTANT_LIMITS.maxReplyChars);
  let summary = cleanString(obj.summary, ASSISTANT_LIMITS.maxSummaryChars);
  let replyLanguage = cleanString(obj.replyLanguage, 24);
  if (replyLanguage && !SAFE_LANG_RE.test(replyLanguage)) replyLanguage = "";
  let action: AssistantActionPlan | null = null;
  let droppedActionError: string | undefined;
  if (obj.action !== null && obj.action !== undefined) {
    if (!p.actionsEnabled) {
      droppedActionError = "اقدامات صفحه توسط مدیر غیرفعال است.";
    } else {
      const validated = validateActionPlan(obj.action, p, { fallbackSummary: summary });
      if (validated.ok) {
        action = validated.plan;
        if (!summary) summary = action.summary;
      } else {
        droppedActionError = validated.error;
      }
    }
  }
  return { plan: { reply, summary, replyLanguage, action }, ...(droppedActionError ? { droppedActionError } : {}) };
}
