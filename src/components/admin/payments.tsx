"use client";
import * as React from "react";
import { useAsync, ErrorState, SectionCard, StatCard } from "./shared";
import { api, type Plan } from "@/lib/api-client";
import { formatDate, formatNumber, toFa } from "@/lib/format";
import { formatCurrencyAmount } from "@/lib/plans";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  Receipt, CheckCircle2, Clock, XCircle, Wallet, Download, Eye, Search, Printer, Loader2,
  ZoomIn, ZoomOut, RotateCw, ExternalLink, AlertTriangle, Ban, RefreshCw, FileCheck2, History, Send,
} from "lucide-react";
import { toast } from "sonner";

interface AdminInvoice {
  id: string; invoiceNumber?: string | null; amount: number; subtotal?: number; tax?: number; status: string;
  periodStart: string; periodEnd: string; createdAt: string; paidAt?: string | null; paymentRef?: string;
  trackingNumber?: string; payerCardLast4?: string; paymentDate?: string | null; note?: string; rejectionReason?: string;
  paymentProvider?: string; confirmedBy?: string; confirmedAt?: string | null; reviewedBy?: string; reviewedAt?: string | null;
  billingCycle?: string; months?: number; currency?: string; expiresAt?: string | null; displayedCardMasked?: string;
  receiptFile?: string; receiptSha256?: string; receiptUploadedAt?: string | null; receiptAttempts?: number;
  tenant: { id: string; name: string; slug: string; accentColor: string };
  plan: { id: string; name: string; code: string; slug?: string; priceMonthly: number } | null;
  planSnapshot?: any;
}

const STATUS: Record<string, { label: string; color: string; icon: any }> = {
  paid: { label: "پرداخت‌شده", color: "bg-emerald-500/15 text-emerald-800 border-emerald-500/30", icon: CheckCircle2 },
  pending_payment: { label: "در انتظار پرداخت", color: "bg-amber-500/15 text-amber-800 border-amber-500/30", icon: Clock },
  pending: { label: "در انتظار پرداخت", color: "bg-amber-500/15 text-amber-800 border-amber-500/30", icon: Clock },
  receipt_submitted: { label: "رسید ارسال‌شده", color: "bg-sky-500/15 text-sky-800 border-sky-500/30", icon: FileCheck2 },
  rejected: { label: "ردشده", color: "bg-rose-500/15 text-rose-800 border-rose-500/30", icon: XCircle },
  expired: { label: "منقضی", color: "bg-zinc-500/15 text-zinc-600 border-zinc-500/30", icon: Clock },
  failed: { label: "ناموفق", color: "bg-rose-500/15 text-rose-800 border-rose-500/30", icon: XCircle },
};

const REJECT_TEMPLATES = [
  "تصویر رسید واضح نیست؛ لطفاً تصویر کامل و خوانا بارگذاری کنید.",
  "مبلغ واریزی با مبلغ فاکتور مطابقت ندارد.",
  "شماره پیگیری یا اطلاعات پرداخت ناقص است.",
  "تصویر ارسال‌شده مربوط به این فاکتور یا این کسب‌وکار نیست.",
  "رسید تکراری است؛ لطفاً رسید پرداخت جدید بارگذاری کنید.",
];

