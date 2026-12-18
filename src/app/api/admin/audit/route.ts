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
    const { limit, offset } = parsePagination(searchParams, { limit: 100, max: 500 });
    const action = searchParams.get("action") || "";
    const tenantId = searchParams.get("tenantId") || "";
    const where: any = {};
    if (action) where.action = { contains: action };
    if (tenantId) where.tenantId = tenantId;
    const [logs, total] = await Promise.all([
      db.auditLog.findMany({ where, orderBy: { createdAt: "desc" }, take: limit, skip: offset }),
      db.auditLog.count({ where }),
    ]);
    return NextResponse.json({ logs, total });
  } catch (e) {
    return handleRouteError(e, "admin/audit");
  }
}
