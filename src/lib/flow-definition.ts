// Pure types & validation for guided chat flows (safe to import on client).

export type FlowOptionAction = "next" | "send" | "faq" | "handoff";

export interface FlowOption {
  id: string;
  label: string;
  action: FlowOptionAction;
  nextNodeId?: string;
  message?: string;
  faqId?: string;
}

export interface FlowNode {
  id: string;
  message: string;
  options: FlowOption[];
}

export interface FlowDefinition {
  startNodeId: string;
  nodes: FlowNode[];
}

export interface FlowState {
  flowId?: string;
  nodeId?: string;
  completed?: boolean;
  selections?: string[];
}

export interface ChatAction {
  id: string;
  label: string;
  kind: "flow_option" | "faq" | "send" | "handoff";
  flowId?: string;
  nodeId?: string;
  optionId?: string;
  faqId?: string;
  sendText?: string;
}

export interface ChatStartFlow {
  flowId: string;
  nodeId: string;
  message: string;
  actions: ChatAction[];
}

export interface ChatFaqButton {
  id: string;
  question: string;
  title: string;
}

const ID_RE = /^[a-zA-Z0-9_-]{1,40}$/;
const ACTIONS: FlowOptionAction[] = ["next", "send", "faq", "handoff"];

export const FLOW_LIMITS = {
  maxNodes: 30,
  maxOptionsPerNode: 8,
  maxMessageLen: 1000,
  maxLabelLen: 120,
  maxSendLen: 500,
};

function cleanId(v: unknown): string {
  return typeof v === "string" ? v.trim() : "";
}

function cleanText(v: unknown, max: number): string {
  return typeof v === "string" ? v.trim().slice(0, max) : "";
}

export function validateFlowDefinition(input: unknown): { ok: true; definition: FlowDefinition } | { ok: false; error: string } {
  let raw: any = input;
  if (typeof raw === "string") {
    try { raw = JSON.parse(raw || "{}"); } catch { return { ok: false, error: "ساختار مسیر گفتگو معتبر نیست" }; }
  }
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { ok: false, error: "ساختار مسیر گفتگو معتبر نیست" };
  const rawNodes = Array.isArray(raw.nodes) ? raw.nodes : [];
  if (!rawNodes.length) return { ok: false, error: "مسیر گفتگو باید حداقل یک مرحله داشته باشد" };
  if (rawNodes.length > FLOW_LIMITS.maxNodes) return { ok: false, error: `حداکثر ${FLOW_LIMITS.maxNodes} مرحله مجاز است` };

  const nodes: FlowNode[] = [];
  const nodeIds = new Set<string>();
  for (const rn of rawNodes) {
    if (!rn || typeof rn !== "object") return { ok: false, error: "مرحله نامعتبر است" };
    const id = cleanId(rn.id);
    if (!ID_RE.test(id)) return { ok: false, error: "شناسه مرحله معتبر نیست" };
    if (nodeIds.has(id)) return { ok: false, error: "شناسه مراحل تکراری است" };
    nodeIds.add(id);
    const message = cleanText(rn.message, FLOW_LIMITS.maxMessageLen);
    if (!message) return { ok: false, error: "متن پیام هر مرحله الزامی است" };
    const rawOptions = Array.isArray(rn.options) ? rn.options : [];
    if (rawOptions.length > FLOW_LIMITS.maxOptionsPerNode) return { ok: false, error: `حداکثر ${FLOW_LIMITS.maxOptionsPerNode} دکمه در هر مرحله مجاز است` };
    const options: FlowOption[] = [];
    const optionIds = new Set<string>();
    for (const ro of rawOptions) {
      if (!ro || typeof ro !== "object") return { ok: false, error: "دکمه نامعتبر است" };
      const oid = cleanId(ro.id);
      if (!ID_RE.test(oid)) return { ok: false, error: "شناسه دکمه معتبر نیست" };
      if (optionIds.has(oid)) return { ok: false, error: "شناسه دکمه‌های یک مرحله تکراری است" };
      optionIds.add(oid);
      const label = cleanText(ro.label, FLOW_LIMITS.maxLabelLen);
      if (!label) return { ok: false, error: "متن دکمه الزامی است" };
      const action = (typeof ro.action === "string" ? ro.action : "") as FlowOptionAction;
      if (!ACTIONS.includes(action)) return { ok: false, error: "نوع عملکرد دکمه نامعتبر است" };
      const option: FlowOption = { id: oid, label, action };
      if (action === "next") {
        const nextNodeId = cleanId(ro.nextNodeId);
        if (!ID_RE.test(nextNodeId)) return { ok: false, error: "مرحله بعدی دکمه مشخص نیست" };
        option.nextNodeId = nextNodeId;
      } else if (action === "send") {
        option.message = cleanText(ro.message, FLOW_LIMITS.maxSendLen) || label;
      } else if (action === "faq") {
        const faqId = cleanId(ro.faqId);
        if (!ID_RE.test(faqId)) return { ok: false, error: "سوال متداول دکمه انتخاب نشده است" };
        option.faqId = faqId;
      } else if (action === "handoff") {
        const custom = cleanText(ro.message, FLOW_LIMITS.maxSendLen);
        if (custom) option.message = custom;
      }
      options.push(option);
    }
    nodes.push({ id, message, options });
  }

  const startNodeId = cleanId(raw.startNodeId) || nodes[0].id;
  if (!nodeIds.has(startNodeId)) return { ok: false, error: "مرحله شروع نامعتبر است" };
  for (const node of nodes) {
    for (const opt of node.options) {
      if (opt.action === "next" && opt.nextNodeId && !nodeIds.has(opt.nextNodeId)) {
        return { ok: false, error: `مرحله بعدی «${opt.nextNodeId}» وجود ندارد` };
      }
    }
  }
  return { ok: true, definition: { startNodeId, nodes } };
}

