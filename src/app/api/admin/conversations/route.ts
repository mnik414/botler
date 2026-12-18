import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { isResponse, requireRole } from "@/lib/auth";
import { parsePagination } from "@/lib/pagination";
import { handleRouteError } from "@/lib/http";

export async function GET(req: Request) {
  try {
    const auth = await requireRole(req, ["super_admin"]);
    if (isResponse(auth)) return auth;
    const { searchParams } = new URL(req.url);
    const { limit, offset } = parsePagination(searchParams, { limit: 100, max: 300 });
    const q = (searchParams.get("q") || "").trim().slice(0, 100);
    const tenantId = searchParams.get("tenantId") || "";
    const status = searchParams.get("status") || "";
    const where: any = {};
    if (tenantId) where.tenantId = tenantId;
    if (status && status !== "all") where.status = status;
    if (q) where.OR = [{ endUserName: { contains: q } }, { endUserPhone: { contains: q } }, { tenant: { name: { contains: q } } }];
    const [conversations, total] = await Promise.all([
      db.conversation.findMany({
        where,
        include: {
          tenant: { select: { id: true, name: true, slug: true } },
          _count: { select: { messages: true } },
        },
        orderBy: { updatedAt: "desc" },
        take: limit,
        skip: offset,
      }),
      db.conversation.count({ where }),
    ]);
    return NextResponse.json({ conversations, total });
  } catch (e) {
    return handleRouteError(e, "admin/conversations");
  }
}
