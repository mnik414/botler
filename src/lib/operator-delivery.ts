// Delivers operator replies to the visitor through the conversation's channel
// (widget messages are read by polling; messenger channels use stored credentials).
import { db } from "@/lib/db";
import { decryptSecret } from "@/lib/crypto";
import { getChannelAdapter } from "@/lib/channel-adapters";
import { logger } from "@/lib/logger";

export interface DeliveryResult {
  delivered: boolean;
  error?: string;
  platform: string;
  recipient: string;
}

export function parseSenderFromKey(senderKey: string | null, tenantId: string, platform: string): string {
  if (!senderKey) return "";
  const prefix = `${tenantId}:${platform}:`;
  if (senderKey.startsWith(prefix)) return senderKey.slice(prefix.length);
  return "";
}

export async function deliverOutboundMessage(input: {
  tenantId: string;
  channel: string;
  senderKey: string | null;
  recipientFallback?: string;
  content: string;
}): Promise<DeliveryResult> {
  const { tenantId, channel, senderKey, content } = input;
  if (channel === "widget" || channel === "website") {
    return { delivered: true, platform: channel, recipient: "" };
  }
  const platform = channel === "telegram" || channel === "bale" || channel === "instagram" || channel === "whatsapp" || channel === "tiktok" ? channel : "";
  if (!platform) {
    return { delivered: false, error: `کانال ${channel} برای ارسال پاسخ پشتیبانی نمی‌شود`, platform: channel, recipient: "" };
  }
  const adapter = getChannelAdapter(platform);
  if (!adapter) return { delivered: false, error: "آداپتور کانال یافت نشد", platform, recipient: "" };
  const recipient = parseSenderFromKey(senderKey, tenantId, platform) || input.recipientFallback || "";
  if (!recipient) return { delivered: false, error: "شناسه گیرنده کانال مشخص نیست", platform, recipient: "" };
  const conn = await db.channelConnection.findFirst({ where: { tenantId, platform } });
  if (!conn || conn.status !== "connected") {
    return { delivered: false, error: "کانال متصل نیست؛ ابتدا کانال را در تب کانال‌ها متصل کنید", platform, recipient };
  }
  let creds: any = {};
  try { creds = JSON.parse(decryptSecret(conn.credentialsJson) || "{}"); } catch { creds = {}; }
  try {
    const result = await adapter.sendMessage(creds, recipient, content);
    if (!result.ok) {
      await db.channelConnection.update({ where: { id: conn.id }, data: { errorMessage: (result.error || "send failed").slice(0, 500), lastErrorAt: new Date(), lastTestOk: false } }).catch(() => {});
      return { delivered: false, error: result.error || "ارسال به کانال ناموفق بود", platform, recipient };
    }
    return { delivered: true, platform, recipient };
  } catch (e: any) {
    logger.error("operator delivery failed", { tenantId, platform, error: e?.message });
    return { delivered: false, error: e?.message || "ارسال ناموفق بود", platform, recipient };
  }
}
