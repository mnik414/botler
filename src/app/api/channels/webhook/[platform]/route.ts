import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getChannelAdapter } from "@/lib/channel-adapters";
import { runReceptionist, detectBooking, normalizePhone } from "@/lib/ai-engine";
import { checkQuota, reserveMessages, reserveConversations, releaseMessages, releaseConversations, recordUsage } from "@/lib/quota";
import { createHash, randomBytes } from "crypto";
import { decryptSecret } from "@/lib/crypto";
import { safeEqual } from "@/lib/safe-equal";
import { readTextLimited, HttpError, handleRouteError, parseJsonLimited } from "@/lib/http";
import { LLMError } from "@/lib/llm-providers";
import { raiseAlert, notifyTenant } from "@/lib/alerts";
import { logger } from "@/lib/logger";
import { clientIp, rateLimit, tooManyRequests } from "@/lib/rate-limit";
import { appendHandoffNote } from "@/lib/handoff-message";
import { parseWidgetSettings } from "@/lib/tenant-settings";
import { effectiveAssistantName, resolveAssistantGreeting } from "@/lib/avatar/config";

const MAX_BODY_BYTES = 256 * 1024;
const MAX_DELIVERY_ATTEMPTS = 3;

export async function POST(req: Request, { params }: { params: Promise<{ platform: string }> }) {
  try {
    const { platform } = await params;
    const { searchParams } = new URL(req.url);
    const tenantId = searchParams.get("tenantId");
    const key = searchParams.get("key") || "";
    if (!tenantId) return NextResponse.json({ error: "tenantId required" }, { status: 400 });
    const adapter = getChannelAdapter(platform);
    if (!adapter) return NextResponse.json({ error: "platform not supported" }, { status: 400 });

    const rl = await rateLimit(`webhook:${platform}:${tenantId}:${clientIp(req)}`, 300, 60_000);
    if (!rl.ok) return tooManyRequests(rl.retryAfterSec);

    const conn = await db.channelConnection.findFirst({ where: { tenantId, platform, status: "connected" } });
    if (!conn) return NextResponse.json({ error: "channel not connected" }, { status: 404 });

    // Bounded body read BEFORE auth/parsing.
    const rawBody = await readTextLimited(req, MAX_BODY_BYTES);

    let credentials: any = {};
    try { credentials = JSON.parse(decryptSecret(conn.credentialsJson) || "{}"); } catch { credentials = {}; }
    const webhookSecret = decryptSecret(conn.webhookSecret || "");
    const headers: Record<string, string> = {};
    req.headers.forEach((v, k) => { headers[k.toLowerCase()] = v; });

    // Verify signature/secret BEFORE JSON parsing (raw body used for HMAC).
    if (!adapter.verifyWebhook(headers, rawBody, { secret: webhookSecret, credentials, key })) {
      return NextResponse.json({ error: "webhook verification failed" }, { status: 403 });
    }

    let body: any;
    try {
      body = JSON.parse(rawBody);
    } catch {
      return NextResponse.json({ error: "invalid body" }, { status: 400 });
    }
    if (!body || typeof body !== "object") return NextResponse.json({ error: "invalid body" }, { status: 400 });

    const parsedMessages = adapter.parseIncomingMessages(body);
    if (!parsedMessages.length) return NextResponse.json({ ok: true, message: "no text message" });

    if (!conn.autoReply) return NextResponse.json({ ok: true, message: "auto-reply disabled" });

    const tenant = await db.tenant.findUnique({ where: { id: tenantId }, include: { agent: true } });
    if (!tenant || !tenant.agent || tenant.deletedAt || tenant.status === "deleted") {
      return NextResponse.json({ error: "tenant not found" }, { status: 404 });
    }
    // Real status reporting: never silently drop on suspension/quota (HTTP 200).
    if (tenant.status === "suspended") {
      return NextResponse.json({ error: "این کسب‌وکار موقتاً غیرفعال شده است", code: "TENANT_SUSPENDED" }, { status: 403 });
    }
    const quota = await checkQuota(tenantId);
    if (!quota.ok) {
      const status = quota.code === "TENANT_SUSPENDED" || quota.code === "TENANT_DELETED" ? 403 : 429;
      return NextResponse.json({ error: quota.reason || "سهمیه پاسخگویی به پایان رسیده است", code: quota.code }, { status, headers: status === 429 ? { "Retry-After": "60" } : {} });
    }

    let finalBody: any = null;
    for (const parsed of parsedMessages) {
      const outcome = await processMessage({ platform, tenantId, conn, adapter, credentials, parsed, tenant });
      if (outcome.status !== 200) return NextResponse.json(outcome.body, { status: outcome.status });
      finalBody = outcome.body;
    }
    if (finalBody && (finalBody.duplicate || finalBody.dead || finalBody.resent || finalBody.operatorPending)) {
      return NextResponse.json(finalBody);
    }
    return NextResponse.json({ ok: true, replied: true });
  } catch (e) {
    if (e instanceof HttpError) return NextResponse.json({ error: e.message, code: e.code }, { status: e.status });
    return handleRouteError(e, "channels/webhook");
  }
}


