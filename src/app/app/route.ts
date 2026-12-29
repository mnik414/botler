import { NextResponse } from "next/server";
import { getServerSession } from "@/lib/server-session";
import { homePathForRole } from "@/lib/auth-routes";

export const dynamic = "force-dynamic";

// PWA start URL: opens the authenticated role's panel (dashboard/admin/operator)
// or sends visitors to the login page.
export async function GET() {
  const session = await getServerSession();
  const location = session ? homePathForRole(session.role) : "/login";
  return new NextResponse(null, {
    status: 302,
    headers: { Location: location, "Cache-Control": "no-store" },
  });
}
