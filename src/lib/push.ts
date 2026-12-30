// Web Push (VAPID) settings, subscription storage and delivery.
// Used for PWA notifications — currently only operator-request alerts.
import webpush from "web-push";
import { db } from "@/lib/db";
import { getSetting, setSetting } from "@/lib/config";
import { encryptSecret, decryptSecret } from "@/lib/crypto";
import { logger } from "@/lib/logger";
import {
  DEFAULT_PUSH_SUBJECT,
  normalizePushSubject,
  normalizePushSubscriptionInput,
} from "@/lib/push-utils";

const SETTING_KEY = "web_push";
const MAX_SUBSCRIPTIONS_PER_USER = 20;

export interface StoredPushConfig {
  enabled: boolean;
  subject: string;
  publicKey: string;
  privateKeyEncrypted: string;
  generatedAt: string;
}

export interface PushSettingsView {
  enabled: boolean;
  subject: string;
  publicKey: string;
  hasPrivateKey: boolean;
  configured: boolean;
  ready: boolean;
  generatedAt: string;
  subscriptionCount: number;
  subscriberCount: number;
}

export interface PushPublicConfig {
  enabled: boolean;
  publicKey: string;
}

export interface PushPayload {
  title: string;
  body?: string;
  url?: string;
  tag?: string;
  kind?: string;
  notificationId?: string;
  icon?: string;
  badge?: string;
  timestamp?: number;
}

interface InternalPushConfig extends StoredPushConfig {
  privateKey: string;
}

const DEFAULT_CONFIG: StoredPushConfig = {
  enabled: false,
  subject: DEFAULT_PUSH_SUBJECT,
  publicKey: "",
  privateKeyEncrypted: "",
  generatedAt: "",
};

function normalizeStored(raw: unknown): StoredPushConfig {
  const o = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  let subject = DEFAULT_PUSH_SUBJECT;
  if (typeof o.subject === "string" && o.subject.trim()) {
    try { subject = normalizePushSubject(o.subject); } catch { subject = DEFAULT_PUSH_SUBJECT; }
  }
  return {
    enabled: o.enabled === true,
    subject,
    publicKey: typeof o.publicKey === "string" ? o.publicKey.trim() : "",
    privateKeyEncrypted: typeof o.privateKeyEncrypted === "string" ? o.privateKeyEncrypted : "",
    generatedAt: typeof o.generatedAt === "string" ? o.generatedAt : "",
  };
}

async function loadStoredConfig(): Promise<StoredPushConfig> {
  return normalizeStored(await getSetting<any>(SETTING_KEY, DEFAULT_CONFIG));
}

async function loadInternalConfig(): Promise<InternalPushConfig | null> {
  const cfg = await loadStoredConfig();
  if (!cfg.publicKey || !cfg.privateKeyEncrypted) return null;
  let privateKey = "";
  try { privateKey = decryptSecret(cfg.privateKeyEncrypted); } catch { privateKey = ""; }
  if (!privateKey) return null;
  return { ...cfg, privateKey };
}

export async function getPushPublicConfig(): Promise<PushPublicConfig> {
  try {
    const cfg = await loadInternalConfig();
    if (!cfg || !cfg.enabled) return { enabled: false, publicKey: "" };
    return { enabled: true, publicKey: cfg.publicKey };
  } catch {
    return { enabled: false, publicKey: "" };
  }
}

export async function getPushSettingsView(): Promise<PushSettingsView> {
  const cfg = await loadStoredConfig();
  let subscriptionCount = 0;
  let subscriberCount = 0;
  try {
    const [count, groups] = await Promise.all([
      db.pushSubscription.count(),
      db.pushSubscription.groupBy({ by: ["userId"], _count: { _all: true } }),
    ]);
    subscriptionCount = count;
    subscriberCount = groups.length;
  } catch { /* table may not exist before migration in isolated tests */ }
  const configured = !!(cfg.publicKey && cfg.privateKeyEncrypted);
  return {
    enabled: cfg.enabled,
    subject: cfg.subject,
    publicKey: cfg.publicKey,
    hasPrivateKey: !!cfg.privateKeyEncrypted,
    configured,
    ready: cfg.enabled && configured,
    generatedAt: cfg.generatedAt,
    subscriptionCount,
    subscriberCount,
  };
}

