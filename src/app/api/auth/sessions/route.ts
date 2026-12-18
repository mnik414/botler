import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getAuthUser, unauthorized } from "@/lib/auth";
import { parseJsonLimited, handleRouteError } from "@/lib/http";
import { writeAudit } from "@/lib/audit";

export async function GET(req: Request) {
  try {
    const auth = await getAuthUser(req);
    if (!auth) return unauthorized();
    const sessions = await db.authSession.findMany({
      where: { userId: auth.id, revokedAt: null, expiresAt: { gt: new Date() } },
      orderBy: { lastSeenAt: "desc" },
      select: { id: true, ip: true, userAgent: true, createdAt: true, lastSeenAt: true, expiresAt: true },
      take: 50,
    });
    return NextResponse.json(sessions.map((s) => ({ ...s, current: s.id === auth.sessionId })));
  } catch (e) {
    return handleRouteError(e, "auth/sessions GET");
  }
}

export async function DELETE(req: Request) {
  try {
    const auth = await getAuthUser(req);
    if (!auth) return unauthorized();
    const { searchParams } = new URL(req.url);
    const id = searchParams.get("id");
    if (id) {
      const target = await db.authSession.findFirst({ where: { id, userId: auth.id, revokedAt: null } });
      if (!target) return NextResponse.json({ error: "نشست یافت نشد" }, { status: 404 });
      await db.authSession.update({ where: { id }, data: { revokedAt: new Date() } });
      await writeAudit({ req, actor: { id: auth.id }, action: "auth.session_revoked", targetType: "session", targetId: id });
      const isCurrent = id === auth.sessionId;
      const res = NextResponse.json({ ok: true, currentRevoked: isCurrent });
      if (isCurrent) {
        res.cookies.set("token", "", { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", maxAge: 0, path: "/" });
      }
      return res;
    }
    // Revoke all other sessions
    await db.authSession.updateMany({
      where: { userId: auth.id, revokedAt: null, id: { not: auth.sessionId || "" } },
      data: { revokedAt: new Date() },
    });
    await writeAudit({ req, actor: { id: auth.id }, action: "auth.other_sessions_revoked", targetType: "user", targetId: auth.id });
    return NextResponse.json({ ok: true });
  } catch (e) {
    return handleRouteError(e, "auth/sessions DELETE");
  }
}
