import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { isResponse, requireRole } from "@/lib/auth";
import { parseJsonLimited, handleRouteError } from "@/lib/http";
import { writeAudit } from "@/lib/audit";

export async function GET(req: Request) {
  try {
    const auth = await requireRole(req, ["super_admin"]);
    if (isResponse(auth)) return auth;
    const { searchParams } = new URL(req.url);
    const resolved = searchParams.get("resolved");
    const where = resolved === "1" ? { resolvedAt: { not: null } } : resolved === "all" ? {} : { resolvedAt: null };
    const alerts = await db.alert.findMany({ where, orderBy: { createdAt: "desc" }, take: 100, include: { tenant: { select: { name: true } } } });
    const unresolvedCount = await db.alert.count({ where: { resolvedAt: null } });
    return NextResponse.json({ alerts, unresolvedCount });
  } catch (e) {
    return handleRouteError(e, "admin/alerts GET");
  }
}

export async function PATCH(req: Request) {
  try {
    const auth = await requireRole(req, ["super_admin"]);
    if (isResponse(auth)) return auth;
    const body = await parseJsonLimited<any>(req, 4096);
    const id = typeof body.id === "string" ? body.id : "";
    if (!id) return NextResponse.json({ error: "id الزامی است" }, { status: 400 });
    const alert = await db.alert.update({
      where: { id },
      data: { resolvedAt: body.resolved === false ? null : new Date() },
      select: { id: true, resolvedAt: true },
    });
    await writeAudit({ req, actor: auth, action: "admin.alert_updated", targetType: "alert", targetId: id, after: alert });
    return NextResponse.json({ ok: true, alert });
  } catch (e) {
    return handleRouteError(e, "admin/alerts PATCH");
  }
}
