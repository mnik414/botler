// Channel Adapters — abstraction for sending/receiving messages across platforms.
// Includes credential verification, webhook setup/removal, outbound chunking,
// 429/5xx retry backoff and real platform payload parsing.
import { createHmac } from "crypto";
import { safeEqual } from "@/lib/safe-equal";

export type PlatformCode = "instagram" | "whatsapp" | "telegram" | "bale" | "tiktok" | "airbnb" | "widget" | "voice";

export interface IncomingMessage {
  senderId: string;
  senderName: string;
  text: string;
  eventKey: string;
}

export interface WebhookContext {
  secret: string;
  credentials: any;
  key?: string;
}

export interface VerifyCredentialsResult {
  ok: boolean;
  handle?: string;
  error?: string;
}

export interface ChannelAdapter {
  code: PlatformCode;
  name: string;
  icon: string;
  color: string;
  description: string;
  setupSteps: string[];
  credentialsFields: { key: string; label: string; type: "text" | "password"; placeholder: string; required: boolean }[];
  connectable?: boolean;
  sendMessage(credentials: any, recipientId: string, text: string): Promise<{ ok: boolean; error?: string }>;
  verifyWebhook(headers: Record<string, string>, rawBody: string, ctx: WebhookContext): boolean;
  parseIncomingMessages(body: any): IncomingMessage[];
  verifyCredentials?(credentials: any): Promise<VerifyCredentialsResult>;
  setWebhook?(credentials: any, webhookUrl: string, secret: string): Promise<{ ok: boolean; error?: string }>;
}

export function chunkText(text: string, limit: number): string[] {
  const clean = String(text || "").trim();
  if (!clean) return [];
  if (clean.length <= limit) return [clean];
  const chunks: string[] = [];
  let rest = clean;
  while (rest.length > limit) {
    let cut = rest.lastIndexOf("\n", limit);
    if (cut < limit * 0.5) cut = rest.lastIndexOf(" ", limit);
    if (cut < limit * 0.5) cut = limit;
    chunks.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  if (rest) chunks.push(rest);
  return chunks.filter(Boolean).slice(0, 20);
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const TELEGRAM_API_BASE = (process.env.TELEGRAM_API_BASE || "https://api.telegram.org").replace(/\/+$/, "");
const BALE_API_BASE = (process.env.BALE_API_BASE || "https://tapi.bale.ai").replace(/\/+$/, "");

async function sendWithRetry(url: string, init: RequestInit, maxAttempts = 3): Promise<{ ok: boolean; status: number; data: any; error?: string }> {
  let lastError = "";
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const res = await fetch(url, { ...init, signal: AbortSignal.timeout(10000), redirect: "error" });
      let data: any = null;
      try { data = await res.json(); } catch { data = null; }
      if (res.status === 429 || res.status >= 500) {
        lastError = String(data?.description || data?.error?.message || `HTTP ${res.status}`).slice(0, 200);
        if (attempt < maxAttempts) {
          const retryAfter = Number(res.headers.get("retry-after") || 0);
          await sleep(retryAfter > 0 ? Math.min(retryAfter, 5) * 1000 : Math.min(4000, 400 * 2 ** attempt));
          continue;
        }
        return { ok: false, status: res.status, data, error: lastError };
      }
      if (!res.ok) return { ok: false, status: res.status, data, error: String(data?.description || data?.error?.message || `HTTP ${res.status}`).slice(0, 200) };
      return { ok: true, status: res.status, data };
    } catch (e: any) {
      lastError = e?.message || "network error";
      if (attempt < maxAttempts) { await sleep(300 * attempt); continue; }
      return { ok: false, status: 0, data: null, error: lastError };
    }
  }
  return { ok: false, status: 0, data: null, error: lastError };
}

function verifyMetaSignature(headers: Record<string, string>, rawBody: string, appSecret: string | undefined): boolean {
  if (!appSecret) return false;
  const header = headers["x-hub-signature-256"];
  if (!header || !header.startsWith("sha256=")) return false;
  const expected = createHmac("sha256", appSecret).update(rawBody, "utf8").digest("hex");
  return safeEqual(header.slice("sha256=".length), expected);
}

