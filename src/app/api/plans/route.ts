import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { handleRouteError } from "@/lib/http";
import { serializePlan } from "@/lib/plan-admin";

// GET /api/plans — public purchasable plans from the DB (single source of truth)
export async function GET() {
  try {
    const plans = await db.plan.findMany({
      where: { archivedAt: null, isActive: true, isPublic: true },
      orderBy: [{ sortOrder: "asc" }, { priceMonthly: "asc" }],
    });
    return NextResponse.json(plans.map(serializePlan), {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (e) {
    return handleRouteError(e, "plans");
  }
}
