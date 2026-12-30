"use client";
import * as React from "react";
import Link from "next/link";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import {
  Check, Sparkles, Zap, Crown, Building2, Loader2, Calendar, Coins, AlertTriangle, Star,
} from "lucide-react";
import { api, type Plan } from "@/lib/api-client";
import { toFa, formatNumber, formatDate } from "@/lib/format";
import { formatCurrencyAmount, formatPlanLimit, planLimitKind, FEATURE_FLAG_LABELS, BILLING_PERIOD_LABELS } from "@/lib/plans";
import { toast } from "sonner";
import { SectionCard, LoadingBlock, ErrorBlock, useAsync, KpiCard, pct } from "./shared";

const PLAN_TONES = ["from-emerald-500/15", "from-amber-500/15", "from-sky-500/15", "from-violet-500/15"];

const INVOICE_STATUS: Record<string, { label: string; cls: string }> = {
  pending_payment: { label: "در انتظار پرداخت", cls: "border-amber-500/30 text-amber-700" },
  pending: { label: "در انتظار پرداخت", cls: "border-amber-500/30 text-amber-700" },
  receipt_submitted: { label: "در انتظار بررسی رسید", cls: "border-sky-500/30 text-sky-700" },
  paid: { label: "پرداخت‌شده", cls: "border-emerald-500/30 text-emerald-700" },
  rejected: { label: "رسید ردشده", cls: "border-rose-500/30 text-rose-700" },
  expired: { label: "منقضی", cls: "border-zinc-500/30 text-zinc-600" },
  failed: { label: "ناموفق", cls: "border-rose-500/30 text-rose-700" },
};