function requiredFieldsOk(creds: any, required: string[]): string | null {
  for (const k of required) {
    if (!creds || typeof creds[k] !== "string" || !creds[k].trim()) return k;
  }
  return null;
}

// ── Instagram ───────────────────────────────────────────────
const InstagramAdapter: ChannelAdapter = {
  code: "instagram",
  name: "اینستاگرام",
  icon: "Instagram",
  color: "#E1306C",
  connectable: true,
  description: "پاسخ خودکار به دایرکت اینستاگرام با هوش مصنوعی. نیاز به بیزینس اکانت و اتصال به Meta API.",
  setupSteps: [
    "به Meta for Developers بروید و یک اپ بسازید",
    "Instagram Graph API و Instagram Messaging API را فعال کنید",
    "Access Token و Page ID اکانت بیزینس خود را دریافت کنید",
    "Webhook URL زیر را در تنظیمات اپ ثبت کنید",
    "اشتراک webhook برای messages و messaging_postbacks را فعال کنید",
  ],
  credentialsFields: [
    { key: "accessToken", label: "Access Token", type: "password", placeholder: "IGQVJ...", required: true },
    { key: "pageId", label: "Page ID", type: "text", placeholder: "123456789", required: true },
    { key: "appSecret", label: "App Secret", type: "password", placeholder: "Meta App Secret", required: true },
    { key: "verifyToken", label: "Verify Token", type: "text", placeholder: "your-verify-token", required: true },
  ],
  async verifyCredentials(creds) {
    const missing = requiredFieldsOk(creds, ["accessToken", "pageId", "appSecret", "verifyToken"]);
    if (missing) return { ok: false, error: `فیلد ${missing} الزامی است` };
    const res = await sendWithRetry("https://graph.facebook.com/v19.0/me?fields=id,username", {
      method: "GET",
      headers: { Authorization: `Bearer ${creds.accessToken}` },
    }, 1);
    if (!res.ok) return { ok: false, error: res.error || "توکن اینستاگرام نامعتبر است" };
    return { ok: true, handle: res.data?.username ? `@${res.data.username}` : creds.pageId };
  },
  async sendMessage(creds, recipientId, text) {
    for (const part of chunkText(text, 1800)) {
      const res = await sendWithRetry(`https://graph.facebook.com/v19.0/${encodeURIComponent(creds.pageId)}/messages`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${creds.accessToken}` },
        body: JSON.stringify({ recipient: { id: recipientId }, message: { text: part } }),
      });
      if (!res.ok) return { ok: false, error: res.error };
    }
    return { ok: true };
  },
  verifyWebhook(headers, rawBody, ctx) {
    return verifyMetaSignature(headers, rawBody, ctx.credentials?.appSecret);
  },
  parseIncomingMessages(body: any) {
    const messages: IncomingMessage[] = [];
    for (const entry of body?.entry || []) {
      for (const messaging of entry?.messaging || []) {
        const text = messaging?.message?.text || messaging?.message?.attachments?.[0]?.payload?.title;
        if (!text) continue;
        messages.push({
          senderId: String(messaging.sender?.id || entry?.id || ""),
          senderName: messaging.sender?.username || messaging.sender?.name || "کاربر اینستاگرام",
          text: String(text),
          eventKey: String(messaging.message?.mid || messaging.timestamp || ""),
        });
      }
    }
    return messages;
  },
};

// ── WhatsApp ────────────────────────────────────────────────
const WhatsAppAdapter: ChannelAdapter = {
  code: "whatsapp",
  name: "واتساپ",
  icon: "MessageCircle",
  color: "#25D366",
  connectable: true,
  description: "پاسخ خودکار به پیام‌های واتساپ با هوش مصنوعی. نیاز به WhatsApp Business API و شماره تأیید شده.",
  setupSteps: [
    "به Meta Business Manager بروید و WhatsApp Business API را فعال کنید",
    "شماره تلفن کسب‌وکار خود را ثبت و تأیید کنید",
    "Access Token و Phone Number ID را دریافت کنید",
    "Webhook URL زیر را در تنظیمات ثبت کنید",
    "اشتراک webhook برای messages را فعال کنید",
  ],
  credentialsFields: [
    { key: "accessToken", label: "Access Token", type: "password", placeholder: "EAAG...", required: true },
    { key: "phoneNumberId", label: "Phone Number ID", type: "text", placeholder: "123456789", required: true },
    { key: "appSecret", label: "App Secret", type: "password", placeholder: "Meta App Secret", required: true },
    { key: "verifyToken", label: "Verify Token", type: "text", placeholder: "your-verify-token", required: true },
  ],
  async verifyCredentials(creds) {
    const missing = requiredFieldsOk(creds, ["accessToken", "phoneNumberId", "appSecret", "verifyToken"]);
    if (missing) return { ok: false, error: `فیلد ${missing} الزامی است` };
    const res = await sendWithRetry(`https://graph.facebook.com/v19.0/${encodeURIComponent(creds.phoneNumberId)}?fields=display_phone_number,verified_name`, {
      method: "GET",
      headers: { Authorization: `Bearer ${creds.accessToken}` },
    }, 1);
    if (!res.ok) return { ok: false, error: res.error || "اطلاعات واتساپ نامعتبر است" };
    return { ok: true, handle: res.data?.display_phone_number || creds.phoneNumberId };
  },
  async sendMessage(creds, recipientId, text) {
    for (const part of chunkText(text, 4000)) {
      const res = await sendWithRetry(`https://graph.facebook.com/v19.0/${encodeURIComponent(creds.phoneNumberId)}/messages`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${creds.accessToken}` },
        body: JSON.stringify({ messaging_product: "whatsapp", to: recipientId, type: "text", text: { body: part } }),
      });
      if (!res.ok) return { ok: false, error: res.error };
    }
    return { ok: true };
  },
  verifyWebhook(headers, rawBody, ctx) {
    return verifyMetaSignature(headers, rawBody, ctx.credentials?.appSecret);
  },
  parseIncomingMessages(body: any) {
    const messages: IncomingMessage[] = [];
    for (const entry of body?.entry || []) {
      for (const change of entry?.changes || []) {
        const contacts = change?.value?.contacts || [];
        for (const msg of change?.value?.messages || []) {
          const text = msg?.text?.body || msg?.button?.text || msg?.interactive?.button_reply?.title;
          if (!text) continue;
          const contact = contacts.find((c: any) => c.wa_id === msg.from) || contacts[0];
          messages.push({
            senderId: String(msg.from || ""),
            senderName: contact?.profile?.name || msg.from || "کاربر واتساپ",
            text: String(text),
            eventKey: String(msg.id || ""),
          });
        }
      }
    }
    return messages;
  },
};

// ── Bale ────────────────────────────────────────────────────
const BaleAdapter: ChannelAdapter = {
  code: "bale",
  name: "بله مسنجر",
  icon: "MessageSquare",
  color: "#2CA7E0",
  connectable: true,
  description: "پاسخ خودکار به پیام‌های بله مسنجر با هوش مصنوعی. نیاز به ربات بله (BotFather@).",
  setupSteps: [
    "در بله مسنجر به @BotFather پیام دهید و /newbot را بزنید",
    "نام و یوزرنیم ربات را وارد کنید",
    "Bot Token دریافتی را در فیلد زیر وارد کنید",
    "Webhook به‌صورت خودکار با ذخیره تنظیم می‌شود",
  ],
  credentialsFields: [
    { key: "botToken", label: "Bot Token", type: "password", placeholder: "123456:ABC-DEF...", required: true },
  ],
  async verifyCredentials(creds) {
    if (requiredFieldsOk(creds, ["botToken"])) return { ok: false, error: "توکن ربات الزامی است" };
    const res = await sendWithRetry(`${BALE_API_BASE}/bot${creds.botToken}/getMe`, { method: "GET" }, 1);
    if (!res.ok || !res.data?.ok) return { ok: false, error: res.data?.description || res.error || "توکن ربات بله نامعتبر است" };
    return { ok: true, handle: res.data?.result?.username ? `@${res.data.result.username}` : undefined };
  },
  async sendMessage(creds, recipientId, text) {
    for (const part of chunkText(text, 4000)) {
      const res = await sendWithRetry(`${BALE_API_BASE}/bot${creds.botToken}/sendMessage`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ chat_id: recipientId, text: part }),
      });
      if (!res.ok || (res.data && res.data.ok === false)) return { ok: false, error: res.data?.description || res.error || "ارسال ناموفق" };
    }
    return { ok: true };
  },
  verifyWebhook(headers, _rawBody, ctx) {
    if (!ctx.secret) return false;
    const requireHeader = process.env.BALE_WEBHOOK_SECRET_HEADER === "1";
    const header = headers["x-bale-bot-api-secret-token"] || headers["x-telegram-bot-api-secret-token"] || "";
    if (requireHeader) {
      return header.length > 0 && safeEqual(header, ctx.secret);
    }
    // Documented Bale API has no secret header: authenticate using the
    // unguessable per-tenant webhook key query parameter (or secret header if sent).
    if (ctx.key && ctx.key.length >= 16 && safeEqual(ctx.key, ctx.secret)) return true;
    if (header && safeEqual(header, ctx.secret)) return true;
    return false;
  },
  parseIncomingMessages(body: any) {
    if (!body || typeof body !== "object") return [];
    const msg = body.message;
    if (!msg || typeof msg !== "object") return [];
    const text = msg.text || msg.caption;
    if (!text) return [];
    const senderId = String(msg.chat?.id ?? msg.from?.id ?? "");
    if (!senderId) return [];
    return [{
      senderId,
      senderName: msg.from?.first_name || msg.from?.username || "کاربر بله",
      text: String(text),
      eventKey: String(body.update_id ?? msg.message_id ?? `${senderId}:${text.slice(0, 40)}`),
    }];
  },
  async setWebhook(creds, webhookUrl, secret) {
    // Per bundled Bale docs (balebotdoc.md §setWebhook) only `url` is documented.
    const payload: any = { url: webhookUrl };
    if (process.env.BALE_WEBHOOK_SECRET_HEADER === "1") payload.secret_token = secret;
    const res = await sendWithRetry(`${BALE_API_BASE}/bot${creds.botToken}/setWebhook`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }, 2);
    if (!res.ok || res.data?.ok === false) return { ok: false, error: res.data?.description || res.error || "setWebhook بله ناموفق بود" };
    return { ok: true };
  },
};

// ── Telegram ────────────────────────────────────────────────
const TelegramAdapter: ChannelAdapter = {
  code: "telegram",
  name: "تلگرام",
  icon: "Send",
  color: "#0088CC",
  connectable: true,
  description: "پاسخ خودکار به پیام‌های تلگرام با هوش مصنوعی. نیاز به ربات تلگرام (BotFather).",
  setupSteps: [
    "در تلگرام به @BotFather پیام دهید و /newbot را بزنید",
    "نام و یوزرنیم ربات را وارد کنید",
    "Bot Token دریافتی را در فیلد زیر وارد کنید",
    "Webhook به‌طور خودکار با ذخیره تنظیم می‌شود",
  ],
  credentialsFields: [
    { key: "botToken", label: "Bot Token", type: "password", placeholder: "123456:ABC-DEF...", required: true },
  ],
  async verifyCredentials(creds) {
    if (requiredFieldsOk(creds, ["botToken"])) return { ok: false, error: "توکن ربات الزامی است" };
    const res = await sendWithRetry(`${TELEGRAM_API_BASE}/bot${creds.botToken}/getMe`, { method: "GET" }, 1);
    if (!res.ok || !res.data?.ok) return { ok: false, error: res.data?.description || res.error || "توکن ربات تلگرام نامعتبر است" };
    return { ok: true, handle: res.data?.result?.username ? `@${res.data.result.username}` : undefined };
  },
  async sendMessage(creds, recipientId, text) {
    for (const part of chunkText(text, 4000)) {
      const res = await sendWithRetry(`${TELEGRAM_API_BASE}/bot${creds.botToken}/sendMessage`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ chat_id: recipientId, text: part }),
      });
      if (!res.ok || (res.data && res.data.ok === false)) return { ok: false, error: res.data?.description || res.error || "ارسال ناموفق" };
    }
    return { ok: true };
  },
  verifyWebhook(headers, _rawBody, ctx) {
    if (!ctx.secret) return false;
    const provided = headers["x-telegram-bot-api-secret-token"] || "";
    return provided.length > 0 && safeEqual(provided, ctx.secret);
  },
  parseIncomingMessages(body: any) {
    const msg = body?.message || body?.edited_message;
    if (!msg) return [];
    const text = msg.text || msg.caption;
    if (!text) return [];
    const senderId = String(msg.chat?.id ?? msg.from?.id ?? "");
    if (!senderId) return [];
    return [{
      senderId,
      senderName: msg.from?.first_name || msg.from?.username || "کاربر تلگرام",
      text: String(text),
      eventKey: String(body?.update_id ?? msg.message_id ?? `${senderId}:${text.slice(0, 40)}`),
    }];
  },
  async setWebhook(creds, webhookUrl, secret) {
    const res = await sendWithRetry(
      `${TELEGRAM_API_BASE}/bot${encodeURIComponent(creds.botToken)}/setWebhook?url=${encodeURIComponent(webhookUrl)}&secret_token=${encodeURIComponent(secret)}`,
      { method: "POST" },
      2
    );
    if (!res.ok || res.data?.ok === false) return { ok: false, error: res.data?.description || res.error || "setWebhook تلگرام ناموفق بود" };
    return { ok: true };
  },
};

// ── TikTok ──────────────────────────────────────────────────
const TikTokAdapter: ChannelAdapter = {
  code: "tiktok",
  name: "تیک‌تاک",
  icon: "Video",
  color: "#000000",
  connectable: true,
  description: "پاسخ خودکار به پیام‌های تیک‌تاک با هوش مصنوعی. نیاز به TikTok Business Account و اتصال به TikTok Messaging API.",
  setupSteps: [
    "به TikTok for Developers بروید و یک اپ بسازید",
    "TikTok Business Messaging API را فعال کنید",
    "Access Token و App ID دریافت کنید",
    "Webhook URL زیر را در تنظیمات اپ ثبت کنید",
    "اشتراک webhook برای message.receive را فعال کنید",
  ],
  credentialsFields: [
    { key: "accessToken", label: "Access Token", type: "password", placeholder: "tt.xxx...", required: true },
    { key: "appId", label: "App ID", type: "text", placeholder: "123456789", required: true },
    { key: "appSecret", label: "App Secret", type: "password", placeholder: "TikTok App Secret", required: true },
    { key: "verifyToken", label: "Verify Token", type: "text", placeholder: "your-verify-token", required: true },
  ],
  async verifyCredentials(creds) {
    const missing = requiredFieldsOk(creds, ["accessToken", "appId", "appSecret", "verifyToken"]);
    if (missing) return { ok: false, error: `فیلد ${missing} الزامی است` };
    const res = await sendWithRetry("https://open.tiktokapis.com/v2/user/info/?fields=display_name", {
      method: "GET",
      headers: { Authorization: `Bearer ${creds.accessToken}` },
    }, 1);
    if (!res.ok) return { ok: false, error: res.error || "اطلاعات تیک‌تاک نامعتبر است" };
    return { ok: true, handle: res.data?.data?.user?.display_name || creds.appId };
  },
  async sendMessage(creds, recipientId, text) {
    for (const part of chunkText(text, 1800)) {
      const res = await sendWithRetry("https://open.tiktokapis.com/v2/business/message/send", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${creds.accessToken}` },
        body: JSON.stringify({ app_id: creds.appId, to: recipientId, message: { text: part } }),
      }, 2);
      if (!res.ok) return { ok: false, error: res.error };
    }
    return { ok: true };
  },
  verifyWebhook(headers, rawBody, ctx) {
    const appSecret = ctx.credentials?.appSecret;
    const signature = headers["tiktok-signature"];
    if (!appSecret || !signature) return false;
    const structured = signature.match(/t=(\d+)\s*[,;]\s*s=([0-9a-f]+)/i);
    if (structured) {
      const timestamp = Number(structured[1]);
      if (!Number.isFinite(timestamp) || Math.abs(Date.now() / 1000 - timestamp) > 300) return false;
      const expected = createHmac("sha256", appSecret).update(`${structured[1]}.${rawBody}`, "utf8").digest("hex");
      return safeEqual(structured[2].toLowerCase(), expected);
    }
    const expected = createHmac("sha256", appSecret).update(rawBody, "utf8").digest("hex");
    return safeEqual(signature.toLowerCase(), expected);
  },
  parseIncomingMessages(body: any) {
    const event = body?.event;
    const data = body?.data;
    if (event !== "message.receive" || !data?.content?.text) return [];
    return [{
      senderId: String(data?.from?.open_id || ""),
      senderName: data?.from?.name || "کاربر تیک‌تاک",
      text: data.content.text,
      eventKey: String(data?.message_id || data?.content?.message_id || ""),
    }];
  },
};

