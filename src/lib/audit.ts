// Immutable audit log writer for sensitive admin/owner actions.
import { db } from "@/lib/db";
import { clientIp } from "@/lib/rate-limit";
import { logger } from "@/lib/logger";

export interface AuditInput {
  req?: Request;
  actor?: { id?: string | null; email?: string | null; role?: string | null } | null;
  tenantId?: string | null;
  action: string;
  targetType?: string;
  targetId?: string;
  before?: any;
  after?: any;
}

function safeJson(v: any): string {
  if (v === undefined) return "{}";
  try {
    return JSON.stringify(v, (_k, val) => {
      if (typeof val === "string" && /enc:v1:|password|apiKey|token/i.test(val) && val.length > 80) return "[redacted]";
      if (_k && /passwordHash|apiKey|tokenHash|twoFactorSecret/i.test(_k)) return "[redacted]";
      return val;
    }).slice(0, 4000);
  } catch {
    return "{}";
  }
}

export async function writeAudit(input: AuditInput): Promise<void> {
  try {
    await db.auditLog.create({
      data: {
        actorId: input.actor?.id || null,
        actorEmail: (input.actor?.email || "").slice(0, 200),
        actorRole: (input.actor?.role || "").slice(0, 50),
        tenantId: input.tenantId || null,
        action: input.action.slice(0, 100),
        targetType: (input.targetType || "").slice(0, 100),
        targetId: (input.targetId || "").slice(0, 100),
        beforeJson: safeJson(input.before),
        afterJson: safeJson(input.after),
        ip: input.req ? clientIp(input.req) : "",
        userAgent: (input.req?.headers.get("user-agent") || "").slice(0, 300),
      },
    });
  } catch (e) {
    logger.error("audit write failed", { action: input.action, error: String(e) });
  }
}
