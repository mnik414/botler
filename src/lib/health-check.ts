// Periodic health checks for connected channels (and admin-triggered check).
import { db } from "@/lib/db";
import { decryptSecret } from "@/lib/crypto";
import { getChannelAdapter } from "@/lib/channel-adapters";
import { raiseAlert } from "@/lib/alerts";
import { logger } from "@/lib/logger";

let running = false;
export async function runHealthChecks(): Promise<{ checked: number; failed: number }> {
  if (running) return { checked: 0, failed: 0 };
  running = true;
  let checked = 0;
  let failed = 0;
  try {
    const staleBefore = new Date(Date.now() - 6 * 3600_000);
    const conns = await db.channelConnection.findMany({
      where: {
        status: { in: ["connected", "error", "needs_action"] },
        OR: [{ lastTestedAt: null }, { lastTestedAt: { lt: staleBefore } }],
      },
      take: 50,
    });
    for (const conn of conns) {
      const adapter = getChannelAdapter(conn.platform);
      if (!adapter?.verifyCredentials) continue;
      checked++;
      let ok = false;
      let error = "";
      try {
        const creds = JSON.parse(decryptSecret(conn.credentialsJson) || "{}");
        const res = await adapter.verifyCredentials(creds);
        ok = res.ok;
        error = res.error || "";
      } catch (e: any) {
        error = e?.message || "health check failed";
      }
      if (!ok) failed++;
      const prevStatus = conn.status;
      const nextStatus = ok ? "connected" : "error";
      await db.channelConnection.update({
        where: { id: conn.id },
        data: { status: nextStatus, lastTestedAt: new Date(), lastTestOk: ok, errorMessage: ok ? "" : error.slice(0, 500), lastErrorAt: ok ? null : new Date() },
      }).catch(() => {});
      if (!ok && prevStatus === "connected") {
        await raiseAlert({
          type: "channel_health_failed",
          title: "سلامت کانال متصل ناموفق شد",
          message: `${conn.platform}: ${error}`.slice(0, 600),
          severity: "warning",
          tenantId: conn.tenantId,
          dedupeMinutes: 60,
        });
      }
      logger.info("channel health check", { connectionId: conn.id, platform: conn.platform, ok });
    }
    return { checked, failed };
  } catch (e) {
    logger.error("health check run failed", { error: String(e) });
    return { checked, failed };
  } finally {
    running = false;
  }
}
