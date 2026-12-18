import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getAuthUser } from "@/lib/auth";
import { clientIp, rateLimit, tooManyRequests } from "@/lib/rate-limit";
import { handleRouteError } from "@/lib/http";

export async function GET(req: Request) {
  try {
    const limit = await rateLimit(`announcements:${clientIp(req)}`, 60, 60_000);
    if (!limit.ok) return tooManyRequests(limit.retryAfterSec);
    const user = await getAuthUser(req);
    const now = new Date();
    const audience = user ? (user.role === "super_admin" ? ["all", "owners", "admins"] : user.role === "business_owner" ? ["all", "owners"] : ["all"]) : ["all"];
    const rows = await db.announcement.findMany({
      where: {
        active: true,
        audience: { in: audience },
        AND: [
          { OR: [{ startsAt: null }, { startsAt: { lte: now } }] },
          { OR: [{ endsAt: null }, { endsAt: { gte: now } }] },
        ],
      },
      orderBy: { createdAt: "desc" },
      take: 5,
    });
    return NextResponse.json(rows);
  } catch (e) {
    return handleRouteError(e, "announcements");
  }
}