export function parseFlowDefinition(raw: string | null | undefined): FlowDefinition | null {
  try {
    const parsed = JSON.parse(raw || "{}");
    const res = validateFlowDefinition(parsed);
    return res.ok ? res.definition : null;
  } catch {
    return null;
  }
}

export function parseFlowState(raw: string | null | undefined): FlowState {
  try {
    const parsed = JSON.parse(raw || "{}");
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const state: FlowState = {};
    if (typeof parsed.flowId === "string") state.flowId = parsed.flowId.slice(0, 60);
    if (typeof parsed.nodeId === "string") state.nodeId = parsed.nodeId.slice(0, 60);
    if (parsed.completed === true) state.completed = true;
    if (Array.isArray(parsed.selections)) state.selections = parsed.selections.filter((x: any) => typeof x === "string").slice(0, 20).map((x: string) => x.slice(0, 120));
    return state;
  } catch {
    return {};
  }
}

export function parseChatActions(raw: string | null | undefined): ChatAction[] {
  try {
    const parsed = JSON.parse(raw || "[]");
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((a: any) => a && typeof a === "object" && typeof a.id === "string" && typeof a.label === "string" && ["flow_option", "faq", "send", "handoff"].includes(a.kind)).slice(0, 10);
  } catch {
    return [];
  }
}

export function flowNodeActions(flowId: string, node: FlowNode, opts?: { allowHandoff?: boolean }): ChatAction[] {
  const allowHandoff = opts?.allowHandoff !== false;
  return node.options
    .filter((opt) => allowHandoff || opt.action !== "handoff")
    .map((opt) => {
      const base: ChatAction = { id: `${node.id}:${opt.id}`, label: opt.label, kind: "flow_option", flowId, nodeId: node.id, optionId: opt.id };
      if (opt.action === "send") return { ...base, kind: "send", sendText: opt.message || opt.label };
      return base;
    });
}

// Starter template useful for travel / transport businesses; admin can edit every text.
export function travelRoleTemplate(): FlowDefinition {
  return {
    startNodeId: "start",
    nodes: [
      {
        id: "start",
        message: "سلام 👋 برای راهنمایی سریع‌تر بگویید مسافر هستید یا راننده؟",
        options: [
          { id: "passenger", label: "مسافر هستم", action: "next", nextNodeId: "passenger" },
          { id: "driver", label: "راننده هستم", action: "next", nextNodeId: "driver" },
          { id: "faq", label: "سوالات متداول", action: "send", message: "سوالات متداول" },
        ],
      },
      {
        id: "passenger",
        message: "چطور می‌توانم در سفرتان کمک کنم؟",
        options: [
          { id: "book", label: "رزرو ون / مینی‌بوس", action: "send", message: "می‌خواهم ون یا مینی‌بوس رزرو کنم." },
          { id: "price", label: "استعلام قیمت", action: "send", message: "قیمت رزرو ون یا مینی‌بوس چطور محاسبه می‌شود؟" },
          { id: "support", label: "ارتباط با پشتیبانی", action: "send", message: "می‌خواهم با پشتیبانی صحبت کنم." },
        ],
      },
      {
        id: "driver",
        message: "برای همکاری به‌عنوان راننده چه اطلاعاتی لازم دارید؟",
        options: [
          { id: "register", label: "ثبت‌نام راننده", action: "send", message: "چطور به‌عنوان راننده ثبت‌نام کنم؟" },
          { id: "conditions", label: "شرایط همکاری", action: "send", message: "شرایط همکاری و ثبت‌نام رانندگان چیست؟" },
          { id: "support", label: "ارتباط با پشتیبانی", action: "send", message: "می‌خواهم با پشتیبانی صحبت کنم." },
        ],
      },
    ],
  };
}
