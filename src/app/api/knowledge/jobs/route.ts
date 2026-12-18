import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { isResponse, requireTenantOwner } from "@/lib/auth";
import { handleRouteError } from "@/lib/http";

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const auth = await requireTenantOwner(req, searchParams.get("tenantId"));
    if (isResponse(auth)) return auth;
    const jobs = await db.ingestionJob.findMany({
      where: { tenantId: auth.tenantId },
      orderBy: { createdAt: "desc" },
      take: 50,
    });
    return NextResponse.json(jobs.map((j) => ({ ...j, payloadJson: undefined })));
  } catch (e) {
    return handleRouteError(e, "knowledge/jobs");
  }
}
