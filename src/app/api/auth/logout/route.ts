import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getAuthUser } from "@/lib/auth";
import { clearAuthCookies } from "@/lib/session";

export async function POST(req: Request) {
  try {
    const user = await getAuthUser(req);
    if (user?.sessionId) {
      await db.authSession.updateMany({ where: { id: user.sessionId }, data: { revokedAt: new Date() } });
    }
  } catch (e) {
    console.error("[auth/logout] revocation failed", e);
  }
  const response = NextResponse.json({ ok: true });
  clearAuthCookies(response);
  return response;
}