// ── Airbnb (not auto-connectable; inbound verification not documented) ──
const AirbnbAdapter: ChannelAdapter = {
  code: "airbnb",
  name: "Airbnb",
  icon: "Home",
  color: "#FF5A5F",
  connectable: false,
  description: "اتصال خودکار Airbnb در حال حاضر پشتیبانی نمی‌شود (API رسمی پیام‌رسان عمومی نیست).",
  setupSteps: ["در حال حاضر اتصال خودکار Airbnb پشتیبانی نمی‌شود."],
  credentialsFields: [
    { key: "accessToken", label: "Access Token", type: "password", placeholder: "airbnb.xxx...", required: true },
    { key: "listingId", label: "Listing ID", type: "text", placeholder: "12345678", required: true },
    { key: "verifyToken", label: "Verify Token", type: "text", placeholder: "your-verify-token", required: true },
  ],
  async sendMessage() { return { ok: false, error: "اتصال Airbnb پشتیبانی نمی‌شود" }; },
  verifyWebhook() { return false; },
  parseIncomingMessages(body: any) {
    const msg = body?.message;
    if (!msg?.text) return [];
    return [{ senderId: String(msg?.sender?.id || ""), senderName: msg?.sender?.first_name || "مهمان Airbnb", text: msg.text, eventKey: String(msg?.id || "") }];
  },
};