export async function savePushSettings(input: Record<string, unknown>): Promise<PushSettingsView> {
  const current = await loadStoredConfig();
  const next: StoredPushConfig = { ...current };

  if (typeof input.enabled === "boolean") next.enabled = input.enabled;
  if (input.subject !== undefined) next.subject = normalizePushSubject(input.subject);

  const explicitRegenerate = input.regenerate === true;
  const needsKeys = !next.publicKey || !next.privateKeyEncrypted;
  let rotated = false;
  if (explicitRegenerate || (next.enabled && needsKeys)) {
    const keys = webpush.generateVAPIDKeys();
    next.publicKey = keys.publicKey;
    next.privateKeyEncrypted = encryptSecret(keys.privateKey);
    next.generatedAt = new Date().toISOString();
    rotated = true;
  }

  if (next.enabled && (!next.publicKey || !next.privateKeyEncrypted)) {
    throw new Error("برای فعال‌سازی اعلان‌های وب، تولید کلیدهای VAPID الزامی است");
  }

  await setSetting(SETTING_KEY, next);

  // Rotating VAPID keys invalidates existing push subscriptions; clear them so
  // stale endpoints don't keep failing. Users re-subscribe automatically.
  if (rotated) {
    try { await db.pushSubscription.deleteMany({}); } catch {}
  }

  return getPushSettingsView();
}

export async function savePushSubscription(
  userId: string,
  tenantId: string | null,
  rawSubscription: unknown,
  userAgent = "",
): Promise<{ ok: true }> {
  const sub = normalizePushSubscriptionInput(rawSubscription);
  if (!sub) throw new Error("اطلاعات اشتراک اعلان‌ها نامعتبر است");
  const now = new Date();
  await db.pushSubscription.upsert({
    where: { endpoint: sub.endpoint },
    create: {
      userId,
      tenantId: tenantId || null,
      endpoint: sub.endpoint,
      p256dh: sub.p256dh,
      auth: sub.auth,
      userAgent: String(userAgent || "").slice(0, 300),
      lastSeenAt: now,
    },
    update: {
      userId,
      tenantId: tenantId || null,
      p256dh: sub.p256dh,
      auth: sub.auth,
      userAgent: String(userAgent || "").slice(0, 300),
      lastSeenAt: now,
    },
  });
  // Cap stored devices per user; drop oldest beyond the limit.
  try {
    const old = await db.pushSubscription.findMany({
      where: { userId },
      orderBy: { lastSeenAt: "desc" },
      skip: MAX_SUBSCRIPTIONS_PER_USER,
      select: { id: true },
    });
    if (old.length) await db.pushSubscription.deleteMany({ where: { id: { in: old.map((o) => o.id) } } });
  } catch {}
  return { ok: true };
}

export async function removePushSubscription(userId: string, endpoint: unknown): Promise<{ ok: true; removed: number }> {
  const ep = typeof endpoint === "string" ? endpoint.trim() : "";
  if (!ep || ep.length > 2048) return { ok: true, removed: 0 };
  const res = await db.pushSubscription.deleteMany({ where: { userId, endpoint: ep } });
  return { ok: true, removed: res.count };
}

interface StoredSubscriptionRow {
  id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
}

