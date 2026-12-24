"use client";
import * as React from "react";
import Link from "next/link";
import { api, csrfHeader } from "@/lib/api-client";
import { formatCurrencyAmount, formatPlanLimit, invoiceTaxPercent } from "@/lib/plans";
import { formatCardNumberFa, formatIbanFa } from "@/lib/payment-cards";
import { formatDate, toFa, toEn } from "@/lib/format";
import { BotlerLogo } from "@/components/brand/botler-logo";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Copy, Check, CreditCard, Upload, Image as ImageIcon, X, Loader2, Clock, CheckCircle2, XCircle,
  Printer, ArrowRight, ShieldCheck, AlertTriangle, RefreshCw, Landmark, FileText, History, Camera,
} from "lucide-react";
import { toast } from "sonner";

interface InvoiceDetail {
  invoice: any;
  planSnapshot: any;
  plan: any;
  tenant: any;
  events: any[];
  paymentInstructions: string;
  paymentCard: { id: string; cardNumber: string; holderName: string; bankName: string; iban: string; note: string } | null;
  settings: { currency: string; receiptMaxSizeMb: number; invoiceExpiryHours: number; taxRate?: number };
}

const STATUS_LABELS: Record<string, { label: string; color: string }> = {
  pending_payment: { label: "در انتظار پرداخت", color: "bg-amber-500/15 text-amber-800 border-amber-500/30" },
  pending: { label: "در انتظار پرداخت", color: "bg-amber-500/15 text-amber-800 border-amber-500/30" },
  receipt_submitted: { label: "در انتظار بررسی مدیر", color: "bg-sky-500/15 text-sky-800 border-sky-500/30" },
  paid: { label: "پرداخت‌شده و فعال", color: "bg-emerald-500/15 text-emerald-800 border-emerald-500/30" },
  rejected: { label: "رسید رد شد", color: "bg-rose-500/15 text-rose-800 border-rose-500/30" },
  expired: { label: "منقضی شده", color: "bg-zinc-500/15 text-zinc-600 border-zinc-500/30" },
  failed: { label: "ناموفق", color: "bg-rose-500/15 text-rose-800 border-rose-500/30" },
};

function CopyButton({ text, label = "کپی" }: { text: string; label?: string }) {
  const [copied, setCopied] = React.useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement("textarea");
      ta.value = text; document.body.appendChild(ta); ta.select();
      try { document.execCommand("copy"); } catch {}
      document.body.removeChild(ta);
    }
    setCopied(true);
    toast.success("کپی شد.");
    setTimeout(() => setCopied(false), 1800);
  };
  return (
    <Button type="button" size="sm" variant="outline" onClick={copy} className="gap-1.5 shrink-0 h-10 px-3" aria-label={label}>
      {copied ? <Check className="size-3.5 text-emerald-700" /> : <Copy className="size-3.5" />}
      {copied ? "کپی شد" : label}
    </Button>
  );
}

