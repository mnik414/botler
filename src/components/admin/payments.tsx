"use client";
import * as React from "react";
import { useAsync, ErrorState, SectionCard, StatCard } from "./shared";
import { api } from "@/lib/api-client";
import { formatToman, formatNumber, formatDate, toFa } from "@/lib/format";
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
import { Receipt, CheckCircle2, Clock, XCircle, Wallet, Download, Eye, Search, Printer, Loader2 } from "lucide-react";
import { toast } from "sonner";

interface AdminInvoice {
  id: string; amount: number; subtotal?: number; tax?: number; status: string; periodStart: string; periodEnd: string;
  createdAt: string; paidAt?: string | null; paymentRef?: string; note?: string; paymentProvider?: string;
  confirmedBy?: string; confirmedAt?: string | null; billingCycle?: string; months?: number; currency?: string;
  tenant: { id: string; name: string; slug: string; accentColor: string };
  plan: { id: string; name: string; code: string; priceMonthly: number } | null;
}
const INVOICE_STATUS: Record<string, { label: string; color: string; icon: any }> = {
  paid: { label: "پرداخت‌شده", color: "bg-emerald-500/15 text-emerald-600 border-emerald-500/30", icon: CheckCircle2 },
  pending: { label: "در انتظار", color: "bg-amber-500/15 text-amber-600 border-amber-500/30", icon: Clock },
  failed: { label: "ناموفق", color: "bg-rose-500/15 text-rose-600 border-rose-500/30", icon: XCircle },
};

