import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { parseJsonLimited } from "@/lib/http";
import { isResponse, requireTenantOwner } from "@/lib/auth";
import { clientIp, rateLimit, tooManyRequests } from "@/lib/rate-limit";
import { getPlatformSettings } from "@/lib/config";
import { OPEN_INVOICE_WINDOW_MS, TAX_RATE, computePeriod, parsePlanSnapshot, planToSnapshot } from "@/lib/plans";
import { getPrimaryCard, publicCard, uniqueInvoiceNumber, addInvoiceEvent } from "@/lib/invoices";
import { maskCardNumber } from "@/lib/payment-cards";

// POST /api/billing/checkout
// Creates (or reuses) a pending_payment invoice with an immutable plan
// snapshot. Payment is confirmed by a platform admin after receipt review.
export async function POST(req: Request) {
  try {
    const limit = await rateLimit(`checkout:${clientIp(req)}`, 10, 10 * 60_000);
    if (!limit.ok) return tooManyRequests(limit.retryAfterSec);

    const body = await parseJsonLimited<any>(req, 64 * 1024).catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "بدنه درخواست نامعتبر است" }, { status: 400 });
    }

    const auth = await requireTenantOwner(req, body.tenantId);
    if (isResponse(auth)) return auth;

    const { planId } = body;
    if (typeof planId !== "string" || !planId) {
      return NextResponse.json({ error: "planId الزامی است" }, { status: 400 });
    }

    const plan = await db.plan.findUnique({ where: { id: planId } });
    if (!plan || plan.archivedAt) return NextResponse.json({ error: "پلن یافت نشد یا بایگانی شده است" }, { status: 404 });
    if (!plan.isActive) return NextResponse.json({ error: "این پلن در حال حاضر فعال نیست" }, { status: 400 });
    if (!plan.selfServe && auth.user.role !== "super_admin") {
      return NextResponse.json({ error: "این پلن از طریق خرید آنلاین قابل انتخاب نیست. با فروش تماس بگیرید." }, { status: 403 });
    }

    const settings = await getPlatformSettings();
    const snapshot = planToSnapshot(plan, settings.currency === "rial" ? "IRR" : "IRT");
    const now = new Date();
    const { periodStart, periodEnd, months, billingCycle } = computePeriod(now, snapshot);
    const subtotal = snapshot.price;
    const tax = Math.round(subtotal * TAX_RATE);
    const amount = subtotal + tax;
    const expiresAt = new Date(now.getTime() + settings.invoiceExpiryHours * 3600_000);

    // Idempotency: collapse double-clicks/replays into the open pending invoice.
    const openInvoice = await db.invoice.findFirst({
      where: {
        tenantId: auth.tenantId,
        planId: plan.id,
        status: { in: ["pending_payment", "pending"] },
        createdAt: { gte: new Date(now.getTime() - OPEN_INVOICE_WINDOW_MS) },
      },
      orderBy: { createdAt: "desc" },
    });

    const primaryCard = await getPrimaryCard();
    let invoice = openInvoice;
    if (!invoice) {
      const invoiceNumber = await uniqueInvoiceNumber(now);
      invoice = await db.invoice.create({
        data: {
          invoiceNumber,
          tenantId: auth.tenantId,
          planId: plan.id,
          subtotal,
          tax,
          amount,
          currency: settings.currency === "rial" ? "IRR" : "IRT",
          billingCycle,
          months,
          status: "pending_payment",
          expiresAt,
          planSnapshotJson: JSON.stringify(snapshot),
          displayedCardMasked: primaryCard ? maskCardNumber(primaryCard.cardNumber) : "",
          periodStart,
          periodEnd,
        },
      });
      await addInvoiceEvent(invoice.id, "created", { actorRole: "owner", actorId: auth.user.id, message: "فاکتور ایجاد شد و در انتظار پرداخت است." });
    }

    const invSnapshot = parsePlanSnapshot(invoice.planSnapshotJson) || snapshot;
    return NextResponse.json({
      ok: true,
      status: invoice.status,
      invoiceId: invoice.id,
      invoiceNumber: invoice.invoiceNumber,
      subtotal: invoice.subtotal,
      tax: invoice.tax,
      amount: invoice.amount,
      currency: invoice.currency,
      billingCycle: invoice.billingCycle,
      months: invoice.months,
      periodStart: invoice.periodStart,
      periodEnd: invoice.periodEnd,
      expiresAt: invoice.expiresAt,
      plan: invSnapshot,
      paymentInstructions: settings.paymentInstructions,
      paymentCard: publicCard(primaryCard),
      reused: !!openInvoice,
      message: openInvoice
        ? "یک فاکتور در انتظار پرداخت برای این پلن وجود دارد."
        : "فاکتور ثبت شد. مبلغ را به کارت اعلام‌شده واریز کنید و رسید را بارگذاری نمایید.",
    });
  } catch (e: any) {
    console.error("[billing/checkout]", e?.message || e);
    return NextResponse.json({ error: "صدور فاکتور ممکن نشد" }, { status: 500 });
  }
}
