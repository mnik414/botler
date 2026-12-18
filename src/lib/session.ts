// Session creation, cookie issuance (auth token + CSRF double-submit cookie).
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { signAuthToken } from "@/lib/auth";
import { newCsrfToken, CSRF_COOKIE } from "@/lib/csrf";
import { clientIp } from "@/lib/rate-limit";

const SESSION_DAYS = 7;

export async function createAuthSession(userId: string, req?: Request, opts: { impersonatedBy?: string; ttlMinutes?: number } = {}): Promise<{ sessionId: string; csrf: string }> {
  const ttlMs = opts.ttlMinutes ? opts.ttlMinutes * 60_000 : SESSION_DAYS * 24 * 3600_000;
  const session = await db.authSession.create({
    data: {
      userId,
      ip: req ? clientIp(req) : "",
      userAgent: (req?.headers.get("user-agent") || "").slice(0, 300),
      expiresAt: new Date(Date.now() + ttlMs),
    },
    select: { id: true },
  });
  return { sessionId: session.id, csrf: newCsrfToken() };
}

export function setAuthCookies(
  response: NextResponse,
  token: string,
  csrf: string,
  opts: { maxAgeSec?: number } = {}
) {
  const secure = process.env.NODE_ENV === "production";
  response.cookies.set("token", token, {
    httpOnly: true,
    secure,
    sameSite: "lax",
    maxAge: opts.maxAgeSec ?? SESSION_DAYS * 24 * 60 * 60,
    path: "/",
  });
  response.cookies.set(CSRF_COOKIE, csrf, {
    httpOnly: false,
    secure,
    sameSite: "lax",
    maxAge: opts.maxAgeSec ?? SESSION_DAYS * 24 * 60 * 60,
    path: "/",
  });
}

export function clearAuthCookies(response: NextResponse) {
  const secure = process.env.NODE_ENV === "production";
  response.cookies.set("token", "", { httpOnly: true, secure, sameSite: "lax", maxAge: 0, path: "/" });
  response.cookies.set(CSRF_COOKIE, "", { httpOnly: false, secure, sameSite: "lax", maxAge: 0, path: "/" });
}

export async function issueSessionForUser(
  user: { id: string; role: string; tenantId: string | null; tokenVersion: number },
  req: Request | undefined,
  extra: { impersonatedBy?: string; adminSid?: string; ttlMinutes?: number } = {}
): Promise<{ token: string; csrf: string; sessionId: string }> {
  const { sessionId, csrf } = await createAuthSession(user.id, req, { ttlMinutes: extra.ttlMinutes });
  const token = await signAuthToken(user, {
    sid: sessionId,
    impersonatedBy: extra.impersonatedBy,
    adminSid: extra.adminSid,
    expiresIn: extra.ttlMinutes ? `${extra.ttlMinutes}m` : "7d",
  });
  return { token, csrf, sessionId };
}
