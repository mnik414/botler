import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { isResponse, requireTenantOwner } from "@/lib/auth";
import { decryptSecret } from "@/lib/crypto";
import { parseJsonLimited, handleRouteError } from "@/lib/http";
import { writeAudit } from "@/lib/audit";
import { markBotlerManuallyManagedIfPlatform } from "@/lib/platform-tenant";
import { getChannelAdapter } from "@/lib/channel-adapters";

export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const { searchParams } = new URL(req.url);
    const auth = await requireTenantOwner(req, searchParams.get("tenantId"));
    if (isResponse(auth)) return auth;
    const conn = await db.channelConnection.findFirst({ where: { id, tenantId: auth.tenantId } });
    if (!conn) return NextResponse.json({ error: "not found" }, { status: 404 });

    let webhookDeleted = true;
    let deleteError = "";
    if (conn.platform === "telegram" || conn.platform === "bale") {
      try {
        const creds = JSON.parse(decryptSecret(conn.credentialsJson) || "{}");
        if (creds.botToken) {
          const baseUrl = conn.platform === "telegram"
            ? `${process.env.TELEGRAM_API_BASE || "https://api.telegram.org"}/bot${creds.botToken}/deleteWebhook`
            : `${process.env.BALE_API_BASE || "https://tapi.bale.ai"}/bot${creds.botToken}/deleteWebhook`;
          const res = await fetch(baseUrl, { method: "POST", signal: AbortSignal.timeout(8000) });
          const result = await res.json().catch(() => ({}));
          webhookDeleted = result.ok === true;
          if (!webhookDeleted) deleteError = String(result.description || `HTTP ${res.status}`).slice(0, 200);
        }
      } catch (e: any) {
        webhookDeleted = false;
        deleteError = e?.message || "network error";
      }
    }
    await db.channelConnection.update({
      where: { id },
      data: {
        status: "disconnected", credentialsJson: "{}", webhookUrl: "", webhookSecret: "",
        errorMessage: webhookDeleted ? "" : `حذف وب‌هوک ناموفق: ${deleteError}`.slice(0, 500), lastErrorAt: webhookDeleted ? null : new Date(),
      },
    });
    try {
      const agentRow = await db.agent.findUnique({ where: { tenantId: auth.tenantId }, select: { channelsJson: true } });
      if (agentRow) {
        const current: string[] = JSON.parse(agentRow.channelsJson || "[]");
        if (Array.isArray(current) && current.includes(conn.platform)) {
          await db.agent.update({ where: { tenantId: auth.tenantId }, data: { channelsJson: JSON.stringify(current.filter((x) => x !== conn.platform)) } });
          await markBotlerManuallyManagedIfPlatform(auth.tenantId);
        }
      }
    } catch {}
    await writeAudit({ req, actor: auth, tenantId: auth.tenantId, action: "channel.disconnected", targetType: "channel", targetId: id, before: { platform: conn.platform, status: conn.status }, after: { webhookDeleted } });
    return NextResponse.json({
      ok: true,
      status: "disconnected",
      webhookDeleted,
      message: webhookDeleted ? "کانال قطع شد" : `کانال قطع شد اما وب‌هوک ${conn.platform} حذف نشد. ممکن است نیاز به حذف دستی از BotFather داشته باشید.`,
    });
  } catch (e) {
    return handleRouteError(e, "channels/[id] DELETE");
  }
}

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const { searchParams } = new URL(req.url);
    const auth = await requireTenantOwner(req, searchParams.get("tenantId"));
    if (isResponse(auth)) return auth;
    const conn = await db.channelConnection.findFirst({ where: { id, tenantId: auth.tenantId }, select: { id: true } });
    if (!conn) return NextResponse.json({ error: "not found" }, { status: 404 });
    const body = await parseJsonLimited<any>(req, 4096);
    const data: any = {};
    if (typeof body.autoReply === "boolean") data.autoReply = body.autoReply;
    if (typeof body.handoffEnabled === "boolean") data.handoffEnabled = body.handoffEnabled;
    if (Object.keys(data).length === 0) return NextResponse.json({ error: "تغییری ارسال نشد" }, { status: 400 });
    const updated = await db.channelConnection.update({
      where: { id },
      data,
      select: {
        id: true, tenantId: true, platform: true, status: true, handle: true, webhookUrl: true,
        autoReply: true, handoffEnabled: true, lastMessageAt: true, lastTestedAt: true, lastTestOk: true,
        errorMessage: true, lastErrorAt: true, messageCount: true, createdAt: true, updatedAt: true,
      },
    });
    return NextResponse.json(updated);
  } catch (e) {
    return handleRouteError(e, "channels/[id] PATCH");
  }
}