async function deliverPush(
  subs: StoredSubscriptionRow[],
  payload: PushPayload,
  cfg: InternalPushConfig,
): Promise<{ sent: number; failed: number; removed: number }> {
  if (!subs.length) return { sent: 0, failed: 0, removed: 0 };
  try {
    webpush.setVapidDetails(cfg.subject || DEFAULT_PUSH_SUBJECT, cfg.publicKey, cfg.privateKey);
  } catch (e) {
    logger.error("web push VAPID config invalid", { error: String(e) });
    return { sent: 0, failed: subs.length, removed: 0 };
  }
  const body = JSON.stringify(payload);
  let sent = 0;
  let failed = 0;
  const staleIds: string[] = [];
  await Promise.all(
    subs.map(async (s) => {
      try {
        await webpush.sendNotification(
          { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
          body,
          { TTL: 3600, urgency: "high", timeout: 10_000 },
        );
        sent++;
      } catch (e: any) {
        const status = Number(e?.statusCode || 0);
        if (status === 404 || status === 410) {
          staleIds.push(s.id);
        } else {
          failed++;
          logger.warn("web push delivery failed", { subscriptionId: s.id, status, error: String(e?.message || e).slice(0, 200) });
        }
      }
    }),
  );
  if (staleIds.length) {
    try {
      const del = await db.pushSubscription.deleteMany({ where: { id: { in: staleIds } } });
      return { sent, failed, removed: del.count };
    } catch {}
  }
  return { sent, failed, removed: 0 };
}

/**
 * Send an operator-request push to every business owner/operator of the tenant
 * who has enabled notifications on at least one device.
 */
export async function sendOperatorRequestPush(
  tenantId: string,
  opts: { title?: string; body?: string; url?: string; tag?: string; notificationId?: string } = {},
): Promise<{ sent: number; failed: number; removed: number }> {
  const cfg = await loadInternalConfig().catch(() => null);
  if (!cfg || !cfg.enabled) return { sent: 0, failed: 0, removed: 0 };

  const tenant = await db.tenant.findUnique({
    where: { id: tenantId },
    select: { name: true, status: true, deletedAt: true },
  });
  if (!tenant || tenant.deletedAt || tenant.status === "deleted") return { sent: 0, failed: 0, removed: 0 };

  const users = await db.user.findMany({
    where: { tenantId, role: { in: ["business_owner", "operator"] }, deletedAt: null },
    select: { id: true },
  });
  const userIds = users.map((u) => u.id);
  if (!userIds.length) return { sent: 0, failed: 0, removed: 0 };

  const subs = await db.pushSubscription.findMany({
    where: { userId: { in: userIds } },
    select: { id: true, endpoint: true, p256dh: true, auth: true },
  });
  if (!subs.length) return { sent: 0, failed: 0, removed: 0 };

  const title = (opts.title || "گفتگوی جدید نیازمند اپراتور است").trim().slice(0, 120);
  const baseBody = (opts.body || "مشتری درخواست گفتگو با اپراتور داد.").trim().slice(0, 220);
  const body = `${tenant.name} — ${baseBody}`.slice(0, 260);
  const payload: PushPayload = {
    title,
    body,
    url: opts.url || "/?view=operator",
    tag: opts.tag || `operator-${Date.now()}`,
    kind: "operator_request",
    notificationId: opts.notificationId || "",
    icon: "/android-chrome-192x192.png",
    badge: "/favicon-48x48.png",
    timestamp: Date.now(),
  };
  return deliverPush(subs, payload, cfg);
}

export async function sendTestPushToUser(
  userId: string,
  role: string,
): Promise<{ sent: number; failed: number; removed: number }> {
  const cfg = await loadInternalConfig();
  if (!cfg || !cfg.enabled) throw new Error("اعلان‌های وب توسط مدیر پلتفرم فعال نشده است");
  let subject = cfg.subject;
  try { normalizePushSubject(subject); } catch { subject = DEFAULT_PUSH_SUBJECT; }
  const subs = await db.pushSubscription.findMany({
    where: { userId },
    select: { id: true, endpoint: true, p256dh: true, auth: true },
  });
  const url = role === "super_admin" ? "/?view=admin" : role === "operator" ? "/?view=operator" : "/?view=dashboard&tab=conversations";
  return deliverPush(
    subs,
    {
      title: "اعلان آزمایشی باتلر",
      body: "اعلان‌های وب با موفقیت فعال هستند ✅",
      url,
      tag: `test-${Date.now()}`,
      kind: "test",
      icon: "/android-chrome-192x192.png",
      badge: "/favicon-48x48.png",
      timestamp: Date.now(),
    },
    { ...cfg, subject },
  );
}
