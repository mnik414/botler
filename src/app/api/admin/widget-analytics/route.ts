import { NextResponse } from "next/server";
import { isResponse, requireRole } from "@/lib/auth";
import { handleRouteError } from "@/lib/http";
import { getWidgetAnalytics } from "@/lib/widget-analytics";

export async function GET(req: Request) {
  try {
    const auth = await requireRole(req, ["super_admin"]);
    if (isResponse(auth)) return auth;

    const data = await getWidgetAnalytics({ includeByTenant: true });
    return NextResponse.json(data);
  } catch (e) {
    return handleRouteError(e, "admin/widget-analytics");
  }
}
