import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getBusinessType } from "@/lib/business-types";
import { getAuthUser, isResponse, requireTenantOwner } from "@/lib/auth";
import { clientIp, rateLimit, tooManyRequests } from "@/lib/rate-limit";
import { parseJsonLimited, handleRouteError } from "@/lib/http";
import { writeAudit } from "@/lib/audit";
import { guardFeature } from "@/lib/plan-guards";
import { isDecisionModelName } from "@/lib/decision-models";
import { sanitizeHandoffNote } from "@/lib/handoff-message";
import { markBotlerManuallyManagedIfPlatform } from "@/lib/platform-tenant";

function safeChannels(json: string): string[] {
  try {
    const parsed = JSON.parse(json || "[]");
    return Array.isArray(parsed) ? parsed.filter((c) => typeof c === "string") : [];
  } catch {
    return [];
  }
}

export async function GET(req: Request, { params }: { params: Promise<{ tenantId: string }> }) {
  const { tenantId } = await params;

  const user = await getAuthUser(req);
  // Full agent config (system prompt, model, provider) is owner-level only;
  // operators fall through to the public projection.
  const isOwner = !!user && (user.role === "super_admin" || (user.role === "business_owner" && user.tenantId === tenantId));

  if (isOwner) {
    const agent = await db.agent.findUnique({ where: { tenantId } });
    if (!agent) return NextResponse.json({ error: "not found" }, { status: 404 });
    return NextResponse.json({ ...agent, channels: safeChannels(agent.channelsJson) });
  }

  // Public projection for the embeddable widget — greeting only, no prompt/config
  const limit = await rateLimit(`agent-public:${clientIp(req)}`, 120, 60_000);
  if (!limit.ok) return tooManyRequests(limit.retryAfterSec);

  const agent = await db.agent.findUnique({
    where: { tenantId },
    select: { name: true, greetingMessage: true, voiceEnabled: true },
  });
  if (!agent) return NextResponse.json({ error: "not found" }, { status: 404 });
  return NextResponse.json(agent);
}

