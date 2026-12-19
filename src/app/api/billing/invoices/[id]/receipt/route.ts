import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getAuthUser, unauthorized, forbidden } from "@/lib/auth";
import { getPlatformSettings } from "@/lib/config";
import { readFormLimited, HttpError, handleRouteError } from "@/lib/http";
import { clientIp, rateLimit, tooManyRequests } from "@/lib/rate-limit";
import { processReceiptImage, ReceiptError, saveReceiptImage, removeReceipt } from "@/lib/receipts";
import { addInvoiceEvent, expireInvoiceIfOverdue } from "@/lib/invoices";
import { raiseAlert } from "@/lib/alerts";

const MAX_RECEIPT_ATTEMPTS = 10;

// POST /api/billing/invoices/[id]/receipt — owner uploads a payment receipt.
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  let savedFile: string | null = null;
  try {
    const { id } = await params;
    const user = await getAuthUser(req);
    if (!user) return unauthorized();
    const inv = await db.invoice.findUnique({ where: { id } });
    if (!inv) return NextResponse.json({ error: "فاکتور یافت نشد" }, { status: 404 });
    if (user.role !== "business_owner" || user.tenantId !== inv.tenantId) {
      return forbidden("فقط صاحب کسب‌وکار می‌تواند رسید این فاکتور را بارگذاری کند");
    }
    if (user.role === "business_owner" && !user.tenantId) return forbidden();

    const rl = await rateLimit(`receipt-upload:${clientIp(req)}`, 15, 60 * 60_000);
    if (!rl.ok) return tooManyRequests(rl.retryAfterSec, "تعداد بارگذاری رسید بیش از حد مجاز است. کمی بعد دوباره تلاش کنید.");
    const userRl = await rateLimit(`receipt-upload-user:${user.id}`, 20, 60 * 60_000);
    if (!userRl.ok) return tooManyRequests(userRl.retryAfterSec, "تعداد بارگذاری رسید بیش از حد مجاز است.");

    const fresh = await expireInvoiceIfOverdue(inv);
    if (fresh.status === "expired") {
      return NextResponse.json({ error: "مهلت پرداخت این فاکتور به پایان رسیده است. لطفاً فاکتور جدید صادر کنید.", code: "INVOICE_EXPIRED" }, { status: 410 });
    }
    if (fresh.status === "paid") return NextResponse.json({ error: "این فاکتور قبلاً پرداخت‌شده است" }, { status: 409 });
    if (!["pending_payment", "pending", "rejected"].includes(fresh.status)) {
      return NextResponse.json({ error: "در وضعیت فعلی امکان بارگذاری رسید وجود ندارد" }, { status: 409 });
    }
    if (fresh.receiptAttempts >= MAX_RECEIPT_ATTEMPTS) {
      return NextResponse.json({ error: "سقف تعداد بارگذاری رسید برای این فاکتور پر شده است. با پشتیبانی تماس بگیرید.", code: "RECEIPT_ATTEMPTS_EXCEEDED" }, { status: 429 });
    }

    const settings = await getPlatformSettings();
    const maxBytes = settings.receiptMaxSizeMb * 1024 * 1024;
    const form = await readFormLimited(req, maxBytes + 256 * 1024);

    const file = form.get("receipt");
    if (!file || typeof file === "string") {
      return NextResponse.json({ error: "فایل تصویر رسید الزامی است" }, { status: 400 });
    }
    const blob = file as File;
    if (blob.size > maxBytes) {
      return NextResponse.json({ error: `حجم تصویر رسید نباید بیشتر از ${settings.receiptMaxSizeMb} مگابایت باشد`, code: "RECEIPT_TOO_LARGE" }, { status: 413 });
    }
    const buffer = Buffer.from(await blob.arrayBuffer());

    const trackingNumber = String(form.get("trackingNumber") || "").trim().slice(0, 100);
    const payerCardLast4Raw = String(form.get("payerCardLast4") || "").trim();
    const payerCardLast4 = payerCardLast4Raw.replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d))).replace(/\D/g, "");
    if (payerCardLast4 && payerCardLast4.length !== 4) {
      return NextResponse.json({ error: "۴ رقم آخر کارت پرداخت‌کننده باید دقیقاً ۴ رقم باشد" }, { status: 400 });
    }
    const paymentDateRaw = String(form.get("paymentDate") || "").trim();
    let paymentDate: Date | null = null;
    if (paymentDateRaw) {
      const d = new Date(paymentDateRaw);
      if (Number.isNaN(d.getTime()) || d.getFullYear() < 2000 || d.getTime() > Date.now() + 24 * 3600_000) {
        return NextResponse.json({ error: "تاریخ پرداخت نامعتبر است" }, { status: 400 });
      }
      paymentDate = d;
    }

    // Increment attempt counter atomically (also counts invalid attempts toward the cap).
    const attemptInc = await db.invoice.updateMany({
      where: { id, status: { in: ["pending_payment", "pending", "rejected"] }, receiptAttempts: { lt: MAX_RECEIPT_ATTEMPTS } },
      data: { receiptAttempts: { increment: 1 } },
    });
    if (attemptInc.count === 0) {
      return NextResponse.json({ error: "سقف تعداد بارگذاری رسید برای این فاکتور پر شده است.", code: "RECEIPT_ATTEMPTS_EXCEEDED" }, { status: 429 });
    }

    let processed;
    try {
      processed = await processReceiptImage(buffer, maxBytes);
    } catch (e: any) {
      if (e instanceof ReceiptError) return NextResponse.json({ error: e.message, code: e.code }, { status: e.status });
      throw e;
    }

    savedFile = await saveReceiptImage(inv.tenantId, processed.data);

    const updated = await db.invoice.updateMany({
      where: { id, status: { in: ["pending_payment", "pending", "rejected"] } },
      data: {
        status: "receipt_submitted",
        receiptFile: savedFile,
        receiptMime: processed.mime,
        receiptSha256: processed.sha256,
        receiptUploadedAt: new Date(),
        trackingNumber,
        payerCardLast4,
        paymentDate,
        rejectionReason: "",
      },
    });
    if (updated.count === 0) {
      await removeReceipt(savedFile);
      savedFile = null;
      return NextResponse.json({ error: "وضعیت فاکتور هم‌زمان تغییر کرد؛ صفحه را تازه‌سازی کنید." }, { status: 409 });
    }
    if (inv.receiptFile && inv.receiptFile !== savedFile) await removeReceipt(inv.receiptFile);

    // Duplicate receipt detection across invoices (same original image hash)
    const duplicates = await db.invoice.findMany({
      where: { receiptSha256: processed.sha256, id: { not: id }, receiptFile: { not: "" } },
      select: { id: true, invoiceNumber: true, tenantId: true, status: true },
      take: 5,
    });

    await addInvoiceEvent(id, "receipt_uploaded", {
      actorRole: "owner",
      actorId: user.id,
      message: duplicates.length ? "رسید بارگذاری شد (تصویر مشابه در فاکتور دیگری نیز ثبت شده است)." : "رسید پرداخت بارگذاری شد و در انتظار بررسی مدیر است.",
      metadata: { trackingNumber, payerCardLast4, duplicateCount: duplicates.length },
    });

    const admins = await db.user.findMany({ where: { role: "super_admin", deletedAt: null }, select: { id: true, email: true } });
    for (const a of admins) {
      await db.notification.create({
        data: {
          userId: a.id,
          type: "payment_receipt_submitted",
          title: "رسید پرداخت جدید در انتظار بررسی",
          body: `فاکتور ${inv.invoiceNumber || inv.id.slice(-8)} — مبلغ ${inv.amount.toLocaleString("fa-IR")} تومان${duplicates.length ? " (تصویر تکراری)" : ""}`,
          link: `/admin?tab=payments&invoice=${id}`,
        },
      }).catch(() => {});
    }
    await raiseAlert({
      type: "payment_receipt_submitted",
      title: duplicates.length ? "رسید پرداخت جدید (تصویر تکراری)" : "رسید پرداخت جدید",
      message: `فاکتور ${inv.invoiceNumber || inv.id.slice(-8)} با مبلغ ${inv.amount.toLocaleString("fa-IR")} تومان نیازمند بررسی است.${duplicates.length ? ` تصویر مشابه در ${duplicates.length} فاکتور دیگر استفاده شده است.` : ""}`,
      severity: duplicates.length ? "warning" : "info",
      tenantId: inv.tenantId,
    });

    return NextResponse.json({
      ok: true,
      status: "receipt_submitted",
      invoiceId: id,
      invoiceNumber: inv.invoiceNumber,
      duplicateWarning: duplicates.length > 0,
      message: duplicates.length
        ? "رسید ثبت شد؛ تصویر مشابه قبلاً برای فاکتور دیگری استفاده شده و توسط مدیر بررسی می‌شود."
        : "رسید شما ثبت شد و پس از بررسی مدیر پلتفرم، پلن فعال خواهد شد.",
    });
  } catch (e: any) {
    if (savedFile) await removeReceipt(savedFile);
    if (e instanceof ReceiptError) return NextResponse.json({ error: e.message, code: e.code }, { status: e.status });
    if (e instanceof HttpError) return NextResponse.json({ error: e.message, code: e.code }, { status: e.status });
    // Body parser errors (malformed multipart / oversized)
    if (/form|multipart|body/i.test(String(e?.message || ""))) {
      return NextResponse.json({ error: "فایل ارسالی نامعتبر یا بیش از حد مجاز است" }, { status: 400 });
    }
    return handleRouteError(e, "billing/invoices/receipt POST");
  }
}


