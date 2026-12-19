import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { parseJsonLimited, handleRouteError } from "@/lib/http";
import { isResponse, requireRole } from "@/lib/auth";
import { normalizePlanInput, serializePlan } from "@/lib/plan-admin";
import { writeAudit } from "@/lib/audit";

// PATCH /api/plans/[id] — update a plan (Super Admin only). Full validation.
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const auth = await requireRole(req, ["super_admin"]);
    if (isResponse(auth)) return auth;
    const { id } = await params;
    const body = await parseJsonLimited<any>(req, 64 * 1024);
    const existing = await db.plan.findUnique({ where: { id } });
    if (!existing) return NextResponse.json({ error: "پلن یافت نشد" }, { status: 404 });

    const { data, error } = normalizePlanInput(body, true);
    if (error || !data) return NextResponse.json({ error: error || "داده نامعتبر است" }, { status: 400 });

    // Archive/restore flags
    const patch: any = { ...data };
    if (body.archived === true) { patch.archivedAt = new Date(); patch.isActive = false; }
    if (body.archived === false) { patch.archivedAt = null; }
    // Cannot change code of an existing plan used by tenants/invoices (slug is editable)
    if (patch.code && patch.code !== existing.code) {
      const used = await db.plan.findFirst({ where: { id, OR: [{ tenants: { some: {} } }, { invoices: { some: {} } }, { subscriptions: { some: {} } }] }, select: { id: true } });
      if (used) return NextResponse.json({ error: "کد پلن استفاده‌شده قابل تغییر نیست؛ فقط اسلاگ و نام قابل ویرایش است" }, { status: 400 });
    }
    if (patch.slug && patch.slug !== existing.slug) {
      const dup = await db.plan.findFirst({ where: { slug: patch.slug, id: { not: id } }, select: { id: true } });
      if (dup) return NextResponse.json({ error: "این اسلاگ قبلاً استفاده شده است" }, { status: 409 });
    }
    if (patch.code && patch.code !== existing.code) {
      const dup = await db.plan.findFirst({ where: { code: patch.code, id: { not: id } }, select: { id: true } });
      if (dup) return NextResponse.json({ error: "این کد پلن قبلاً استفاده شده است" }, { status: 409 });
    }
    if (patch.originalPrice != null && patch.priceMonthly != null && patch.originalPrice > 0 && patch.originalPrice < patch.priceMonthly) {
      return NextResponse.json({ error: "قیمت اصلی باید بزرگ‌تر از قیمت فروش باشد" }, { status: 400 });
    }
    const plan = await db.plan.update({ where: { id }, data: patch });
    await writeAudit({
      req, actor: auth, action: "admin.plan_updated", targetType: "plan", targetId: id,
      before: serializePlan(existing), after: serializePlan(plan),
    });
    return NextResponse.json({ ok: true, plan: serializePlan(plan) });
  } catch (e: any) {
    if (e?.code === "P2002") return NextResponse.json({ error: "اسلاگ یا کد تکراری است" }, { status: 409 });
    return handleRouteError(e, "plans/[id] PATCH");
  }
}

// DELETE /api/plans/[id] — never hard-deletes a plan with tenants/subscriptions/invoices; archives instead.
export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const auth = await requireRole(req, ["super_admin"]);
    if (isResponse(auth)) return auth;
    const { id } = await params;
    const existing = await db.plan.findUnique({
      where: { id },
      include: { _count: { select: { tenants: true, subscriptions: true, invoices: true } } },
    });
    if (!existing) return NextResponse.json({ error: "پلن یافت نشد" }, { status: 404 });
    const used = existing._count.tenants + existing._count.subscriptions + existing._count.invoices > 0;
    if (used) {
      const plan = await db.plan.update({ where: { id }, data: { archivedAt: new Date(), isActive: false, isPublic: false, selfServe: false } });
      await writeAudit({ req, actor: auth, action: "admin.plan_archived", targetType: "plan", targetId: id, before: serializePlan(existing), after: serializePlan(plan) });
      return NextResponse.json({ ok: true, archived: true, plan: serializePlan(plan), message: "پلن دارای اشتراک/فاکتور بود و به‌جای حذف، بایگانی شد." });
    }
    await db.plan.delete({ where: { id } });
    await writeAudit({ req, actor: auth, action: "admin.plan_deleted", targetType: "plan", targetId: id, before: serializePlan(existing) });
    return NextResponse.json({ ok: true, deleted: true });
  } catch (e) {
    return handleRouteError(e, "plans/[id] DELETE");
  }
}
