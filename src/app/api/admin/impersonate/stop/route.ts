import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getAuthUser, signAuthToken, unauthorized } from "@/lib/auth";
import { handleRouteError } from "@/lib/http";
import { setAuthCookies } from "@/lib/session";
import { newCsrfToken } from "@/lib/csrf";
import { writeAudit } from "@/lib/audit";

export async function POST(req: Request) {
  try {
    const auth = await getAuthUser(req);
    if (!auth) return unauthorized();
    if (!auth.impersonatedBy) return NextResponse.json({ error: "نشست جعل هویت فعال نیست" }, { status: 400 });
    const admin = await db.user.findUnique({ where: { id: auth.impersonatedBy }, select: { id: true, role: true, tenantId: true, tokenVersion: true, email: true } });
    if (!admin || admin.role !== "super_admin") return unauthorized();
    if (auth.sessionId) {
      await db.authSession.updateMany({ where: { id: auth.sessionId }, data: { revokedAt: new Date() } });
    }
    // Restore admin session (original admin session id, or create a fresh one if missing).
    let adminSid = auth.adminSid || "";
    const adminSession = adminSid ? await db.authSession.findUnique({ where: { id: adminSid }, select: { userId: true, revokedAt: true, expiresAt: true } }) : null;
    if (!adminSession || adminSession.userId !== admin.id || adminSession.revokedAt || adminSession.expiresAt.getTime() <= Date.now()) {
      const created = await db.authSession.create({ data: { userId: admin.id, expiresAt: new Date(Date.now() + 24 * 3600_000) }, select: { id: true } });
      adminSid = created.id;
    }
    const token = await signAuthToken(admin, { sid: adminSid });
    const csrf = newCsrfToken();
    await writeAudit({ req, actor: { id: admin.id, email: admin.email, role: admin.role }, action: "admin.impersonation_stopped", targetType: "user", targetId: auth.id });
    const res = NextResponse.json({ ok: true });
    setAuthCookies(res, token, csrf);
    return res;
  } catch (e) {
    return handleRouteError(e, "admin/impersonate/stop");
  }
}
