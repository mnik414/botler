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
    const status = searchParams.get("status");
    const tenantId = searchParams.get("tenantId");
    const q = (searchParams.get("q") || "").trim().slice(0, 100);
    const from = searchParams.get("from");
    const to = searchParams.get("to");
    const { limit, offset } = parsePagination(searchParams, { limit: 200, max: 500 });
    const where: any = {};
    if (status && status !== "all") where.status = status;
    if (tenantId) where.tenantId = tenantId;
    if (q) where.OR = [{ tenant: { name: { contains: q } } }, { paymentRef: { contains: q } }, { id: { contains: q } }];
    if (from || to) {
      where.createdAt = {};
      if (from) where.createdAt.gte = new Date(from);
      if (to) where.createdAt.lte = new Date(to);
    }
    const invoices = await db.invoice.findMany({
      where,
      include: {
        tenant: { select: { id: true, name: true, slug: true, accentColor: true } },
        plan: { select: { id: true, name: true, code: true, priceMonthly: true } },
      },
      orderBy: { createdAt: "desc" },
      take: limit,
      skip: offset,
    });
    return NextResponse.json(invoices);
  } catch (e) {
    return handleRouteError(e, "admin/invoices");
  }
}
