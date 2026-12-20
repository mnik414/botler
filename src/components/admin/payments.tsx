"use client";
import * as React from "react";
import { useAsync, ErrorState, SectionCard, StatCard } from "./shared";
import { api, type Plan } from "@/lib/api-client";
import { formatDate, formatNumber, toFa } from "@/lib/format";
import { formatCurrencyAmount } from "@/lib/plans";
import { InvoiceDetailDialog, INVOICE_STATUS } from "./invoice-detail-dialog";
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
  Receipt, CheckCircle2, Clock, XCircle, Wallet, Download, Eye, Search, Loader2, RefreshCw, FileCheck2,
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
                const st = INVOICE_STATUS[inv.status] || { label: inv.status, color: "", icon: Receipt };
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

      <InvoiceDetailDialog
        open={!!detailId}
        onClose={() => { setDetailId(null); setDetail(null); }}
        detail={detail}
        detailId={detailId}
        loading={detailLoading}
        currency={currency}
        rotate={rotate}
        setRotate={setRotate}
        zoom={zoom}
        setZoom={setZoom}
        onRefresh={() => { if (detailId) loadDetail(detailId); }}
        onAction={openAction}
      />

      {/* Action dialog */}
      <Dialog open={!!actionDialog} onOpenChange={(o) => { if (!o) setActionDialog(null); }}>
        <DialogContent>
          <DialogHeader className="text-right sm:text-right">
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
