import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { parseJsonLimited } from "@/lib/http";
import { isResponse, requireTenantOwner } from "@/lib/auth";
import { clientIp, rateLimit, tooManyRequests } from "@/lib/rate-limit";
import { createOrReuseCheckoutInvoice } from "@/lib/checkout";
import { publicCard } from "@/lib/invoices";
import { isPlatformTenantId } from "@/lib/platform-tenant";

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

    if (await isPlatformTenantId(auth.tenantId)) {
      return NextResponse.json({ error: "پلتفرم باتلر به‌صورت داخلی و نامحدود است و نیازی به خرید پلن ندارد." }, { status: 400 });
    }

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

    const { invoice, snapshot, reused, settings, primaryCard } = await createOrReuseCheckoutInvoice({
      tenantId: auth.tenantId,
      plan,
      actor: { role: "owner", id: auth.user.id },
    });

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
      plan: snapshot,
      paymentInstructions: settings.paymentInstructions,
      paymentCard: publicCard(primaryCard),
      reused,
      message: reused
        ? "یک فاکتور در انتظار پرداخت برای این پلن وجود دارد."
        : "فاکتور ثبت شد. مبلغ را به کارت اعلام‌شده واریز کنید و رسید را بارگذاری نمایید.",
    });
  } catch (e: any) {
    console.error("[billing/checkout]", e?.message || e);
    return NextResponse.json({ error: "صدور فاکتور ممکن نشد" }, { status: 500 });
  }
}
