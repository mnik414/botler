"use client";
import * as React from "react";
import { useAsync, ErrorState, SectionCard, statusBadgeClass, statusLabel } from "./shared";
import { api } from "@/lib/api-client";
import { formatToman, formatNumber, formatDate, BUSINESS_TYPE_LABELS, toFa } from "@/lib/format";
import { formatPlanLimit } from "@/lib/plans";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { toast } from "sonner";
import { Search, Building2, Pause, Play, MessageSquare, BookOpen, Users, Eye, Trash2, RotateCcw, KeyRound, UserCheck, Clock, AlertTriangle, ExternalLink, ShieldCheck } from "lucide-react";

const STATUS_FILTERS = ["all", "active", "trial", "trial_expired", "suspended", "past_due", "canceled", "deleted"];
const STATUS_LABELS_FA: Record<string, string> = {
  all: "همه", active: "فعال", trial: "آزمایشی", trial_expired: "آزمایش منقضی", suspended: "معلق",
  past_due: "پرداخت معوق", canceled: "لغو شده", deleted: "حذف‌شده",
};

export function AdminTenants() {
  const { data, loading, error, reload, setData } = useAsync<any[]>(() => api("/api/tenants"), []);
  const [query, setQuery] = React.useState("");
  const [statusFilter, setStatusFilter] = React.useState("all");
  const [planFilter, setPlanFilter] = React.useState("all");
  const [detailId, setDetailId] = React.useState<string | null>(null);
  const [detail, setDetail] = React.useState<any | null>(null);
  const [detailLoading, setDetailLoading] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [plans, setPlans] = React.useState<any[]>([]);
  const [trialDays, setTrialDays] = React.useState("");

  React.useEffect(() => {
    api<any[]>("/api/plans").then(setPlans).catch(() => {});
    api<any>("/api/admin/settings").then((r) => {
      const days = r?.settings?.trialDays;
      if (typeof days === "number") setTrialDays(String(days));
    }).catch(() => {});
  }, []);

  const filtered = React.useMemo(() => {
    if (!data) return [];
    return data.filter((t) => {
      const st = t.effectiveStatus || t.status;
      const matchesQuery = !query || t.name.includes(query) || t.slug.includes(query) || (t.phone || "").includes(query);
      const matchesStatus = statusFilter === "all" || st === statusFilter;
      const matchesPlan = planFilter === "all" || t.plan?.code === planFilter;
      return matchesQuery && matchesStatus && matchesPlan;
    });
  }, [data, query, statusFilter, planFilter]);

  const patchTenant = async (t: any, body: any, msg: string) => {
    setBusy(true);
    try {
      await api(`/api/tenants/${t.id}`, { method: "PATCH", body: JSON.stringify(body) });
      toast.success(msg); reload();
      if (detailId === t.id) openDetail(t.id);
    } catch (e: any) { toast.error(e?.message || "خطا در عملیات"); } finally { setBusy(false); }
  };

  const openDetail = async (id: string) => {
    setDetailId(id); setDetailLoading(true);
    try { setDetail(await api(`/api/admin/tenants/${id}`)); }
    catch (e: any) { toast.error(e.message || "خطا در دریافت جزئیات"); setDetail(null); }
    finally { setDetailLoading(false); }
  };

  const verifyOwnerEmail = async (tenantId: string) => {
    setBusy(true);
    try {
      const r = await api<{ message?: string }>(`/api/admin/tenants/${tenantId}/verify-email`, { method: "POST", body: JSON.stringify({}) });
      toast.success(r.message || "ایمیل کسب‌وکار تأیید شد.");
      reload();
      if (detailId === tenantId) await openDetail(tenantId);
    } catch (e: any) { toast.error(e?.message || "خطا در تأیید ایمیل"); } finally { setBusy(false); }
  };

  const impersonate = async (tenantId: string) => {
    if (!window.confirm("حالت پشتیبانی (جعل هویت موقت ۱۵ دقیقه‌ای با ثبت در audit log) فعال شود؟")) return;
    try {
      await api("/api/admin/impersonate", { method: "POST", body: JSON.stringify({ tenantId }) });
      toast.success("حالت پشتیبانی فعال شد؛ در حال انتقال به داشبورد کسب‌وکار…");
      window.location.href = "/?view=dashboard";
    } catch (e: any) { toast.error(e.message || "خطا"); }
  };

  if (loading) return <div className="space-y-4"><Card className="p-4"><Skeleton className="h-10 w-full" /></Card><Card className="p-0"><Skeleton className="h-96 w-full" /></Card></div>;
  if (error || !data) return <ErrorState message={error || "اطلاعات یافت نشد"} onReload={reload} />;

  return (
    <div className="space-y-4">
      <Card className="p-3 flex flex-wrap gap-2">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="size-4 absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="جستجو نام، اسلاگ یا تلفن…" className="pr-8 h-9 text-sm" />
        </div>
        <Select value={statusFilter} onValueChange={setStatusFilter}>
          <SelectTrigger className="w-40 h-9"><SelectValue /></SelectTrigger>
          <SelectContent>{STATUS_FILTERS.map((s) => <SelectItem key={s} value={s}>{STATUS_LABELS_FA[s]}</SelectItem>)}</SelectContent>
        </Select>
        <Select value={planFilter} onValueChange={setPlanFilter}>
          <SelectTrigger className="w-36 h-9"><SelectValue /></SelectTrigger>
          <SelectContent><SelectItem value="all">همه پلن‌ها</SelectItem>{["trial", "starter", "growth", "business", "enterprise"].map((p) => <SelectItem key={p} value={p}>{p}</SelectItem>)}</SelectContent>
        </Select>
        <Button variant="outline" size="sm" onClick={reload}>تازه‌سازی</Button>
      </Card>

      <SectionCard title="کسب‌وکارها" description={`${formatNumber(filtered.length)} از ${formatNumber(data.length)} کسب‌وکار`}>
        <div className="max-h-[65vh] overflow-y-auto scroll-area">
          <Table>
            <TableHeader><TableRow>
              <TableHead>کسب‌وکار</TableHead><TableHead>وضعیت</TableHead><TableHead>پلن</TableHead>
              <TableHead className="hidden lg:table-cell">مصرف</TableHead><TableHead className="hidden md:table-cell">تاریخ عضویت</TableHead><TableHead>عملیات</TableHead>
            </TableRow></TableHeader>
            <TableBody>
              {filtered.map((t) => {
                const st = t.effectiveStatus || t.status;
                return (
                  <TableRow key={t.id} className={st === "deleted" ? "opacity-50" : ""}>
                    <TableCell>
                      <div className="flex items-center gap-2">
                        <span className="size-2.5 rounded-full shrink-0" style={{ background: t.accentColor }} />
                        <div className="min-w-0"><div className="font-medium text-sm truncate">{t.name}</div><div className="text-[10px] text-muted-foreground font-mono">{t.slug} · {BUSINESS_TYPE_LABELS[t.businessType] || t.businessType}</div></div>
                      </div>
                    </TableCell>
                    <TableCell><Badge variant="outline" className={`text-[10px] ${statusBadgeClass(st)}`}>{STATUS_LABELS_FA[st] || statusLabel(st)}</Badge></TableCell>
                    <TableCell className="text-xs">{t.plan?.name || "—"}</TableCell>
                    <TableCell className="hidden lg:table-cell text-[11px] text-muted-foreground">
                      {toFa(t._count?.conversations || 0)} گفتگو · {toFa(t._count?.leads || 0)} لید · {toFa(t._count?.knowledge || 0)} دانش
                    </TableCell>
                    <TableCell className="hidden md:table-cell text-[11px] text-muted-foreground">{formatDate(t.createdAt)}</TableCell>
                    <TableCell>
                      <div className="flex items-center gap-1 flex-wrap">
                        <Button size="sm" variant="outline" className="h-7 text-[10px] gap-1" onClick={() => openDetail(t.id)}><Eye className="size-3" /> جزئیات</Button>
                        {st === "suspended" ? (
                          <Button size="sm" variant="outline" className="h-7 text-[10px] gap-1" disabled={busy} onClick={() => patchTenant(t, { status: "active" }, "فعال شد")}><Play className="size-3" /> فعال‌سازی</Button>
                        ) : st !== "deleted" ? (
                          <Button size="sm" variant="outline" className="h-7 text-[10px] gap-1" disabled={busy} onClick={() => patchTenant(t, { status: "suspended" }, "معلق شد")}><Pause className="size-3" /> تعلیق</Button>
                        ) : null}
                        {st === "deleted" ? (
                          <Button size="sm" variant="outline" className="h-7 text-[10px] gap-1" disabled={busy} onClick={() => patchTenant(t, { deleted: false }, "بازیابی شد")}><RotateCcw className="size-3" /> بازیابی</Button>
                        ) : (
                          <Button size="sm" variant="ghost" className="h-7 text-[10px] gap-1 text-destructive" disabled={busy} onClick={() => { if (window.confirm("کسب‌وکار حذف نرم شود؟ قابل بازیابی است.")) patchTenant(t, { deleted: true }, "حذف نرم شد"); }}><Trash2 className="size-3" /> حذف</Button>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      </SectionCard>

      <Dialog open={!!detailId} onOpenChange={(o) => { if (!o) { setDetailId(null); setDetail(null); } }}>
        <DialogContent className="max-w-3xl max-h-[88vh] overflow-y-auto scroll-area">
          <DialogHeader>
            <DialogTitle>جزئیات کسب‌وکار</DialogTitle>
            <DialogDescription>{detail?.name} ({detail?.slug}) — نمای کامل وضعیت دانش، کانال‌ها، مصرف، فاکتورها و کاربران</DialogDescription>
          </DialogHeader>
          {detailLoading || !detail ? <div className="space-y-2"><Skeleton className="h-20 w-full" /><Skeleton className="h-40 w-full" /></div> : (
            <div className="space-y-4 text-xs">
              <div className="flex flex-wrap gap-2 items-center">
                <Badge variant="outline" className={statusBadgeClass(detail.effectiveStatus)}>{STATUS_LABELS_FA[detail.effectiveStatus] || detail.effectiveStatus}</Badge>
                <Badge variant="secondary">{detail.plan?.name || "بدون پلن"}</Badge>
                {detail.subscription?.status === "trial" && <Badge variant="outline">پایان آزمایش: {formatDate(detail.subscription.renewsAt)}</Badge>}
                {detail.planId && (
                  <Button size="sm" variant="ghost" className="h-7 text-[10px] gap-1" onClick={() => impersonate(detail.id)}><UserCheck className="size-3" /> ورود پشتیبانی (۱۵ دقیقه)</Button>
                )}
                {detail.planId && <Button size="sm" variant="outline" className="h-7 text-[10px] gap-1" onClick={() => openDetail(detail.id)}><KeyRound className="size-3" /> بازنشانی</Button>}
              </div>

              <div className="grid sm:grid-cols-2 gap-3">
                <div className="rounded-lg border p-3 space-y-2">
                  <div className="font-semibold">تغییر پلن و دوره آزمایشی</div>
                  <Select value={detail.plan?.id || ""} onValueChange={(v) => patchTenant(detail, { planId: v }, "پلن تغییر کرد")}>
                    <SelectTrigger className="h-8 text-xs"><SelectValue placeholder="انتخاب پلن" /></SelectTrigger>
                    <SelectContent>{plans.map((p) => <SelectItem key={p.id} value={p.id}>{p.name} ({p.code})</SelectItem>)}</SelectContent>
                  </Select>
                  <div className="flex gap-2 items-center">
                    <Input dir="ltr" type="number" min={1} max={365} className="h-8 w-20 text-xs" value={trialDays} onChange={(e) => setTrialDays(e.target.value)} />
                    <Button size="sm" variant="outline" className="h-8 text-[11px]" disabled={busy || !Number.isInteger(Number(trialDays)) || Number(trialDays) < 1 || Number(trialDays) > 365} onClick={() => patchTenant(detail, { extendTrialDays: Number(trialDays) }, "دوره آزمایشی تمدید شد")}>تمدید آزمایشی از امروز</Button>
                  </div>
                </div>
                <div className="rounded-lg border p-3 space-y-2">
                  <div className="font-semibold">مصرف و درآمد</div>
                  <div className="grid grid-cols-2 gap-1.5 text-[11px]">
                    <span>گفتگوها: {toFa(detail.recentConversations?.length || 0)} (اخیر)</span>
                    <span>توکن‌ها: {formatNumber(detail.totalTokens || 0)}</span>
                    <span>دانش: {toFa(detail.knowledge?.length || 0)} منبع</span>
                    <span>کاربران: {toFa(detail.users?.length || 0)}</span>
                    <span>مصرف پیام: {toFa(detail.subscription?.messageUsage || 0)} / {formatPlanLimit(detail.plan?.messageLimit)}</span>
                    <span>مصرف گفتگو: {toFa(detail.subscription?.conversationUsage || 0)} / {formatPlanLimit(detail.plan?.conversationLimit)}</span>
                  </div>
                  <div className="text-[11px] font-semibold mt-2">آخرین فاکتورها</div>
                  {(detail.invoices || []).slice(0, 4).map((inv: any) => (
                    <div key={inv.id} className="flex justify-between text-[10px]"><span>INV-{inv.id.slice(-6).toUpperCase()} · {inv.plan?.code} · {inv.status}</span><span>{formatToman(inv.amount)}</span></div>
                  ))}
                </div>
              </div>

              <div className="grid sm:grid-cols-2 gap-3">
                <div className="rounded-lg border p-3">
                  <div className="font-semibold mb-1.5 flex items-center gap-1"><BookOpen className="size-3.5" /> منابع دانش</div>
                  {(detail.knowledge || []).slice(0, 8).map((k: any) => (
                    <div key={k.id} className="flex justify-between gap-2 py-0.5 text-[11px]"><span className="truncate">{k.title}</span><span className={k.status === "failed" ? "text-rose-700" : "text-muted-foreground"}>{k.status}{k.status === "failed" && k.errorMessage ? `: ${k.errorMessage.slice(0, 40)}` : ""}</span></div>
                  ))}
                  {(detail.knowledge || []).length === 0 && <div className="text-muted-foreground">منبعی ثبت نشده است.</div>}
                </div>
                <div className="rounded-lg border p-3">
                  <div className="font-semibold mb-1.5 flex items-center gap-1"><MessageSquare className="size-3.5" /> کانال‌ها و سلامت</div>
                  {(detail.channelConnections || []).map((c: any) => (
                    <div key={c.id} className="flex justify-between gap-2 py-0.5 text-[11px]"><span>{c.platform} {c.handle}</span><span className={c.status === "connected" ? "text-emerald-700" : "text-rose-700"}>{c.status}{c.errorMessage ? `: ${c.errorMessage.slice(0, 40)}` : ""}</span></div>
                  ))}
                  {(detail.channelConnections || []).length === 0 && <div className="text-muted-foreground">کانالی متصل نشده است.</div>}
                  {(detail.widgetInstalls || []).map((w: any) => (
                    <div key={w.id} className="text-[10px] text-muted-foreground mt-1" dir="ltr">Widget seen on {w.origin} · {formatDate(w.lastSeenAt)}</div>
                  ))}
                  <div className="font-semibold mt-2 mb-1">آخرین اعلان‌ها/هشدارها</div>
                  {(detail.alerts || []).slice(0, 3).map((a: any) => <div key={a.id} className="text-[10px] text-amber-700">{a.title}: {a.message?.slice(0, 60)}</div>)}
                </div>
              </div>

              {(detail.users || []).some((u: any) => u.role === "business_owner" && !u.emailVerifiedAt) && (
                <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 flex items-center justify-between gap-2 flex-wrap">
                  <span className="text-[11px] text-amber-800">ایمیل مالک این کسب‌وکار هنوز تأیید نشده است. تأیید دستی معادل کلیک روی لینک تأیید ایمیل است و دوره آزمایشی تأییدشده را فعال می‌کند.</span>
                  <Button size="sm" variant="outline" className="h-7 text-[10px] gap-1" disabled={busy} onClick={() => verifyOwnerEmail(detail.id)}>
                    <ShieldCheck className="size-3" /> تأیید ایمیل کسب‌وکار
                  </Button>
                </div>
              )}

              <div className="rounded-lg border p-3">
                <div className="font-semibold mb-1.5 flex items-center gap-1"><Users className="size-3.5" /> کاربران</div>
                {(detail.users || []).map((u: any) => (
                  <div key={u.id} className="flex justify-between items-center gap-2 py-0.5 text-[11px]">
                    <span>{u.name} <span className="text-muted-foreground font-mono" dir="ltr">{u.email}</span></span>
                    <span className="flex items-center gap-1.5 text-muted-foreground">
                      {u.role} · {u.emailVerifiedAt ? "تأیید ایمیل ✓" : "تأیید نشده"} · {u.twoFactorEnabled ? "2FA ✓" : "بدون 2FA"}
                      {u.role === "business_owner" && !u.emailVerifiedAt && (
                        <Button size="sm" variant="outline" className="h-6 text-[10px] px-2 gap-1" disabled={busy} onClick={() => verifyOwnerEmail(detail.id)}>
                          <ShieldCheck className="size-3" /> تأیید ایمیل
                        </Button>
                      )}
                    </span>
                  </div>
                ))}
              </div>

              <div className="rounded-lg border p-3">
                <div className="font-semibold mb-1.5">آخرین گفتگوها</div>
                {(detail.recentConversations || []).map((c: any) => (
                  <div key={c.id} className="flex justify-between gap-2 py-0.5 text-[11px]"><span>{c.endUserName} · {c.channel} · {c.status}</span><span className="text-muted-foreground">{formatDate(c.updatedAt)} · {toFa(c.messageCount)} پیام · رضایت {c.satisfaction || "—"}</span></div>
                ))}
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
