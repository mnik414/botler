import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getAuthUser, unauthorized } from "@/lib/auth";
import { readCookie, CSRF_COOKIE, newCsrfToken } from "@/lib/csrf";

// Returns the current session derived from the httpOnly cookie + DB.
export async function GET(req: Request) {
  try {
    const auth = await getAuthUser(req);
    if (!auth) return unauthorized();

    const user = await db.user.findUnique({
      where: { id: auth.id },
      include: { tenant: true },
    });
    if (!user) return unauthorized();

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
      impersonatedBy: auth.impersonatedBy || null,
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
    if (!readCookie(req, CSRF_COOKIE)) {
      response.cookies.set(CSRF_COOKIE, newCsrfToken(), {
        httpOnly: false,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        maxAge: 7 * 24 * 60 * 60,
        path: "/",
      });
    }
    return response;
  } catch (e: any) {
    console.error("[auth/me]", e);
    return NextResponse.json({ error: "خطای سرور" }, { status: 500 });
  }
}
