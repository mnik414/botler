import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { listChannels } from "@/lib/channel-adapters";
import { isResponse, requireTenantOwner } from "@/lib/auth";
import { randomBytes } from "crypto";
import { encryptSecret } from "@/lib/crypto";
import { parseJsonLimited, handleRouteError } from "@/lib/http";
import { writeAudit } from "@/lib/audit";
import { markBotlerManuallyManagedIfPlatform } from "@/lib/platform-tenant";
import { guardCount } from "@/lib/plan-guards";
import { getSiteUrl, readRuntimeEnv } from "@/lib/branding";

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const auth = await requireTenantOwner(req, searchParams.get("tenantId"));
    if (isResponse(auth)) return auth;
    const connections = await db.channelConnection.findMany({ where: { tenantId: auth.tenantId }, orderBy: { createdAt: "asc" } });
    const allChannels = listChannels().map((adapter) => {
      const conn = connections.find((c) => c.platform === adapter.code);
      return {
        platform: adapter.code,
        name: adapter.name,
        icon: adapter.icon,
        color: adapter.color,
        description: adapter.description,
        setupSteps: adapter.setupSteps,
        credentialsFields: adapter.credentialsFields,
        connectable: adapter.connectable !== false,
        connected: !!conn && conn.status === "connected",
        connection: conn
          ? {
              id: conn.id,
              status: conn.status,
              handle: conn.handle,
              webhookUrl: conn.webhookUrl,
              autoReply: conn.autoReply,
              handoffEnabled: conn.handoffEnabled,
              lastMessageAt: conn.lastMessageAt,
              lastTestedAt: conn.lastTestedAt,
              lastTestOk: conn.lastTestOk,
              errorMessage: conn.errorMessage,
              lastErrorAt: conn.lastErrorAt,
              messageCount: conn.messageCount,
            }
          : null,
      };
    });
    return NextResponse.json(allChannels);
  } catch (e) {
    return handleRouteError(e, "channels GET");
  }
}

function resolveBaseUrl(req: Request): string | null {
  const configured = readRuntimeEnv("NEXT_PUBLIC_SITE_URL") || readRuntimeEnv("NEXT_PUBLIC_BASE_URL") || "";
  if (configured) return configured.startsWith("http") ? configured.replace(/\/$/, "") : `https://${configured.replace(/\/$/, "")}`;
  const host = req.headers.get("host");
  if (!host) return getSiteUrl();
  const protocol = host.includes("localhost") || host.includes("127.0.0.1") ? "http" : "https";
  return `${protocol}://${host}`;
}

