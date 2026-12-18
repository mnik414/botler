import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import bcrypt from "bcryptjs";
import { clientIp, rateLimit, tooManyRequests } from "@/lib/rate-limit";
import { parseJsonLimited, handleRouteError } from "@/lib/http";
import { consumeOneTimeToken } from "@/lib/accounts";
import { writeAudit } from "@/lib/audit";

export async function POST(req: Request) {
  try {
    const limit = await rateLimit(`reset-password:${clientIp(req)}`, 15, 15 * 60_000);
    if (!limit.ok) return tooManyRequests(limit.retryAfterSec);
    const body = await parseJsonLimited<any>(req, 8 * 1024);
    const token = typeof body.token === "string" ? body.token : "";
    const newPassword = typeof body.newPassword === "string" ? body.newPassword : "";
    if (!token) return NextResponse.json({ error: "توکن بازیابی الزامی است" }, { status: 400 });
    if (newPassword.length < 8) return NextResponse.json({ error: "رمز عبور جدید باید حداقل ۸ کاراکتر باشد" }, { status: 400 });
    const userId = await consumeOneTimeToken(token, "reset_password");
    if (!userId) return NextResponse.json({ error: "لینک بازیابی نامعتبر یا منقضی شده است" }, { status: 400 });
    const hash = await bcrypt.hash(newPassword, 12);
    const user = await db.user.update({
      where: { id: userId },
      data: { passwordHash: hash, tokenVersion: { increment: 1 } },
      select: { id: true, email: true, role: true },
    });
    await db.authSession.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: new Date() } });
    await writeAudit({ req, actor: user, action: "auth.password_reset", targetType: "user", targetId: userId });
    return NextResponse.json({ ok: true, message: "رمز عبور با موفقیت تغییر کرد. اکنون وارد شوید." });
  } catch (e) {
    return handleRouteError(e, "auth/reset-password");
  }
}
