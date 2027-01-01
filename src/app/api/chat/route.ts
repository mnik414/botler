import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { runReceptionist, detectBooking, normalizePhone } from "@/lib/ai-engine";
import { runPageAssistant } from "@/lib/page-assistant";
import { assistantPolicyActive, resolveAssistantPolicy } from "@/lib/assistant-policy";
import { REQUEST_PAGE_SNAPSHOT_TOOL, sanitizeDomSnapshot, sanitizeStepResults, type AssistantPolicy } from "@/lib/assistant-protocol";
import { getFaqAnswer, resolveFlowOption } from "@/lib/chat-flows";
import { parseChatActions, parseFlowState } from "@/lib/flow-definition";
import { checkQuota, reserveMessages, reserveConversations, releaseMessages, releaseConversations, recordUsage } from "@/lib/quota";
import { getTenantEntitlements } from "@/lib/entitlements";
import { clientIp, rateLimit, tooManyRequests } from "@/lib/rate-limit";
import { parseJsonLimited, handleRouteError } from "@/lib/http";
import { verifyWidgetToken, verifyWidgetVisitorToken } from "@/lib/crypto";
import { getPlatformSettings } from "@/lib/config";
import { parseAllowedDomains, parseWidgetSettings } from "@/lib/tenant-settings";
import { pageContextAllowedForTenant, parsePageContext } from "@/lib/page-context";
import { LLMError } from "@/lib/llm-providers";
import { raiseAlert, notifyTenant } from "@/lib/alerts";
import { logger } from "@/lib/logger";
import { randomBytes } from "crypto";
import { detectAvatarPlayIntent } from "@/lib/avatar-intent";
import { effectiveAssistantName, resolveAssistantGreeting } from "@/lib/avatar/config";
import { getVisitorIdentity } from "@/lib/widget-identity";
import { decidePageAction, resolveDecisionProvider } from "@/lib/decision-provider";
import { detectOperatorHandoffRequest } from "@/lib/handoff-intent";
import { appendHandoffNote, buildHandoffReply } from "@/lib/handoff-message";

const MAX_HISTORY = 8;

function safeParseSources(json: string): { id: string; title: string; score: number }[] {
  try {
    const ids = JSON.parse(json || "[]");
    return Array.isArray(ids) ? ids.map((x: any) => ({ id: String(x), title: "", score: 0 })) : [];
  } catch {
    return [];
  }
}