// ── Widget (built-in, not a connectable ChannelConnection) ──
const WidgetAdapter: ChannelAdapter = {
  code: "widget",
  name: "ویجت وب‌سایت",
  icon: "Globe",
  color: "#10b981",
  connectable: false,
  description: "منشی هوشمند روی وب‌سایت شما. از تب «نصب ویجت» کد را کپی و در سایت قرار دهید.",
  setupSteps: ["کد نصب را از تب «نصب ویجت» کپی و در HTML سایت قرار دهید."],
  credentialsFields: [],
  async sendMessage() { return { ok: true }; },
  verifyWebhook() { return false; },
  parseIncomingMessages() { return []; },
};

// ── Voice (stub — no voice pipeline exists) ──
const VoiceAdapter: ChannelAdapter = {
  code: "voice",
  name: "تماس صوتی",
  icon: "Phone",
  color: "#8B5CF6",
  connectable: false,
  description: "پاسخگویی تلفنی هنوز پیاده‌سازی نشده است (به‌زودی).",
  setupSteps: ["پاسخگویی صوتی در نسخه فعلی پشتیبانی نمی‌شود."],
  credentialsFields: [],
  async sendMessage() { return { ok: false, error: "پشتیبانی نمی‌شود" }; },
  verifyWebhook() { return false; },
  parseIncomingMessages() { return []; },
};

const CHANNEL_REGISTRY: Record<string, ChannelAdapter> = {
  instagram: InstagramAdapter,
  whatsapp: WhatsAppAdapter,
  bale: BaleAdapter,
  telegram: TelegramAdapter,
  tiktok: TikTokAdapter,
  airbnb: AirbnbAdapter,
  widget: WidgetAdapter,
  voice: VoiceAdapter,
};

export function getChannelAdapter(code: string): ChannelAdapter | null {
  return CHANNEL_REGISTRY[code] || null;
}

export function listChannels(): ChannelAdapter[] {
  return Object.values(CHANNEL_REGISTRY);
}