interface ProcessArgs {
  platform: string;
  tenantId: string;
  conn: any;
  adapter: NonNullable<ReturnType<typeof getChannelAdapter>>;
  credentials: any;
  parsed: { senderId: string; senderName: string; text: string; eventKey: string };
  tenant: any;
}

async function recordDeliveryFailure(eventRow: { id: string; attempts: number }, conn: any, tenantId: string, error: string): Promise<{ dead: boolean }> {
  const nextAttempts = (eventRow.attempts || 0) + 1;
  const dead = nextAttempts >= MAX_DELIVERY_ATTEMPTS;
  await db.processedEvent.update({
    where: { id: eventRow.id },
    data: {
      attempts: nextAttempts,
      lastError: error.slice(0, 500),
      ...(dead ? { status: "failed", failedAt: new Date() } : {}),
    },
  }).catch(() => {});
  await db.channelConnection.update({
    where: { id: conn.id },
    data: { errorMessage: error.slice(0, 500), lastErrorAt: new Date(), lastTestOk: false },
  }).catch(() => {});
  if (dead) {
    await raiseAlert({
      type: "webhook_delivery_failed",
      title: "ارسال پیام کانال ناموفق ماند (dead-letter)",
      message: `${conn.platform}: ${error}`.slice(0, 800),
      severity: "critical",
      tenantId,
      dedupeMinutes: 5,
    });
    await notifyTenant(tenantId, "channel_failure", "ارسال پاسخ در کانال ناموفق بود", `کانال ${conn.platform} پس از ${MAX_DELIVERY_ATTEMPTS} تلاش موفق نشد.`, "/?view=dashboard");
  }
  return { dead };
}

