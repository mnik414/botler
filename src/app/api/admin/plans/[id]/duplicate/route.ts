import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { isResponse, requireRole } from "@/lib/auth";
import { writeAudit } from "@/lib/audit";
import { serializePlan } from "@/lib/plan-admin";

// POST /api/admin/plans/[id]/duplicate — clone a plan as inactive/private draft
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireRole(req, ["super_admin"]);
  if (isResponse(auth)) return auth;
  const { id } = await params;
  const source = await db.plan.findUnique({ where: { id } });
  if (!source) return NextResponse.json({ error: "پلن یافت نشد" }, { status: 404 });
  const baseSlug = `${source.slug || source.code}-copy`.slice(0, 35);
  let slug = baseSlug;
  let i = 2;
  while (await db.plan.findFirst({ where: { OR: [{ slug }, { code: slug }] }, select: { id: true } })) {
    slug = `${baseSlug}-${i++}`.slice(0, 41);
  }
  const { id: _id, createdAt: _c, updatedAt: _u, archivedAt: _a, ...rest } = source as any;
  const plan = await db.plan.create({
    data: {
      ...rest,
      code: slug,
      slug,
      name: `${source.name} (کپی)`.slice(0, 120),
      isActive: false,
      isPublic: false,
      selfServe: false,
      // Only the dedicated internal plan may be the trial plan.
      trialEnabled: false,
      popular: false,
      sortOrder: source.sortOrder + 1,
    },
  });
  await writeAudit({ req, actor: auth, action: "admin.plan_duplicated", targetType: "plan", targetId: plan.id, before: { sourceId: id }, after: serializePlan(plan) });
  return NextResponse.json({ ok: true, plan: serializePlan(plan) }, { status: 201 });
}
