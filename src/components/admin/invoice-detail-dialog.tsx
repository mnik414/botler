"use client";
import * as React from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { formatDate, formatNumber, toFa } from "@/lib/format";
import { formatCurrencyAmount, formatPlanLimit, invoiceTaxPercent, FEATURE_FLAG_LABELS, BILLING_PERIOD_LABELS } from "@/lib/plans";
import {
  Receipt, CheckCircle2, Clock, XCircle, Download, Printer, ZoomIn, ZoomOut, RotateCw,
  ExternalLink, AlertTriangle, Ban, RefreshCw, FileCheck2, History, Send, X, Layers, CreditCard, Info, Check,
} from "lucide-react";

export const INVOICE_STATUS: Record<string, { label: string; color: string; icon: any }> = {
  paid: { label: "پرداخت‌شده", color: "bg-emerald-500/15 text-emerald-800 border-emerald-500/30", icon: CheckCircle2 },
  pending_payment: { label: "در انتظار پرداخت", color: "bg-amber-500/15 text-amber-800 border-amber-500/30", icon: Clock },
  pending: { label: "در انتظار پرداخت", color: "bg-amber-500/15 text-amber-800 border-amber-500/30", icon: Clock },
  receipt_submitted: { label: "رسید ارسال‌شده", color: "bg-sky-500/15 text-sky-800 border-sky-500/30", icon: FileCheck2 },
  rejected: { label: "ردشده", color: "bg-rose-500/15 text-rose-800 border-rose-500/30", icon: XCircle },
  expired: { label: "منقضی", color: "bg-zinc-500/15 text-zinc-600 border-zinc-500/30", icon: Clock },
  failed: { label: "ناموفق", color: "bg-rose-500/15 text-rose-800 border-rose-500/30", icon: XCircle },
};

function DetailTile({ label, children, mono, className }: { label: string; children: React.ReactNode; mono?: boolean; className?: string }) {
  return (
    <div className={cn("min-w-0 rounded-xl border bg-background px-3 py-2.5", className)}>
      <div className="text-[10px] text-muted-foreground mb-1">{label}</div>
      <div className={cn("text-xs font-medium break-words leading-5", mono && "font-mono")}>{children}</div>
    </div>
  );
}

function SectionHeader({ icon, title, badge }: { icon: React.ReactNode; title: string; badge?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-muted/30 px-4 py-3">
      <div className="flex items-center gap-2 text-sm font-bold">
        <span className="text-primary">{icon}</span>
        {title}
      </div>
      {badge}
    </div>
  );
}

function prettyJson(raw: unknown): string {
  if (typeof raw !== "string") {
    try { return JSON.stringify(raw, null, 2); } catch { return String(raw ?? ""); }
  }
  try { return JSON.stringify(JSON.parse(raw), null, 2); } catch { return raw; }
}

function auditActionLabel(action: string): string {
  const map: Record<string, string> = {
    "admin.invoice_approved": "تأیید پرداخت فاکتور",
    "admin.invoice_rejected": "رد رسید فاکتور",
    "admin.invoice_expired": "منقضی کردن فاکتور",
    "admin.invoice_receipt_requested": "درخواست رسید جدید",
    "invoice.paid": "پرداخت فاکتور",
    "invoice.created": "ایجاد فاکتور",
  };
  return map[action] || action;
}

