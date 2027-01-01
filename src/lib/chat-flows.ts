// Server-side helpers for guided chat flows and pinned FAQ start buttons.
import { db } from "@/lib/db";
import {
  flowNodeActions,
  parseFlowDefinition,
  parseFlowState,
  type ChatAction,
  type ChatFaqButton,
  type ChatStartFlow,
  type FlowDefinition,
  type FlowNode,
  type FlowOption,
  type FlowState,
} from "@/lib/flow-definition";
import type { RagSource } from "@/lib/types";

export interface StartChatPayload {
  startFlow: ChatStartFlow | null;
  faqButtons: ChatFaqButton[];
}

const FAQ_READY = { in: ["ready", "succeeded"] };

export async function getActiveFlow(tenantId: string): Promise<{ id: string; name: string; definition: FlowDefinition } | null> {
  const flow = await db.chatFlow.findFirst({
    where: { tenantId, isActive: true },
    orderBy: { updatedAt: "desc" },
  });
  if (!flow) return null;
  const definition = parseFlowDefinition(flow.nodesJson);
  if (!definition) return null;
  return { id: flow.id, name: flow.name, definition };
}

export async function getPinnedFaqButtons(tenantId: string): Promise<ChatFaqButton[]> {
  const faqs = await db.knowledgeItem.findMany({
    where: { tenantId, type: "faq", status: FAQ_READY },
    select: { id: true, title: true, question: true, isPinned: true, pinOrder: true, createdAt: true },
    orderBy: [{ isPinned: "desc" }, { pinOrder: "asc" }, { createdAt: "desc" }],
    take: 60,
  });
  const pinned = faqs.filter((f) => f.isPinned);
  const selected = pinned.length > 0 ? pinned.slice(0, 8) : faqs.slice(0, 3);
  return selected.map((f) => ({ id: f.id, question: (f.question || f.title || "سوال متداول").slice(0, 160), title: (f.title || "").slice(0, 160) }));
}

export async function getStartChatPayload(tenantId: string, opts?: { allowHandoff?: boolean }): Promise<StartChatPayload> {
  const [flow, faqButtons] = await Promise.all([getActiveFlow(tenantId), getPinnedFaqButtons(tenantId)]);
  let startFlow: ChatStartFlow | null = null;
  if (flow) {
    const root = flow.definition.nodes.find((n) => n.id === flow.definition.startNodeId);
    if (root) {
      startFlow = {
        flowId: flow.id,
        nodeId: root.id,
        message: root.message,
        actions: flowNodeActions(flow.id, root, opts),
      };
    }
  }
  return { startFlow, faqButtons };
}

export function faqButtonAction(faq: { id: string; question: string; title: string }): ChatAction {
  return {
    id: `faq:${faq.id}`,
    label: (faq.question || faq.title || "سوال متداول").slice(0, 160),
    kind: "faq",
    faqId: faq.id,
  };
}

export async function getFaqAnswer(tenantId: string, faqId: string): Promise<{ id: string; question: string; content: string; title: string } | null> {
  if (!faqId) return null;
  const item = await db.knowledgeItem.findFirst({
    where: { id: faqId, tenantId, type: "faq", status: FAQ_READY },
    select: { id: true, title: true, question: true, content: true },
  });
  return item;
}

export type FlowActionResult =
  | { ok: true; reply: string; actions: ChatAction[]; handoff: boolean; flowState: FlowState; sources: RagSource[]; confidence: number }
  | { ok: false; status: number; error: string };

function findNode(definition: FlowDefinition, nodeId: string): FlowNode | null {
  return definition.nodes.find((n) => n.id === nodeId) || null;
}

export async function resolveFlowOption(input: {
  tenantId: string;
  flowId: string;
  nodeId: string;
  optionId: string;
  previousState?: string | null;
  allowHandoff?: boolean;
}): Promise<FlowActionResult> {
  const { tenantId, flowId, nodeId, optionId } = input;
  const allowHandoff = input.allowHandoff !== false;
  const flow = await db.chatFlow.findFirst({ where: { id: flowId, tenantId } });
  if (!flow) return { ok: false, status: 404, error: "مسیر گفتگو یافت نشد" };
  const definition = parseFlowDefinition(flow.nodesJson);
  if (!definition) return { ok: false, status: 400, error: "مسیر گفتگو نامعتبر است" };
  const node = findNode(definition, nodeId);
  if (!node) return { ok: false, status: 400, error: "مرحله گفتگو یافت نشد" };
  const option: FlowOption | undefined = node.options.find((o) => o.id === optionId);
  if (!option) return { ok: false, status: 400, error: "گزینه گفتگو یافت نشد" };
  if (option.action === "send") return { ok: false, status: 400, error: "این گزینه باید به‌صورت پیام متنی ارسال شود" };

  const prev = parseFlowState(input.previousState);
  const selections = [...(prev.selections || []), option.label].slice(-20);

  if (option.action === "next") {
    const target = findNode(definition, option.nextNodeId || "");
    if (!target) return { ok: false, status: 400, error: "مرحله بعدی گفتگو یافت نشد" };
    return {
      ok: true,
      reply: target.message,
      actions: flowNodeActions(flow.id, target, { allowHandoff }),
      handoff: false,
      flowState: { flowId: flow.id, nodeId: target.id, completed: false, selections },
      sources: [],
      confidence: 0.95,
    };
  }

  if (option.action === "faq") {
    const faq = await getFaqAnswer(tenantId, option.faqId || "");
    if (!faq) return { ok: false, status: 404, error: "سوال متداول انتخابی یافت نشد" };
    return {
      ok: true,
      reply: faq.content,
      actions: [],
      handoff: false,
      flowState: { flowId: flow.id, nodeId: node.id, completed: true, selections },
      sources: [{ id: faq.id, title: faq.question || faq.title || "سوال متداول", snippet: faq.content.slice(0, 240), score: 1 }],
      confidence: 0.97,
    };
  }

  if (option.action === "handoff") {
    if (!allowHandoff) {
      return {
        ok: true,
        reply: "اتصال به اپراتور در حال حاضر برای این کسب‌وکار غیرفعال است؛ لطفاً سوال خود را بپرسید یا از راه‌های ارتباطی کسب‌وکار تماس بگیرید.",
        actions: [],
        handoff: false,
        flowState: { flowId: flow.id, nodeId: node.id, completed: true, selections },
        sources: [],
        confidence: 0.9,
      };
    }
    return {
      ok: true,
      reply: option.message || "درخواست شما ثبت شد؛ همکاران ما به‌زودی پاسخ می‌دهند.",
      actions: [],
      handoff: true,
      flowState: { flowId: flow.id, nodeId: node.id, completed: true, selections },
      sources: [],
      confidence: 0.9,
    };
  }

  return { ok: false, status: 400, error: "نوع عملکرد دکمه پشتیبانی نمی‌شود" };
}
