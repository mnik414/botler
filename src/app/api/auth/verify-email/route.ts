import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { clientIp, rateLimit, tooManyRequests } from "@/lib/rate-limit";
import { parseJsonLimited, handleRouteError } from "@/lib/http";
import { consumeOneTimeToken, applyVerifiedTrial } from "@/lib/accounts";
import { writeAudit } from "@/lib/audit";

export async function POST(req: Request) {
  try {
    const limit = await rateLimit(`verify-email:${clientIp(req)}`, 30, 15 * 60_000);
    if (!limit.ok) return tooManyRequests(limit.retryAfterSec);
    const body = await parseJsonLimited<any>(req, 4 * 1024);
    const token = typeof body.token === "string" ? body.token : "";
    const userId = await consumeOneTimeToken(token, "verify_email");
    if (!userId) return NextResponse.json({ error: "لینک تأیید ایمیل نامعتبر یا منقضی شده است" }, { status: 400 });
    const user = await db.user.update({
      where: { id: userId },
      data: { emailVerifiedAt: new Date() },
      select: { id: true, tenantId: true, email: true, role: true },
    });
    if (user.tenantId) await applyVerifiedTrial(user.tenantId);
    await writeAudit({ req, actor: user, tenantId: user.tenantId, action: "auth.email_verified", targetType: "user", targetId: user.id });
    return NextResponse.json({ ok: true, message: "ایمیل با موفقیت تأیید شد." });
  } catch (e) {
    return handleRouteError(e, "auth/verify-email");
  }
}
