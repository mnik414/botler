import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { isResponse, requireRole } from "@/lib/auth";
import { parsePagination } from "@/lib/pagination";
import { handleRouteError } from "@/lib/http";
import { expirePendingInvoices } from "@/lib/invoices";

export async function GET(req: Request) {
  try {
    const auth = await requireRole(req, ["super_admin"]);
    if (isResponse(auth)) return auth;
    await expirePendingInvoices().catch(() => {});
    const { searchParams } = new URL(req.url);
    const status = searchParams.get("status");
    const tenantId = searchParams.get("tenantId");
    const planId = searchParams.get("planId");
    const q = (searchParams.get("q") || "").trim().slice(0, 100);
    const from = searchParams.get("from");
    const to = searchParams.get("to");
    const minAmount = searchParams.get("minAmount");
    const maxAmount = searchParams.get("maxAmount");
    const { limit, offset } = parsePagination(searchParams, { limit: 200, max: 500 });
    const where: any = {};
    if (status && status !== "all") {
      if (status === "pending") where.status = { in: ["pending", "pending_payment"] };
      else if (status === "review") where.status = "receipt_submitted";
      else where.status = status;
    }
    if (tenantId) where.tenantId = tenantId;
    if (planId) where.planId = planId;
    if (q) {
      where.OR = [
        { invoiceNumber: { contains: q } },
        { id: { contains: q } },
        { paymentRef: { contains: q } },
        { trackingNumber: { contains: q } },
        { tenant: { is: { name: { contains: q } } } },
        { tenant: { is: { slug: { contains: q } } } },
      ];
    }
    if (from || to) {
      where.createdAt = {};
      if (from) { const d = new Date(from); if (!Number.isNaN(d.getTime())) where.createdAt.gte = d; }
      if (to) { const d = new Date(to); if (!Number.isNaN(d.getTime())) where.createdAt.lte = d; }
    }
    if (minAmount || maxAmount) {
      where.amount = {};
      if (minAmount && Number.isFinite(Number(minAmount))) where.amount.gte = Number(minAmount);
      if (maxAmount && Number.isFinite(Number(maxAmount))) where.amount.lte = Number(maxAmount);
    }
    const invoices = await db.invoice.findMany({
      where,
      include: {
        tenant: { select: { id: true, name: true, slug: true, accentColor: true } },
        plan: { select: { id: true, name: true, code: true, slug: true, priceMonthly: true } },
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
