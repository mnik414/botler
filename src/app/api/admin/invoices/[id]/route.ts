import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { isResponse, requireRole } from "@/lib/auth";
import { addMonthsClamped } from "@/lib/date";
import { parseJsonLimited, handleRouteError } from "@/lib/http";
import { writeAudit } from "@/lib/audit";

const ACTIONS = ["mark_paid", "mark_failed", "mark_pending"];

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const auth = await requireRole(req, ["super_admin"]);
    if (isResponse(auth)) return auth;
    const { id } = await params;
    const invoice = await db.invoice.findUnique({
      where: { id },
      include: {
        tenant: { select: { id: true, name: true, slug: true, accentColor: true, status: true, planId: true, subscription: { include: { plan: true } } } },
        plan: true,
      },
    });
    if (!invoice) return NextResponse.json({ error: "فاکتور یافت نشد" }, { status: 404 });
    const audit = await db.auditLog.findMany({
      where: { targetId: id, targetType: "invoice" },
      orderBy: { createdAt: "desc" },
      take: 20,
    });
    return NextResponse.json({ invoice, audit });
  } catch (e) {
    return handleRouteError(e, "admin/invoices/[id] GET");
  }
}

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const auth = await requireRole(req, ["super_admin"]);
    if (isResponse(auth)) return auth;
    const { id } = await params;
    const body = await parseJsonLimited<any>(req, 16 * 1024);
    const action = body?.action;
    if (typeof action !== "string" || !ACTIONS.includes(action)) {
      return NextResponse.json({ error: "action نامعتبر است" }, { status: 400 });
    }
    const existing = await db.invoice.findUnique({ where: { id } });
    if (!existing) return NextResponse.json({ error: "فاکتور یافت نشد" }, { status: 404 });
    const paymentRef = typeof body.paymentRef === "string" ? body.paymentRef.trim().slice(0, 200) : existing.paymentRef;
    const note = typeof body.note === "string" ? body.note.trim().slice(0, 1000) : existing.note;
    const actorEmail = String((auth as any).email || "");

    if (action !== "mark_paid") {
      const invoice = await db.invoice.update({
        where: { id },
        data: {
          status: action === "mark_failed" ? "failed" : "pending",
          paymentRef: typeof body.paymentRef === "string" ? paymentRef : existing.paymentRef,
          note: typeof body.note === "string" ? note : existing.note,
          confirmedBy: auth.id,
          confirmedAt: new Date(),
        },
      });
      await writeAudit({
        req, actor: { id: auth.id, role: auth.role, email: actorEmail }, tenantId: existing.tenantId,
        action: `admin.invoice_${action}`, targetType: "invoice", targetId: id,
        before: { status: existing.status, paymentRef: existing.paymentRef, note: existing.note },
        after: { status: invoice.status, paymentRef: invoice.paymentRef, note: invoice.note },
      });
      return NextResponse.json({ ok: true, invoice });
    }

    if (existing.status === "paid") {
      return NextResponse.json({ ok: true, invoice: existing, message: "این فاکتور قبلاً پرداخت‌شده ثبت شده است." });
    }

    const now = new Date();
    const result = await db.$transaction(async (tx) => {
      const paid = await tx.invoice.update({
        where: { id },
        data: {
          status: "paid",
          paidAt: now,
          paymentRef,
          note,
          paymentProvider: typeof body.paymentProvider === "string" ? body.paymentProvider.slice(0, 50) : existing.paymentProvider || "manual",
          confirmedBy: auth.id,
          confirmedAt: now,
        },
      });
      const months = paid.months > 0 ? paid.months : 1;
      const prevSub = await tx.subscription.findUnique({ where: { tenantId: paid.tenantId } });
      const planChanged = !prevSub || prevSub.planId !== paid.planId;
      const renewingActive = !!prevSub && prevSub.status === "active" && prevSub.renewsAt && prevSub.renewsAt.getTime() > now.getTime() && !planChanged;
      const renewsAt = renewingActive
        ? addMonthsClamped(prevSub!.renewsAt, months)
        : addMonthsClamped(now, months);
      const resetUsage = planChanged || !prevSub || prevSub.status !== "active";
      const countReset = resetUsage
        ? { messageUsage: 0, conversationUsage: 0, voiceUsage: 0, tokenUsage: 0 }
        : {};
      const sub = await tx.subscription.upsert({
        where: { tenantId: paid.tenantId },
        create: { tenantId: paid.tenantId, planId: paid.planId, status: "active", renewsAt, ...countReset },
        update: { planId: paid.planId, status: "active", renewsAt, ...countReset },
      });
      const tenant = await tx.tenant.update({
        where: { id: paid.tenantId },
        data: { planId: paid.planId, status: "active", deletedAt: null },
        select: { status: true, planId: true },
      });
      return { paid, sub, tenant };
    });

    await writeAudit({
      req, actor: { id: auth.id, role: auth.role, email: actorEmail }, tenantId: existing.tenantId,
      action: "admin.invoice_mark_paid", targetType: "invoice", targetId: id,
      before: { status: existing.status, paymentRef: existing.paymentRef, amount: existing.amount, planId: existing.planId },
      after: { status: "paid", paymentRef, amount: result.paid.amount, planId: existing.planId, paymentProvider: result.paid.paymentProvider, note },
    });

    return NextResponse.json({
      ok: true,
      invoice: result.paid,
      subscription: result.sub,
      message: "فاکتور پرداخت‌شده ثبت شد و پلن روی کسب‌وکار اعمال گردید.",
    });
  } catch (e) {
    return handleRouteError(e, "admin/invoices/[id] PATCH");
  }
}
