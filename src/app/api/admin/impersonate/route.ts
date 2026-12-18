import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { isResponse, requireRole } from "@/lib/auth";
import { parseJsonLimited, handleRouteError } from "@/lib/http";
import { issueSessionForUser, setAuthCookies } from "@/lib/session";
import { writeAudit } from "@/lib/audit";

// Start a time-boxed safe impersonation session (15 minutes) with audit trail.
export async function POST(req: Request) {
  try {
    const auth = await requireRole(req, ["super_admin"]);
    if (isResponse(auth)) return auth;
    const body = await parseJsonLimited<any>(req, 4096);
    const tenantId = typeof body.tenantId === "string" ? body.tenantId : "";
    if (!tenantId) return NextResponse.json({ error: "tenantId الزامی است" }, { status: 400 });
    const where: any = { tenantId, deletedAt: null, role: "business_owner" };
    if (typeof body.userId === "string" && body.userId) where.id = body.userId;
    const target = await db.user.findFirst({ where, select: { id: true, role: true, tenantId: true, tokenVersion: true, email: true, name: true } });
    if (!target) return NextResponse.json({ error: "کاربر مالک برای این کسب‌وکار یافت نشد" }, { status: 404 });
    const { token, csrf, sessionId } = await issueSessionForUser(target, req, {
      impersonatedBy: auth.id,
      adminSid: auth.sessionId,
      ttlMinutes: 15,
    });
    await writeAudit({
      req, actor: auth, tenantId, action: "admin.impersonation_started", targetType: "user", targetId: target.id,
      after: { impersonatedBy: auth.id, sessionId, targetEmail: target.email },
    });
    const res = NextResponse.json({
      ok: true,
      impersonating: true,
      target: { id: target.id, email: target.email, name: target.name, role: target.role, tenantId: target.tenantId },
      expiresInMinutes: 15,
    });
    setAuthCookies(res, token, csrf, { maxAgeSec: 15 * 60 });
    return res;
  } catch (e) {
    return handleRouteError(e, "admin/impersonate");
  }
}