export function InvoiceDetailDialog({
  open, onClose, detail, detailId, loading, currency, rotate, setRotate, zoom, setZoom, onRefresh, onAction,
}: {
  open: boolean;
  onClose: () => void;
  detail: any | null;
  detailId: string | null;
  loading: boolean;
  currency: string;
  rotate: number;
  setRotate: React.Dispatch<React.SetStateAction<number>>;
  zoom: number;
  setZoom: React.Dispatch<React.SetStateAction<number>>;
  onRefresh: () => void;
  onAction: (kind: "approve" | "reject" | "expire" | "request_receipt") => void;
}) {
  const inv = detail?.invoice;
  const st = inv ? (INVOICE_STATUS[inv.status] || { label: inv.status, color: "", icon: Receipt }) : null;
  const StatusIcon = st?.icon || Receipt;
  const snap = detail?.snapshot;
  const snapPeriod = snap?.billingPeriod
    ? (BILLING_PERIOD_LABELS[snap.billingPeriod as keyof typeof BILLING_PERIOD_LABELS] || snap.billingPeriod)
    : "—";
  const invoiceNumber = inv?.invoiceNumber || inv?.id?.slice(-8)?.toUpperCase() || detailId?.slice(-8) || "";
  const duplicateCount = detail?.duplicates?.length || 0;
  const receiptUrl: string = inv?.receiptUrl || "";
  const zoomPct = Math.round(zoom * 100);

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent
        showCloseButton={false}
        className="flex max-h-[92dvh] w-[calc(100vw-1.5rem)] max-w-[calc(100vw-1.5rem)] flex-col gap-0 overflow-hidden rounded-2xl border p-0 shadow-2xl sm:max-w-[1180px]"
      >
        {/* Header */}
        <DialogHeader className="flex-col items-start justify-between gap-3 border-b bg-muted/30 px-4 py-4 text-right sm:flex-row sm:items-center sm:px-6 sm:text-right">
          <div className="flex min-w-0 items-start gap-3">
            <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
              <Receipt className="size-5" />
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <DialogTitle className="text-base sm:text-lg text-right">
                  جزئیات فاکتور <span className="font-mono" dir="ltr">{invoiceNumber}</span>
                </DialogTitle>
                {st && (
                  <span className={cn("inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] whitespace-nowrap", st.color)}>
                    <StatusIcon className="size-3" /> {st.label}
                  </span>
                )}
              </div>
              <DialogDescription className="mt-1 text-xs leading-5 text-muted-foreground text-right">
                {inv
                  ? `${inv.tenant?.name || "کسب‌وکار"} (${inv.tenant?.slug || "—"}) · تاریخ ایجاد: ${formatDate(inv.createdAt)}`
                  : "در حال دریافت جزئیات فاکتور…"}
              </DialogDescription>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-1.5 print:hidden">
            {inv && (
              <Button size="sm" variant="outline" className="h-9 gap-1.5" onClick={() => window.print()}>
                <Printer className="size-3.5" /> چاپ / PDF
              </Button>
            )}
            <Button size="icon" variant="outline" className="size-9" aria-label="تازه‌سازی جزئیات فاکتور" title="تازه‌سازی" onClick={onRefresh}>
              <RefreshCw className={cn("size-4", loading && "animate-spin")} />
            </Button>
            <Button size="icon" variant="outline" className="size-9" aria-label="بستن جزئیات فاکتور" title="بستن" onClick={onClose}>
              <X className="size-4" />
            </Button>
          </div>
        </DialogHeader>

        {/* Scrollable body */}
        <div className="min-h-0 flex-1 overflow-y-auto scroll-area">
          {loading && !detail ? (
            <div className="space-y-4 p-4 sm:p-6">
              <Skeleton className="h-16 w-full rounded-xl" />
              <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_360px]">
                <div className="space-y-4">
                  <Skeleton className="h-64 w-full rounded-2xl" />
                  <Skeleton className="h-36 w-full rounded-2xl" />
                </div>
                <Skeleton className="h-[460px] w-full rounded-2xl" />
              </div>
            </div>
          ) : inv ? (
            <div className="space-y-4 p-4 sm:p-6">
              {/* Status / warnings */}
              {inv.status === "receipt_submitted" && (
                <div className="flex items-start gap-2.5 rounded-xl border border-sky-500/30 bg-sky-500/10 p-3 text-xs leading-5">
                  <FileCheck2 className="size-4 text-sky-700 shrink-0 mt-0.5" />
                  <div>
                    <div className="font-semibold text-sky-900">رسید پرداخت در انتظار بررسی است</div>
                    <div className="text-sky-800/90 mt-0.5">رسید بارگذاری شده و در صف بررسی شماست. پس از تأیید، پلن به‌صورت خودکار و فقط یک‌بار فعال می‌شود.</div>
                  </div>
                </div>
              )}
              {inv.status === "paid" && (
                <div className="flex items-start gap-2.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs leading-5">
                  <CheckCircle2 className="size-4 text-emerald-700 shrink-0 mt-0.5" />
                  <div>
                    <div className="font-semibold text-emerald-900">این فاکتور پرداخت و تأیید شده است</div>
                    {inv.paidAt && <div className="text-emerald-800/90 mt-0.5">زمان تأیید: {formatDate(inv.paidAt)}</div>}
                  </div>
                </div>
              )}
              {inv.status === "rejected" && (
                <div className="flex items-start gap-2.5 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs leading-5">
                  <XCircle className="size-4 text-rose-700 shrink-0 mt-0.5" />
                  <div>
                    <div className="font-semibold text-rose-900">رسید قبلی رد شده است</div>
                    <div className="text-rose-800/90 mt-0.5"><strong>دلیل رد:</strong> {inv.rejectionReason || "—"}</div>
                  </div>
                </div>
              )}
              {duplicateCount > 0 && (
                <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs space-y-1.5">
                  <div className="flex items-center gap-1.5 font-semibold text-amber-900">
                    <AlertTriangle className="size-4 shrink-0" /> هشدار: تصویر این رسید (SHA-256 یکسان) در {toFa(duplicateCount)} فاکتور دیگر نیز استفاده شده است
                  </div>
                  <ul className="list-disc pr-5 space-y-1 text-amber-900/90">
                    {(detail.duplicates || []).map((d: any) => (
                      <li key={d.id}>
                        {d.tenant?.name} — فاکتور <span className="font-mono" dir="ltr">{d.invoiceNumber || d.id.slice(-8)}</span> ({INVOICE_STATUS[d.status]?.label || d.status})
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Review actions */}
              {inv.status !== "paid" && (
                <section className="rounded-2xl border bg-card p-3.5 sm:p-4" aria-label="اقدامات بازبینی">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0">
                      <h3 className="text-sm font-bold">اقدامات بازبینی</h3>
                      <p className="text-[11px] text-muted-foreground mt-0.5 leading-5">پس از بررسی تصویر رسید، وضعیت این فاکتور را مشخص کنید.</p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 print:hidden">
                      <Button size="sm" className="h-9 gap-1.5" onClick={() => onAction("approve")}>
                        <CheckCircle2 className="size-4" /> تأیید پرداخت و فعال‌سازی
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-9 gap-1.5 text-rose-700 border-rose-500/30 hover:bg-rose-500/5 hover:text-rose-800"
                        onClick={() => onAction("reject")}
                        disabled={inv.status === "pending_payment"}
                        title={inv.status === "pending_payment" ? "تا زمانی که رسیدی بارگذاری نشده، امکان رد رسید وجود ندارد" : undefined}
                      >
                        <XCircle className="size-4" /> رد رسید
                      </Button>
                      <Button size="sm" variant="outline" className="h-9 gap-1.5" onClick={() => onAction("request_receipt")}>
                        <Send className="size-4" /> درخواست رسید جدید
                      </Button>
                      {inv.status !== "expired" && (
                        <Button size="sm" variant="outline" className="h-9 gap-1.5 text-muted-foreground" onClick={() => onAction("expire")}>
                          <Ban className="size-4" /> منقضی کردن
                        </Button>
                      )}
                    </div>
                  </div>
                </section>
              )}

              <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_360px]">
                {/* Main details (right column in RTL) */}
                <div className="min-w-0 space-y-4">
                  {/* Invoice summary */}
                  <section className="overflow-hidden rounded-2xl border bg-card">
                    <SectionHeader icon={<Receipt className="size-4" />} title="مشخصات و مبلغ فاکتور" />
                    <div className="space-y-4 p-4">
                      <div className="grid gap-2.5 sm:grid-cols-2">
                        <DetailTile label="شماره فاکتور" mono>
                          <span dir="ltr">{inv.invoiceNumber || `INV-${inv.id.slice(-8).toUpperCase()}`}</span>
                        </DetailTile>
                        <DetailTile label="کسب‌وکار">
                          <div className="flex items-center gap-1.5">
                            <span className="size-2 rounded-full shrink-0" style={{ background: inv.tenant?.accentColor || "#10b981" }} />
                            <span className="truncate">{inv.tenant?.name}</span>
                            <span className="text-muted-foreground font-mono text-[11px]" dir="ltr">{inv.tenant?.slug}</span>
                          </div>
                        </DetailTile>
                        <DetailTile label="پلن (snapshot زمان خرید)">
                          {snap?.name || inv.plan?.name || "—"}
                          {(snap?.code || inv.plan?.code) && (
                            <span className="text-muted-foreground font-mono text-[11px] mr-1" dir="ltr">({snap?.code || inv.plan?.code})</span>
                          )}
                        </DetailTile>
                        <DetailTile label="دوره صورتحساب">
                          {formatDate(inv.periodStart)} تا {formatDate(inv.periodEnd)}
                          <div className="text-[10px] text-muted-foreground mt-1">
                            {toFa(inv.months || 1)} ماه · {inv.billingCycle ? (BILLING_PERIOD_LABELS[inv.billingCycle as keyof typeof BILLING_PERIOD_LABELS] || inv.billingCycle) : "—"}
                          </div>
                        </DetailTile>
                        <DetailTile label="مهلت پرداخت">{inv.expiresAt ? formatDate(inv.expiresAt) : "—"}</DetailTile>
                        <DetailTile label="کارت نمایش داده‌شده" mono>
                          <span dir="ltr">{inv.displayedCardMasked || "—"}</span>
                        </DetailTile>
                        {inv.paidAt && <DetailTile label="زمان تأیید">{formatDate(inv.paidAt)}</DetailTile>}
                      </div>

                      <div className="rounded-xl border bg-muted/20 p-4 space-y-2 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-muted-foreground">جمع جزء</span>
                          <span className="font-mono">{formatCurrencyAmount(inv.subtotal || 0, currency)}</span>
                        </div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-muted-foreground">مالیات ({toFa(invoiceTaxPercent(inv.subtotal || 0, inv.tax || 0))}٪)</span>
                          <span className="font-mono">{formatCurrencyAmount(inv.tax || 0, currency)}</span>
                        </div>
                        <div className="flex items-center justify-between gap-2 border-t pt-2.5">
                          <span className="text-sm font-bold">مبلغ قابل پرداخت</span>
                          <span className="font-mono text-base font-black text-primary">{formatCurrencyAmount(inv.amount, currency)}</span>
                        </div>
                      </div>
                    </div>
                  </section>

                  {/* Payment info */}
                  <section className="overflow-hidden rounded-2xl border bg-card">
                    <SectionHeader icon={<CreditCard className="size-4" />} title="اطلاعات اعلامی پرداخت‌کننده" />
                    <div className="space-y-3 p-4">
                      <div className="grid gap-2.5 sm:grid-cols-2">
                        <DetailTile label="شماره پیگیری / مرجع" mono>
                          <span dir="ltr" className="break-all">{inv.trackingNumber || inv.paymentRef || "—"}</span>
                        </DetailTile>
                        <DetailTile label="۴ رقم آخر کارت پرداخت‌کننده" mono>
                          <span dir="ltr">{inv.payerCardLast4 || "—"}</span>
                        </DetailTile>
                        <DetailTile label="تاریخ پرداخت اعلامی">{inv.paymentDate ? formatDate(inv.paymentDate) : "—"}</DetailTile>
                        <DetailTile label="تلاش‌های بارگذاری رسید">{toFa(inv.receiptAttempts || 0)} بار</DetailTile>
                      </div>
                      {inv.note && (
                        <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs">
                          <div className="font-semibold text-amber-900 mb-1">یادداشت داخلی</div>
                          <p className="text-amber-950/80 leading-6 whitespace-pre-wrap break-words">{inv.note}</p>
                        </div>
                      )}
                    </div>
                  </section>

                  {/* Snapshot */}
                  {snap && (
                    <section className="overflow-hidden rounded-2xl border bg-card">
                      <SectionHeader
                        icon={<Layers className="size-4" />}
                        title="مشخصات پلن در زمان خرید"
                        badge={<Badge variant="outline" className="text-[10px]">تغییرناپذیر</Badge>}
                      />
                      <div className="space-y-4 p-4">
                        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                          {[
                            { label: "قیمت پلن", value: formatCurrencyAmount(snap.price, currency) },
                            { label: "دوره", value: snapPeriod },
                            { label: "پیام ماهانه", value: formatPlanLimit(snap.messageLimit) },
                            { label: "گفتگوی ماهانه", value: formatPlanLimit(snap.conversationLimit) },
                            { label: "توکن ماهانه", value: formatPlanLimit(snap.tokenLimit) },
                            { label: "منابع دانش", value: formatPlanLimit(snap.knowledgeItemsLimit) },
                            ...(snap.voiceMinutes !== undefined ? [{ label: "دقیقه صوتی", value: formatPlanLimit(snap.voiceMinutes) }] : []),
                            ...(snap.channelsLimit !== undefined ? [{ label: "کانال متصل", value: formatPlanLimit(snap.channelsLimit) }] : []),
                            ...(snap.knowledgeStorageMb !== undefined ? [{ label: "فضای دانش (مگابایت)", value: formatPlanLimit(snap.knowledgeStorageMb) }] : []),
                          ].map((item) => (
                            <div key={item.label} className="rounded-xl border bg-muted/30 p-2.5 text-center min-w-0">
                              <div className="text-[10px] text-muted-foreground truncate">{item.label}</div>
                              <div className="text-xs font-bold mt-1 break-words">{item.value}</div>
                            </div>
                          ))}
                        </div>
                        {Array.isArray(snap.features) && snap.features.length > 0 && (
                          <div>
                            <div className="text-[11px] font-semibold text-muted-foreground mb-1.5">ویژگی‌های نمایشی پلن</div>
                            <ul className="grid sm:grid-cols-2 gap-1.5">
                              {snap.features.slice(0, 8).map((f: string, i: number) => (
                                <li key={i} className="flex items-start gap-1.5 text-[11px] leading-5"><Check className="size-3.5 text-primary shrink-0 mt-0.5" /><span className="break-words">{f}</span></li>
                              ))}
                            </ul>
                          </div>
                        )}
                        {snap.featureFlags && Object.values(snap.featureFlags).some(Boolean) && (
                          <div>
                            <div className="text-[11px] font-semibold text-muted-foreground mb-1.5">قابلیت‌های فعال در این پلن</div>
                            <div className="flex flex-wrap gap-1.5">
                              {Object.entries(snap.featureFlags).filter(([, v]) => v).map(([k]) => (
                                <Badge key={k} variant="outline" className="text-[10px]">{FEATURE_FLAG_LABELS[k] || k}</Badge>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    </section>
                  )}
                </div>

                {/* Receipt preview (left column in RTL) */}
                <aside className="min-w-0">
                  <div className="space-y-3 lg:sticky lg:top-0">
                    <section className="overflow-hidden rounded-2xl border bg-card">
                      <div className="flex items-center justify-between gap-2 border-b bg-muted/30 px-4 py-3">
                        <div className="flex items-center gap-2 text-sm font-bold">
                          <Receipt className="size-4 text-primary" /> تصویر رسید
                        </div>
                        {inv.receiptFile && (
                          <div className="flex items-center gap-0.5 print:hidden">
                            <Button size="icon" variant="ghost" className="size-8" onClick={() => setZoom((z) => Math.max(0.5, +(z - 0.25).toFixed(2)))} title="کوچک‌تر" aria-label="کوچک‌تر"><ZoomOut className="size-4" /></Button>
                            <Button size="icon" variant="ghost" className="size-8" onClick={() => setZoom((z) => Math.min(3, +(z + 0.25).toFixed(2)))} title="بزرگ‌تر" aria-label="بزرگ‌تر"><ZoomIn className="size-4" /></Button>
                            <Button size="icon" variant="ghost" className="size-8" onClick={() => setRotate((r) => (r + 90) % 360)} title="چرخش" aria-label="چرخش"><RotateCw className="size-4" /></Button>
                            <a href={receiptUrl} target="_blank" rel="noreferrer" className="inline-flex size-8 items-center justify-center rounded-md hover:bg-accent" title="باز کردن اندازه کامل" aria-label="باز کردن اندازه کامل"><ExternalLink className="size-4" /></a>
                          </div>
                        )}
                      </div>
                      <div tabIndex={0} aria-label="تصویر رسید پرداخت" className="flex h-[380px] items-center justify-center overflow-auto bg-muted/20 p-3 sm:h-[460px]">
                        {inv.receiptFile ? (
                          <img
                            src={`${receiptUrl}?v=${encodeURIComponent(inv.receiptUploadedAt || inv.updatedAt || "")}`}
                            alt={`رسید پرداخت فاکتور ${inv.invoiceNumber || inv.id}`}
                            className="max-w-full rounded-lg shadow-sm transition-transform"
                            style={{ transform: `rotate(${rotate}deg) scale(${zoom})` }}
                          />
                        ) : (
                          <div className="text-center text-xs text-muted-foreground space-y-2 px-4">
                            <span className="mx-auto grid size-12 place-items-center rounded-xl bg-muted"><Receipt className="size-6 opacity-50" /></span>
                            <div className="font-medium text-foreground/80">هنوز رسیدی بارگذاری نشده است</div>
                            <div className="leading-5">مالک کسب‌وکار باید تصویر رسید پرداخت را در صفحه فاکتور بارگذاری کند.</div>
                          </div>
                        )}
                      </div>
                      {inv.receiptFile && (
                        <div className="flex flex-wrap items-center justify-between gap-2 border-t p-3">
                          <span className="text-[10px] text-muted-foreground">
                            بزرگ‌نمایی: {toFa(zoomPct)}٪{rotate ? ` · چرخش ${toFa(rotate)}°` : ""}
                          </span>
                          <div className="flex items-center gap-2">
                            {(zoom !== 1 || rotate !== 0) && (
                              <Button size="sm" variant="ghost" className="h-8 text-[11px]" onClick={() => { setZoom(1); setRotate(0); }}>بازنشانی</Button>
                            )}
                            <a href={`${receiptUrl}?download=1`} className="inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-medium text-primary hover:bg-primary/5 transition-colors">
                              <Download className="size-3.5" /> دانلود تصویر رسید
                            </a>
                          </div>
                        </div>
                      )}
                    </section>
                    {inv.receiptUploadedAt && (
                      <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground px-1">
                        <Clock className="size-3.5" /> آخرین بارگذاری رسید: {formatDate(inv.receiptUploadedAt)}
                      </div>
                    )}
                  </div>
                </aside>
              </div>

              {/* Timeline & Audit */}
              <div className="grid items-start gap-4 md:grid-cols-2">
                <section className="overflow-hidden rounded-2xl border bg-card">
                  <SectionHeader icon={<History className="size-4" />} title="تاریخچه وضعیت فاکتور" />
                  <div className="p-4">
                    <ol className="space-y-3 border-r pr-3 mr-1">
                      {(detail.events || []).map((e: any) => (
                        <li key={e.id} className="relative text-[11px]">
                          <span className="absolute -right-[17px] top-1 size-2 rounded-full bg-primary border-2 border-background" />
                          <div className="flex flex-wrap justify-between gap-2">
                            <span className="font-medium">
                              {({ created: "ایجاد فاکتور", receipt_uploaded: "بارگذاری رسید", approved: "تأیید پرداخت", rejected: "رد رسید", expired: "انقضا", receipt_requested: "درخواست رسید جدید", note: "یادداشت" } as any)[e.type] || e.type}
                            </span>
                            <span className="text-muted-foreground">{formatDate(e.createdAt)}</span>
                          </div>
                          {e.message && <div className="text-muted-foreground mt-0.5 leading-5 whitespace-pre-wrap break-words">{e.message}</div>}
                        </li>
                      ))}
                      {(detail.events || []).length === 0 && <li className="text-muted-foreground">رویدادی ثبت نشده است.</li>}
                    </ol>
                  </div>
                </section>

                <section className="overflow-hidden rounded-2xl border bg-card">
                  <SectionHeader
                    icon={<Info className="size-4" />}
                    title="گزارش حسابرسی (Audit)"
                    badge={<Badge variant="secondary" className="text-[10px]">{toFa((detail.audit || []).length)} رکورد</Badge>}
                  />
                  <div className="p-4">
                    <div className="space-y-2 max-h-72 overflow-y-auto scroll-area pe-1">
                      {(detail.audit || []).map((a: any) => (
                        <details key={a.id} className="group rounded-xl border bg-muted/20 p-2.5 text-[10px]">
                          <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-2">
                            <span className="font-medium">{auditActionLabel(a.action)}</span>
                            <span className="text-muted-foreground">{formatDate(a.createdAt)} · {a.actorEmail || "—"}</span>
                          </summary>
                          <pre className="mt-2 max-h-40 overflow-auto rounded-lg bg-background p-2 font-mono text-[10px] text-muted-foreground whitespace-pre-wrap break-all" dir="ltr">{prettyJson(a.afterJson || "{}")}</pre>
                        </details>
                      ))}
                      {(detail.audit || []).length === 0 && <div className="text-xs text-muted-foreground">رکوردی ثبت نشده است.</div>}
                    </div>
                  </div>
                </section>
              </div>
            </div>
          ) : (
            <div className="p-8 text-center">
              <span className="mx-auto grid size-12 place-items-center rounded-xl bg-muted text-muted-foreground mb-3"><Receipt className="size-6" /></span>
              <p className="text-sm font-medium">جزئیات فاکتور یافت نشد</p>
              <p className="text-xs text-muted-foreground mt-1">ممکن است فاکتور حذف شده باشد یا دسترسی به آن ممکن نباشد.</p>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
