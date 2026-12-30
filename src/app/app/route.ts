import { NextResponse } from "next/server";
import { getServerSession } from "@/lib/server-session";
import { homePathForRole, PWA_LOGIN_PATH } from "@/lib/auth-routes";

export const dynamic = "force-dynamic";

// Legacy PWA entry: opens the authenticated role's workspace (talks list for
// business owners/operators, admin panel for super admins) or sends visitors
// to the dedicated app login screen. The manifest now points at /app/login.
export async function GET() {
  const session = await getServerSession();
  const location = session ? homePathForRole(session.role) : PWA_LOGIN_PATH;
  return new NextResponse(null, {
    status: 302,
    headers: { Location: location, "Cache-Control": "no-store" },
  });
}
