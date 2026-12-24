import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { clientIp, rateLimit, tooManyRequests } from "@/lib/rate-limit";
import { readFormLimited, HttpError } from "@/lib/http";
import { getPlatformSettings } from "@/lib/config";
import { verifyWidgetToken, decryptSecret } from "@/lib/crypto";
import { parseAllowedDomains, originHostFromRequest, platformHost, hostAllowed, parseWidgetSettings } from "@/lib/tenant-settings";
import { getTenantEntitlements } from "@/lib/entitlements";
import { resolveAssistantPolicy } from "@/lib/assistant-policy";
import { checkQuota, recordUsage } from "@/lib/quota";
import { transcribeAudio, LLMError, type AiProviderConfig, type ProviderType } from "@/lib/llm-providers";
import { logger } from "@/lib/logger";

export const runtime = "nodejs";

const MAX_AUDIO_BYTES = 10 * 1024 * 1024;
const ALLOWED_MIMES = ["audio/webm", "audio/ogg", "audio/mp4", "audio/mpeg", "audio/wav", "audio/x-wav", "audio/m4a", "audio/x-m4a"];
const STT_PROVIDER_TYPES = new Set(["openai", "custom", "openrouter", "opencode"]);

async function resolveSttProvider() {
  const settings = await getPlatformSettings();
  const id = settings.assistant.sttProviderId;
  if (!id) return { settings, provider: null as null | { row: any; config: AiProviderConfig } };
  const row = await db.aiProvider.findUnique({ where: { id } });
  if (!row || !row.isActive) return { settings, provider: null as null | { row: any; config: AiProviderConfig } };
  const model = (settings.assistant.sttModel || row.model || "whisper-1").trim().slice(0, 120);
  const config: AiProviderConfig = {
    id: row.id,
    type: row.type as ProviderType,
    apiKey: decryptSecret(row.apiKey),
    baseUrl: row.baseUrl || "",
    model,
  };
  return { settings, provider: { row, config } };
}

// GET /api/widget/transcribe — tells the widget whether private/server-side
// speech-to-text is configured; otherwise the browser dictation fallback is used.
export async function GET() {
  try {
    const { provider } = await resolveSttProvider();
    return NextResponse.json(
      { serverStt: Boolean(provider), maxAudioBytes: MAX_AUDIO_BYTES },
      { headers: { "cache-control": "no-store" } },
    );
  } catch {
    return NextResponse.json({ serverStt: false }, { headers: { "cache-control": "no-store" } });
  }
}

function mimeAllowed(mime: string): boolean {
  const base = mime.split(";")[0].trim().toLowerCase();
  return ALLOWED_MIMES.includes(base);
}

