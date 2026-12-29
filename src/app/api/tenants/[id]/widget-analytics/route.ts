import { NextResponse } from "next/server";
import { isResponse, requireTenantOwner } from "@/lib/auth";
import { handleRouteError } from "@/lib/http";
import { getWidgetAnalytics } from "@/lib/widget-analytics";

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const auth = await requireTenantOwner(req, id);
    if (isResponse(auth)) return auth;

    const data = await getWidgetAnalytics({ tenantId: auth.tenantId });
    return NextResponse.json(data);
  } catch (e) {
    return handleRouteError(e, "tenants/[id]/widget-analytics GET");
  }
}
