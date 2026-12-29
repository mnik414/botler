// Alerting: writes Alert rows (shown in admin health) and fires configured hooks
// (webhook and/or e-mail to platform admins). Never lets alerting break a request.
import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { getPlatformSettings } from "@/lib/config";
import { sendMail } from "@/lib/mailer";
import { sendOperatorRequestPush } from "@/lib/push";

export async function raiseAlert(opts: {
  type: string;
  title: string;
  message?: string;
  severity?: "info" | "warning" | "critical";
  tenantId?: string | null;
  dedupeMinutes?: number;
  notifyAdmins?: boolean;
}): Promise<void> {
  try {
    const severity = opts.severity || "warning";
    if (opts.dedupeMinutes) {
      const since = new Date(Date.now() - opts.dedupeMinutes * 60000);
      const recent = await db.alert.findFirst({
        where: { type: opts.type, tenantId: opts.tenantId || null, resolvedAt: null, createdAt: { gte: since } },
        select: { id: true },
      });
      if (recent) return;
    }
    const alert = await db.alert.create({
      data: {
        type: opts.type.slice(0, 100),
        title: opts.title.slice(0, 200),
        message: (opts.message || "").slice(0, 1000),
        severity,
        tenantId: opts.tenantId || null,
      },
    });
    logger.warn("alert raised", { alertId: alert.id, type: opts.type, severity, tenantId: opts.tenantId });

    const hook = process.env.ALERT_WEBHOOK_URL;
    if (hook) {
      fetch(hook, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ type: opts.type, severity, title: opts.title, message: opts.message, tenantId: opts.tenantId, at: new Date().toISOString() }),
      }).catch(() => {});
    }
    if (opts.notifyAdmins !== false) {
      const settings = await getPlatformSettings().catch(() => null);
      const admins = await db.user.findMany({ where: { role: "super_admin", deletedAt: null }, select: { email: true }, take: 5 });
      const subject = `[${settings?.platformName || "Botler"}] ${severity === "critical" ? "هشدار بحرانی" : "هشدار"}: ${opts.title}`;
      for (const a of admins) {
        sendMail(a.email, subject, `${opts.title}\n\n${opts.message || ""}\n\nنوع: ${opts.type}`).catch(() => {});
      }
    }
  } catch (e) {
    logger.error("raiseAlert failed", { type: opts.type, error: String(e) });
  }
}

export async function notifyTenant(
  tenantId: string,
  type: string,
  title: string,
  body = "",
  link = "",
  userId?: string | null,
  opts?: { push?: boolean },
) {
  try {
    const notification = await db.notification.create({
      data: { tenantId, userId: userId || null, type: type.slice(0, 50), title: title.slice(0, 200), body: body.slice(0, 1000), link: link.slice(0, 300) },
    });
    // Web Push is intentionally limited to operator-request handoffs so admins
    // get an instant notification on their installed PWA when a customer asks
    // to talk to an operator.
    if (type === "handoff" && opts?.push !== false) {
      try {
        await sendOperatorRequestPush(tenantId, {
          title,
          body,
          url: link || "/?view=operator",
          tag: `operator-${notification.id}`,
          notificationId: notification.id,
        });
      } catch (e) {
        logger.error("operator push notification failed", { tenantId, error: String(e) });
      }
    }
    return notification;
  } catch (e) {
    logger.error("notifyTenant failed", { tenantId, error: String(e) });
  }
}