export async function PATCH(req: Request, { params }: { params: Promise<{ tenantId: string }> }) {
  const { tenantId } = await params;
  const auth = await requireTenantOwner(req, tenantId, { allowSuperAdmin: true });
  if (isResponse(auth)) return auth;

  try {
    const body = await parseJsonLimited<any>(req, 64 * 1024);
    const allowed = ["name", "systemPrompt", "model", "modelOverride", "temperature", "confidenceThreshold", "greetingMessage", "handoffNote", "voiceEnabled", "humanHandoff", "growthLoop", "captureLeads", "aiProviderId", "decisionProviderId"];
    const data: any = {};
    for (const k of allowed) if (k in body) data[k] = body[k];
    if (data.modelOverride !== undefined) {
      if (typeof data.modelOverride !== "string") delete data.modelOverride;
      else data.modelOverride = data.modelOverride.trim().slice(0, 100);
    }
    if (data.humanHandoff === true) {
      const hg = await guardFeature(auth.tenantId, "humanHandoff", "انتقال گفتگو به اپراتور");
      if (!hg.ok) return NextResponse.json({ error: hg.error, code: hg.code }, { status: 403 });
    }
    if (data.aiProviderId !== undefined) {
      if (data.aiProviderId === null || data.aiProviderId === "") data.aiProviderId = null;
      else if (typeof data.aiProviderId !== "string") delete data.aiProviderId;
      else {
        const provider = await db.aiProvider.findFirst({ where: { id: data.aiProviderId, isActive: true, OR: [{ tenantId: auth.tenantId }, { isGlobal: true }] }, select: { id: true, model: true } });
        if (!provider) return NextResponse.json({ error: "ارائه‌دهنده انتخاب‌شده معتبر یا فعال نیست" }, { status: 400 });
        if (isDecisionModelName(provider.model)) {
          return NextResponse.json({ error: "مدل تصمیم‌گیری برای پاسخ‌گویی متنی قابل استفاده نیست؛ آن را به‌عنوان «مدل تصمیم‌گیری» انتخاب کنید." }, { status: 400 });
        }
        data.aiProviderId = provider.id;
      }
    }
    if (data.decisionProviderId !== undefined) {
      if (data.decisionProviderId === null || data.decisionProviderId === "") data.decisionProviderId = null;
      else if (typeof data.decisionProviderId !== "string") delete data.decisionProviderId;
      else {
        const provider = await db.aiProvider.findFirst({ where: { id: data.decisionProviderId, isActive: true, OR: [{ tenantId: auth.tenantId }, { isGlobal: true }] }, select: { id: true, type: true } });
        if (!provider) return NextResponse.json({ error: "ارائه‌دهنده مدل تصمیم‌گیری انتخاب‌شده معتبر یا فعال نیست" }, { status: 400 });
        if (!["opencode", "openrouter", "gemini", "openai", "custom"].includes(provider.type)) {
          return NextResponse.json({ error: "این نوع ارائه‌دهنده از Decisions API پشتیبانی نمی‌کند" }, { status: 400 });
        }
        data.decisionProviderId = provider.id;
      }
    }

  if (typeof data.name === "string" && data.name.length > 120) data.name = data.name.slice(0, 120);
  if (typeof data.systemPrompt === "string" && data.systemPrompt.length > 20000) data.systemPrompt = data.systemPrompt.slice(0, 20000);
  if (typeof data.greetingMessage === "string" && data.greetingMessage.length > 2000) data.greetingMessage = data.greetingMessage.slice(0, 2000);
  if (data.handoffNote !== undefined) {
    if (typeof data.handoffNote === "string") data.handoffNote = sanitizeHandoffNote(data.handoffNote);
    else if (data.handoffNote === null) data.handoffNote = "";
    else delete data.handoffNote;
  }
  if (data.model !== undefined && (typeof data.model !== "string" || !data.model.trim())) delete data.model;
  else if (typeof data.model === "string") data.model = data.model.slice(0, 100);
  if (data.temperature !== undefined && (typeof data.temperature !== "number" || data.temperature < 0 || data.temperature > 2)) delete data.temperature;
  if (data.confidenceThreshold !== undefined && (typeof data.confidenceThreshold !== "number" || data.confidenceThreshold < 0 || data.confidenceThreshold > 1)) delete data.confidenceThreshold;
  for (const k of ["voiceEnabled", "humanHandoff", "growthLoop", "captureLeads"] as const) {
    if (data[k] !== undefined && typeof data[k] !== "boolean") delete data[k];
  }

  if (body.channels) {
    if (!Array.isArray(body.channels)) return NextResponse.json({ error: "channels باید آرایه باشد" }, { status: 400 });
    const allowedChannels = ["website", "widget", "instagram", "whatsapp", "telegram", "bale", "voice"];
    data.channelsJson = JSON.stringify(body.channels.filter((c: unknown) => typeof c === "string" && allowedChannels.includes(c)));
  }

  let agent = await db.agent.findUnique({ where: { tenantId: auth.tenantId } });
  if (!agent) {
    const bt = getBusinessType(typeof body.businessType === "string" ? body.businessType : "other");
    agent = await db.agent.create({
      data: { tenantId: auth.tenantId, systemPrompt: bt.prompt, ...data },
    });
  } else {
    agent = await db.agent.update({ where: { tenantId: auth.tenantId }, data });
  }
  await markBotlerManuallyManagedIfPlatform(auth.tenantId);
  await writeAudit({
    req, actor: auth.user, tenantId: auth.tenantId, action: "owner.agent_updated", targetType: "agent", targetId: agent.id,
    before: { name: agent.name, modelOverride: agent.modelOverride, aiProviderId: agent.aiProviderId, decisionProviderId: agent.decisionProviderId, humanHandoff: agent.humanHandoff, handoffNote: agent.handoffNote },
    after: { name: agent.name, modelOverride: agent.modelOverride, aiProviderId: agent.aiProviderId, decisionProviderId: agent.decisionProviderId, humanHandoff: agent.humanHandoff, handoffNote: agent.handoffNote },
  });
  return NextResponse.json({ ...agent, channels: safeChannels(agent.channelsJson) });
  } catch (e) {
    return handleRouteError(e, "agent PATCH");
  }
}