export function AdminPayments() {
  const [statusFilter, setStatusFilter] = React.useState("all");
  const [query, setQuery] = React.useState("");
  const [actionTarget, setActionTarget] = React.useState<AdminInvoice | null>(null);
  const [action, setAction] = React.useState<"mark_paid" | "mark_failed" | "mark_pending">("mark_paid");
  const [paymentRef, setPaymentRef] = React.useState("");
  const [note, setNote] = React.useState("");
  const [submitting, setSubmitting] = React.useState(false);
  const [detailId, setDetailId] = React.useState<string | null>(null);
  const [detail, setDetail] = React.useState<{ invoice: any; audit: any[] } | null>(null);
  const [detailLoading, setDetailLoading] = React.useState(false);

  const qs = new URLSearchParams({ status: statusFilter });
  if (query.trim()) qs.set("q", query.trim());
  const { data, loading, error, reload } = useAsync<AdminInvoice[]>(() => api(`/api/admin/invoices?${qs.toString()}`), [statusFilter, query]);

  const openAction = (inv: AdminInvoice, act: "mark_paid" | "mark_failed" | "mark_pending") => {
    setActionTarget(inv); setAction(act); setPaymentRef(inv.paymentRef || ""); setNote(inv.note || "");
  };

  const submitAction = async () => {
    if (!actionTarget) return;
    setSubmitting(true);
    try {
      const res = await api<any>(`/api/admin/invoices/${actionTarget.id}`, { method: "PATCH", body: JSON.stringify({ action, paymentRef, note }) });
      toast.success(res.message || "وضعیت فاکتور به‌روزرسانی شد.");
      setActionTarget(null);
      reload();
    } catch (e: any) { toast.error(e.message || "خطا در به‌روزرسانی فاکتور"); }
    finally { setSubmitting(false); }
  };

  const openDetail = async (id: string) => {
    setDetailId(id); setDetail(null); setDetailLoading(true);
    try { setDetail(await api(`/api/admin/invoices/${id}`)); }
    catch (e: any) { toast.error(e.message || "خطا در دریافت جزئیات"); }
    finally { setDetailLoading(false); }
  };

  if (loading) return <div className="space-y-4"><Card className="p-4"><Skeleton className="h-10 w-full" /></Card><Card className="p-0"><Skeleton className="h-96 w-full" /></Card></div>;
  if (error || !data) return <ErrorState message={error || "اطلاعات یافت نشد"} onReload={reload} />;

  const filtered = data;
  const totalPaid = filtered.filter((i) => i.status === "paid").reduce((s, i) => s + i.amount, 0);
  const totalPending = filtered.filter((i) => i.status === "pending").reduce((s, i) => s + i.amount, 0);
  const totalFailed = filtered.filter((i) => i.status === "failed").reduce((s, i) => s + i.amount, 0);
  const paidCount = filtered.filter((i) => i.status === "paid").length;

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="درآمد جمع‌شده" value={formatToman(totalPaid)} hint={`${formatNumber(paidCount)} صورتحساب پرداخت‌شده`} icon={<Wallet className="size-4" />} accent="primary" />
        <StatCard label="در انتظار پرداخت" value={formatToman(totalPending)} hint="نیازمند بررسی و تأیید" icon={<Clock className="size-4" />} accent="amber" />
        <StatCard label="ناموفق" value={formatToman(totalFailed)} hint="پرداخت‌های ناموفق" icon={<XCircle className="size-4" />} accent="pink" />
        <StatCard label="تعداد نتایج" value={formatNumber(filtered.length)} icon={<Receipt className="size-4" />} accent="teal" />
      </div>

      <Card className="p-3">
        <div className="flex flex-col sm:flex-row gap-2">
          <div className="relative flex-1">
            <Search className="size-4 absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="جستجو: نام کسب‌وکار، کد پیگیری، شماره فاکتور…" className="pr-8 h-9 text-sm" />
          </div>
          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger className="w-full sm:w-44 h-9"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">همه وضعیت‌ها</SelectItem>
              <SelectItem value="paid">پرداخت‌شده</SelectItem>
              <SelectItem value="pending">در انتظار</SelectItem>
              <SelectItem value="failed">ناموفق</SelectItem>
            </SelectContent>
          </Select>
          <a href="/api/admin/export?type=invoices" className="inline-flex items-center justify-center gap-1.5 h-9 px-3 rounded-md border text-xs hover:bg-accent"><Download className="size-3.5" /> خروجی CSV</a>
        </div>
      </Card>

      <SectionCard title="صورتحساب‌ها و پرداخت‌ها" description={`${formatNumber(filtered.length)} صورتحساب — تأیید پرداخت، اعمال پلن و ثبت در audit log`}>
        <div className="max-h-[60vh] overflow-y-auto scroll-area">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>کسب‌وکار</TableHead>
                <TableHead>پلن</TableHead>
                <TableHead>وضعیت</TableHead>
                <TableHead className="text-left">مبلغ</TableHead>
                <TableHead className="text-left hidden md:table-cell">کد پیگیری</TableHead>
                <TableHead className="text-left hidden lg:table-cell">تاریخ صدور</TableHead>
                <TableHead className="text-left">عملیات</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.map((inv) => {
                const st = INVOICE_STATUS[inv.status] || { label: inv.status, color: "", icon: Receipt };
                return (
                  <TableRow key={inv.id}>
                    <TableCell>
                      <div className="flex items-center gap-2">
                        <span className="size-2.5 rounded-full shrink-0" style={{ background: inv.tenant.accentColor }} />
                        <div className="min-w-0">
                          <div className="font-medium text-sm truncate">{inv.tenant.name}</div>
                          <div className="text-[11px] text-muted-foreground font-mono">{inv.tenant.slug} · INV-{inv.id.slice(-6).toUpperCase()}</div>
                        </div>
                      </div>
                    </TableCell>
                    <TableCell><Badge variant="secondary" className="text-[10px] font-mono">{inv.plan?.code || "—"}</Badge></TableCell>
                    <TableCell><span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] ${st.color}`}><st.icon className="size-3" />{st.label}</span></TableCell>
                    <TableCell className="text-left font-mono text-xs font-bold">{formatToman(inv.amount)}</TableCell>
                    <TableCell className="text-left text-xs text-muted-foreground hidden md:table-cell font-mono">{inv.paymentRef || "—"}</TableCell>
                    <TableCell className="text-left text-xs text-muted-foreground hidden lg:table-cell">{formatDate(inv.createdAt)}</TableCell>
                    <TableCell>
                      <div className="flex items-center gap-1 flex-wrap">
                        <Button size="sm" variant="ghost" className="h-7 px-2 gap-1 text-xs" onClick={() => openDetail(inv.id)}><Eye className="size-3.5" /> جزئیات</Button>
                        {inv.status !== "paid" && <Button size="sm" className="h-7 px-2 gap-1 text-xs" onClick={() => openAction(inv, "mark_paid")}><CheckCircle2 className="size-3.5" /> تأیید پرداخت</Button>}
                        {inv.status !== "failed" && <Button size="sm" variant="outline" className="h-7 px-2 gap-1 text-xs" onClick={() => openAction(inv, "mark_failed")}><XCircle className="size-3.5" /> ناموفق</Button>}
                        {inv.status !== "pending" && <Button size="sm" variant="outline" className="h-7 px-2 text-xs" onClick={() => openAction(inv, "mark_pending")}>در انتظار</Button>}
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })}
              {filtered.length === 0 && <TableRow><TableCell colSpan={7} className="text-center text-sm text-muted-foreground py-10">صورتحسابی یافت نشد</TableCell></TableRow>}
            </TableBody>
          </Table>
        </div>
      </SectionCard>

      {/* Action dialog */}
      <Dialog open={!!actionTarget} onOpenChange={(o) => { if (!o) setActionTarget(null); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{action === "mark_paid" ? "تأیید پرداخت و فعال‌سازی پلن" : action === "mark_failed" ? "ثبت پرداخت ناموفق" : "بازگردانی به در انتظار"}</DialogTitle>
            <DialogDescription>
              فاکتور {actionTarget ? `INV-${actionTarget.id.slice(-6).toUpperCase()} برای ${actionTarget.tenant.name} به مبلغ ${formatToman(actionTarget.amount)}` : ""} — این عملیات در audit log ثبت می‌شود.
              {action === "mark_paid" && " با تأیید پرداخت، پلن فاکتور روی اشتراک کسب‌وکار اعمال و وضعیت آن فعال می‌شود."}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5"><Label>کد پیگیری پرداخت (paymentRef)</Label><Input dir="ltr" value={paymentRef} onChange={(e) => setPaymentRef(e.target.value)} placeholder="شماره پیگیری بانکی / هش تراکنش" /></div>
            <div className="space-y-1.5"><Label>یادداشت (note)</Label><Textarea rows={3} value={note} onChange={(e) => setNote(e.target.value)} placeholder="توضیح داخلی برای حسابرسی…" /></div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setActionTarget(null)}>انصراف</Button>
            <Button onClick={submitAction} disabled={submitting} className="gap-1.5">{submitting && <Loader2 className="size-4 animate-spin" />} ثبت</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Detail dialog */}
      <Dialog open={!!detailId} onOpenChange={(o) => { if (!o) { setDetailId(null); setDetail(null); } }}>
        <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto scroll-area">
          <DialogHeader>
            <DialogTitle className="flex items-center justify-between gap-2"><span>جزئیات فاکتور</span>{detail?.invoice && <Button size="sm" variant="outline" className="gap-1.5 print:hidden" onClick={() => window.print()}><Printer className="size-3.5" /> چاپ / PDF</Button>}</DialogTitle>
          </DialogHeader>
          {detailLoading ? <div className="space-y-2"><Skeleton className="h-24 w-full" /><Skeleton className="h-32 w-full" /></div> : detail?.invoice ? (
            <div className="space-y-4 text-sm">
              <div className="rounded-lg border p-4 space-y-1.5">
                <div className="flex justify-between"><span className="text-muted-foreground">شماره فاکتور</span><span className="font-mono" dir="ltr">INV-{detail.invoice.id.slice(-8).toUpperCase()}</span></div>
                <div className="flex justify-between"><span className="text-muted-foreground">کسب‌وکار</span><span>{detail.invoice.tenant.name} ({detail.invoice.tenant.slug})</span></div>
                <div className="flex justify-between"><span className="text-muted-foreground">پلن</span><span>{detail.invoice.plan?.name} — {detail.invoice.plan?.code}</span></div>
                <div className="flex justify-between"><span className="text-muted-foreground">دوره</span><span>{formatDate(detail.invoice.periodStart)} تا {formatDate(detail.invoice.periodEnd)} ({toFa(detail.invoice.months || 1)} ماه، {detail.invoice.billingCycle})</span></div>
                <div className="flex justify-between"><span className="text-muted-foreground">جمع جزء</span><span className="font-mono">{formatToman(detail.invoice.subtotal || 0)}</span></div>
                <div className="flex justify-between"><span className="text-muted-foreground">مالیات</span><span className="font-mono">{formatToman(detail.invoice.tax || 0)}</span></div>
                <div className="flex justify-between font-bold border-t pt-1.5"><span>مبلغ کل</span><span className="font-mono">{formatToman(detail.invoice.amount)}</span></div>
                {detail.invoice.usdtAmount && <div className="flex justify-between text-xs text-muted-foreground"><span>معادل USDT</span><span dir="ltr">{toFa(detail.invoice.usdtAmount)} USDT (نرخ {formatNumber(Math.round(detail.invoice.usdtRate || 0))})</span></div>}
                <div className="flex justify-between"><span className="text-muted-foreground">وضعیت</span><span>{INVOICE_STATUS[detail.invoice.status]?.label || detail.invoice.status}</span></div>
                <div className="flex justify-between"><span className="text-muted-foreground">کد پیگیری</span><span className="font-mono" dir="ltr">{detail.invoice.paymentRef || "—"}</span></div>
                <div className="flex justify-between"><span className="text-muted-foreground">روش پرداخت</span><span>{detail.invoice.paymentProvider || "manual"}</span></div>
                {detail.invoice.paidAt && <div className="flex justify-between"><span className="text-muted-foreground">زمان پرداخت</span><span>{formatDate(detail.invoice.paidAt)}</span></div>}
                {detail.invoice.note && <div><span className="text-muted-foreground">یادداشت: </span>{detail.invoice.note}</div>}
                {detail.invoice.confirmedBy && <div className="flex justify-between text-xs text-muted-foreground"><span>تأییدکننده (ID)</span><span className="font-mono" dir="ltr">{detail.invoice.confirmedBy}</span></div>}
              </div>
              <div>
                <h4 className="font-semibold text-xs mb-2">تاریخچه تغییرات (Audit)</h4>
                {detail.audit.length === 0 ? <p className="text-xs text-muted-foreground">رکوردی ثبت نشده است.</p> : (
                  <div className="space-y-1.5">
                    {detail.audit.map((a) => (
                      <div key={a.id} className="rounded border p-2 text-[11px]">
                        <div className="flex justify-between gap-2"><span className="font-medium">{a.action}</span><span className="text-muted-foreground">{formatDate(a.createdAt)}</span></div>
                        <div className="text-muted-foreground font-mono break-all" dir="ltr">after: {a.afterJson}</div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ) : <p className="text-sm text-muted-foreground">در حال بارگذاری…</p>}
        </DialogContent>
      </Dialog>
    </div>
  );
}
