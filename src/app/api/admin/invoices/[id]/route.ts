import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { isResponse, requireRole } from "@/lib/auth";
import { parseJsonLimited, handleRouteError } from "@/lib/http";
import { writeAudit } from "@/lib/audit";
import { parsePlanSnapshot } from "@/lib/plans";
import { addInvoiceEvent, expireInvoiceIfOverdue } from "@/lib/invoices";
import { approveInvoice } from "@/lib/billing-fulfillment";
import { notifyTenant, raiseAlert } from "@/lib/alerts";
import { sendMail } from "@/lib/mailer";
import { getPlatformSettings } from "@/lib/config";

const ACTIONS = ["mark_paid", "mark_failed", "mark_pending", "approve", "reject", "expire", "request_receipt", "add_note"];

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const auth = await requireRole(req, ["super_admin"]);
    if (isResponse(auth)) return auth;
    const { id } = await params;
    const raw = await db.invoice.findUnique({
      where: { id },
      include: {
        tenant: { select: { id: true, name: true, slug: true, accentColor: true, status: true, planId: true, subscription: { include: { plan: true } } } },
        plan: true,
        events: { orderBy: { createdAt: "asc" }, take: 200 },
      },
    });
    if (!raw) return NextResponse.json({ error: "فاکتور یافت نشد" }, { status: 404 });
    const invoice = await expireInvoiceIfOverdue(raw);
    const audit = await db.auditLog.findMany({
      where: { targetId: id, targetType: "invoice" },
      orderBy: { createdAt: "desc" },
      take: 50,
    });
    const duplicates = invoice.receiptSha256
      ? await db.invoice.findMany({
          where: { receiptSha256: invoice.receiptSha256, id: { not: id }, receiptFile: { not: "" } },
          select: { id: true, invoiceNumber: true, status: true, createdAt: true, tenant: { select: { id: true, name: true, slug: true } } },
          take: 10,
        })
      : [];
    const snapshot = parsePlanSnapshot(invoice.planSnapshotJson);
    return NextResponse.json({
      invoice: {
        ...invoice,
        planSnapshot: snapshot,
        receiptUrl: invoice.receiptFile ? `/api/billing/invoices/${invoice.id}/receipt` : "",
        hasReceipt: !!invoice.receiptFile,
      },
      snapshot,
      audit,
      events: invoice.events,
      duplicates,
    });
  } catch (e) {
    return handleRouteError(e, "admin/invoices/[id] GET");
  }
}