// POST /api/chat — public endpoint used by the embeddable widget.
// Requires a valid short-lived signed widget session token (from /api/widget/session).
// History is always loaded server-side; client-supplied history is ignored.
export async function POST(req: Request) {
  const ip = clientIp(req);
  let reservedMsg = false;
  let reservedConv = false;
  let tenantIdForRelease = "";
  try {
    const settings = await getPlatformSettings();
    const ipLimit = await rateLimit(`chat-ip:${ip}`, settings.limits.chatPerIpPerMin, 60_000);
    if (!ipLimit.ok) return tooManyRequests(ipLimit.retryAfterSec);

    const body = await parseJsonLimited<any>(req, 128 * 1024);
    const tenantId = typeof body.tenantId === "string" ? body.tenantId : "";
    const message = typeof body.message === "string" ? body.message : "";
    const rawAction = body.action && typeof body.action === "object" && !Array.isArray(body.action) ? body.action : null;
    const actionKind = rawAction && typeof rawAction.kind === "string" ? rawAction.kind : "";
    const hasAction = ["faq", "flow_option", "handoff"].includes(actionKind);
    const rawAssistant = body.assistant && typeof body.assistant === "object" && !Array.isArray(body.assistant)
      ? (body.assistant as Record<string, unknown>)
      : null;
    const rawContinuation = rawAssistant && rawAssistant.continuation && typeof rawAssistant.continuation === "object" && !Array.isArray(rawAssistant.continuation)
      ? (rawAssistant.continuation as Record<string, unknown>)
      : null;
    const isContinuation = !!rawContinuation;
    const rawToolResult = rawAssistant && rawAssistant.toolResult && typeof rawAssistant.toolResult === "object" && !Array.isArray(rawAssistant.toolResult)
      ? (rawAssistant.toolResult as Record<string, unknown>)
      : null;
    const rawCommit = body.commit && typeof body.commit === "object" && !Array.isArray(body.commit) ? (body.commit as Record<string, unknown>) : null;
    const isCommit = !!rawCommit;
    if (!tenantId || (!hasAction && !isCommit && !isContinuation && !rawToolResult && !message.trim())) {
      return NextResponse.json({ error: "tenantId و متن پیام الزامی است" }, { status: 400 });
    }
    if (!isCommit && message.length > settings.limits.maxMessageLen) {
      return NextResponse.json({ error: `متن پیام حداکثر ${settings.limits.maxMessageLen} کاراکتر است` }, { status: 400 });
    }

    // Signed widget session token is mandatory.
    const token = typeof body.widgetToken === "string" ? body.widgetToken : "";
    const session = verifyWidgetToken(token);
    if (!session) {
      return NextResponse.json({ error: "نشست ویجت نامعتبر یا منقضی شده است. صفحه را تازه‌سازی کنید.", code: "WIDGET_TOKEN_INVALID" }, { status: 401 });
    }
    if (session.tenantId !== tenantId) {
      return NextResponse.json({ error: "نشست ویجت با این کسب‌وکار مطابقت ندارد", code: "WIDGET_TOKEN_MISMATCH" }, { status: 403 });
    }
    const rawVisitorToken = typeof body.visitorToken === "string" ? body.visitorToken : "";
    const visitorPayload = rawVisitorToken ? verifyWidgetVisitorToken(rawVisitorToken) : null;
    const visitorId = visitorPayload && visitorPayload.tenantId === tenantId ? visitorPayload.visitorId : null;
    const verifiedCustomer = await getVisitorIdentity(tenantId, visitorId).catch(() => null);

    const tenantLimit = await rateLimit(`chat-tenant:${tenantId}`, settings.limits.chatPerTenantPerMin, 60_000);
    if (!tenantLimit.ok) return tooManyRequests(tenantLimit.retryAfterSec);

    const tenant = await db.tenant.findUnique({ where: { id: tenantId }, include: { agent: true } });
    if (!tenant || !tenant.agent || tenant.deletedAt || tenant.status === "deleted") {
      return NextResponse.json({ error: "کسب‌وکار یافت نشد", code: "TENANT_NOT_FOUND" }, { status: 404 });
    }
    if (tenant.status === "suspended") {
      return NextResponse.json({ error: "این کسب‌وکار موقتاً غیرفعال است", code: "TENANT_SUSPENDED" }, { status: 403 });
    }
    tenantIdForRelease = tenantId;
    let enabledChannels: string[] = ["website", "widget"];
    try {
      const parsedChannels = JSON.parse(tenant.agent.channelsJson || "[]");
      if (Array.isArray(parsedChannels)) enabledChannels = parsedChannels.filter((x: any) => typeof x === "string");
    } catch {}
    if (!enabledChannels.includes("widget") && !enabledChannels.includes("website")) {
      return NextResponse.json({ error: "کانال ویجت/وب‌سایت برای این منشی غیرفعال است", code: "CHANNEL_DISABLED" }, { status: 403 });
    }
    const widgetSettings = parseWidgetSettings(tenant.widgetSettingsJson);
    const assistantName = effectiveAssistantName(tenant.agent.name, widgetSettings);
    const rawGreeting = tenant.agent.greetingMessage || `سلام! من ${assistantName} هستم. چطور می‌توانم کمکتان کنم؟`;
    const assistantGreeting = resolveAssistantGreeting(rawGreeting, {
      oldName: tenant.agent.name,
      newName: assistantName,
      businessName: tenant.name,
    });
    const entitlements = await getTenantEntitlements(tenantId).catch(() => null);
    const planFlags = entitlements?.featureFlags || {};
    // Owner-controlled master switch + plan gate for any human operator handoff.
    const handoffEnabled = tenant.agent.humanHandoff === true && planFlags.humanHandoff !== false;
    const assistantPolicy: AssistantPolicy = resolveAssistantPolicy({
      platform: settings,
      planFlags,
      voiceMinutesLimit: typeof entitlements?.voiceMinutes === "number" ? entitlements.voiceMinutes : -1,
      widgetSettings,
    });
    const assistantRequested = !!rawAssistant && assistantPolicyActive(assistantPolicy);
    const assistantContinuationAllowed = assistantRequested && assistantPolicy.actionsEnabled;
    if ((isContinuation || rawToolResult) && !assistantContinuationAllowed) {
      return NextResponse.json({ error: "دستیار صفحه برای این کسب‌وکار فعال نیست یا ادامه اقدام مجاز نیست.", code: "ASSISTANT_DISABLED" }, { status: 403 });
    }
    // Native tool routing: initial messages use the lightweight receptionist
    // with request_visible_page tool; only a tool call (or an action
    // continuation) switches to the page-assistant with a DOM snapshot.
    const isSnapshotTurn = assistantContinuationAllowed && !!rawToolResult && rawToolResult.name === REQUEST_PAGE_SNAPSHOT_TOOL.name;
    if (rawToolResult && !isSnapshotTurn) {
      return NextResponse.json({ error: "نتیجه ابزار صفحه نامعتبر است.", code: "INVALID_TOOL_RESULT" }, { status: 400 });
    }
    const pageActionMode = assistantContinuationAllowed && (isContinuation || isSnapshotTurn);
    const assistantContinuation = pageActionMode && isContinuation;
    const reuseUserMessage = pageActionMode;
    const assistantVoiceMode = assistantRequested && rawAssistant?.voiceMode === true;
    const assistantSnapshot = pageActionMode && rawAssistant?.snapshot
      ? sanitizeDomSnapshot(rawAssistant.snapshot, assistantPolicy.maxSnapshotChars, {
          maxTextChars: assistantPolicy.maxTextChars,
          visibleOnly: assistantPolicy.visibleOnly,
        })
      : null;
    const previousSteps = assistantContinuation
      ? sanitizeStepResults(rawContinuation?.previousSteps, assistantPolicy.maxActionsPerTurn)
      : [];
    let receptionistTools: Array<typeof REQUEST_PAGE_SNAPSHOT_TOOL> | undefined;

    // Resolve existing conversation (requires matching secret trackToken).
    let convo = body.conversationId
      ? await db.conversation.findFirst({ where: { id: String(body.conversationId), tenantId } })
      : null;
    if (body.conversationId && !convo) {
      // Do not leak existence; treat as invalid resume.
      return NextResponse.json({ error: "برای ادامه گفتگو، شناسه گفتگو نامعتبر است", code: "INVALID_CONVERSATION" }, { status: 403 });
    }
    if (convo) {
      const providedToken = typeof body.trackToken === "string" ? body.trackToken : "";
      if (!providedToken || providedToken.length < 16 || convo.trackToken !== providedToken) {
        return NextResponse.json({ error: "برای ادامه گفتگو، شناسه گفتگو نامعتبر است", code: "INVALID_TRACK_TOKEN" }, { status: 403 });
      }
      if (visitorId && !convo.visitorId) {
        // Attach legacy conversations to this visitor once they prove possession
        // of the conversation's secret trackToken.
        await db.conversation.updateMany({
          where: { id: convo.id, tenantId, visitorId: null },
          data: { visitorId },
        });
        convo = { ...convo, visitorId };
      }
    }
    // Finalize an action turn without another AI call: the widget commits the
    // human-readable result after executing/rolling back/cancelling the plan.
    if (isCommit) {
      if (!convo) return NextResponse.json({ error: "گفتگو یافت نشد", code: "INVALID_CONVERSATION" }, { status: 404 });
      const assistantText = String(rawCommit?.assistantText ?? "").trim().slice(0, 4000) || "انجام شد.";
      const committed = await db.message.create({
        data: { conversationId: convo.id, role: "assistant", content: assistantText, clientIp: ip },
        select: { id: true },
      });
      await db.conversation.update({
        where: { id: convo.id },
        data: { messageCount: { increment: 1 }, updatedAt: new Date() },
      });
      return NextResponse.json({
        conversationId: convo.id,
        trackToken: convo.trackToken,
        reply: assistantText,
        handoff: convo.status === "handoff",
        actions: [],
        lead: { detected: false, saved: false },
        growth: { isBusinessOwner: false, score: 0, signals: [] },
        leadCaptured: false,
        bookingCreated: null,
        committed: true,
        messageId: committed.id,
      });
    }
    if (reuseUserMessage && !convo) {
      return NextResponse.json({ error: "برای ادامه اقدام، گفتگوی معتبر لازم است", code: "INVALID_CONVERSATION" }, { status: 404 });
    }
    const isNewConversation = !convo;

    const clientKey = !reuseUserMessage && typeof body.clientMessageId === "string" && body.clientMessageId.length > 0 && body.clientMessageId.length <= 100
      ? body.clientMessageId
      : null;

    // Idempotent retry: return stored reply without charging again.
    if (convo && clientKey) {
      const existingMsg = await db.message.findUnique({
        where: { conversationId_clientKey: { conversationId: convo.id, clientKey } },
      });
      if (existingMsg) {
        const replyMsg = await db.message.findFirst({
          where: { conversationId: convo.id, role: "assistant", createdAt: { gte: existingMsg.createdAt } },
          orderBy: { createdAt: "asc" },
        });
        let storedSources: { id?: string; title?: string }[] = [];
        try {
          const parsed = JSON.parse(replyMsg?.sourcesJson || "[]");
          if (Array.isArray(parsed)) storedSources = parsed.map((x: any) => typeof x === "string" ? { id: x, title: "" } : x);
        } catch {}
        return NextResponse.json({
          conversationId: convo.id,
          trackToken: convo.trackToken,
          reply: replyMsg?.content || "",
          handoff: handoffEnabled && (convo.status === "handoff" || !!replyMsg?.handoff),
          ...(handoffEnabled && convo.status === "handoff" && !replyMsg ? { operatorPending: true } : {}),
          ...(widgetSettings.showConfidence ? { confidence: replyMsg?.confidence || 0 } : {}),
          ...(widgetSettings.showSources ? { sources: storedSources } : {}),
          actions: parseChatActions(replyMsg?.actionsJson),
          lead: { detected: false, saved: false },
          growth: { isBusinessOwner: false, score: 0, signals: [] },
          leadCaptured: false,
          bookingCreated: null,
          duplicate: true,
        });
      }
    }

    // Abuse caps before any spend.
    const dayStart = new Date();
    dayStart.setHours(0, 0, 0, 0);
    const [dailyTenant, dailyIp, recentIpConvos, sessionMsgCount] = await Promise.all([
      db.message.count({ where: { conversation: { tenantId }, role: "user", createdAt: { gte: dayStart } } }),
      db.message.count({ where: { clientIp: ip, role: "user", createdAt: { gte: dayStart } } }),
      isNewConversation
        ? db.conversation.count({ where: { tenantId, channel: "widget", clientIp: ip, createdAt: { gte: new Date(Date.now() - 3600_000) } } })
        : Promise.resolve(0),
      convo
        ? db.message.count({ where: { conversationId: convo.id, role: "user", createdAt: { gte: dayStart } } })
        : Promise.resolve(0),
    ]);
    if (dailyTenant >= settings.limits.dailyTenantMessages) {
      return NextResponse.json({ error: "سقف پیام روزانه این کسب‌وکار پر شده است. لطفاً فردا تلاش کنید.", code: "DAILY_TENANT_LIMIT" }, { status: 429 });
    }
    if (dailyIp >= settings.limits.dailyMessagesPerIp) {
      return NextResponse.json({ error: "تعداد پیام‌های شما امروز از حد مجاز بیشتر شده است.", code: "DAILY_IP_LIMIT" }, { status: 429 });
    }
    if (isNewConversation && recentIpConvos >= settings.limits.newConversationsPerIpPerHour) {
      return NextResponse.json({ error: "تعداد گفتگوهای جدید از این نشانی بیش از حد مجاز است. لطفاً بعداً تلاش کنید.", code: "IP_CONVERSATION_LIMIT" }, { status: 429 });
    }
    if (convo && sessionMsgCount >= settings.limits.dailySessionMessages) {
      return NextResponse.json({ error: "سقف پیام این گفتگو پر شده است. لطفاً گفتگوی جدیدی شروع کنید.", code: "SESSION_MESSAGE_LIMIT" }, { status: 429 });
    }

    // If the owner turned operator handoff off, release any previously handed-off
    // conversation back to the AI instead of leaving it stuck waiting for an operator.
    if (convo && convo.status === "handoff" && !handoffEnabled) {
      await db.conversation.update({ where: { id: convo.id }, data: { status: "ai" } });
      convo = { ...convo, status: "ai" };
    }

    // Handoff conversations belong to a human operator: never run AI again.
    // Store the visitor's message for the operator inbox and keep handoff state.
    if (convo && convo.status === "handoff") {
      if (!hasAction) {
        await db.message.create({
          data: { conversationId: convo.id, role: "user", content: message.slice(0, settings.limits.maxMessageLen), clientKey, clientIp: ip },
        });
        await db.conversation.update({
          where: { id: convo.id },
          data: { operatorUnread: { increment: 1 }, messageCount: { increment: 1 }, updatedAt: new Date() },
        });
      }
      return NextResponse.json({
        conversationId: convo.id,
        trackToken: convo.trackToken,
        reply: "",
        handoff: true,
        operatorPending: true,
        actions: [],
        lead: { detected: false, saved: false },
        growth: { isBusinessOwner: false, score: 0, signals: [] },
        leadCaptured: false,
        bookingCreated: null,
      });
    }

    const quota = await checkQuota(tenantId);
    if (!quota.ok) {
      const status = quota.code === "TENANT_SUSPENDED" || quota.code === "TENANT_DELETED" ? 403 : 429;
      return NextResponse.json({ error: quota.reason || "سهمیه پاسخگویی به پایان رسیده است", code: quota.code }, { status });
    }

    // Atomic reservations (released on any AI failure).
    if (isNewConversation) {
      const convReserve = await reserveConversations(tenantId, 1);
      if (!convReserve.ok) {
        return NextResponse.json({ error: convReserve.reason, code: convReserve.code }, { status: 429 });
      }
      reservedConv = true;
    }
    if (!reuseUserMessage) {
      const msgReserve = await reserveMessages(tenantId, 1);
      if (!msgReserve.ok) {
        if (reservedConv) { await releaseConversations(tenantId, 1); reservedConv = false; }
        return NextResponse.json({ error: msgReserve.reason, code: msgReserve.code }, { status: 429 });
      }
      reservedMsg = true;
    }

    // Continuations reuse the original user message (no duplicate Message row
    // and no second message-quota charge; tokens are still metered).
    let lastUserMessageId: string | null = null;
    let continuationQuestion = "";
    if (reuseUserMessage && convo) {
      const lastUser = await db.message.findFirst({
        where: { conversationId: convo.id, role: "user" },
        orderBy: { createdAt: "desc" },
        select: { id: true, content: true },
      });
      if (!lastUser) {
        if (reservedConv) { await releaseConversations(tenantId, 1); reservedConv = false; }
        return NextResponse.json({ error: "پیامی برای ادامه این اقدام یافت نشد" }, { status: 400 });
      }
      lastUserMessageId = lastUser.id;
      continuationQuestion = lastUser.content;
    }

    // Server-owned history (never trust client-supplied history).
    let history: { role: any; content: string; createdAt?: string }[] = [];
    if (convo) {
      const recent = await db.message.findMany({
        where: { conversationId: convo.id, role: { in: ["user", "assistant", "operator"] } },
        orderBy: { createdAt: "desc" },
        take: MAX_HISTORY,
        select: { role: true, content: true, createdAt: true },
      });
      history = recent.reverse().map((m) => ({
        role: (m.role === "operator" || m.role === "assistant" ? "assistant" : "user") as "user" | "assistant",
        content: m.content,
        createdAt: m.createdAt.toISOString(),
      }));
      if (reuseUserMessage && history.length && history[history.length - 1].role === "user") {
        history = history.slice(0, -1);
      }
    }

    // Plan feature flags gate real capabilities (leads, bookings); the tenant
    // switch above also has to be on for human handoff.
    const handoffNote = tenant.agent.handoffNote;
    const leadsAllowed = planFlags.leadCapture !== false;
    const bookingsAllowed = planFlags.bookings !== false;

    // Explicit "connect me to an operator" text takes the exact same path as
    // the widget's operator-connection button (no AI call, immediate handoff).
    const textHandoffRequest = !hasAction && !isCommit && !assistantContinuation && !rawToolResult && detectOperatorHandoffRequest(message);

    // Interactive actions (guided flow buttons / pinned FAQ buttons) answer
    // deterministically from owner-curated knowledge — no LLM call, no guessing.
    if (hasAction || textHandoffRequest) {
      const releaseReserved = async () => {
        if (reservedMsg) { await releaseMessages(tenantId, 1).catch(() => {}); reservedMsg = false; }
        if (reservedConv) { await releaseConversations(tenantId, 1).catch(() => {}); reservedConv = false; }
      };
      let userText = "";
      let replyText = "";
      let actionSources: { id: string; title: string; snippet?: string; score?: number }[] = [];
      let confidence = 0.95;
      let actionHandoff = false;
      let actions: any[] = [];
      let nextFlowState: any = null;
      if (actionKind === "handoff" || textHandoffRequest) {
        userText = textHandoffRequest && actionKind !== "handoff"
          ? message.trim().slice(0, settings.limits.maxMessageLen)
          : "درخواست اتصال به اپراتور";
        if (handoffEnabled) {
          replyText = buildHandoffReply(handoffNote);
          actionHandoff = true;
        } else {
          replyText = "اتصال به اپراتور در حال حاضر برای این کسب‌وکار غیرفعال است؛ لطفاً سوال خود را بپرسید یا از راه‌های ارتباطی کسب‌وکار تماس بگیرید.";
        }
        confidence = 0.95;
      } else if (actionKind === "faq") {
        const faq = await getFaqAnswer(tenantId, typeof rawAction.faqId === "string" ? rawAction.faqId : "");
        if (!faq) {
          await releaseReserved();
          return NextResponse.json({ error: "سوال متداول انتخابی یافت نشد" }, { status: 404 });
        }
        userText = faq.question || faq.title || "سوال متداول";
        replyText = faq.content;
        actionSources = [{ id: faq.id, title: faq.question || faq.title || "سوال متداول", score: 1 }];
        confidence = 0.97;
      } else {
        const resolved = await resolveFlowOption({
          tenantId,
          flowId: typeof rawAction.flowId === "string" ? rawAction.flowId : "",
          nodeId: typeof rawAction.nodeId === "string" ? rawAction.nodeId : "",
          optionId: typeof rawAction.optionId === "string" ? rawAction.optionId : "",
          previousState: convo?.flowStateJson,
          allowHandoff: handoffEnabled,
        });
        if (!resolved.ok) {
          await releaseReserved();
          return NextResponse.json({ error: resolved.error }, { status: resolved.status });
        }
        const selections = resolved.flowState.selections || [];
        userText = selections.length ? selections[selections.length - 1] : "انتخاب گزینه";
        replyText = resolved.handoff && handoffEnabled ? appendHandoffNote(resolved.reply, handoffNote) : resolved.reply;
        actionSources = resolved.sources;
        confidence = resolved.confidence;
        actionHandoff = resolved.handoff && handoffEnabled;
        actions = resolved.actions;
        nextFlowState = resolved.flowState;
      }
      if (!userText.trim()) userText = "گفتگو";
      if (isNewConversation) {
        convo = await db.conversation.create({
          data: {
            tenantId,
            channel: "widget",
            status: "ai",
            endUserName: verifiedCustomer?.name || "مهمان",
            ...(verifiedCustomer?.phone ? { endUserPhone: verifiedCustomer.phone } : {}),
            trackToken: randomBytes(16).toString("hex"),
            ...(visitorId ? { visitorId } : {}),
            clientIp: ip,
          },
        });
      }
      await db.message.create({
        data: { conversationId: convo!.id, role: "user", content: userText.trim().slice(0, settings.limits.maxMessageLen), clientKey, clientIp: ip },
      });
      await db.message.create({
        data: {
          conversationId: convo!.id,
          role: "assistant",
          content: replyText,
          confidence,
          tokens: 0,
          sourcesJson: JSON.stringify(actionSources.map((s) => ({ id: s.id, title: s.title }))),
          actionsJson: JSON.stringify(actions),
          handoff: actionHandoff,
          clientIp: ip,
        },
      });
      const keepHandoff = convo!.status === "handoff";
      if (actionHandoff) {
        await db.conversation.update({
          where: { id: convo!.id },
          data: {
            status: "handoff",
            handoffAt: convo!.handoffAt || new Date(),
            ...(keepHandoff ? {} : { operatorUnread: { increment: 1 } }),
            confidence,
            ...(nextFlowState ? { flowStateJson: JSON.stringify(nextFlowState) } : {}),
          },
        });
        if (!keepHandoff) {
          await notifyTenant(
            tenantId,
            "handoff",
            "گفتگوی جدید نیازمند اپراتور است",
            actionKind === "handoff"
              ? "کاربر از دکمه «اتصال به اپراتور» درخواست گفتگو با پشتیبانی داد."
              : textHandoffRequest
                ? "کاربر در گفتگو درخواست اتصال به اپراتور داد."
                : "کاربر از دکمه‌های مسیر گفتگو درخواست اتصال به اپراتور داد.",
            "/?view=operator"
          );
        }
      } else {
        await db.conversation.update({
          where: { id: convo!.id },
          data: {
            confidence,
            ...(nextFlowState ? { flowStateJson: JSON.stringify(nextFlowState) } : {}),
            ...(keepHandoff ? {} : { status: "ai" }),
          },
        });
      }
      await db.conversation.update({ where: { id: convo!.id }, data: { messageCount: { increment: 2 }, updatedAt: new Date() } });
      reservedMsg = false;
      reservedConv = false;
      return NextResponse.json({
        conversationId: convo!.id,
        trackToken: convo!.trackToken,
        reply: replyText,
        handoff: actionHandoff,
        ...(widgetSettings.showConfidence ? { confidence } : {}),
        ...(widgetSettings.showSources ? { sources: actionSources.map((s) => ({ id: s.id, title: s.title, snippet: "", score: s.score || 0 })) } : {}),
        actions,
        lead: { detected: false, saved: false },
        growth: { isBusinessOwner: false, score: 0, signals: [] },
        leadCaptured: false,
        bookingCreated: null,
      });
    }

    // Mascot play commands ("برقص", "do a little dance") are whole-message
    // intents with a fixed, admin-curated action allow-list. They answer
    // deterministically without an LLM call and still consume quota + history.
    if (!assistantContinuation && widgetSettings.launcherStyle === "mascot" && widgetSettings.avatar.interactions.aiActions) {
      const play = detectAvatarPlayIntent(message, widgetSettings.avatar.interactions.actions, tenant.language);
      if (play) {
        if (isNewConversation) {
          convo = await db.conversation.create({
            data: {
              tenantId,
              channel: "widget",
              status: "ai",
              endUserName: verifiedCustomer?.name || "مهمان",
              ...(verifiedCustomer?.phone ? { endUserPhone: verifiedCustomer.phone } : {}),
              trackToken: randomBytes(16).toString("hex"),
              ...(visitorId ? { visitorId } : {}),
              clientIp: ip,
            },
          });
        }
        await db.message.create({
          data: { conversationId: convo!.id, role: "user", content: message.trim().slice(0, settings.limits.maxMessageLen), clientKey, clientIp: ip },
        });
        await db.message.create({
          data: {
            conversationId: convo!.id,
            role: "assistant",
            content: play.reply,
            confidence: 0.96,
            tokens: 0,
            sourcesJson: "[]",
            clientIp: ip,
          },
        });
        await db.conversation.update({
          where: { id: convo!.id },
          data: { confidence: 0.96, status: "ai", messageCount: { increment: 2 }, updatedAt: new Date() },
        });
        reservedMsg = false;
        reservedConv = false;
        return NextResponse.json({
          conversationId: convo!.id,
          trackToken: convo!.trackToken,
          reply: play.reply,
          handoff: false,
          replyLanguage: play.replyLanguage,
          assistantAvatar: { action: play.action, mood: play.mood },
          actions: [],
          lead: { detected: false, saved: false },
          growth: { isBusinessOwner: false, score: 0, signals: [] },
          leadCaptured: false,
          bookingCreated: null,
        });
      }
    }

    // Opt-in visible page-section context from the website widget. It is only
    // read/used when the owner enabled pageContextEnabled in widget settings and
    // the page URL belongs to the tenant's allowed domains. This context is
    // strictly request-scoped: it must never be saved to knowledge/RAG or shared.
    let pageContext: ReturnType<typeof parsePageContext> = null;
    if (widgetSettings.pageContextEnabled) {
      const parsedContext = parsePageContext(body.pageContext);
      if (parsedContext && pageContextAllowedForTenant(parsedContext, parseAllowedDomains(tenant.allowedDomainsJson))) {
        pageContext = parsedContext;
      }
    }

    const userMessage = reuseUserMessage ? continuationQuestion : message;
    const agentInput = {
      systemPrompt: tenant.agent.systemPrompt,
      temperature: tenant.agent.temperature,
      confidenceThreshold: tenant.agent.confidenceThreshold,
      humanHandoff: handoffEnabled,
      growthLoop: tenant.agent.growthLoop,
      name: assistantName,
      model: tenant.agent.model,
      modelOverride: tenant.agent.modelOverride,
      aiProviderId: tenant.agent.aiProviderId,
      captureLeads: tenant.agent.captureLeads !== false && leadsAllowed,
      greetingMessage: widgetSettings.greeting || assistantGreeting,
      handoffNote: tenant.agent.handoffNote,
    };
    const businessProfile = {
      phone: tenant.phone,
      address: tenant.address,
      hours: tenant.hours,
      website: tenant.website,
      instagram: tenant.instagram,
      whatsapp: tenant.whatsapp,
    };
    const flowContext = convo ? parseFlowState(convo.flowStateJson).selections || [] : [];
    const pageContextForAi = pageContext || undefined;

    // Cheap decision-model routing: if the tenant configured a Decisions API
    // model (Gemini Decision 2 etc), use it to decide whether this message is a
    // page action instead of asking the main chat model. If unconfigured or it
    // fails, fall back to native tool-call routing on the main model.
    let decisionToolRequest: { id: string; name: string } | null = null;
    if (!pageActionMode && assistantContinuationAllowed) {
      const decisionProvider = await resolveDecisionProvider(tenantId).catch(() => null);
      if (decisionProvider) {
        const decision = await decidePageAction(decisionProvider, userMessage).catch((e: any) => {
          logger.warn("decision model failed — falling back to main-model tool routing", {
            tenantId,
            providerId: decisionProvider.id,
            error: e?.message || String(e),
          });
          return null;
        });
        if (decision) {
          if (decision.tokens > 0) {
            await recordUsage(tenantId, { tokens: decision.tokens, feature: "decision", model: decision.model }).catch(() => {});
          }
          logger.info("page action decision", {
            tenantId,
            probability: Number(decision.probability.toFixed(3)),
            model: decision.model,
          });
          if (decision.probability >= 0.7) {
            decisionToolRequest = { id: `call_decision_${Date.now()}`, name: REQUEST_PAGE_SNAPSHOT_TOOL.name };
          } else if (decision.probability > 0.3) {
            receptionistTools = [REQUEST_PAGE_SNAPSHOT_TOOL];
          }
        } else {
          receptionistTools = [REQUEST_PAGE_SNAPSHOT_TOOL];
        }
      } else {
        receptionistTools = [REQUEST_PAGE_SNAPSHOT_TOOL];
      }
    }

    let result: any = null;
    try {
      if (decisionToolRequest) {
        // The decision model already decided this is a page action; skip the
        // main receptionist call and ask the widget for the visible DOM.
      } else result = pageActionMode
        ? await runPageAssistant({
            tenantId,
            agent: agentInput,
            businessName: tenant.name,
            businessType: tenant.businessType,
            businessProfile,
            history,
            userMessage,
            conversationId: convo?.id,
            flowContext,
            pageContext: pageContextForAi,
            snapshot: assistantSnapshot,
            previousSteps,
            continuation: assistantContinuation,
            voiceMode: assistantVoiceMode,
            locale: typeof tenant.language === "string" ? tenant.language : "fa",
            policy: assistantPolicy,
            verifiedCustomer,
          })
        : await runReceptionist({
            tenantId,
            agent: agentInput,
            businessName: tenant.name,
            businessType: tenant.businessType,
            businessProfile,
            history,
            userMessage,
            conversationId: convo?.id,
            flowContext,
            pageContext: pageContextForAi,
            tools: receptionistTools,
            toolChoice: receptionistTools ? "auto" : undefined,
            verifiedCustomer,
          });
    } catch (e: any) {
      const code = e instanceof LLMError ? e.code : "AI_UNAVAILABLE";
      const notConfigured = code === "AI_NOT_CONFIGURED";
      logger.error("chat AI call failed — quota released", { requestTenant: tenantId, code, error: e?.message });
      await raiseAlert({
        type: notConfigured ? "ai_not_configured" : "ai_provider_outage",
        title: notConfigured ? "ارائه‌دهنده هوش مصنوعی پیکربندی نشده است" : "عدم دسترسی به سرویس هوش مصنوعی",
        message: e?.message || "provider failure",
        severity: notConfigured ? "warning" : "critical",
        tenantId,
        dedupeMinutes: 5,
      });
      if (reservedMsg) { await releaseMessages(tenantId, 1); reservedMsg = false; }
      if (reservedConv) { await releaseConversations(tenantId, 1); reservedConv = false; }
      return NextResponse.json(
        {
          error: "سرویس پاسخگویی هوشمند موقتاً در دسترس نیست. لطفاً کمی بعد دوباره تلاش کنید یا با کسب‌وکار تماس بگیرید.",
          code: notConfigured ? "AI_NOT_CONFIGURED" : "AI_UNAVAILABLE",
          retryable: true,
        },
        { status: 503, headers: { "Retry-After": "30" } }
      );
    }

    if (!handoffEnabled && result && typeof result === "object" && result.handoff) {
      result = { ...result, handoff: false };
    }

    // A successful AI turn proves the provider is configured/healthy again.
    void db.alert.updateMany({
      where: { tenantId, type: { in: ["ai_not_configured", "ai_provider_outage"] }, resolvedAt: null },
      data: { resolvedAt: new Date() },
    }).catch(() => {});

    if (isNewConversation) {
      convo = await db.conversation.create({
        data: {
          tenantId,
          channel: "widget",
          status: "ai",
          endUserName: verifiedCustomer?.name || "مهمان",
          ...(verifiedCustomer?.phone ? { endUserPhone: verifiedCustomer.phone } : {}),
          trackToken: randomBytes(16).toString("hex"),
          ...(visitorId ? { visitorId } : {}),
          clientIp: ip,
        },
      });
    }

    if (!reuseUserMessage) {
      await db.message.create({
        data: { conversationId: convo!.id, role: "user", content: message.slice(0, settings.limits.maxMessageLen), clientKey, clientIp: ip },
      });
    }

    // The decision model or the main model via native tool call requested the
    // visible page DOM. Store the user message, record usage, and return the
    // tool-call request to the widget; no assistant message is stored yet.
    const requestedTool = decisionToolRequest || (!pageActionMode && Array.isArray(result?.toolCalls)
      ? result.toolCalls.find((t: any) => t && t.name === REQUEST_PAGE_SNAPSHOT_TOOL.name)
      : null);
    if (requestedTool) {
      if (result) {
        await recordUsage(tenantId, { tokens: result.tokens, feature: "chat", model: result.model || "unknown" });
      }
      await db.conversation.update({
        where: { id: convo!.id },
        data: { messageCount: { increment: 1 }, updatedAt: new Date() },
      });
      reservedMsg = false;
      reservedConv = false;
      return NextResponse.json({
        conversationId: convo!.id,
        trackToken: convo!.trackToken,
        reply: "",
        handoff: false,
        assistantToolCall: {
          id: typeof requestedTool.id === "string" && requestedTool.id ? requestedTool.id : `call_${REQUEST_PAGE_SNAPSHOT_TOOL.name}`,
          name: REQUEST_PAGE_SNAPSHOT_TOOL.name,
        },
        assistantPolicy,
        actions: [],
        lead: { detected: false, saved: false },
        growth: { isBusinessOwner: false, score: 0, signals: [] },
        leadCaptured: false,
        bookingCreated: null,
      });
    }

    const assistantAction = pageActionMode && result.action ? result.action : null;
    const isActionTurn = !!assistantAction;
    const finalSummary = pageActionMode && typeof result.summary === "string" ? result.summary : "";
    const replyLanguage = pageActionMode && typeof result.replyLanguage === "string" ? result.replyLanguage : "";
    let finalReply = result.reply;
    if (!isActionTurn) {
      const baseContent = String(result.reply || "").trim() || finalSummary || "انجام شد.";
      const content = result.handoff ? appendHandoffNote(baseContent, handoffNote) : baseContent;
      await db.message.create({
        data: {
          conversationId: convo!.id,
          role: "assistant",
          content,
          confidence: result.confidence,
          tokens: result.tokens,
          sourcesJson: JSON.stringify(result.sources.map((s: any) => ({ id: s.id, title: s.title }))),
          handoff: result.handoff,
          clientIp: ip,
        },
      });
      finalReply = content;
    }

    // Side effects only for genuine answered turns (never for injection/off-topic/failures,
    // continuations, or page-action turns).
    // The profile/contact guard is a genuine answer, so a phone/email given there must still be captured.
    const allowSideEffects = !reuseUserMessage && !isActionTurn && (!result.guard || result.guard === "profile");
    let leadSaved = false;
    let leadPhone = "";
    if (allowSideEffects && leadsAllowed && tenant.agent.captureLeads !== false && result.lead.detected) {
      leadPhone = result.lead.phone ? result.lead.phone.replace(/[^\d+]/g, "").slice(0, 20) : "";
      if (leadPhone) {
        const lead = await db.lead.upsert({
          where: { tenantId_phone: { tenantId, phone: leadPhone } },
          create: {
            tenantId,
            conversationId: convo!.id,
            name: (result.lead.name || "مهمان").slice(0, 200),
            phone: leadPhone,
            email: (result.lead.email || "").slice(0, 200),
            source: "chat",
            intent: "inquiry",
            status: "new",
          },
          update: {},
          select: { id: true },
        });
        leadSaved = !!lead;
        await db.conversation.update({ where: { id: convo!.id }, data: { leadCaptured: true, endUserPhone: leadPhone } });
        await notifyTenant(tenantId, "lead", "لید جدید ثبت شد", `یک مشتری جدید در گفتگوی ویجت اطلاعات تماس ثبت کرد.`, "/?view=dashboard");
      }
    }

    let bookingCreated: { type: string; label: string } | null = null;
    const booking = detectBooking(message);
    if (allowSideEffects && bookingsAllowed && booking.detected && booking.type) {
      const bookingLabels: Record<string, string> = { order: "سفارش", reservation: "رزرو", appointment: "نوبت", callback: "درخواست تماس" };
      try {
        await db.booking.create({
          data: {
            tenantId,
            conversationId: convo!.id,
            type: booking.type,
            dedupeKey: `${convo!.id}:${booking.type}`,
            payloadJson: JSON.stringify({
              details: booking.details,
              label: bookingLabels[booking.type],
              endUserName: result.lead.name || "مهمان",
              endUserPhone: leadPhone,
              capturedAt: new Date().toISOString(),
            }),
            status: "pending",
          },
        });
        bookingCreated = { type: booking.type, label: bookingLabels[booking.type] };
      } catch (e: any) {
        if (e?.code !== "P2002") throw e;
      }
      if (bookingCreated) {
        await notifyTenant(tenantId, "booking", `${bookingCreated.label} جدید ثبت شد`, "یک درخواست جدید از طریق ویجت ثبت شد.", "/?view=dashboard");
      }
    }

    if (allowSideEffects && result.growth.isBusinessOwner) {
      try {
        await db.internalLead.create({
          data: { tenantId, conversationId: convo!.id, endUserName: "کاربر نهایی", signal: "business_owner_signal", score: result.growth.score, status: "new" },
        });
      } catch (e: any) {
        if (e?.code !== "P2002") throw e;
      }
    }

    // Handoff lifecycle + unanswered questions report.
    const keepHandoff = convo!.status === "handoff";
    if (result.handoff) {
      await db.conversation.update({
        where: { id: convo!.id },
        data: { status: "handoff", handoffAt: convo!.handoffAt || new Date(), operatorUnread: { increment: 1 }, confidence: result.confidence },
      });
      await db.unansweredQuestion.create({
        data: { tenantId, conversationId: convo!.id, question: message.slice(0, 500), reason: "low_confidence" },
      });
      await notifyTenant(tenantId, "handoff", "گفتگوی جدید نیازمند اپراتور است", "منشی نتوانست با اطمینان پاسخ دهد و گفتگو به اپراتور ارجاع شد.", "/?view=operator", null, { push: !keepHandoff });
    } else if (result.guard === "no_source") {
      await db.unansweredQuestion.create({
        data: { tenantId, conversationId: convo!.id, question: message.slice(0, 500), reason: "no_source" },
      });
      await db.conversation.update({
        where: { id: convo!.id },
        data: { confidence: result.confidence, ...(keepHandoff ? {} : { status: "ai" }) },
      });
    } else {
      await db.conversation.update({
        where: { id: convo!.id },
        data: { confidence: result.confidence, ...(keepHandoff ? {} : { status: "ai" }) },
      });
    }

    await recordUsage(tenantId, { tokens: result.tokens, feature: "chat", model: result.model || "unknown" });
    const savedMessages = (reuseUserMessage ? 0 : 1) + (isActionTurn ? 0 : 1);
    await db.conversation.update({
      where: { id: convo!.id },
      data: { ...(savedMessages > 0 ? { messageCount: { increment: savedMessages } } : {}), updatedAt: new Date() },
    });

    reservedMsg = false;
    reservedConv = false;

    return NextResponse.json({
      conversationId: convo!.id,
      trackToken: convo!.trackToken,
      reply: finalReply,
      handoff: result.handoff,
      ...(assistantRequested
        ? {
            summary: finalSummary,
            replyLanguage,
            assistantAction,
            assistantPolicy,
          }
        : {}),
      ...(widgetSettings.showConfidence ? { confidence: result.confidence } : {}),
      ...(widgetSettings.showSources
        ? { sources: result.sources.map((s: any) => ({ id: s.id, title: s.title, snippet: "", score: s.score })) }
        : {}),
      lead: { detected: result.lead.detected, saved: leadSaved },
      growth: result.growth,
      leadCaptured: leadSaved,
      bookingCreated,
    });
  } catch (e: any) {
    if (reservedMsg) await releaseMessages(tenantIdForRelease, 1).catch(() => {});
    if (reservedConv) await releaseConversations(tenantIdForRelease, 1).catch(() => {});
    return handleRouteError(e, "chat");
  }
}
