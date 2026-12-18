import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { isResponse, requireTenantOwner } from "@/lib/auth";
import { decryptSecret } from "@/lib/crypto";
import { getChannelAdapter } from "@/lib/channel-adapters";
import { parseJsonLimited, handleRouteError } from "@/lib/http";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const body = await parseJsonLimited<any>(req, 4096);
    const auth = await requireTenantOwner(req, body.tenantId);
    if (isResponse(auth)) return auth;
    const conn = await db.channelConnection.findFirst({ where: { id, tenantId: auth.tenantId } });
    if (!conn) return NextResponse.json({ error: "channel not found" }, { status: 404 });
    const adapter = getChannelAdapter(conn.platform);
    if (!adapter) return NextResponse.json({ error: "platform not supported" }, { status: 400 });

    let ok = false;
    let reply = "";
    let error = "";
    let handle: string | undefined;
    try {
      const creds = JSON.parse(decryptSecret(conn.credentialsJson) || "{}");
      if (!adapter.verifyCredentials) {
        error = "این کانال از تست خودکار پشتیبانی نمی‌کند";
      } else {
        const result = await adapter.verifyCredentials(creds);
        ok = result.ok;
        if (ok) {
          handle = result.handle;
          reply = result.handle ? `اتصال تأیید شد: ${result.handle}` : "اتصال تأیید شد";
        } else {
          error = result.error || "اعتبارنامه‌ها نامعتبر هستند";
        }
      }
    } catch (e: any) {
      error = e?.message || "خطا در تست اتصال";
    }

    const nextStatus = conn.status === "disconnected" ? "disconnected" : ok ? "connected" : "error";
    await db.channelConnection.update({
      where: { id },
      data: {
        lastTestedAt: new Date(), lastTestOk: ok,
        errorMessage: ok ? "" : error.slice(0, 500),
        lastErrorAt: ok ? null : new Date(),
        status: nextStatus,
        ...(handle ? { handle } : {}),
      },
    });
    return NextResponse.json({ ok, reply, error });
  } catch (e) {
    return handleRouteError(e, "channels/[id]/test");
  }
}