async function notifyOwner(tenantId: string, type: string, title: string, body: string) {
  await notifyTenant(tenantId, type, title, body, "/?view=dashboard").catch(() => {});
  try {
    const owner = await db.user.findFirst({ where: { tenantId, role: "business_owner", deletedAt: null }, select: { email: true } });
    if (owner?.email) await sendMail(owner.email, title, `${body}\n\nبرای مشاهده جزئیات وارد پنل کسب‌وکار خود شوید.`);
  } catch {}
}

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const auth = await requireRole(req, ["super_admin"]);
    if (isResponse(auth)) return auth;
    const { id } = await params;
    const body = await parseJsonLimited<any>(req, 32 * 1024);
    const action = body?.action;
    if (typeof action !== "string" || !ACTIONS.includes(action)) {
      return NextResponse.json({ error: "action نامعتبر است" }, { status: 400 });
    }
    const existing = await db.invoice.findUnique({ where: { id } });
    if (!existing) return NextResponse.json({ error: "فاکتور یافت نشد" }, { status: 404 });
    const paymentRef = typeof body.paymentRef === "string" ? body.paymentRef.trim().slice(0, 200) : existing.paymentRef;
    const note = typeof body.note === "string" ? body.note.trim().slice(0, 1000) : existing.note;
    const actorEmail = String((auth as any).email || "");

    if (action === "approve" || action === "mark_paid") {
      if (existing.status === "paid") {
        return NextResponse.json({ ok: true, idempotent: true, invoice: existing, message: "این فاکتور قبلاً پرداخت‌شده ثبت شده است و پلن تکراری فعال نشد." });
      }
      const res = await approveInvoice(id, { id: auth.id, email: actorEmail }, { paymentRef, note });
      if ("error" in res) return NextResponse.json({ error: "فاکتور یافت نشد" }, { status: 404 });
      if (res.result.idempotent) {
        return NextResponse.json({ ok: true, idempotent: true, invoice: res.invoice, message: "این فاکتور هم‌زمان پرداخت‌شده ثبت شده بود؛ عملیات تکراری اعمال نشد." });
      }
      const actionName = action === "mark_paid" ? "admin.invoice_mark_paid" : "admin.invoice_approved";
      await addInvoiceEvent(id, "approved", {
        actorRole: "admin", actorId: auth.id,
        message: res.result.scheduledDowngrade ? "پرداخت تأیید شد؛ تغییر پلن در زمان تمدید اعمال می‌شود." : "پرداخت تأیید شد و پلن فعال گردید.",
        metadata: { paymentRef, note, scheduledDowngrade: !!res.result.scheduledDowngrade },
      });
      await writeAudit({
        req, actor: { id: auth.id, role: auth.role, email: actorEmail }, tenantId: existing.tenantId,
        action: actionName, targetType: "invoice", targetId: id,
        before: { status: existing.status, paymentRef: existing.paymentRef, amount: existing.amount, planId: existing.planId },
        after: { status: "paid", paymentRef, amount: res.invoice.amount, planId: existing.planId, paymentProvider: res.invoice.paymentProvider, note, scheduledDowngrade: !!res.result.scheduledDowngrade },
      });
      const msg = res.result.scheduledDowngrade
        ? "پرداخت تأیید شد. پلن جدید (تنزل) در زمان تمدید فعلی اعمال می‌شود."
        : "فاکتور پرداخت‌شده ثبت شد و پلن روی کسب‌وکار اعمال گردید.";
      const settings = await getPlatformSettings().catch(() => null);
      await notifyOwner(existing.tenantId, "invoice_approved", `فاکتور ${existing.invoiceNumber || id.slice(-8)} تأیید شد`, msg);
      if (settings) { /* no-op: keept for future template customisation */ }
      return NextResponse.json({ ok: true, invoice: res.invoice, subscription: res.result.subscription, scheduledDowngrade: !!res.result.scheduledDowngrade, message: msg });
    }

    if (action === "reject") {
      const reason = typeof body.reason === "string" ? body.reason.trim().slice(0, 800) : "";
      if (reason.length < 2) return NextResponse.json({ error: "برای رد رسید، دلیل (حداقل ۲ کاراکتر) الزامی است" }, { status: 400 });
      if (existing.status === "paid") return NextResponse.json({ error: "فاکتور پرداخت‌شده قابل رد کردن نیست" }, { status: 409 });
      const updated = await db.invoice.update({
        where: { id },
        data: { status: "rejected", rejectionReason: reason, reviewedBy: auth.id, reviewedAt: new Date(), confirmedBy: auth.id, confirmedAt: new Date(), ...(typeof body.note === "string" ? { note } : {}) },
      });
      await addInvoiceEvent(id, "rejected", { actorRole: "admin", actorId: auth.id, message: reason });
      await writeAudit({
        req, actor: { id: auth.id, role: auth.role, email: actorEmail }, tenantId: existing.tenantId,
        action: "admin.invoice_rejected", targetType: "invoice", targetId: id,
        before: { status: existing.status }, after: { status: "rejected", reason },
      });
      await notifyOwner(existing.tenantId, "invoice_rejected", `رسید فاکتور ${existing.invoiceNumber || id.slice(-8)} رد شد`, `دلیل: ${reason}\nمی‌توانید رسید صحیح را دوباره بارگذاری کنید.`);
      return NextResponse.json({ ok: true, invoice: updated, message: "رسید رد شد و دلیل برای کسب‌وکار ارسال گردید." });
    }

    if (action === "expire") {
      if (existing.status === "paid") return NextResponse.json({ error: "فاکتور پرداخت‌شده قابل انقضا نیست" }, { status: 409 });
      const updated = await db.invoice.update({ where: { id }, data: { status: "expired", reviewedBy: auth.id, reviewedAt: new Date(), ...(typeof body.note === "string" ? { note } : {}) } });
      await addInvoiceEvent(id, "expired", { actorRole: "admin", actorId: auth.id, message: note || "فاکتور توسط مدیر منقضی شد." });
      await writeAudit({ req, actor: { id: auth.id, role: auth.role, email: actorEmail }, tenantId: existing.tenantId, action: "admin.invoice_expired", targetType: "invoice", targetId: id, before: { status: existing.status }, after: { status: "expired" } });
      return NextResponse.json({ ok: true, invoice: updated, message: "فاکتور منقضی شد." });
    }

    if (action === "request_receipt") {
      if (existing.status === "paid") return NextResponse.json({ error: "فاکتور پرداخت‌شده نیاز به رسید جدید ندارد" }, { status: 409 });
      const settings = await getPlatformSettings();
      const expiresAt = existing.expiresAt && existing.expiresAt.getTime() > Date.now() ? existing.expiresAt : new Date(Date.now() + settings.invoiceExpiryHours * 3600_000);
      const updated = await db.invoice.update({
        where: { id },
        data: { status: "pending_payment", rejectionReason: "", reviewedBy: auth.id, reviewedAt: new Date(), expiresAt, ...(typeof body.note === "string" ? { note } : {}) },
      });
      const message = typeof body.message === "string" && body.message.trim() ? body.message.trim().slice(0, 500) : "لطفاً تصویر رسید جدید بارگذاری کنید.";
      await addInvoiceEvent(id, "receipt_requested", { actorRole: "admin", actorId: auth.id, message });
      await writeAudit({ req, actor: { id: auth.id, role: auth.role, email: actorEmail }, tenantId: existing.tenantId, action: "admin.invoice_receipt_requested", targetType: "invoice", targetId: id, before: { status: existing.status }, after: { status: "pending_payment", message } });
      await notifyOwner(existing.tenantId, "invoice_receipt_requested", `درخواست رسید جدید برای فاکتور ${existing.invoiceNumber || id.slice(-8)}`, message);
      return NextResponse.json({ ok: true, invoice: updated, message: "درخواست بارگذاری رسید جدید ارسال شد." });
    }

    if (action === "add_note") {
      if (typeof body.note !== "string") return NextResponse.json({ error: "متن یادداشت الزامی است" }, { status: 400 });
      const updated = await db.invoice.update({ where: { id }, data: { note } });
      await addInvoiceEvent(id, "note", { actorRole: "admin", actorId: auth.id, message: note });
      await writeAudit({ req, actor: { id: auth.id, role: auth.role, email: actorEmail }, tenantId: existing.tenantId, action: "admin.invoice_note_added", targetType: "invoice", targetId: id, before: { note: existing.note }, after: { note } });
      return NextResponse.json({ ok: true, invoice: updated });
    }

    // Legacy mark_failed / mark_pending
    const status = action === "mark_failed" ? "failed" : "pending";
    const invoice = await db.invoice.update({
      where: { id },
      data: {
        status,
        paymentRef: typeof body.paymentRef === "string" ? paymentRef : existing.paymentRef,
        note: typeof body.note === "string" ? note : existing.note,
        confirmedBy: auth.id,
        confirmedAt: new Date(),
        reviewedBy: auth.id,
        reviewedAt: new Date(),
      },
    });
    await addInvoiceEvent(id, action === "mark_failed" ? "rejected" : "note", { actorRole: "admin", actorId: auth.id, message: note || (action === "mark_failed" ? "پرداخت ناموفق ثبت شد." : "فاکتور به حالت در انتظار بازگردانده شد.") });
    await writeAudit({
      req, actor: { id: auth.id, role: auth.role, email: actorEmail }, tenantId: existing.tenantId,
      action: `admin.invoice_${action}`, targetType: "invoice", targetId: id,
      before: { status: existing.status, paymentRef: existing.paymentRef, note: existing.note },
      after: { status: invoice.status, paymentRef: invoice.paymentRef, note: invoice.note },
    });
    return NextResponse.json({ ok: true, invoice });
  } catch (e) {
    await raiseAlert({ type: "admin_invoice_action_failed", title: "خطا در عملیات فاکتور", message: String((e as any)?.message || e).slice(0, 500), severity: "warning" }).catch(() => {});
    return handleRouteError(e, "admin/invoices/[id] PATCH");
  }
}