export async function POST(req: Request) {
  try {
    const body = await parseJsonLimited<any>(req, 32 * 1024);
    const auth = await requireTenantOwner(req, body.tenantId);
    if (isResponse(auth)) return auth;

    const { platform, credentials, handle, autoReply, handoffEnabled } = body;
    if (typeof platform !== "string" || !platform) return NextResponse.json({ error: "platform required" }, { status: 400 });
    const { getChannelAdapter } = await import("@/lib/channel-adapters");
    const adapter = getChannelAdapter(platform);
    if (!adapter) return NextResponse.json({ error: "platform not supported" }, { status: 400 });
    const existingConn = await db.channelConnection.findFirst({ where: { tenantId: auth.tenantId, platform }, select: { id: true } });
    if (!existingConn) {
      const count = await db.channelConnection.count({ where: { tenantId: auth.tenantId } });
      const chGuard = await guardCount(auth.tenantId, "channelsLimit", count);
      if (!chGuard.ok) return NextResponse.json({ error: chGuard.error, code: chGuard.code }, { status: 403 });
    }
    if (adapter.connectable === false) {
      const msg = platform === "widget" ? "ویجت وب‌سایت نیازی به اتصال ندارد؛ از تب «نصب ویجت» اقدام کنید." : "این کانال در حال حاضر از اتصال خودکار پشتیبانی نمی‌کند.";
      return NextResponse.json({ error: msg, code: "CHANNEL_NOT_CONNECTABLE" }, { status: 400 });
    }

    const creds = credentials && typeof credentials === "object" && !Array.isArray(credentials) ? credentials : {};
    const missing = adapter.credentialsFields.filter((f) => f.required && (typeof (creds as any)[f.key] !== "string" || !String((creds as any)[f.key]).trim()));
    if (missing.length) {
      return NextResponse.json({ error: `فیلدهای الزامی: ${missing.map((m) => m.label).join("، ")}`, code: "CREDENTIALS_MISSING" }, { status: 400 });
    }
    const cleanCreds: Record<string, string> = {};
    for (const f of adapter.credentialsFields) {
      if (typeof (creds as any)[f.key] === "string") cleanCreds[f.key] = String((creds as any)[f.key]).trim().slice(0, 4000);
    }

    const credsJson = encryptSecret(JSON.stringify(cleanCreds));
    const origin = resolveBaseUrl(req);
    if (!origin) return NextResponse.json({ error: "آدرس عمومی سایت (NEXT_PUBLIC_SITE_URL) تنظیم نشده است" }, { status: 500 });
    const webhookSecret = randomBytes(32).toString("hex");
    const webhookUrl =
      platform === "bale"
        ? `${origin}/api/channels/webhook/${platform}?tenantId=${encodeURIComponent(auth.tenantId)}&key=${webhookSecret}`
        : `${origin}/api/channels/webhook/${platform}?tenantId=${encodeURIComponent(auth.tenantId)}`;

    const persistFailure = async (status: string, errorMessage: string) => {
      await db.channelConnection.upsert({
        where: { tenantId_platform: { tenantId: auth.tenantId, platform } },
        create: {
          tenantId: auth.tenantId, platform, status, handle: typeof handle === "string" ? handle.slice(0, 200) : "",
          credentialsJson: credsJson, webhookUrl, webhookSecret: encryptSecret(webhookSecret),
          autoReply: autoReply !== false, handoffEnabled: handoffEnabled !== false,
          lastTestedAt: new Date(), lastTestOk: false, errorMessage: errorMessage.slice(0, 500), lastErrorAt: new Date(),
        },
        update: {
          status, credentialsJson: credsJson, webhookUrl, webhookSecret: encryptSecret(webhookSecret),
          errorMessage: errorMessage.slice(0, 500), lastTestedAt: new Date(), lastTestOk: false, lastErrorAt: new Date(),
        },
      });
    };

    // 1) Validate credentials with the platform BEFORE marking connected.
    if (adapter.verifyCredentials) {
      let verified;
      try {
        verified = await adapter.verifyCredentials(cleanCreds);
      } catch (e: any) {
        verified = { ok: false, error: e?.message || "خطا در تأیید اعتبارنامه" };
      }
      if (!verified.ok) {
        await persistFailure("needs_action", verified.error || "اعتبارنامه‌ها نامعتبر هستند");
        await writeAudit({ req, actor: auth, tenantId: auth.tenantId, action: "channel.connect_failed", targetType: "channel", targetId: platform, after: { reason: verified.error } });
        return NextResponse.json({ error: `اتصال ناموفق: ${verified.error || "اعتبارنامه‌ها نامعتبر هستند"}`, code: "CREDENTIALS_INVALID", status: "needs_action" }, { status: 400 });
      }
      if (verified.handle && (typeof handle !== "string" || !handle.trim())) (body as any).verifiedHandle = verified.handle;
      (body as any)._verifiedHandle = verified.handle;
    }

    // 2) Set up platform webhook (for Telegram/Bale) BEFORE marking connected.
    if (adapter.setWebhook) {
      let setup;
      try {
        setup = await adapter.setWebhook(cleanCreds, webhookUrl, platform === "bale" ? webhookSecret : webhookSecret);
      } catch (e: any) {
        setup = { ok: false, error: e?.message || "خطا در تنظیم وب‌هوک" };
      }
      if (!setup.ok) {
        await persistFailure("error", setup.error || "تنظیم وب‌هوک ناموفق بود");
        await writeAudit({ req, actor: auth, tenantId: auth.tenantId, action: "channel.webhook_failed", targetType: "channel", targetId: platform, after: { reason: setup.error } });
        return NextResponse.json({ error: `اتصال ناموفق: ${setup.error || "تنظیم وب‌هوک ناموفق بود"}`, code: "WEBHOOK_SETUP_FAILED", status: "error" }, { status: 502 });
      }
    }

    const verifiedHandle = (body as any)._verifiedHandle as string | undefined;
    const finalHandle = typeof handle === "string" && handle.trim() ? handle.trim().slice(0, 200) : (verifiedHandle || "");
    const connection = await db.channelConnection.upsert({
      where: { tenantId_platform: { tenantId: auth.tenantId, platform } },
      create: {
        tenantId: auth.tenantId, platform, status: "connected", handle: finalHandle,
        credentialsJson: credsJson, webhookUrl, webhookSecret: encryptSecret(webhookSecret),
        autoReply: autoReply !== false, handoffEnabled: handoffEnabled !== false,
        lastTestedAt: new Date(), lastTestOk: true, errorMessage: "", lastErrorAt: null,
      },
      update: {
        status: "connected", handle: finalHandle || undefined, credentialsJson: credsJson, webhookUrl,
        webhookSecret: encryptSecret(webhookSecret), autoReply: autoReply !== false, handoffEnabled: handoffEnabled !== false,
        lastTestedAt: new Date(), lastTestOk: true, errorMessage: "", lastErrorAt: null,
      },
      select: { id: true, status: true, handle: true },
    });
    try {
      const agentRow = await db.agent.findUnique({ where: { tenantId: auth.tenantId }, select: { channelsJson: true } });
      if (agentRow) {
        const current: string[] = JSON.parse(agentRow.channelsJson || "[]");
        if (Array.isArray(current) && !current.includes(platform)) {
          await db.agent.update({ where: { tenantId: auth.tenantId }, data: { channelsJson: JSON.stringify([...current, platform]) } });
          await markBotlerManuallyManagedIfPlatform(auth.tenantId);
        }
      }
    } catch {}
    await writeAudit({ req, actor: auth, tenantId: auth.tenantId, action: "channel.connected", targetType: "channel", targetId: connection.id, after: { platform, handle: connection.handle } });
    return NextResponse.json({ id: connection.id, status: "connected", handle: connection.handle, webhookUrl });
  } catch (e) {
    return handleRouteError(e, "channels POST");
  }
}
