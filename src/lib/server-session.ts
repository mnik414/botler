// Server-component session lookup derived from the httpOnly auth cookie.
import { headers } from "next/headers";
import { getAuthUser } from "@/lib/auth";
import { db } from "@/lib/db";

export interface ServerSessionInfo {
  id: string;
  email: string;
  name: string;
  role: string;
  tenantId: string | null;
  tenant?: { slug: string; name: string } | null;
}

export async function getServerSession(): Promise<ServerSessionInfo | null> {
  try {
    const h = await headers();
    const cookie = h.get("cookie") || "";
    if (!cookie) return null;
    const auth = await getAuthUser(new Request("http://internal.local/", { headers: { cookie } }));
    if (!auth) return null;
    const user = await db.user.findUnique({
      where: { id: auth.id },
      select: { id: true, email: true, name: true, role: true, tenantId: true, tenant: { select: { slug: true, name: true } } },
    });
    return user || null;
  } catch {
    return null;
  }
}