async function processMessage({ platform, tenantId, conn, adapter, credentials, parsed, tenant }: ProcessArgs): Promise<{ status: number; body: any }> {
  if (!parsed.senderId) return { status: 200, body: { ok: true, message: "missing sender id" } };
  const eventKey = (parsed.eventKey || createHash("sha256").update(`${parsed.senderId}:${parsed.text}`).digest("hex")).slice(0, 128);

  const existing = await db.processedEvent.findUnique({
    where: { tenantId_platform_eventKey: { tenantId, platform, eventKey } },
  });
  if (existing) {
    if (existing.status === "failed") return { status: 200, body: { ok: true, dead: true, message: "delivery permanently failed" } };
    if (existing.status === "done") return { status: 200, body: { ok: true, duplicate: true } };
    if (existing.replyText) {
      const sendResult = await adapter.sendMessage(credentials, String(parsed.senderId), existing.replyText);
      if (!sendResult.ok) {
        const { dead } = await recordDeliveryFailure(existing, conn, tenantId, sendResult.error || "send failed");
        return dead ? { status: 200, body: { ok: true, dead: true } } : { status: 502, body: { error: "failed to send reply" } };
      }
      await db.processedEvent.update({ where: { id: existing.id }, data: { status: "done", attempts: 0, lastError: "" } }).catch(() => {});
      return { status: 200, body: { ok: true, replied: true, resent: true } };
    }
    return { status: 200, body: { ok: true, duplicate: true } };
  }

  // Claim event key for idempotency before reserving quota.
  let event;
  try {
    event = await db.processedEvent.create({ data: { platform, eventKey, tenantId, status: "pending" } });
  } catch (e: any) {
    if (e?.code === "P2002") return { status: 200, body: { ok: true, duplicate: true } };
    throw e;
  }

  let reservedMsg = false;
  let reservedConv = false;
  const senderKey = `${tenantId}:${platform}:${parsed.senderId}`.slice(0, 300);
  let existingConv = await db.conversation.findUnique({ where: { senderKey }, select: { id: true, status: true } });
  const isNewConversation = !existingConv;
  const handoffEnabled = conn.handoffEnabled !== false && tenant.agent.humanHandoff === true;

  try {
    // Owner disabled operator handoff: release any waiting conversation back to AI.
    if (existingConv && existingConv.status === "handoff" && !handoffEnabled) {
      await db.conversation.update({ where: { id: existingConv.id }, data: { status: "ai" } });
      existingConv = { ...existingConv, status: "ai" };
    }
    // Handoff conversations belong to a human operator: store the message for the
    // operator inbox without calling the AI or sending an automated channel reply.
    if (existingConv && existingConv.status === "handoff") {
      await db.message.create({ data: { conversationId: existingConv.id, role: "user", content: String(parsed.text).slice(0, 4000) } });
      await db.conversation.update({
        where: { id: existingConv.id },
        data: { operatorUnread: { increment: 1 }, messageCount: { increment: 1 }, updatedAt: new Date() },
      });
      await db.processedEvent.update({ where: { id: event.id }, data: { status: "done", attempts: 0, lastError: "" } });
      return { status: 200, body: { ok: true, operatorPending: true } };
    }
    if (isNewConversation) {
      const convReserve = await reserveConversations(tenantId, 1);
      if (!convReserve.ok) {
        await db.processedEvent.delete({ where: { id: event.id } }).catch(() => {});
        return { status: 429, body: { error: convReserve.reason, code: convReserve.code } };
      }
      reservedConv = true;
    }
    const reserved = await reserveMessages(tenantId, 1);
    if (!reserved.ok) {
      if (reservedConv) await releaseConversations(tenantId, 1);
      await db.processedEvent.delete({ where: { id: event.id } }).catch(() => {});
      return { status: 429, body: { error: reserved.reason, code: reserved.code } };
    }
    reservedMsg = true;

    let history: { role: "user" | "assistant"; content: string; createdAt: string }[] = [];
    if (existingConv) {
      const recent = await db.message.findMany({
        where: { conversationId: existingConv.id, role: { in: ["user", "assistant", "operator"] } },
        orderBy: { createdAt: "desc" },
        take: 8,
        select: { role: true, content: true, createdAt: true },
      });
      history = recent.reverse().map((m) => ({
        role: (m.role === "assistant" || m.role === "operator" ? "assistant" : "user") as "user" | "assistant",
        content: m.content,
        createdAt: m.createdAt.toISOString(),
      }));
    }

    let result;
    try {
      const widgetSettings = parseWidgetSettings(tenant.widgetSettingsJson);
      const assistantName = effectiveAssistantName(tenant.agent.name, widgetSettings);
      const rawGreeting = widgetSettings.greeting || tenant.agent.greetingMessage || `سلام! من ${assistantName} هستم. چطور می‌توانم کمکتان کنم؟`;
      const greetingMessage = widgetSettings.greeting
        ? widgetSettings.greeting
        : resolveAssistantGreeting(rawGreeting, { oldName: tenant.agent.name, newName: assistantName, businessName: tenant.name });
      result = await runReceptionist({
        tenantId,
        agent: {
          systemPrompt: tenant.agent.systemPrompt,
          temperature: tenant.agent.temperature,
          confidenceThreshold: tenant.agent.confidenceThreshold,
          humanHandoff: handoffEnabled,
          growthLoop: tenant.agent.growthLoop,
          name: assistantName,
          model: tenant.agent.model,
          modelOverride: tenant.agent.modelOverride,
          aiProviderId: tenant.agent.aiProviderId,
          captureLeads: tenant.agent.captureLeads,
          greetingMessage,
          handoffNote: tenant.agent.handoffNote,
        },
        businessName: tenant.name,
        businessType: tenant.businessType,
        businessProfile: { phone: tenant.phone, address: tenant.address, hours: tenant.hours, website: tenant.website, instagram: tenant.instagram, whatsapp: tenant.whatsapp },
        history,
        userMessage: String(parsed.text).slice(0, 4000),
        conversationId: existingConv?.id,
      });
    } catch (e: any) {
      const code = e instanceof LLMError ? e.code : "AI_UNAVAILABLE";
      if (reservedMsg) await releaseMessages(tenantId, 1);
      if (reservedConv) await releaseConversations(tenantId, 1);
      await db.processedEvent.delete({ where: { id: event.id } }).catch(() => {});
      logger.error("webhook AI failure — quota released", { tenantId, platform, code, error: e?.message });
      await raiseAlert({
        type: code === "AI_NOT_CONFIGURED" ? "ai_not_configured" : "ai_provider_outage",
        title: "خطای سرویس هوش مصنوعی در کانال",
        message: e?.message || "provider failure",
        severity: code === "AI_NOT_CONFIGURED" ? "warning" : "critical",
        tenantId,
        dedupeMinutes: 5,
      });
      return { status: 503, body: { error: "سرویس هوش مصنوعی موقتاً در دسترس نیست", code, retryable: true } };
    }

    if (result.handoff && !handoffEnabled) {
      result = { ...result, handoff: false };
    }
    if (result.handoff) {
      result = { ...result, reply: appendHandoffNote(result.reply, tenant.agent.handoffNote) };
    }

    const conversation = await db.conversation.upsert({
      where: { senderKey },
      create: {
        tenantId,
        channel: platform,
        status: "ai",
        endUserName: (parsed.senderName || "کاربر").slice(0, 200),
        endUserPhone: String(parsed.senderId).slice(0, 50),
        senderKey,
        trackToken: randomBytes(16).toString("hex"),
      },
      update: {},
    });

    await db.message.create({ data: { conversationId: conversation.id, role: "user", content: String(parsed.text).slice(0, 4000) } });
    const assistantMessage = await db.message.create({
      data: {
        conversationId: conversation.id,
        role: "assistant",
        content: result.reply,
        confidence: result.confidence,
        tokens: result.tokens,
        sourcesJson: JSON.stringify(result.sources.map((s) => s.id)),
        handoff: result.handoff,
        deliveryStatus: "pending",
        channelPlatform: platform,
        externalRecipient: String(parsed.senderId),
      },
    });

    const allowSideEffects = !result.guard;
    const leadPhone = normalizePhone(parsed.senderId || "") || normalizePhone(result.lead.phone || "");
    let storedPhone = leadPhone || String(parsed.senderId).slice(0, 50);
    if (allowSideEffects && tenant.agent.captureLeads !== false && result.lead.detected && leadPhone) {
      await db.lead.upsert({
        where: { tenantId_phone: { tenantId, phone: leadPhone } },
        create: {
          tenantId, conversationId: conversation.id, name: (result.lead.name || parsed.senderName || "مهمان").slice(0, 200),
          phone: leadPhone, email: (result.lead.email || "").slice(0, 200), source: platform === "voice" ? "voice" : "chat", intent: "inquiry", status: "new",
        },
        update: {},
      });
      await db.conversation.update({ where: { id: conversation.id }, data: { leadCaptured: true, endUserPhone: leadPhone } });
      await notifyTenant(tenantId, "lead", "لید جدید از کانال", `کانال ${platform}`, "/?view=dashboard");
    }

    const booking = detectBooking(String(parsed.text));
    if (allowSideEffects && booking.detected && booking.type) {
      try {
        await db.booking.create({
          data: {
            tenantId, conversationId: conversation.id, type: booking.type,
            dedupeKey: `${conversation.id}:${booking.type}`,
            payloadJson: JSON.stringify({ details: booking.details, label: booking.type, endUserName: parsed.senderName || "کاربر", endUserPhone: storedPhone, capturedAt: new Date().toISOString() }),
            status: "pending",
          },
        });
        await notifyTenant(tenantId, "booking", "درخواست جدید از کانال", `کانال ${platform}`, "/?view=dashboard");
      } catch (e: any) { if (e?.code !== "P2002") throw e; }
    }

    if (allowSideEffects && result.growth.isBusinessOwner) {
      try {
        await db.internalLead.create({
          data: { tenantId, conversationId: conversation.id, endUserName: "کاربر نهایی", signal: "business_owner_signal", score: result.growth.score, status: "new" },
        });
      } catch (e: any) { if (e?.code !== "P2002") throw e; }
    }

    if (result.handoff) {
      await db.conversation.update({
        where: { id: conversation.id },
        data: { confidence: result.confidence, messageCount: { increment: 2 }, updatedAt: new Date(), status: "handoff", handoffAt: conversation.handoffAt || new Date(), operatorUnread: { increment: 1 } },
      });
      if (result.guard !== "handoff_request") {
        await db.unansweredQuestion.create({ data: { tenantId, conversationId: conversation.id, question: String(parsed.text).slice(0, 500), reason: "low_confidence" } });
      }
      await notifyTenant(
        tenantId,
        "handoff",
        "گفتگوی کانال نیازمند اپراتور است",
        result.guard === "handoff_request" ? `کاربر در کانال ${platform} درخواست اتصال به اپراتور داد.` : `کانال ${platform}`,
        "/?view=operator"
      );
    } else {
      await db.conversation.update({
        where: { id: conversation.id },
        data: { confidence: result.confidence, messageCount: { increment: 2 }, updatedAt: new Date(), ...(conversation.status === "handoff" ? {} : { status: "ai" }) },
      });
    }

    await db.channelConnection.update({ where: { id: conn.id }, data: { messageCount: { increment: 1 }, lastMessageAt: new Date(), errorMessage: "" } });
    await recordUsage(tenantId, { tokens: result.tokens, feature: `channel:${platform}`, model: result.model || "unknown" });

    // Persist reply text before outbound delivery for retry without re-billing.
    await db.processedEvent.update({ where: { id: event.id }, data: { replyText: result.reply } });

    const sendResult = await adapter.sendMessage(credentials, String(parsed.senderId), result.reply);
    if (!sendResult.ok) {
      const error = sendResult.error || "send failed";
      await db.message.update({ where: { id: assistantMessage.id }, data: { deliveryStatus: "failed", deliveryError: error.slice(0, 500) } }).catch(() => {});
      const { dead } = await recordDeliveryFailure(event, conn, tenantId, error);
      return dead ? { status: 200, body: { ok: true, dead: true } } : { status: 502, body: { error: "failed to send reply" } };
    }
    await db.message.update({ where: { id: assistantMessage.id }, data: { deliveryStatus: "delivered", deliveredAt: new Date(), deliveryError: "" } }).catch(() => {});
    await db.processedEvent.update({ where: { id: event.id }, data: { status: "done", attempts: 0, lastError: "" } });
    return { status: 200, body: { ok: true, replied: true } };
  } catch (e: any) {
    if (reservedMsg) await releaseMessages(tenantId, 1);
    if (reservedConv) await releaseConversations(tenantId, 1);
    logger.error("webhook processing error", { tenantId, platform, error: e?.message || String(e) });
    await db.processedEvent.deleteMany({ where: { id: event.id, replyText: "" } }).catch(() => {});
    return { status: 500, body: { error: "خطای سرور در پردازش پیام" } };
  }
}

export async function GET(req: Request, { params }: { params: Promise<{ platform: string }> }) {
  try {
    const { platform } = await params;
    const { searchParams } = new URL(req.url);
    const tenantId = searchParams.get("tenantId");
    const mode = searchParams.get("hub.mode");
    const token = searchParams.get("hub.verify_token");
    const challenge = searchParams.get("hub.challenge");
    if (mode === "subscribe" && token && tenantId) {
      const conn = await db.channelConnection.findFirst({ where: { tenantId, platform, status: "connected" } });
      if (conn) {
        let creds: any = {};
        try { creds = JSON.parse(decryptSecret(conn.credentialsJson) || "{}"); } catch { creds = {}; }
        if (typeof creds.verifyToken === "string" && safeEqual(token, creds.verifyToken)) {
          return new NextResponse(challenge || "", { status: 200 });
        }
      }
      return new NextResponse("forbidden", { status: 403 });
    }
    return new NextResponse("OK", { status: 200 });
  } catch (e) {
    return handleRouteError(e, "channels/webhook GET");
  }
}