export function BillingTab({ tenantId }: { tenantId: string }) {
  const tenantReq = useAsync<any>(() => api(`/api/tenants/${tenantId}`), [tenantId]);
  const plansReq = useAsync<Plan[]>(() => api("/api/plans"), []);
  const publicSettingsReq = useAsync<{ currency: string }>(() => api("/api/public/settings"), []);
  const invoicesReq = useAsync<any[]>(() => api(`/api/billing/invoices?tenantId=${tenantId}`), [tenantId]);
  const [creatingPlanId, setCreatingPlanId] = React.useState<string | null>(null);

  if (tenantReq.loading || plansReq.loading || publicSettingsReq.loading) return <LoadingBlock lines={4} />;
  if (tenantReq.error || !tenantReq.data) return <ErrorBlock message={tenantReq.error || undefined} onRetry={tenantReq.reload} />;
  if (plansReq.error || !plansReq.data) return <ErrorBlock message={plansReq.error || undefined} onRetry={plansReq.reload} />;

  const tenant = tenantReq.data;
  const subscription = tenant.subscription;
  const entitlements = tenant.planSnapshot || tenant.entitlements || (tenant.plan ? {
    name: tenant.plan.name, price: tenant.plan.priceMonthly, messageLimit: tenant.plan.messageLimit,
    conversationLimit: tenant.plan.conversationLimit, voiceMinutes: tenant.plan.voiceMinutes, tokenLimit: tenant.plan.tokenLimit,
  } : null);
  const plans = plansReq.data;
  const invoices = invoicesReq.data || [];
  const currency = publicSettingsReq.data?.currency || "toman";
  const currentPlanId = subscription?.planId || tenant.planId;

  const usage = subscription ? [
    { label: "پیام", used: subscription.messageUsage, limit: entitlements?.messageLimit ?? 0 },
    { label: "گفتگو", used: subscription.conversationUsage, limit: entitlements?.conversationLimit ?? 0 },
    { label: "دقیقه صوتی", used: subscription.voiceUsage, limit: entitlements?.voiceMinutes ?? 0 },
    { label: "توکن", used: subscription.tokenUsage, limit: entitlements?.tokenLimit ?? 0 },
  ] : [];
  const tokenLimitKind = planLimitKind(entitlements?.tokenLimit);

  const overWarnings = usage.filter((u) => u.limit > 0 && pct(u.used, u.limit) >= 80);

  const startCheckout = async (p: Plan) => {
    setCreatingPlanId(p.id);
    try {
      const r = await api<any>("/api/billing/checkout", {
        method: "POST",
        body: JSON.stringify({ tenantId, planId: p.id }),
      });
      toast.success(r.message || "فاکتور صادر شد؛ در حال انتقال به صفحه پرداخت…");
      window.location.assign(`/checkout/${r.invoiceId}`);
    } catch (e: any) {
      toast.error(e.message || "صدور فاکتور ممکن نشد");
      setCreatingPlanId(null);
    }
  };

  return (
    <div className="space-y-5">
      {overWarnings.length > 0 && (
        <div className="space-y-1.5">
          {overWarnings.map((u) => {
            const p = pct(u.used, u.limit);
            return <div key={u.label} className={`rounded-lg border p-2.5 text-xs flex items-center gap-2 ${p >= 100 ? "border-rose-500/30 bg-rose-500/10 text-rose-800" : "border-amber-500/30 bg-amber-500/10 text-amber-800"}`}><AlertTriangle className="size-4 shrink-0" /> {p >= 100 ? `سقف ${u.label} پر شده است.` : `مصرف ${u.label} به ${toFa(p)}٪ رسیده است.`}</div>;
          })}
        </div>
      )}

      {/* Current plan + Usage */}
      <div className="grid lg:grid-cols-3 gap-4">
        <Card className="lg:col-span-1 gap-0 py-0 bg-gradient-to-br from-primary/10 via-card to-card border-primary/30">
          <CardContent className="p-4 sm:p-6">
            <div className="flex items-center justify-between mb-3">
              <div className="text-xs text-muted-foreground">پلن فعلی</div>
              <Badge variant="secondary" className="text-[10px] gap-1">
                <Sparkles className="size-2.5" /> {subscription?.status === "active" ? "فعال" : subscription?.status === "trial" ? "دوره آزمایشی" : subscription?.status || "—"}
              </Badge>
            </div>
            <div className="flex items-center gap-2 mb-1">
              <div className="grid place-items-center size-10 rounded-xl bg-primary text-primary-foreground"><Crown className="size-5" /></div>
              <div className="text-2xl font-bold">{entitlements?.name || tenant.plan?.name || "—"}</div>
            </div>
            <div className="text-2xl font-bold tabular-nums mb-1">
              {entitlements?.price != null ? formatCurrencyAmount(entitlements.price, currency) : "—"}
              <span className="text-xs font-normal text-muted-foreground mr-1">/ {entitlements?.billingPeriod === "yearly" ? "سالانه" : entitlements?.billingPeriod === "quarterly" ? "سه‌ماهه" : entitlements?.billingPeriod === "custom" ? `${toFa(entitlements.customPeriodDays || 30)} روزه` : "ماهانه"}</span>
            </div>
            <div className="text-[11px] text-muted-foreground flex items-center gap-1 mt-2">
              <Calendar className="size-3" />
              {subscription?.status === "trial" ? "پایان دوره آزمایشی" : "تمدید بعدی"}: {subscription?.renewsAt ? formatDate(subscription.renewsAt) : "—"}
            </div>
            {tenant.pendingPlanSnapshot && (
              <div className="mt-2 rounded-lg border border-sky-500/30 bg-sky-500/10 p-2 text-[11px] text-sky-800">
                تنزل به پلن «{tenant.pendingPlanSnapshot.name}» در تاریخ {subscription?.renewsAt ? formatDate(subscription.renewsAt) : "تمدید"} فعال می‌شود.
              </div>
            )}
            {!subscription && <div className="mt-2 text-[11px] text-amber-700">هنوز اشتراکی ثبت نشده است.</div>}
          </CardContent>
        </Card>

        <SectionCard title="مصرف این دوره" description="نسبت به سقف پلن (بر اساس snapshot زمان خرید)" className="lg:col-span-2">
          <div className="grid sm:grid-cols-2 gap-4">
            {usage.map((u) => {
              const kind = planLimitKind(u.limit);
              const unlimited = kind === "unlimited";
              const disabled = kind === "disabled";
              const p = kind === "limited" ? pct(u.used, u.limit) : 0;
              return (
                <div key={u.label} className={disabled ? "opacity-70" : ""}>
                  <div className="flex items-center justify-between text-xs mb-1.5">
                    <span className="text-muted-foreground">{u.label}</span>
                    <span className="tabular-nums font-medium">{formatNumber(u.used)} / {unlimited ? "نامحدود" : disabled ? "غیرفعال" : formatNumber(u.limit)}</span>
                  </div>
                  <Progress value={kind === "limited" ? p : 0} className="h-2" />
                  <div className="text-[10px] text-muted-foreground mt-0.5">
                    {disabled ? "در پلن فعلی فعال نیست" : unlimited ? "بدون سقف" : `${toFa(p)}٪ استفاده`}
                  </div>
                </div>
              );
            })}
            {usage.length === 0 && <p className="text-sm text-muted-foreground">هنوز مصرفی ثبت نشده است.</p>}
          </div>
        </SectionCard>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">
        <KpiCard icon={Coins} label="توکن دوره جاری" value={formatNumber(subscription?.tokenUsage || 0)} hint={tokenLimitKind === "unlimited" ? "بدون سقف (نامحدود)" : tokenLimitKind === "disabled" ? "در پلن فعلی غیرفعال است" : `از سقف ${formatNumber(entitlements?.tokenLimit)}`} />
        <KpiCard icon={Zap} label="تعداد فاکتورها" value={formatNumber(invoices.length)} hint={`${toFa(invoices.filter((i) => i.status === "pending_payment" || i.status === "pending").length)} در انتظار پرداخت`} accent="#f59e0b" />
        <KpiCard icon={Calendar} label="روزهای باقی‌مانده" value={subscription?.renewsAt ? toFa(Math.max(0, Math.ceil((new Date(subscription.renewsAt).getTime() - Date.now()) / 86400000))) : "—"} hint="تا تمدید دوره" accent="#06b6d4" />
      </div>

      {/* Plan switcher from DB */}
      <SectionCard title="پلن‌ها و تغییر اشتراک" description="قیمت‌ها، دوره‌ها، محدودیت‌ها و امکانات از پنل مدیریت خوانده می‌شوند. ارتقا فوری اعمال می‌شود؛ تنزل در تمدید بعدی.">
        <div className="grid sm:grid-cols-2 xl:grid-cols-4 gap-3">
          {plans.map((p, i) => {
            const isCurrent = currentPlanId === p.id;
            const original = p.originalPrice && p.originalPrice > p.priceMonthly ? Math.round((1 - p.priceMonthly / p.originalPrice) * 100) : 0;
            return (
              <Card key={p.id} className={`relative overflow-hidden gap-0 py-0 ${isCurrent ? "border-primary ring-1 ring-primary" : p.popular ? "border-primary/50" : ""}`}>
                <div className={`absolute inset-x-0 top-0 h-1 bg-gradient-to-l ${PLAN_TONES[i % PLAN_TONES.length]}`} />
                <CardContent className="p-4 sm:p-6 space-y-3">
                  {p.popular && <Badge className="absolute top-2 left-3 text-[10px] gap-1"><Star className="size-2.5" /> محبوب</Badge>}
                  <div className="flex items-center gap-2 pt-2">
                    <div className={`grid place-items-center size-9 rounded-lg ${isCurrent ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"}`}><Sparkles className="size-4" /></div>
                    <div className="font-bold">{p.name}</div>
                  </div>
                  <p className="text-[11px] text-muted-foreground leading-5 min-h-[2.5em]">{p.description}</p>
                  <div>
                    <div className="text-xl font-black tabular-nums">{formatCurrencyAmount(p.priceMonthly, currency)}</div>
                    <div className="text-[10px] text-muted-foreground mt-0.5">
                      {p.billingPeriod === "custom" ? `هر ${toFa(p.customPeriodDays || 30)} روز` : BILLING_PERIOD_LABELS[(p.billingPeriod || "monthly") as keyof typeof BILLING_PERIOD_LABELS]}
                      {p.originalPrice && p.originalPrice > p.priceMonthly && <span className="line-through mr-1.5">{formatCurrencyAmount(p.originalPrice, currency)}</span>}
                      {original > 0 && <Badge className="mr-1.5 text-[9px] bg-rose-500/15 text-rose-800 border-rose-500/30">{toFa(original)}٪ تخفیف</Badge>}
                    </div>
                  </div>
                  <div className="space-y-1 text-[11px] text-muted-foreground sm:min-h-[74px]">
                    <div className="flex items-center gap-1.5"><Check className="size-3 text-emerald-500 shrink-0" /> {planLimitKind(p.messageLimit) === "limited" ? `${formatNumber(p.messageLimit)} پیام` : `پیام: ${formatPlanLimit(p.messageLimit)}`}</div>
                    <div className="flex items-center gap-1.5"><Check className="size-3 text-emerald-500 shrink-0" /> {planLimitKind(p.conversationLimit) === "limited" ? `${formatNumber(p.conversationLimit)} گفتگو` : `گفتگو: ${formatPlanLimit(p.conversationLimit)}`}</div>
                    <div className="flex items-center gap-1.5"><Check className="size-3 text-emerald-500 shrink-0" /> {planLimitKind(p.knowledgeItemsLimit) === "limited" ? `${formatPlanLimit(p.knowledgeItemsLimit)} منبع دانش` : `منابع دانش: ${formatPlanLimit(p.knowledgeItemsLimit)}`}</div>
                    {p.features.slice(0, 2).map((f, idx) => <div key={idx} className="flex items-start gap-1.5"><Check className="size-3 text-emerald-500 shrink-0 mt-0.5" /> <span>{f}</span></div>)}
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {Object.entries(p.featureFlags || {}).filter(([, v]) => v).slice(0, 3).map(([k]) => (
                      <Badge key={k} variant="outline" className="text-[9px]">{FEATURE_FLAG_LABELS[k] || k}</Badge>
                    ))}
                  </div>
                  <Button
                    variant={isCurrent ? "outline" : "default"}
                    className="w-full"
                    disabled={creatingPlanId === p.id || (!p.selfServe && !isCurrent)}
                    onClick={() => startCheckout(p)}
                  >
                    {creatingPlanId === p.id ? <Loader2 className="size-4 animate-spin" /> : !p.selfServe ? "تماس با فروش" : isCurrent ? "تمدید / پرداخت مجدد" : (p.ctaText || "خرید / ارتقا")}
                  </Button>
                </CardContent>
              </Card>
            );
          })}
        </div>
      </SectionCard>

      {/* Invoices */}
      <SectionCard title="صورتحساب‌ها و رسیدها" description={`${toFa(invoices.length)} فاکتور — برای هر فاکتور در انتظار پرداخت یا ردشده، رسید بارگذاری کنید`}>
        {invoices.length === 0 ? (
          <div className="rounded-xl border border-dashed p-6 text-center">
            <img src="/illustrations/empty-payments.svg" alt="" width={200} height={150} loading="lazy" className="mx-auto w-[180px] h-auto mb-2" />
            <p className="text-sm text-muted-foreground">هنوز فاکتوری صادر نشده است. یک پلن انتخاب کنید تا فاکتور و شماره کارت نمایش داده شود.</p>
          </div>
        ) : (
          <>
            {/* Mobile invoices */}
            <div className="space-y-2 md:hidden">
              {invoices.slice(0, 20).map((inv) => {
                const st = INVOICE_STATUS[inv.status] || { label: inv.status, cls: "" };
                const needsAction = ["pending_payment", "pending", "rejected"].includes(inv.status);
                return (
                  <div key={inv.id} className="rounded-xl border p-3 space-y-2.5">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <span className="font-medium font-mono text-xs" dir="ltr">{inv.invoiceNumber || inv.id.slice(-8).toUpperCase()}</span>
                      <Badge variant="outline" className={`text-[10px] ${st.cls}`}>{st.label}</Badge>
                    </div>
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span>{inv.planSnapshot?.name || inv.plan?.name || inv.plan?.code || "—"}</span>
                      <span className="font-medium tabular-nums">{formatCurrencyAmount(inv.amount, currency)}</span>
                    </div>
                    <div className="text-[10px] text-muted-foreground">{formatDate(inv.createdAt)}</div>
                    <Button size="sm" variant={needsAction ? "default" : "outline"} className="w-full h-8 text-xs" asChild>
                      <Link href={`/checkout/${inv.id}`}>{needsAction ? (inv.status === "rejected" ? "بارگذاری مجدد رسید" : "پرداخت / بارگذاری رسید") : "مشاهده فاکتور"}</Link>
                    </Button>
                  </div>
                );
              })}
            </div>
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b text-xs text-muted-foreground">
                    <th className="text-right font-medium py-2">شماره فاکتور</th>
                    <th className="text-right font-medium py-2">پلن</th>
                    <th className="text-right font-medium py-2">مبلغ</th>
                    <th className="text-right font-medium py-2 hidden lg:table-cell">تاریخ</th>
                    <th className="text-right font-medium py-2">وضعیت</th>
                    <th className="text-right font-medium py-2">عملیات</th>
                  </tr>
                </thead>
                <tbody>
                  {invoices.slice(0, 20).map((inv) => {
                    const st = INVOICE_STATUS[inv.status] || { label: inv.status, cls: "" };
                    const needsAction = ["pending_payment", "pending", "rejected"].includes(inv.status);
                    return (
                      <tr key={inv.id} className="border-b last:border-0">
                        <td className="py-2.5 font-medium font-mono text-xs" dir="ltr">{inv.invoiceNumber || inv.id.slice(-8).toUpperCase()}</td>
                        <td className="py-2.5">{inv.planSnapshot?.name || inv.plan?.name || inv.plan?.code || "—"}</td>
                        <td className="py-2.5 tabular-nums">{formatCurrencyAmount(inv.amount, currency)}</td>
                        <td className="py-2.5 text-muted-foreground hidden lg:table-cell">{formatDate(inv.createdAt)}</td>
                        <td className="py-2.5"><Badge variant="outline" className={`text-[10px] ${st.cls}`}>{st.label}</Badge></td>
                        <td className="py-2.5">
                          {needsAction ? <Button size="sm" className="h-7 text-[11px]" asChild><Link href={`/checkout/${inv.id}`}>{inv.status === "rejected" ? "بارگذاری مجدد رسید" : "پرداخت / بارگذاری رسید"}</Link></Button>
                            : <Button size="sm" variant="ghost" className="h-7 text-[11px]" asChild><Link href={`/checkout/${inv.id}`}>مشاهده</Link></Button>}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </SectionCard>
    </div>
  );
}