export function AdminPayments() {
  const [statusFilter, setStatusFilter] = React.useState("all");
  const [query, setQuery] = React.useState("");
  const [planFilter, setPlanFilter] = React.useState("all");
  const [from, setFrom] = React.useState("");
  const [to, setTo] = React.useState("");
  const [minAmount, setMinAmount] = React.useState("");
  const [maxAmount, setMaxAmount] = React.useState("");
  const [detailId, setDetailId] = React.useState<string | null>(null);
  const [detail, setDetail] = React.useState<any | null>(null);
  const [detailLoading, setDetailLoading] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [rotate, setRotate] = React.useState(0);
  const [zoom, setZoom] = React.useState(1);

  // action dialogs
  const [actionDialog, setActionDialog] = React.useState<null | "approve" | "reject" | "expire" | "request_receipt">(null);
  const [actionNote, setActionNote] = React.useState("");
  const [actionReason, setActionReason] = React.useState("");
  const [actionPaymentRef, setActionPaymentRef] = React.useState("");
  const [actionMessage, setActionMessage] = React.useState("");

  const plansReq = useAsync<{ plans: Plan[]; currency: string }>(() => api("/api/admin/plans"), []);
  const countsReq = useAsync<any>(() => api("/api/admin/invoices/counts"), []);
  const currency = plansReq.data?.currency || "toman";

  const qs = new URLSearchParams();
  if (statusFilter !== "all") qs.set("status", statusFilter);
  if (query.trim()) qs.set("q", query.trim());
  if (planFilter !== "all") qs.set("planId", planFilter);
  if (from) qs.set("from", from);
  if (to) qs.set("to", to);
  if (minAmount) qs.set("minAmount", minAmount);
  if (maxAmount) qs.set("maxAmount", maxAmount);
  const autoRefresh = detailId && (detail?.invoice?.status === "receipt_submitted" || detail?.invoice?.status === "pending_payment");
  const listReq = useAsync<AdminInvoice[]>(() => api(`/api/admin/invoices?${qs.toString()}`), [statusFilter, query, planFilter, from, to, minAmount, maxAmount]);

  const loadDetail = async (id: string) => {
    setDetailId(id);
    setDetailLoading(true);
    setRotate(0);
    setZoom(1);
    try {
      const d = await api<any>(`/api/admin/invoices/${id}`);
      setDetail(d);
    } catch (e: any) { toast.error(e.message || "خطا در دریافت جزئیات فاکتور"); setDetail(null); }
    finally { setDetailLoading(false); }
  };

  const reloadAll = () => {
    listReq.reload();
    countsReq.reload();
    if (detailId) loadDetail(detailId);
    if (typeof window !== "undefined") window.dispatchEvent(new Event("admin:payments-changed"));
  };

  // Auto refresh queue while a receipt is waiting for review
  React.useEffect(() => {
    if (!autoRefresh) return;
    const t = setInterval(() => {
      listReq.reload();
      countsReq.reload();
      if (detailId) api<any>(`/api/admin/invoices/${detailId}`).then((d) => setDetail((prev: any) => JSON.stringify(prev?.invoice?.status) === JSON.stringify(d?.invoice?.status) && prev ? prev : d)).catch(() => {});
    }, 15000);
    return () => clearInterval(t);
  }, [autoRefresh, detailId]);

  const openAction = (kind: typeof actionDialog) => {
    setActionDialog(kind);
    setActionNote(detail?.invoice?.note || "");
    setActionReason(detail?.invoice?.rejectionReason || "");
    setActionPaymentRef(detail?.invoice?.paymentRef || detail?.invoice?.trackingNumber || "");
    setActionMessage("");
  };

  const runAction = async () => {
    if (!detailId || !actionDialog) return;
    const inv = detail?.invoice;
    setBusy(true);
    try {
      let body: any = { action: actionDialog === "expire" ? "expire" : actionDialog === "request_receipt" ? "request_receipt" : actionDialog };
      if (actionDialog === "approve") { body.action = "approve"; body.note = actionNote; body.paymentRef = actionPaymentRef; }
      if (actionDialog === "reject") {
        if (actionReason.trim().length < 2) { toast.error("نوشتن دلیل رد رسید الزامی است."); setBusy(false); return; }
        body.reason = actionReason.trim(); body.note = actionNote;
      }
      if (actionDialog === "expire") { body.action = "expire"; body.note = actionNote; }
      if (actionDialog === "request_receipt") { body.action = "request_receipt"; body.message = actionMessage; body.note = actionNote; }
      const r = await api<any>(`/api/admin/invoices/${inv.id}`, { method: "PATCH", body: JSON.stringify(body) });
      toast.success(r.message || "عملیات انجام شد.");
      setActionDialog(null);
      reloadAll();
    } catch (e: any) { toast.error(e.message || "خطا در انجام عملیات"); } finally { setBusy(false); }
  };

  if (listReq.loading && !listReq.data) return <div className="space-y-4"><Card className="p-4"><Skeleton className="h-10 w-full" /></Card><Card className="p-0"><Skeleton className="h-96 w-full" /></Card></div>;
  if (listReq.error && !listReq.data) return <ErrorState message={listReq.error || "اطلاعات یافت نشد"} onReload={listReq.reload} />;
  const filtered = listReq.data || [];
  const counts = countsReq.data || {};
  const totalPaid = filtered.filter((i) => i.status === "paid").reduce((s, i) => s + i.amount, 0);

  return (
    <div className="space-y-4">
      <div className="grid gap-3 grid-cols-2 lg:grid-cols-4">
        <button onClick={() => setStatusFilter("receipt_submitted")} className="text-right">
          <StatCard label="در انتظار بررسی رسید" value={formatNumber(counts.receipt_submitted || 0)} hint="کلیک برای فیلتر صف بررسی" icon={<FileCheck2 className="size-4" />} accent="sky" />
        </button>
        <button onClick={() => setStatusFilter("pending_payment")} className="text-right">
          <StatCard label="در انتظار پرداخت" value={formatNumber(counts.pending || 0)} hint="فاکتورهای باز" icon={<Clock className="size-4" />} accent="amber" />
        </button>
        <StatCard label="پرداخت‌شده (نتایج فعلی)" value={formatCurrencyAmount(totalPaid, currency)} hint={`${formatNumber(filtered.filter((i) => i.status === "paid").length)} فاکتور`} icon={<Wallet className="size-4" />} accent="primary" />
        <StatCard label="کل فاکتورها" value={formatNumber(counts.total || 0)} hint={`${formatNumber(counts.expired || 0)} منقضی · ${formatNumber(counts.rejected || 0)} ردشده`} icon={<Receipt className="size-4" />} accent="teal" />
      </div>

      <Card className="p-3 space-y-3">
        <div className="flex flex-col md:flex-row gap-2">
          <div className="relative flex-1">
            <Search className="size-4 absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="جستجو: شماره فاکتور، نام کسب‌وکار، شماره پیگیری، کد پیگیری…" className="pr-8 h-9 text-sm" />
          </div>
          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger className="w-full md:w-48 h-9"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">همه وضعیت‌ها</SelectItem>
              <SelectItem value="receipt_submitted">در انتظار بررسی رسید</SelectItem>
              <SelectItem value="pending_payment">در انتظار پرداخت</SelectItem>
              <SelectItem value="paid">پرداخت‌شده</SelectItem>
              <SelectItem value="rejected">ردشده</SelectItem>
              <SelectItem value="expired">منقضی</SelectItem>
              <SelectItem value="failed">ناموفق</SelectItem>
            </SelectContent>
          </Select>
          <a href="/api/admin/export?type=invoices" className="inline-flex items-center justify-center gap-1.5 h-9 px-3 rounded-md border text-xs hover:bg-accent shrink-0"><Download className="size-3.5" /> خروجی CSV</a>
        </div>
        <div className="grid grid-cols-2 md:grid-cols-6 gap-2">
          <Select value={planFilter} onValueChange={setPlanFilter}>
            <SelectTrigger className="h-9 text-xs"><SelectValue placeholder="همه پلن‌ها" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">همه پلن‌ها</SelectItem>
              {(plansReq.data?.plans || []).map((p) => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}
            </SelectContent>
          </Select>
          <div><Label className="sr-only" htmlFor="inv-from">از تاریخ</Label><Input id="inv-from" type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="h-9 text-xs" dir="ltr" /></div>
          <div><Label className="sr-only" htmlFor="inv-to">تا تاریخ</Label><Input id="inv-to" type="date" value={to} onChange={(e) => setTo(e.target.value)} className="h-9 text-xs" dir="ltr" /></div>
          <Input dir="ltr" type="number" value={minAmount} onChange={(e) => setMinAmount(e.target.value)} placeholder="حداقل مبلغ (تومان)" className="h-9 text-xs text-left" />
          <Input dir="ltr" type="number" value={maxAmount} onChange={(e) => setMaxAmount(e.target.value)} placeholder="حداکثر مبلغ (تومان)" className="h-9 text-xs text-left" />
          <Button variant="outline" size="sm" onClick={reloadAll} className="h-9 gap-1.5 text-xs"><RefreshCw className="size-3.5" /> تازه‌سازی</Button>
        </div>
      </Card>

      <SectionCard title="فاکتورها و صف بررسی پرداخت" description={`${formatNumber(filtered.length)} فاکتور — تأیید پرداخت به‌صورت idempotent پلن را فعال می‌کند و در audit log ثبت می‌شود`}>
        <div className="max-h-[60vh] overflow-y-auto scroll-area">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>فاکتور / کسب‌وکار</TableHead>
                <TableHead>پلن</TableHead>
                <TableHead>وضعیت</TableHead>
                <TableHead className="text-left">مبلغ</TableHead>
                <TableHead className="hidden md:table-cell">پیگیری</TableHead>
                <TableHead className="hidden lg:table-cell">تاریخ</TableHead>
                <TableHead>عملیات</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.map((inv) => {
                const st = STATUS[inv.status] || { label: inv.status, color: "", icon: Receipt };
                const snap = inv.planSnapshot;
                return (
                  <TableRow key={inv.id} className={inv.status === "receipt_submitted" ? "bg-sky-500/5" : ""}>
                    <TableCell>
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="size-2.5 rounded-full shrink-0" style={{ background: inv.tenant?.accentColor || "#10b981" }} />
                        <div className="min-w-0">
                          <div className="font-medium text-sm truncate">{inv.tenant?.name}</div>
                          <div className="text-[11px] text-muted-foreground font-mono" dir="ltr">{inv.invoiceNumber || inv.id.slice(-8)} · {inv.tenant?.slug}</div>
                        </div>
                      </div>
                    </TableCell>
                    <TableCell>
                      <Badge variant="secondary" className="text-[10px]">{snap?.name || inv.plan?.name || "—"}</Badge>
                      {inv.planSnapshot?.billingPeriod && <div className="text-[9px] text-muted-foreground mt-0.5">{inv.planSnapshot.billingPeriod}</div>}
                    </TableCell>
                    <TableCell>
                      <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] whitespace-nowrap ${st.color}`}><st.icon className="size-3" />{st.label}</span>
                      {inv.expiresAt && ["pending_payment", "pending"].includes(inv.status) && <div className="text-[9px] text-muted-foreground mt-0.5">انقضا {formatDate(inv.expiresAt)}</div>}
                    </TableCell>
                    <TableCell className="text-left font-mono text-xs font-bold whitespace-nowrap">{formatCurrencyAmount(inv.amount, currency)}</TableCell>
                    <TableCell className="hidden md:table-cell text-xs text-muted-foreground font-mono max-w-[120px] truncate">{inv.trackingNumber || inv.paymentRef || "—"}</TableCell>
                    <TableCell className="hidden lg:table-cell text-xs text-muted-foreground whitespace-nowrap">{formatDate(inv.createdAt)}</TableCell>
                    <TableCell>
                      <div className="flex items-center gap-1 flex-wrap">
                        <Button size="sm" variant={inv.status === "receipt_submitted" ? "default" : "ghost"} className="h-7 px-2 gap-1 text-xs" onClick={() => loadDetail(inv.id)}><Eye className="size-3.5" /> بررسی</Button>
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })}
              {filtered.length === 0 && (
                <TableRow><TableCell colSpan={7} className="text-center py-10">
                  <img src="/illustrations/empty-payments.svg" alt="" width={170} height={128} loading="lazy" className="mx-auto w-[160px] h-auto mb-1" />
                  <div className="text-sm text-muted-foreground">فاکتوری با این فیلترها یافت نشد.</div>
                </TableCell></TableRow>
              )}
            </TableBody>
          </Table>
        </div>
      </SectionCard>

      {/* Invoice detail dialog */}
      <Dialog open={!!detailId} onOpenChange={(o) => { if (!o) { setDetailId(null); setDetail(null); } }}>
        <DialogContent className="max-w-4xl max-h-[92vh] overflow-y-auto scroll-area">
          <DialogHeader>
            <DialogTitle className="flex items-center justify-between gap-2 flex-wrap">
              <span className="flex items-center gap-2">
                <Receipt className="size-4" /> جزئیات فاکتور {detail?.invoice?.invoiceNumber || detailId?.slice(-8)}
                {detail?.invoice && (() => { const st = STATUS[detail.invoice.status] || { label: detail.invoice.status, color: "" }; return <Badge variant="outline" className={`text-[10px] ${st.color}`}>{st.label}</Badge>; })()}
              </span>
              <span className="flex gap-1.5 print:hidden">
                {detail?.invoice && <Button size="sm" variant="outline" className="gap-1.5 h-8" onClick={() => window.print()}><Printer className="size-3.5" /> چاپ / PDF</Button>}
                <Button size="sm" variant="ghost" className="gap-1.5 h-8" aria-label="تازه‌سازی جزئیات فاکتور" title="تازه‌سازی" onClick={() => { if (detailId) loadDetail(detailId); }}><RefreshCw className="size-3.5" /></Button>
              </span>
            </DialogTitle>
          </DialogHeader>

          {detailLoading && !detail ? (
            <div className="space-y-2"><Skeleton className="h-24 w-full" /><Skeleton className="h-48 w-full" /></div>
          ) : detail?.invoice ? (
            <div className="space-y-4 text-sm">
              {detail.invoice.status === "receipt_submitted" && (
                <div className="rounded-lg border border-sky-500/30 bg-sky-500/10 p-3 text-xs flex items-center gap-2"><FileCheck2 className="size-4 text-sky-700 shrink-0" /> رسید پرداخت بارگذاری شده و در انتظار بررسی شماست. پس از تأیید، پلن به‌صورت خودکار و فقط یک‌بار فعال می‌شود.</div>
              )}
              {detail.invoice.status === "rejected" && (
                <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 text-xs"><strong>دلیل رد قبلی:</strong> {detail.invoice.rejectionReason || "—"}</div>
              )}
              {detail.duplicates?.length > 0 && (
                <div className="rounded-lg border border-amber-500/50 bg-amber-500/10 p-3 text-xs space-y-1">
                  <div className="flex items-center gap-1.5 font-semibold text-amber-800"><AlertTriangle className="size-4" /> هشدار: تصویر این رسید (SHA-256 یکسان) در فاکتورهای دیگری نیز استفاده شده است</div>
                  <ul className="list-disc pr-5 space-y-0.5 text-amber-900">
                    {detail.duplicates.map((d: any) => (
                      <li key={d.id}>{d.tenant?.name} — فاکتور <span className="font-mono" dir="ltr">{d.invoiceNumber || d.id.slice(-8)}</span> ({STATUS[d.status]?.label || d.status})</li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Action bar */}
              <div className="flex flex-wrap gap-2 print:hidden">
                {detail.invoice.status !== "paid" && (
                  <>
                    <Button size="sm" onClick={() => openAction("approve")} className="gap-1.5"><CheckCircle2 className="size-4" /> تأیید پرداخت و فعال‌سازی</Button>
                    <Button size="sm" variant="outline" className="gap-1.5 text-rose-700 border-rose-500/30" onClick={() => openAction("reject")} disabled={detail.invoice.status === "pending_payment"}><XCircle className="size-4" /> رد رسید</Button>
                    <Button size="sm" variant="outline" className="gap-1.5" onClick={() => openAction("request_receipt")}><Send className="size-4" /> درخواست رسید جدید</Button>
                    {detail.invoice.status !== "expired" && <Button size="sm" variant="outline" className="gap-1.5 text-muted-foreground" onClick={() => openAction("expire")}><Ban className="size-4" /> منقضی کردن</Button>}
                  </>
                )}
              </div>

              <div className="grid lg:grid-cols-5 gap-4">
                {/* Receipt image */}
                <div className="lg:col-span-2 space-y-2">
                  <div className="rounded-xl border bg-muted/30 overflow-hidden">
                    <div className="flex items-center justify-between gap-1 px-2 py-1.5 border-b bg-background">
                      <span className="text-[11px] font-medium">تصویر رسید</span>
                      {detail.invoice.receiptFile && (
                        <div className="flex items-center gap-0.5">
                          <Button size="icon" variant="ghost" className="size-7" onClick={() => setZoom((z) => Math.max(0.5, +(z - 0.25).toFixed(2)))} title="کوچک‌تر" aria-label="کوچک‌تر"><ZoomOut className="size-3.5" /></Button>
                          <Button size="icon" variant="ghost" className="size-7" onClick={() => setZoom((z) => Math.min(3, +(z + 0.25).toFixed(2)))} title="بزرگ‌تر" aria-label="بزرگ‌تر"><ZoomIn className="size-3.5" /></Button>
                          <Button size="icon" variant="ghost" className="size-7" onClick={() => setRotate((r) => (r + 90) % 360)} title="چرخش" aria-label="چرخش"><RotateCw className="size-3.5" /></Button>
                          <a href={`${detail.invoice.receiptUrl}`} target="_blank" rel="noreferrer" className="inline-flex size-7 items-center justify-center rounded-md hover:bg-accent" title="باز کردن اندازه کامل" aria-label="باز کردن اندازه کامل"><ExternalLink className="size-3.5" /></a>
                        </div>
                      )}
                    </div>
                    <div tabIndex={0} aria-label="تصویر رسید پرداخت" className="h-72 overflow-auto flex items-center justify-center p-2">
                      {detail.invoice.receiptFile ? (
                        <img
                          src={`${detail.invoice.receiptUrl}?v=${encodeURIComponent(detail.invoice.receiptUploadedAt || detail.invoice.updatedAt || "")}`}
                          alt={`رسید پرداخت فاکتور ${detail.invoice.invoiceNumber || detail.invoice.id}`}
                          className="max-w-full rounded transition-transform"
                          style={{ transform: `rotate(${rotate}deg) scale(${zoom})` }}
                        />
                      ) : (
                        <div className="text-center text-xs text-muted-foreground space-y-1">
                          <Receipt className="size-8 mx-auto opacity-40" />
                          <div>هنوز رسیدی بارگذاری نشده است</div>
                        </div>
                      )}
                    </div>
                  </div>
                  {detail.invoice.receiptFile && (
                    <a href={`${detail.invoice.receiptUrl}?download=1`} className="inline-flex items-center gap-1.5 text-xs text-primary hover:underline"><Download className="size-3.5" /> دانلود تصویر رسید</a>
                  )}
                </div>

                {/* Details */}
                <div className="lg:col-span-3 space-y-3">
                  <div className="rounded-lg border p-4 space-y-1.5 text-xs">
                    <div className="flex justify-between gap-2"><span className="text-muted-foreground">شماره فاکتور</span><span className="font-mono" dir="ltr">{detail.invoice.invoiceNumber || `INV-${detail.invoice.id.slice(-8).toUpperCase()}`}</span></div>
                    <div className="flex justify-between gap-2"><span className="text-muted-foreground">کسب‌وکار</span><span>{detail.invoice.tenant.name} ({detail.invoice.tenant.slug})</span></div>
                    <div className="flex justify-between gap-2"><span className="text-muted-foreground">پلن (snapshot)</span><span>{detail.snapshot?.name || detail.invoice.plan?.name} — {detail.snapshot?.code || detail.invoice.plan?.code}</span></div>
                    <div className="flex justify-between gap-2"><span className="text-muted-foreground">دوره</span><span>{formatDate(detail.invoice.periodStart)} تا {formatDate(detail.invoice.periodEnd)} ({toFa(detail.invoice.months || 1)} ماه، {detail.invoice.billingCycle})</span></div>
                    <div className="flex justify-between gap-2"><span className="text-muted-foreground">جمع جزء</span><span className="font-mono">{formatCurrencyAmount(detail.invoice.subtotal || 0, currency)}</span></div>
                    <div className="flex justify-between gap-2"><span className="text-muted-foreground">مالیات (۹٪)</span><span className="font-mono">{formatCurrencyAmount(detail.invoice.tax || 0, currency)}</span></div>
                    <div className="flex justify-between gap-2 font-bold border-t pt-1.5"><span>مبلغ قابل پرداخت</span><span className="font-mono">{formatCurrencyAmount(detail.invoice.amount, currency)}</span></div>
                    <div className="flex justify-between gap-2"><span className="text-muted-foreground">مهلت پرداخت</span><span>{detail.invoice.expiresAt ? formatDate(detail.invoice.expiresAt) : "—"}</span></div>
                    <div className="flex justify-between gap-2"><span className="text-muted-foreground">کارت نمایش داده‌شده</span><span className="font-mono" dir="ltr">{detail.invoice.displayedCardMasked || "—"}</span></div>
                    {detail.invoice.paidAt && <div className="flex justify-between gap-2"><span className="text-muted-foreground">زمان تأیید</span><span>{formatDate(detail.invoice.paidAt)}</span></div>}
                  </div>

                  <div className="rounded-lg border p-4 space-y-2 text-xs">
                    <div className="font-semibold text-[13px]">اطلاعات اعلامی پرداخت‌کننده</div>
                    <div className="grid grid-cols-2 gap-2">
                      <div className="rounded bg-muted/50 p-2"><div className="text-muted-foreground text-[10px]">شماره پیگیری / مرجع</div><div className="font-mono mt-0.5 break-all" dir="ltr">{detail.invoice.trackingNumber || detail.invoice.paymentRef || "—"}</div></div>
                      <div className="rounded bg-muted/50 p-2"><div className="text-muted-foreground text-[10px]">۴ رقم آخر کارت پرداخت‌کننده</div><div className="font-mono mt-0.5" dir="ltr">{detail.invoice.payerCardLast4 || "—"}</div></div>
                      <div className="rounded bg-muted/50 p-2"><div className="text-muted-foreground text-[10px]">تاریخ پرداخت اعلامی</div><div className="mt-0.5">{detail.invoice.paymentDate ? formatDate(detail.invoice.paymentDate) : "—"}</div></div>
                      <div className="rounded bg-muted/50 p-2"><div className="text-muted-foreground text-[10px]">تلاش‌های بارگذاری</div><div className="mt-0.5">{toFa(detail.invoice.receiptAttempts || 0)}</div></div>
                    </div>
                    {detail.invoice.note && <div className="text-muted-foreground">یادداشت داخلی: <span className="text-foreground">{detail.invoice.note}</span></div>}
                  </div>

                  {detail.snapshot && (
                    <div className="rounded-lg border p-4 text-xs space-y-1.5">
                      <div className="font-semibold text-[13px]">مشخصات پلن در زمان خرید (تغییرناپذیر)</div>
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                        <div>قیمت: <strong>{formatCurrencyAmount(detail.snapshot.price, currency)}</strong></div>
                        <div>دوره: <strong>{detail.snapshot.billingPeriod}</strong></div>
                        <div>پیام/ماه: <strong>{formatNumber(detail.snapshot.messageLimit)}</strong></div>
                        <div>گفتگو/ماه: <strong>{formatNumber(detail.snapshot.conversationLimit)}</strong></div>
                        <div>توکن/ماه: <strong>{formatNumber(detail.snapshot.tokenLimit)}</strong></div>
                        <div>منابع دانش: <strong>{detail.snapshot.knowledgeItemsLimit === -1 ? "نامحدود" : formatNumber(detail.snapshot.knowledgeItemsLimit)}</strong></div>
                      </div>
                      <div className="flex flex-wrap gap-1 pt-1">
                        {Object.entries(detail.snapshot.featureFlags || {}).filter(([, v]) => v).map(([k]) => <Badge key={k} variant="outline" className="text-[9px]">{k}</Badge>)}
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Timeline */}
              <div className="grid md:grid-cols-2 gap-3">
                <div className="rounded-lg border p-3">
                  <div className="font-semibold text-xs mb-2 flex items-center gap-1.5"><History className="size-3.5" /> تاریخچه وضعیت فاکتور</div>
                  <ol className="space-y-2 border-r pr-3 mr-1">
                    {(detail.events || []).map((e: any) => (
                      <li key={e.id} className="relative text-[11px]">
                        <span className="absolute -right-[17px] top-1 size-2 rounded-full bg-primary border-2 border-background" />
                        <div className="flex justify-between gap-2"><span className="font-medium">{({ created: "ایجاد فاکتور", receipt_uploaded: "بارگذاری رسید", approved: "تأیید پرداخت", rejected: "رد رسید", expired: "انقضا", receipt_requested: "درخواست رسید جدید", note: "یادداشت" } as any)[e.type] || e.type}</span><span className="text-muted-foreground">{formatDate(e.createdAt)}</span></div>
                        {e.message && <div className="text-muted-foreground mt-0.5">{e.message}</div>}
                      </li>
                    ))}
                    {(detail.events || []).length === 0 && <li className="text-muted-foreground">رویدادی ثبت نشده است.</li>}
                  </ol>
                </div>
                <div className="rounded-lg border p-3">
                  <div className="font-semibold text-xs mb-2">گزارش حسابرسی (Audit)</div>
                  <div className="space-y-1.5 max-h-56 overflow-y-auto scroll-area">
                    {(detail.audit || []).map((a: any) => (
                      <div key={a.id} className="rounded border p-2 text-[10px]">
                        <div className="flex justify-between gap-2"><span className="font-medium font-mono" dir="ltr">{a.action}</span><span className="text-muted-foreground">{formatDate(a.createdAt)} · {a.actorEmail || "—"}</span></div>
                        <div className="text-muted-foreground font-mono break-all mt-0.5" dir="ltr">after: {String(a.afterJson || "{}").slice(0, 300)}</div>
                      </div>
                    ))}
                    {(detail.audit || []).length === 0 && <div className="text-xs text-muted-foreground">رکوردی ثبت نشده است.</div>}
                  </div>
                </div>
              </div>
            </div>
          ) : <p className="text-sm text-muted-foreground">جزئیات یافت نشد.</p>}
        </DialogContent>
      </Dialog>

      {/* Action dialog */}
      <Dialog open={!!actionDialog} onOpenChange={(o) => { if (!o) setActionDialog(null); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {actionDialog === "approve" ? "تأیید پرداخت و فعال‌سازی پلن" : actionDialog === "reject" ? "رد رسید پرداخت" : actionDialog === "expire" ? "منقضی کردن فاکتور" : "درخواست رسید جدید"}
            </DialogTitle>
            <DialogDescription>
              {actionDialog === "approve" && "با تأیید، پلن ثبت‌شده در snapshot فاکتور فعال می‌شود. این عملیات idempotent است و در صورت کلیک/درخواست هم‌زمان، پلن فقط یک‌بار فعال یا تمدید می‌شود."}
              {actionDialog === "reject" && "دلیل رد برای مالک کسب‌وکار ارسال می‌شود و او می‌تواند رسید جدید بارگذاری کند."}
              {actionDialog === "expire" && "فاکتور منقضی می‌شود و امکان بارگذاری رسید برای آن بسته می‌شود."}
              {actionDialog === "request_receipt" && "وضعیت فاکتور به در انتظار پرداخت برمی‌گردد تا مالک بتواند رسید جدید بارگذاری کند."}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            {actionDialog === "approve" && (
              <>
                <div className="space-y-1.5"><Label htmlFor="action-payment-ref">کد/شماره پیگیری پرداخت (اختیاری)</Label><Input id="action-payment-ref" dir="ltr" value={actionPaymentRef} onChange={(e) => setActionPaymentRef(e.target.value)} placeholder="شماره پیگیری بانکی" /></div>
                <div className="space-y-1.5"><Label htmlFor="action-note">یادداشت داخلی (اختیاری)</Label><Textarea id="action-note" rows={2} value={actionNote} onChange={(e) => setActionNote(e.target.value)} placeholder="یادداشت برای حسابرسی…" /></div>
              </>
            )}
            {actionDialog === "reject" && (
              <>
                <div className="space-y-1.5">
                  <Label htmlFor="reject-reason">دلیل رد رسید *</Label>
                  <Textarea id="reject-reason" rows={3} value={actionReason} onChange={(e) => setActionReason(e.target.value)} placeholder="دلیل رد را بنویسید…" />
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {REJECT_TEMPLATES.map((t) => (
                    <button key={t} type="button" onClick={() => setActionReason(t)} className="text-[11px] rounded-full border px-2.5 py-1 hover:bg-accent text-right">{t}</button>
                  ))}
                </div>
              </>
            )}
            {actionDialog === "request_receipt" && (
              <div className="space-y-1.5">
                <Label htmlFor="request-message">پیام به کسب‌وکار (اختیاری)</Label>
                <Textarea id="request-message" rows={3} value={actionMessage} onChange={(e) => setActionMessage(e.target.value)} placeholder="لطفاً تصویر رسید جدید بارگذاری کنید…" />
              </div>
            )}
            {(actionDialog === "expire" || actionDialog === "reject") && (
              <div className="space-y-1.5"><Label htmlFor="action-note2">یادداشت داخلی (اختیاری)</Label><Textarea id="action-note2" rows={2} value={actionNote} onChange={(e) => setActionNote(e.target.value)} /></div>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setActionDialog(null)}>انصراف</Button>
            <Button onClick={runAction} disabled={busy} variant={actionDialog === "reject" ? "destructive" : "default"} className="gap-1.5">
              {busy && <Loader2 className="size-4 animate-spin" />}
              {actionDialog === "approve" ? "تأیید و فعال‌سازی" : actionDialog === "reject" ? "رد رسید" : actionDialog === "expire" ? "منقضی کن" : "ارسال درخواست"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
