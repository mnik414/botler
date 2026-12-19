import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { isResponse, requireRole } from "@/lib/auth";
import { parseJsonLimited } from "@/lib/http";
import { writeAudit } from "@/lib/audit";

// POST /api/admin/plans/reorder — persist sort order [{id, sortOrder}] or [ids]
export async function POST(req: Request) {
  const auth = await requireRole(req, ["super_admin"]);
  if (isResponse(auth)) return auth;
  const body = await parseJsonLimited<any>(req, 16 * 1024);
  const order: any[] = Array.isArray(body?.order) ? body.order : Array.isArray(body?.ids) ? body.ids : [];
  if (!order.length) return NextResponse.json({ error: "ترتیب جدید نامعتبر است" }, { status: 400 });
  const before = await db.plan.findMany({ select: { id: true, sortOrder: true } });
  const beforeMap = new Map(before.map((p) => [p.id, p.sortOrder]));
  await db.$transaction(
    order.map((item, idx) => {
      const id = typeof item === "string" ? item : String(item?.id || "");
      const sortOrder = typeof item === "object" && item && Number.isFinite(Number(item.sortOrder)) ? Math.round(Number(item.sortOrder)) : (idx + 1) * 10;
      return db.plan.update({ where: { id }, data: { sortOrder } });
    })
  );
  await writeAudit({
    req, actor: auth, action: "admin.plans_reordered", targetType: "plan", targetId: "all",
    before: Object.fromEntries(beforeMap), after: Object.fromEntries(order.map((item, idx) => [typeof item === "string" ? item : item?.id, typeof item === "object" && item && Number.isFinite(Number(item.sortOrder)) ? Math.round(Number(item.sortOrder)) : (idx + 1) * 10])),
  });
  return NextResponse.json({ ok: true });
}
