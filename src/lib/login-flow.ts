import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { issueSessionForUser, setAuthCookies } from "@/lib/session";

/** Create the auth session and return the standard session payload/cookies. */
export async function finishLogin(userId: string, req: Request): Promise<NextResponse> {
  const user = await db.user.findUnique({ where: { id: userId }, include: { tenant: true } });
  if (!user || user.deletedAt) {
    return NextResponse.json({ error: "حساب کاربری یافت نشد" }, { status: 401 });
  }
  const { token, csrf } = await issueSessionForUser(user, req);
  await db.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } }).catch(() => {});
  const response = NextResponse.json({
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    avatarUrl: user.avatarUrl,
    emailVerified: !!user.emailVerifiedAt,
    phone: user.phone || null,
    phoneVerified: !!user.phoneVerifiedAt,
    twoFactorEnabled: user.twoFactorEnabled,
    tenant: user.tenant
      ? {
          id: user.tenant.id,
          slug: user.tenant.slug,
          name: user.tenant.name,
          businessType: user.tenant.businessType,
          accentColor: user.tenant.accentColor,
          status: user.tenant.status,
        }
      : null,
  });
  setAuthCookies(response, token, csrf);
  return response;
}
