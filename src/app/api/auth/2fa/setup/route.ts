import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { clientIp, rateLimit, tooManyRequests } from "@/lib/rate-limit";
import { parseJsonLimited, handleRouteError } from "@/lib/http";
import { verifyPurposeToken } from "@/lib/purpose-token";
import { issueRecoveryCodes } from "@/lib/recovery-codes";
import { decryptSecret, verifyTotp } from "@/lib/crypto";
import { issueSessionForUser, setAuthCookies } from "@/lib/session";
import { writeAudit } from "@/lib/audit";

// Completes mandatory 2FA enrollment during super_admin login.
export async function POST(req: Request) {
  try {
    const limit = await rateLimit(`2fa-setup:${clientIp(req)}`, 20, 15 * 60_000);
    if (!limit.ok) return tooManyRequests(limit.retryAfterSec);
    const body = await parseJsonLimited<any>(req, 4 * 1024);
    const { setupToken, code } = body;
    if (typeof setupToken !== "string" || typeof code !== "string") {
      return NextResponse.json({ error: "اطلاعات ناقص است" }, { status: 400 });
    }
    const userId = await verifyPurposeToken(setupToken, "2fa_setup");
    if (!userId) return NextResponse.json({ error: "نشست راه‌اندازی 2FA نامعتبر یا منقضی شده است" }, { status: 401 });
    const user = await db.user.findUnique({ where: { id: userId } });
    if (!user || user.deletedAt || !user.twoFactorSecret) return NextResponse.json({ error: "کاربر یافت نشد" }, { status: 404 });
    if (!verifyTotp(decryptSecret(user.twoFactorSecret), code.trim())) {
      return NextResponse.json({ error: "کد ۶ رقمی نامعتبر است" }, { status: 400 });
    }
    const updated = await db.user.update({
      where: { id: userId },
      data: { twoFactorEnabled: true, lastLoginAt: new Date() },
      select: { id: true, role: true, tenantId: true, tokenVersion: true, email: true, name: true, avatarUrl: true, emailVerifiedAt: true, twoFactorEnabled: true, tenant: true },
    });
    const recoveryCodes = await issueRecoveryCodes(updated.id);
    const { token, csrf } = await issueSessionForUser(updated, req);
    await writeAudit({ req, actor: { id: updated.id, email: updated.email, role: updated.role }, action: "auth.2fa_enabled_mandatory", targetType: "user", targetId: updated.id, after: { recoveryCodesIssued: recoveryCodes.length } });
    const response = NextResponse.json({
      id: updated.id, email: updated.email, name: updated.name, role: updated.role, avatarUrl: updated.avatarUrl,
      emailVerified: !!updated.emailVerifiedAt, twoFactorEnabled: true,
      recoveryCodes,
      tenant: updated.tenant ? { id: updated.tenant.id, slug: updated.tenant.slug, name: updated.tenant.name, businessType: updated.tenant.businessType, accentColor: updated.tenant.accentColor } : null,
    });
    setAuthCookies(response, token, csrf);
    return response;
  } catch (e) {
    return handleRouteError(e, "auth/2fa/setup");
  }
}