// POST /api/widget/transcribe — multipart audio → text for the widget's
// push-to-talk. Auth = signed widget token + tenant match + allowed embed
// origin; audio is discarded after transcription and never logged/stored.
export async function POST(req: Request) {
  try {
    const ip = clientIp(req);
    const limit = await rateLimit(`widget-stt:${ip}`, 20, 60_000);
    if (!limit.ok) return tooManyRequests(limit.retryAfterSec);

    let form: FormData;
    try {
      form = await readFormLimited(req, MAX_AUDIO_BYTES + 256 * 1024);
    } catch (e) {
      if (e instanceof HttpError) return NextResponse.json({ error: "حجم فایل صوتی بیش از حد مجاز است" }, { status: e.status });
      return NextResponse.json({ error: "فرم صوتی نامعتبر است" }, { status: 400 });
    }

    const tenantId = String(form.get("tenantId") || "");
    const token = String(form.get("widgetToken") || "");
    if (!tenantId) return NextResponse.json({ error: "tenantId الزامی است" }, { status: 400 });
    const session = verifyWidgetToken(token);
    if (!session) {
      return NextResponse.json({ error: "نشست ویجت نامعتبر یا منقضی شده است. صفحه را تازه‌سازی کنید.", code: "WIDGET_TOKEN_INVALID" }, { status: 401 });
    }
    if (session.tenantId !== tenantId) {
      return NextResponse.json({ error: "نشست ویجت با این کسب‌وکار مطابقت ندارد", code: "WIDGET_TOKEN_MISMATCH" }, { status: 403 });
    }

    const tenant = await db.tenant.findUnique({
      where: { id: tenantId },
      select: { id: true, status: true, deletedAt: true, allowedDomainsJson: true, widgetSettingsJson: true },
    });
    if (!tenant || tenant.deletedAt || tenant.status === "deleted") {
      return NextResponse.json({ error: "کسب‌وکار یافت نشد", code: "TENANT_NOT_FOUND" }, { status: 404 });
    }
    if (tenant.status === "suspended") {
      return NextResponse.json({ error: "این کسب‌وکار موقتاً غیرفعال شده است", code: "TENANT_SUSPENDED" }, { status: 403 });
    }

    // Same allowed-domain origin validation as the chat/widget session.
    const domains = parseAllowedDomains(tenant.allowedDomainsJson);
    if (domains.length > 0) {
      const requestHost = originHostFromRequest(req) || "";
      const platform = platformHost(req);
      const hostHeader = (req.headers.get("host") || req.headers.get("x-forwarded-host") || "").split(":")[0].toLowerCase();
      const allowed = !!requestHost && (hostAllowed(requestHost, domains) || (!!platform && requestHost === platform) || (!!hostHeader && requestHost === hostHeader));
      if (!allowed) {
        return NextResponse.json({ error: "این دامنه برای نصب ویجت مجاز نیست", code: "ORIGIN_NOT_ALLOWED" }, { status: 403 });
      }
    }

    const audio = form.get("audio");
    if (!(audio instanceof File)) return NextResponse.json({ error: "فایل صوتی دریافت نشد" }, { status: 400 });
    if (audio.size < 200) return NextResponse.json({ error: "ضبط صدا بسیار کوتاه بود. دوباره تلاش کنید." }, { status: 400 });
    if (audio.size > MAX_AUDIO_BYTES) return NextResponse.json({ error: "حجم فایل صوتی بیش از حد مجاز است" }, { status: 413 });
    const rawMime = (audio.type || "audio/webm").toLowerCase();
    if (!mimeAllowed(rawMime)) return NextResponse.json({ error: "فرمت صوتی پشتیبانی نمی‌شود" }, { status: 415 });
    const mime = rawMime.split(";")[0].trim();

    const { settings: platformSettings, provider } = await resolveSttProvider();
    if (!provider) {
      return NextResponse.json(
        { error: "تبدیل گفتار به متن سروری پیکربندی نشده است؛ از دیکته مرورگر استفاده کنید.", code: "STT_NOT_CONFIGURED" },
        { status: 422 },
      );
    }
    if (!STT_PROVIDER_TYPES.has(String(provider.row.type))) {
      return NextResponse.json({ error: "ارائه‌دهنده تبدیل گفتار به متن پشتیبانی نمی‌شود (OpenAI-compatible لازم است).", code: "STT_NOT_CONFIGURED" }, { status: 422 });
    }

    const quota = await checkQuota(tenantId);
    if (!quota.ok) {
      const status = quota.code === "TENANT_SUSPENDED" || quota.code === "TENANT_DELETED" ? 403 : 429;
      return NextResponse.json({ error: quota.reason || "سهمیه پاسخگویی به پایان رسیده است", code: quota.code }, { status });
    }
    // Voice minutes are enforced only on voice flows: 0 = voice disabled,
    // -1 = unlimited, >0 = monthly cap from the subscription snapshot.
    const [ent, sub] = await Promise.all([
      getTenantEntitlements(tenantId).catch(() => null),
      db.subscription.findUnique({ where: { tenantId }, select: { voiceUsage: true } }).catch(() => null),
    ]);
    const voiceLimit = typeof ent?.voiceMinutes === "number" ? ent.voiceMinutes : -1;
    if (voiceLimit === 0) {
      return NextResponse.json({ error: "گفتار صوتی در پلن فعلی فعال نیست.", code: "QUOTA_VOICE_DISABLED" }, { status: 429 });
    }
    if (voiceLimit > 0 && (sub?.voiceUsage || 0) >= voiceLimit) {
      return NextResponse.json({ error: "سهمیه دقیقه صوتی پلن شما به پایان رسیده است.", code: "QUOTA_VOICE" }, { status: 429 });
    }
    const voicePolicy = resolveAssistantPolicy({
      platform: platformSettings,
      planFlags: ent?.featureFlags || {},
      voiceMinutesLimit: voiceLimit,
      widgetSettings: parseWidgetSettings(tenant.widgetSettingsJson),
    });
    if (!voicePolicy.voiceInputEnabled) {
      return NextResponse.json({ error: "گفتار صوتی برای این ویجت فعال نیست.", code: "VOICE_DISABLED" }, { status: 403 });
    }

    const buffer = Buffer.from(await audio.arrayBuffer());
    const durationRaw = Number(form.get("durationSec"));
    const durationSec = Number.isFinite(durationRaw) && durationRaw > 0 ? Math.min(600, durationRaw) : Math.min(600, Math.max(1, buffer.length / 16000));
    const minutes = Math.max(1, Math.ceil(durationSec / 60));

    try {
      const result = await transcribeAudio(provider.config, buffer, mime, audio.name || "voice.webm", { model: provider.config.model });
      await recordUsage(tenantId, { voiceMinutes: minutes, feature: "voice", model: result.model });
      return NextResponse.json({ text: result.text }, { headers: { "cache-control": "no-store" } });
    } catch (e: any) {
      logger.warn("widget STT failed", { tenantId, code: e instanceof LLMError ? e.code : "STT_ERROR" });
      if (e instanceof LLMError && e.code === "AI_NOT_CONFIGURED") {
        return NextResponse.json({ error: e.message, code: e.code }, { status: 422 });
      }
      return NextResponse.json({ error: "تبدیل گفتار به متن ناموفق بود. دوباره تلاش کنید یا متن را تایپ کنید.", code: "STT_FAILED" }, { status: 502 });
    }
  } catch (e: any) {
    if (e instanceof HttpError) return NextResponse.json({ error: e.message }, { status: e.status });
    logger.error("widget transcribe error", { error: e?.message });
    return NextResponse.json({ error: "خطای سرور در پردازش صدا" }, { status: 500 });
  }
}
