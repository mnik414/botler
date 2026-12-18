import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import bcrypt from "bcryptjs";
import { getAuthUser, signAuthToken, unauthorized } from "@/lib/auth";
import { clientIp, rateLimit, rateLimitDurable, tooManyRequests } from "@/lib/rate-limit";
import { parseJsonLimited, handleRouteError } from "@/lib/http";
import { createAuthSession, setAuthCookies } from "@/lib/session";
import { writeAudit } from "@/lib/audit";

export async function POST(req: Request) {
  try {
    const ip = clientIp(req);
    const limit = await rateLimit(`change-password:${ip}`, 10, 15 * 60_000);
    if (!limit.ok) return tooManyRequests(limit.retryAfterSec);
    const durable = await rateLimitDurable(`change-password:${ip}`, 15, 15 * 60_000);
    if (!durable.ok) return tooManyRequests(durable.retryAfterSec);

    const user = await getAuthUser(req);
    if (!user) return unauthorized();

    const body = await parseJsonLimited<any>(req, 8 * 1024);
    const { currentPassword, newPassword } = body;
    if (typeof currentPassword !== "string" || typeof newPassword !== "string" || !currentPassword || !newPassword) {
      return NextResponse.json({ error: "رمز عبور فعلی و جدید را وارد کنید" }, { status: 400 });
    }
    if (newPassword.length < 8) return NextResponse.json({ error: "رمز عبور جدید باید حداقل ۸ کاراکتر باشد" }, { status: 400 });

    const dbUser = await db.user.findUnique({ where: { id: user.id }, select: { passwordHash: true, email: true, role: true } });
    if (!dbUser?.passwordHash) return NextResponse.json({ error: "کاربر یافت نشد" }, { status: 404 });
    const valid = await bcrypt.compare(currentPassword, dbUser.passwordHash);
    if (!valid) return NextResponse.json({ error: "رمز عبور فعلی اشتباه است" }, { status: 401 });

    const newHash = await bcrypt.hash(newPassword, 12);
    const updated = await db.user.update({
      where: { id: user.id },
      data: { passwordHash: newHash, tokenVersion: { increment: 1 } },
      select: { id: true, role: true, tenantId: true, tokenVersion: true },
    });
    // Revoke every existing session, then issue a fresh one for the current client.
    await db.authSession.updateMany({ where: { userId: user.id, revokedAt: null }, data: { revokedAt: new Date() } });
    const { sessionId, csrf } = await createAuthSession(user.id, req);
    const token = await signAuthToken(updated, { sid: sessionId });
    await writeAudit({ req, actor: { id: user.id, email: dbUser.email, role: dbUser.role }, action: "auth.change_password", targetType: "user", targetId: user.id });

    const response = NextResponse.json({ ok: true, message: "رمز عبور با موفقیت تغییر کرد" });
    setAuthCookies(response, token, csrf);
    return response;
  } catch (e) {
    return handleRouteError(e, "auth/change-password");
  }
}
