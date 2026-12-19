import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { isResponse, requireRole } from "@/lib/auth";
import { parseJsonLimited } from "@/lib/http";
import { planToSnapshot } from "@/lib/plans";
import { writeAudit } from "@/lib/audit";

// POST /api/admin/plans/[id]/apply-to-subscribers
// Explicit, confirmed admin action: copies the plan's current limits/features
// snapshot to all active subscribers on this plan (normally subscribers keep
// their snapshot until renewal).
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireRole(req, ["super_admin"]);
  if (isResponse(auth)) return auth;
  const { id } = await params;
  const body = await parseJsonLimited<any>(req, 8 * 1024);
  if (body?.confirm !== true) {
    return NextResponse.json({ error: "برای اعمال روی مشترکان فعلی، تأیید صریح (confirm: true) الزامی است" }, { status: 400 });
  }
  const plan = await db.plan.findUnique({ where: { id } });
  if (!plan) return NextResponse.json({ error: "پلن یافت نشد" }, { status: 404 });
  const snapshot = JSON.stringify(planToSnapshot(plan));
  const subs = await db.subscription.findMany({ where: { planId: id }, select: { tenantId: true, planSnapshotJson: true } });
  if (!subs.length) return NextResponse.json({ ok: true, updated: 0, message: "مشترک فعلی برای این پلن وجود ندارد." });
  const result = await db.subscription.updateMany({ where: { planId: id }, data: { planSnapshotJson: snapshot } });
  await writeAudit({
    req, actor: auth, action: "admin.plan_applied_to_subscribers", targetType: "plan", targetId: id,
    before: { subscriberCount: subs.length },
    after: { updated: result.count, snapshot: JSON.parse(snapshot) },
  });
  return NextResponse.json({ ok: true, updated: result.count, message: `${result.count} مشترک فعلی با محدودیت‌های جدید به‌روزرسانی شد.` });
}