function Countdown({ expiresAt }: { expiresAt: string | null }) {
  const [now, setNow] = React.useState(() => Date.now());
  React.useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  if (!expiresAt) return null;
  const diff = Math.max(0, new Date(expiresAt).getTime() - now);
  const h = Math.floor(diff / 3600000);
  const m = Math.floor((diff % 3600000) / 60000);
  const s = Math.floor((diff % 60000) / 1000);
  const fa = (n: number) => toFa(String(n).padStart(2, "0"));
  return (
    <div className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-mono ${diff === 0 ? "border-rose-500/30 text-rose-800 bg-rose-500/10" : "border-amber-500/30 text-amber-800 bg-amber-500/10"}`} aria-live="polite">
      <Clock className="size-3.5" />
      {diff === 0 ? "مهلت پرداخت به پایان رسیده" : <>مهلت پرداخت: <span dir="ltr">{fa(h)}:{fa(m)}:{fa(s)}</span></>}
    </div>
  );
}

export function CheckoutView({ invoiceId }: { invoiceId: string }) {
  const [detail, setDetail] = React.useState<InvoiceDetail | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [history, setHistory] = React.useState<any[]>([]);
  const [file, setFile] = React.useState<File | null>(null);
  const [preview, setPreview] = React.useState<string | null>(null);
  const [dragOver, setDragOver] = React.useState(false);
  const [trackingNumber, setTrackingNumber] = React.useState("");
  const [payerCardLast4, setPayerCardLast4] = React.useState("");
  const [paymentDate, setPaymentDate] = React.useState("");
  const [submitting, setSubmitting] = React.useState(false);
  const [uploadError, setUploadError] = React.useState<string | null>(null);
  const inputRef = React.useRef<HTMLInputElement>(null);

  const load = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const d = await api<InvoiceDetail>(`/api/billing/invoices/${invoiceId}`, { skipAuthEvent: true });
      setDetail(d);
      setTrackingNumber(d.invoice.trackingNumber || "");
      setPayerCardLast4(d.invoice.payerCardLast4 || "");
      setPaymentDate(d.invoice.paymentDate ? new Date(d.invoice.paymentDate).toISOString().slice(0, 16) : "");
      api<any[]>(`/api/billing/invoices?tenantId=${d.invoice.tenantId}`, { skipAuthEvent: true }).then(setHistory).catch(() => {});
    } catch (e: any) {
      setError(e.message || "دریافت اطلاعات فاکتور ممکن نشد");
    } finally { setLoading(false); }
  }, [invoiceId]);

  React.useEffect(() => { load(); }, [load]);

  // Revoke preview object URL
  React.useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  const pickFile = (f: File | null | undefined) => {
    setUploadError(null);
    if (!f) return;
    const allowed = ["image/jpeg", "image/png", "image/webp"];
    if (!allowed.includes(f.type)) {
      setUploadError("فقط تصویر JPEG، PNG یا WebP مجاز است (SVG/HTML/PDF/فایل اجرایی پذیرفته نمی‌شود).");
      return;
    }
    if (detail && f.size > detail.settings.receiptMaxSizeMb * 1024 * 1024) {
      setUploadError(`حجم تصویر رسید نباید بیشتر از ${detail.settings.receiptMaxSizeMb} مگابایت باشد.`);
      return;
    }
    if (preview) URL.revokeObjectURL(preview);
    setFile(f);
    setPreview(URL.createObjectURL(f));
  };

  const clearFile = () => {
    if (preview) URL.revokeObjectURL(preview);
    setFile(null);
    setPreview(null);
    setUploadError(null);
  };

  const submitReceipt = async () => {
    if (!file) { setUploadError("ابتدا تصویر رسید پرداخت را انتخاب یا رها کنید."); return; }
    if (payerCardLast4 && !/^\d{4}$/.test(toEn(payerCardLast4))) { setUploadError("۴ رقم آخر کارت پرداخت‌کننده باید دقیقاً ۴ رقم باشد."); return; }
    setSubmitting(true);
    setUploadError(null);
    try {
      const form = new FormData();
      form.append("receipt", file);
      form.append("trackingNumber", trackingNumber.trim());
      form.append("payerCardLast4", toEn(payerCardLast4).trim());
      if (paymentDate) form.append("paymentDate", new Date(paymentDate).toISOString());
      const res = await fetch(`/api/billing/invoices/${invoiceId}/receipt`, {
        method: "POST",
        credentials: "include",
        headers: { ...csrfHeader() },
        body: form,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setUploadError(data.error || "بارگذاری رسید ناموفق بود.");
        return;
      }
      toast.success(data.message || "رسید شما ثبت شد.");
      clearFile();
      await load();
    } catch {
      setUploadError("ارتباط با سرور برقرار نشد. لطفاً دوباره تلاش کنید.");
    } finally { setSubmitting(false); }
  };

  if (loading && !detail) {
    return (
      <div className="min-h-screen bg-muted/30" dir="rtl">
        <div className="container mx-auto max-w-5xl px-4 py-8 space-y-4">
          <Skeleton className="h-8 w-52" />
          <div className="grid lg:grid-cols-2 gap-4"><Skeleton className="h-64 w-full" /><Skeleton className="h-64 w-full" /></div>
        </div>
      </div>
    );
  }

  if (error || !detail) {
    const unauthorized = /ورود|احراز|توکن|401/.test(error || "");
    return (
      <div className="min-h-screen grid place-items-center bg-muted/30 p-4" dir="rtl">
        <Card className="max-w-md w-full text-center">
          <CardContent className="pt-6 space-y-3">
            <div className="mx-auto size-14 rounded-2xl bg-destructive/10 text-destructive grid place-items-center"><AlertTriangle className="size-7" /></div>
            <h1 className="text-lg font-bold">{unauthorized ? "برای مشاهده این فاکتور وارد شوید" : "فاکتور یافت نشد"}</h1>
            <p className="text-sm text-muted-foreground">{unauthorized ? "این صفحه مخصوص صاحب کسب‌وکار است. پس از ورود به همان حسابی که فاکتور را ساخته، دوباره تلاش کنید." : (error || "این فاکتور وجود ندارد یا به حساب شما تعلق ندارد.")}</p>
            <div className="flex gap-2 justify-center pt-2">
              <Button asChild><Link href={`/?view=login`}>ورود به حساب</Link></Button>
              <Button variant="outline" asChild><Link href="/">بازگشت به سایت</Link></Button>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  const inv = detail.invoice;
  const snap = detail.planSnapshot;
  const currency = detail.settings.currency;
  const taxPercent = invoiceTaxPercent(inv.subtotal || 0, inv.tax || 0);
  const st = STATUS_LABELS[inv.status] || { label: inv.status, color: "" };
  const canUpload = ["pending_payment", "pending", "rejected"].includes(inv.status);
  const expired = inv.expiresAt && new Date(inv.expiresAt).getTime() <= Date.now() && canUpload;
  const card = detail.paymentCard;

  return (
    <div className="min-h-screen bg-muted/30 text-foreground" dir="rtl">
      <header className="sticky top-0 z-30 border-b bg-background/90 backdrop-blur print:hidden">
        <div className="container mx-auto max-w-5xl px-4 h-14 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 font-bold"><BotlerLogo /></div>
          <Button variant="ghost" size="sm" asChild className="gap-1.5"><Link href="/?view=dashboard"><ArrowRight className="size-4" /> پنل کسب‌وکار</Link></Button>
        </div>
      </header>

      <main id="main-content" className="container mx-auto max-w-5xl px-4 py-6 md:py-8 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3 print:hidden">
          <div>
            <h1 className="text-xl md:text-2xl font-black">فاکتور {inv.invoiceNumber || `INV-${inv.id.slice(-8).toUpperCase()}`}</h1>
            <p className="text-xs text-muted-foreground mt-1">برای {detail.tenant?.name} · صادرشده در {formatDate(inv.createdAt)}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="outline" className={`text-xs ${st.color}`}>{st.label}</Badge>
            {canUpload && <Countdown expiresAt={inv.expiresAt} />}
          </div>
        </div>

        {inv.status === "paid" && (
          <Card className="border-emerald-500/30 bg-emerald-500/5">
            <CardContent className="p-4 flex flex-col sm:flex-row sm:items-center gap-3 justify-between">
              <div className="flex items-start gap-3">
                <div className="size-10 rounded-xl bg-emerald-500/15 text-emerald-800 grid place-items-center shrink-0"><CheckCircle2 className="size-5" /></div>
                <div>
                  <div className="font-bold text-sm">پرداخت تأیید شد و پلن «{snap?.name || detail.plan?.name}» فعال است</div>
                  <div className="text-xs text-muted-foreground mt-1">دوره فعال: {formatDate(inv.periodStart)} تا {formatDate(inv.periodEnd)} · تأییدشده در {formatDate(inv.paidAt)}</div>
                </div>
              </div>
              <Button variant="outline" size="sm" className="gap-1.5 print:hidden" onClick={() => window.print()}><Printer className="size-4" /> چاپ / دانلود رسید</Button>
            </CardContent>
          </Card>
        )}
        {inv.status === "rejected" && (
          <Card className="border-rose-500/30 bg-rose-500/5">
            <CardContent className="p-4 flex items-start gap-3">
              <div className="size-10 rounded-xl bg-rose-500/15 text-rose-800 grid place-items-center shrink-0"><XCircle className="size-5" /></div>
              <div>
                <div className="font-bold text-sm">رسید شما رد شد</div>
                <p className="text-xs text-muted-foreground mt-1 leading-6">دلیل: {inv.rejectionReason || "اطلاعات رسید معتبر نیست."}</p>
                <p className="text-xs text-muted-foreground mt-1">می‌توانید تصویر رسید صحیح را در همین صفحه دوباره بارگذاری کنید.</p>
              </div>
            </CardContent>
          </Card>
        )}
        {inv.status === "expired" && (
          <Card className="border-zinc-500/40">
            <CardContent className="p-4 flex items-start gap-3">
              <div className="size-10 rounded-xl bg-muted text-muted-foreground grid place-items-center shrink-0"><Clock className="size-5" /></div>
              <div>
                <div className="font-bold text-sm">مهلت پرداخت این فاکتور به پایان رسیده است</div>
                <p className="text-xs text-muted-foreground mt-1 leading-6">برای ادامه، از پنل کسب‌وکار یک فاکتور جدید برای پلن موردنظر صادر کنید.</p>
                <Button size="sm" variant="outline" className="mt-2 gap-1.5" asChild><Link href="/?view=dashboard">بازگشت به پنل و صدور فاکتور جدید</Link></Button>
              </div>
            </CardContent>
          </Card>
        )}
        {inv.status === "receipt_submitted" && (
          <Card className="border-sky-500/30 bg-sky-500/5">
            <CardContent className="p-4 flex items-start gap-3">
              <div className="size-10 rounded-xl bg-sky-500/15 text-sky-800 grid place-items-center shrink-0"><Clock className="size-5" /></div>
              <div>
                <div className="font-bold text-sm">رسید شما ثبت شد و در انتظار بررسی مدیر پلتفرم است</div>
                <p className="text-xs text-muted-foreground mt-1 leading-6">معمولاً بررسی کمتر از چند ساعت کاری زمان می‌برد. نتیجه از طریق اعلان‌های پنل و ایمیل به شما اطلاع داده می‌شود. وضعیت این صفحه را می‌توانید تازه‌سازی کنید.</p>
                <Button size="sm" variant="outline" className="mt-2 gap-1.5" onClick={load}><RefreshCw className="size-3.5" /> تازه‌سازی وضعیت</Button>
              </div>
            </CardContent>
          </Card>
        )}

        <div className="grid lg:grid-cols-5 gap-4 items-start">
          {/* Left: summary + card (3/5) */}
          <div className="lg:col-span-3 space-y-4">
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-base flex items-center gap-2"><FileText className="size-4 text-primary" /> خلاصه پلن و مبلغ قابل پرداخت</CardTitle>
                <CardDescription>{snap?.description || detail.plan?.description || ""}</CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="flex items-center justify-between gap-2 text-sm">
                  <span className="text-muted-foreground">پلن</span>
                  <span className="font-bold">{snap?.name || detail.plan?.name}</span>
                </div>
                <div className="flex items-center justify-between gap-2 text-sm">
                  <span className="text-muted-foreground">دوره صورتحساب</span>
                  <span>{snap?.billingPeriod === "custom" ? `هر ${toFa(snap.customPeriodDays || 30)} روز` : snap?.billingPeriod === "yearly" ? "سالانه" : snap?.billingPeriod === "quarterly" ? "سه‌ماهه" : "ماهانه"} ({toFa(inv.months || 1)} ماه)</span>
                </div>
                <div className="rounded-xl border bg-muted/30 p-4 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="text-[11px] text-muted-foreground">{taxPercent > 0 ? `مبلغ دقیق قابل پرداخت (با ${toFa(taxPercent)}٪ مالیات)` : "مبلغ دقیق قابل پرداخت"}</div>
                    <div className="text-2xl md:text-3xl font-black tracking-tight mt-1">{formatCurrencyAmount(inv.amount, currency)}</div>
                    <div className="text-[11px] text-muted-foreground mt-1">جمع جزء {formatCurrencyAmount(inv.subtotal, currency)} + مالیات {formatCurrencyAmount(inv.tax, currency)}</div>
                  </div>
                  <CopyButton text={String(inv.amount)} label="کپی مبلغ" />
                </div>
                {snap && (
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-[11px]">
                    <div className="rounded-lg bg-muted/50 p-2 text-center"><div className="font-semibold">{formatPlanLimit(snap.messageLimit)}</div><div className="text-muted-foreground">پیام / ماه</div></div>
                    <div className="rounded-lg bg-muted/50 p-2 text-center"><div className="font-semibold">{formatPlanLimit(snap.conversationLimit)}</div><div className="text-muted-foreground">گفتگو / ماه</div></div>
                    <div className="rounded-lg bg-muted/50 p-2 text-center"><div className="font-semibold">{formatPlanLimit(snap.knowledgeItemsLimit)}</div><div className="text-muted-foreground">منبع دانش</div></div>
                  </div>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-base flex items-center gap-2"><Landmark className="size-4 text-primary" /> کارت مقصد برای واریز کارت‌به‌کارت</CardTitle>
                <CardDescription>مبلغ فاکتور را دقیقاً به کارت زیر واریز کنید و سپس رسید را بارگذاری نمایید.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                {card ? (
                  <>
                    <div className="rounded-xl border-2 border-primary/30 bg-primary/5 p-4 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <div className="text-[11px] text-muted-foreground">شماره کارت</div>
                          <div className="text-xl md:text-2xl font-black font-mono tracking-wider mt-1" dir="ltr">{formatCardNumberFa(card.cardNumber)}</div>
                        </div>
                        <CopyButton text={card.cardNumber} label="کپی شماره کارت" />
                      </div>
                      <div className="grid sm:grid-cols-2 gap-2 text-xs pt-1">
                        <div className="flex justify-between gap-2 rounded-lg bg-background/70 px-2.5 py-1.5"><span className="text-muted-foreground">به نام</span><span className="font-semibold">{card.holderName}</span></div>
                        {card.bankName && <div className="flex justify-between gap-2 rounded-lg bg-background/70 px-2.5 py-1.5"><span className="text-muted-foreground">بانک</span><span className="font-semibold">{card.bankName}</span></div>}
                      </div>
                      {card.iban && (
                        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-background/70 px-2.5 py-1.5 text-xs">
                          <span className="text-muted-foreground">شبا (اختیاری)</span>
                          <span className="font-mono" dir="ltr">{formatIbanFa(card.iban)}</span>
                          <CopyButton text={card.iban} label="کپی شبا" />
                        </div>
                      )}
                      {card.note && <div className="text-[11px] text-muted-foreground">یادداشت: {card.note}</div>}
                    </div>
                    <div className="rounded-lg border bg-muted/30 p-3 text-xs leading-6">
                      <div className="font-semibold mb-1 flex items-center gap-1.5"><ShieldCheck className="size-3.5 text-primary" /> راهنمای پرداخت</div>
                      <p className="whitespace-pre-wrap text-muted-foreground">{detail.paymentInstructions}</p>
                    </div>
                  </>
                ) : (
                  <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-800">مدیر پلتفرم هنوز کارت بانکی مقصد را ثبت نکرده است. لطفاً با پشتیبانی تماس بگیرید یا کمی بعد دوباره تلاش کنید.</div>
                )}
              </CardContent>
            </Card>
          </div>

          {/* Right: guidance + upload (2/5) */}
          <div className="lg:col-span-2 space-y-4">
            <Card className="print:hidden">
              <CardHeader className="pb-2"><CardTitle className="text-sm">مراحل پرداخت</CardTitle></CardHeader>
              <CardContent className="space-y-2 text-xs text-muted-foreground">
                {[
                  "مبلغ دقیق فاکتور را به شماره کارت بالا واریز کنید.",
                  "شماره پیگیری، ۴ رقم آخر کارت خود و زمان پرداخت را (اختیاری) وارد کنید.",
                  "تصویر واضح رسید را بارگذاری و پیش‌نمایش را بررسی کنید.",
                  "پس از ثبت، منتظر تأیید مدیر بمانید؛ نتیجه اعلام می‌شود.",
                ].map((step, i) => (
                  <div key={i} className="flex items-start gap-2">
                    <span className="size-5 rounded-full bg-primary/10 text-primary text-[10px] font-bold grid place-items-center shrink-0">{toFa(i + 1)}</span>
                    <span className="leading-5">{step}</span>
                  </div>
                ))}
              </CardContent>
            </Card>

            {canUpload && !expired && (
              <Card className="print:hidden">
                <CardHeader className="pb-3">
                  <CardTitle className="text-base flex items-center gap-2"><Upload className="size-4 text-primary" /> بارگذاری تصویر رسید</CardTitle>
                  <CardDescription>فرمت‌های مجاز: JPEG، PNG، WebP — حداکثر {toFa(detail.settings.receiptMaxSizeMb)} مگابایت. تصویر پس از بارگذاری پاک‌سازی (حذف EXIF) و به WebP تبدیل می‌شود.</CardDescription>
                </CardHeader>
                <CardContent className="space-y-3">
                  {uploadError && <div role="alert" className="rounded-lg border border-destructive/40 bg-destructive/10 p-2.5 text-xs text-destructive">{uploadError}</div>}
                  {!file ? (
                    <div
                      onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
                      onDragLeave={() => setDragOver(false)}
                      onDrop={(e) => { e.preventDefault(); setDragOver(false); pickFile(e.dataTransfer.files?.[0]); }}
                      className={`rounded-xl border-2 border-dashed p-6 text-center transition-colors ${dragOver ? "border-primary bg-primary/5" : "border-border hover:border-primary/50 hover:bg-muted/40"}`}
                    >
                      <div className="mx-auto size-11 rounded-xl bg-primary/10 text-primary grid place-items-center mb-2"><Camera className="size-5" /></div>
                      <div className="text-sm font-medium">تصویر رسید را اینجا رها کنید یا فایل انتخاب کنید</div>
                      <p className="text-[11px] text-muted-foreground mt-1 mb-3">در موبایل می‌توانید از گالری یا دوربین عکس بگیرید.</p>
                      <Button type="button" variant="outline" size="sm" onClick={() => inputRef.current?.click()} className="gap-1.5 h-11">
                        <ImageIcon className="size-3.5" /> انتخاب تصویر رسید
                      </Button>
                      <input
                        ref={inputRef}
                        id="receipt-file-input"
                        type="file"
                        aria-label="انتخاب تصویر رسید"
                        accept="image/jpeg,image/png,image/webp"
                        className="sr-only"
                        onChange={(e) => { pickFile(e.target.files?.[0]); e.target.value = ""; }}
                      />
                    </div>
                  ) : (
                    <div className="space-y-2">
                      <div className="relative rounded-xl border overflow-hidden bg-muted/30">
                        {preview && <img src={preview} alt="پیش‌نمایش رسید پرداخت" className="w-full max-h-64 object-contain" />}
                        <button type="button" onClick={clearFile} className="absolute top-2 left-2 size-8 rounded-full bg-background/90 border grid place-items-center hover:bg-background" aria-label="حذف تصویر انتخاب‌شده"><X className="size-4" /></button>
                      </div>
                      <div className="flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
                        <span className="truncate max-w-[200px]" dir="ltr">{file.name}</span>
                        <Button type="button" size="sm" variant="outline" className="gap-1.5 h-7" onClick={() => inputRef.current?.click()}><ImageIcon className="size-3.5" /> تعویض تصویر</Button>
                        <input ref={inputRef} type="file" aria-label="تعویض تصویر رسید" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={(e) => { pickFile(e.target.files?.[0]); e.target.value = ""; }} />
                      </div>
                    </div>
                  )}

                  <div className="grid sm:grid-cols-2 gap-3">
                    <div className="space-y-1.5 sm:col-span-2">
                      <Label htmlFor="trackingNumber">شماره پیگیری / مرجع (اختیاری)</Label>
                      <Input id="trackingNumber" dir="ltr" value={trackingNumber} onChange={(e) => setTrackingNumber(e.target.value)} placeholder="مثلاً 012345678901" maxLength={100} className="text-left" />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="payerCardLast4">۴ رقم آخر کارت پرداخت‌کننده (اختیاری)</Label>
                      <Input id="payerCardLast4" dir="ltr" inputMode="numeric" maxLength={4} value={payerCardLast4} onChange={(e) => setPayerCardLast4(toEn(e.target.value).replace(/\D/g, "").slice(0, 4))} placeholder="1234" className="text-left font-mono tracking-widest" />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="paymentDate">تاریخ و ساعت پرداخت (اختیاری)</Label>
                      <Input id="paymentDate" dir="ltr" type="datetime-local" value={paymentDate} onChange={(e) => setPaymentDate(e.target.value)} className="text-left" />
                    </div>
                  </div>

                  <Button type="button" onClick={submitReceipt} disabled={submitting || !file || !card} className="w-full gap-2 h-11">
                    {submitting ? <Loader2 className="size-4 animate-spin" /> : <Upload className="size-4" />}
                    {submitting ? "در حال بارگذاری رسید…" : inv.status === "rejected" ? "بارگذاری مجدد رسید" : "ثبت و ارسال رسید برای بررسی"}
                  </Button>
                  <p className="text-[10px] text-muted-foreground leading-5">با ثبت رسید، وضعیت فاکتور به «در انتظار بررسی مدیر» تغییر می‌کند. فایل رسید فقط برای شما و مدیر پلتفرم قابل مشاهده است.</p>
                </CardContent>
              </Card>
            )}

            {(inv.hasReceipt || inv.receiptUploadedAt) && (
              <Card>
                <CardHeader className="pb-2"><CardTitle className="text-sm">رسید ثبت‌شده</CardTitle></CardHeader>
                <CardContent className="space-y-2">
                  <img src={`${inv.receiptUrl}?v=${encodeURIComponent(inv.receiptUploadedAt || "")}`} alt="رسید پرداخت ثبت‌شده" className="w-full max-h-80 object-contain rounded-lg border bg-muted/30" />
                  <div className="text-[11px] text-muted-foreground">بارگذاری‌شده در {formatDate(inv.receiptUploadedAt)}</div>
                </CardContent>
              </Card>
            )}

            {/* Printable invoice */}
            <Card className="hidden print:block border-0 shadow-none">
              <CardContent className="pt-6 space-y-3 text-sm">
                <h2 className="text-lg font-bold">رسید پرداخت — باتلر</h2>
                <div>شماره فاکتور: {inv.invoiceNumber || inv.id}</div>
                <div>کسب‌وکار: {detail.tenant?.name}</div>
                <div>پلن: {snap?.name || detail.plan?.name}</div>
                <div>مبلغ پرداخت‌شده: {formatCurrencyAmount(inv.amount, currency)}</div>
                <div>تاریخ پرداخت: {formatDate(inv.paidAt || inv.createdAt)}</div>
                <div>دوره: {formatDate(inv.periodStart)} تا {formatDate(inv.periodEnd)}</div>
                <div>کد پیگیری: {inv.paymentRef || inv.trackingNumber || "—"}</div>
              </CardContent>
            </Card>
          </div>
        </div>

        {/* Invoice history */}
        {history.length > 0 && (
          <Card className="print:hidden">
            <CardHeader className="pb-3"><CardTitle className="text-base flex items-center gap-2"><History className="size-4 text-primary" /> تاریخچه فاکتورهای شما</CardTitle></CardHeader>
            <CardContent>
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b text-muted-foreground">
                      <th className="text-right font-medium py-2">شماره فاکتور</th>
                      <th className="text-right font-medium py-2">پلن</th>
                      <th className="text-right font-medium py-2">مبلغ</th>
                      <th className="text-right font-medium py-2 hidden sm:table-cell">تاریخ</th>
                      <th className="text-right font-medium py-2">وضعیت</th>
                      <th className="text-right font-medium py-2"></th>
                    </tr>
                  </thead>
                  <tbody>
                    {history.map((h) => {
                      const hst = STATUS_LABELS[h.status] || { label: h.status, color: "" };
                      return (
                        <tr key={h.id} className={`border-b last:border-0 ${h.id === invoiceId ? "bg-primary/5" : ""}`}>
                          <td className="py-2.5 font-mono text-[11px]" dir="ltr">{h.invoiceNumber || h.id.slice(-8)}</td>
                          <td className="py-2.5">{h.planSnapshot?.name || h.plan?.name || "—"}</td>
                          <td className="py-2.5 font-mono">{formatCurrencyAmount(h.amount, currency)}</td>
                          <td className="py-2.5 text-muted-foreground hidden sm:table-cell">{formatDate(h.createdAt)}</td>
                          <td className="py-2.5"><span className={`inline-flex rounded-full border px-2 py-0.5 text-[10px] ${hst.color}`}>{hst.label}</span></td>
                          <td className="py-2.5">{h.id !== invoiceId && <Link href={`/checkout/${h.id}`} className="text-primary hover:underline">مشاهده</Link>}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        )}

        <div className="text-[11px] text-muted-foreground text-center print:hidden">
          پشتیبانی باتلر · <Link href="/contact" className="text-primary underline underline-offset-2 hover:opacity-80">تماس با ما</Link>
        </div>
      </main>
    </div>
  );
}