// GET /api/billing/invoices/[id]/receipt — serve stored receipt only to the
// invoice's tenant owner or a super_admin. Files live outside public/ so URLs
// are never guessable; responses are private and nosniff.
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getAuthUser(req);
  if (!user) return unauthorized();
  const { id } = await params;
  const inv = await db.invoice.findUnique({ where: { id }, select: { id: true, tenantId: true, receiptFile: true, receiptMime: true } });
  if (!inv) return NextResponse.json({ error: "فاکتور یافت نشد" }, { status: 404 });
  if (user.role !== "super_admin" && !(user.role === "business_owner" && user.tenantId === inv.tenantId)) {
    return forbidden("دسترسی به این رسید مجاز نیست");
  }
  if (!inv.receiptFile) return NextResponse.json({ error: "رسیدی بارگذاری نشده است" }, { status: 404 });
  const { resolveReceiptPath } = await import("@/lib/receipts");
  const fs = await import("node:fs/promises");
  const full = resolveReceiptPath(inv.receiptFile);
  if (!full) return NextResponse.json({ error: "فایل رسید نامعتبر است" }, { status: 404 });
  try {
    const data = await fs.readFile(full);
    const url = new URL(req.url);
    const download = url.searchParams.get("download") === "1";
    return new Response(data, {
      status: 200,
      headers: {
        "Content-Type": inv.receiptMime && /^image\/(webp|png|jpeg)$/.test(inv.receiptMime) ? inv.receiptMime : "image/webp",
        "Content-Length": String(data.length),
        "Content-Disposition": `${download ? "attachment" : "inline"}; filename="receipt-${inv.id}.webp"`,
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, no-store, max-age=0",
        "Content-Security-Policy": "default-src 'none'; img-src 'self'; sandbox",
      },
    });
  } catch {
    return NextResponse.json({ error: "فایل رسید یافت نشد" }, { status: 404 });
  }
}
