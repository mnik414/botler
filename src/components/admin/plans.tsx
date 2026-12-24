"use client";
import * as React from "react";
import { useAsync, ErrorState, SectionCard } from "./shared";
import { api, type Plan } from "@/lib/api-client";
import { formatNumber, toFa } from "@/lib/format";
import {
  formatCurrencyAmount,
  formatPlanLimit,
  planLimitKind,
  BILLING_PERIOD_LABELS,
  FEATURE_FLAG_LABELS,
  DEFAULT_FEATURE_FLAGS,
  PLAN_LIMIT_KEYS,
  type PlanLimitKey,
} from "@/lib/plans";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Skeleton } from "@/components/ui/skeleton";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import {
  Check, Star, MessageSquare, Coins, Pencil, Loader2, Plus, X, Copy, Archive,
  ArchiveRestore, Trash2, ArrowUp, ArrowDown, Users, GripVertical, Layers, Send, Eye,
  SlidersHorizontal, Save, ShieldCheck, Sparkles, Info, HardDrive, Settings2,
} from "lucide-react";
import { toast } from "sonner";

type LimitGroup = "quota" | "resource";

const LIMIT_META: Record<PlanLimitKey, { label: string; desc: string; group: LimitGroup }> = {
  messageLimit: { label: "پیام ماهانه", desc: "سقف پیام‌های ارسالی مشتریان در هر دوره", group: "quota" },
  conversationLimit: { label: "گفتگوی ماهانه", desc: "سقف تعداد گفتگوهای جدید", group: "quota" },
  voiceMinutes: { label: "دقیقه تماس صوتی", desc: "سقف دقایق مکالمه صوتی", group: "quota" },
  tokenLimit: { label: "توکن ماهانه", desc: "سقف مصرف توکن مدل هوش مصنوعی", group: "quota" },
  knowledgeItemsLimit: { label: "تعداد منابع دانش", desc: "FAQ، فایل، وب‌سایت و سایر منابع", group: "resource" },
  knowledgeStorageMb: { label: "فضای دانش (مگابایت)", desc: "حجم کل منابع دانش قابل ذخیره", group: "resource" },
  channelsLimit: { label: "کانال متصل", desc: "تعداد کانال‌های متصل به منشی", group: "resource" },
  operatorsLimit: { label: "اپراتور", desc: "تعداد کاربران اپراتور", group: "resource" },
  domainsLimit: { label: "دامنه مجاز ویجت", desc: "تعداد دامنه‌های مجاز برای نصب ویجت", group: "resource" },
  uploadSizeMb: { label: "حجم هر فایل (مگابایت)", desc: "حداکثر حجم هر فایل آپلودی", group: "resource" },
};

const LIMIT_GROUPS: { key: LimitGroup; title: string; description: string; icon: React.ReactNode }[] = [
  { key: "quota", title: "سهمیه‌های مصرف", description: "مصرف ماهانه پیام، گفتگو، توکن و تماس صوتی", icon: <MessageSquare className="size-4" /> },
  { key: "resource", title: "ظرفیت‌ها و منابع", description: "محدودیت تعداد و حجم منابع، کانال‌ها و کاربران", icon: <HardDrive className="size-4" /> },
];

const FLAG_DESCRIPTIONS: Record<string, string> = {
  humanHandoff: "امکان انتقال گفتگو به اپراتور انسانی در مواقع لازم",
  bookings: "ثبت سفارش، رزرو و نوبت از طریق منشی",
  leadCapture: "ذخیره خودکار نام و شماره تماس مشتریان",
  export: "دریافت خروجی CSV و گزارش‌گیری از داده‌ها",
  customBranding: "تغییر لوگو و رنگ برند در صفحه عمومی و ویجت",
  apiAccess: "دسترسی به API و افزودن ارائه‌دهنده اختصاصی",
  prioritySupport: "پشتیبانی سریع‌تر و در اولویت",
};

const STATUS_META: { key: "trialEnabled" | "isActive" | "isPublic" | "selfServe" | "popular"; label: string; desc: string }[] = [
  { key: "isActive", label: "فعال", desc: "پلن در سیستم فعال و قابل استفاده باشد" },
  { key: "isPublic", label: "عمومی (صفحه قیمت‌ها)", desc: "کارت این پلن در صفحه قیمت‌ها نمایش داده شود" },
  { key: "selfServe", label: "خرید آنلاین", desc: "کسب‌وکار بتواند بدون دخالت مدیر این پلن را بخرد" },
  { key: "trialEnabled", label: "پلن دوره آزمایشی", desc: "این پلن به‌عنوان پلن داخلی دوره آزمایشی ثبت‌نام استفاده می‌شود (معمولاً رایگان، خصوصی و بدون خرید آنلاین)" },
  { key: "popular", label: "برجسته / محبوب‌ترین", desc: "نمایش نشان «محبوب‌ترین» روی کارت قیمت" },
];

type QuickFlag = "isActive" | "isPublic" | "selfServe";

function limitLabel(raw: string | number | undefined): string {
  if (String(raw ?? "").trim() === "") return "—";
  const n = typeof raw === "number" ? raw : Number(String(raw ?? "").trim());
  return formatPlanLimit(Number.isFinite(n) ? n : undefined);
}

function periodLabel(plan: Plan): string {
  const p = (plan.billingPeriod || "monthly") as keyof typeof BILLING_PERIOD_LABELS;
  if (p === "custom") return `هر ${toFa(plan.customPeriodDays || 30)} روز`;
  return BILLING_PERIOD_LABELS[p] || "ماهانه";
}

export function AdminPlans() {
  const plansReq = useAsync<{ plans: Plan[]; currency: string }>(() => api("/api/admin/plans"), []);
  const [editing, setEditing] = React.useState<Plan | "new" | null>(null);
  const [saving, setSaving] = React.useState(false);
  const [confirmApply, setConfirmApply] = React.useState<Plan | null>(null);
  const [busyId, setBusyId] = React.useState<string | null>(null);
  const [currency, setCurrency] = React.useState("toman");
  const [dragged, setDragged] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (plansReq.data?.currency) setCurrency(plansReq.data.currency);
  }, [plansReq.data?.currency]);

  if (plansReq.loading) {
    return (
      <div className="space-y-4">
        <Card className="p-5"><Skeleton className="h-24 w-full" /></Card>
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 4 }).map((_, i) => <Card key={i} className="p-5"><Skeleton className="h-80 w-full" /></Card>)}
        </div>
      </div>
    );
  }
  if (plansReq.error || !plansReq.data) return <ErrorState message={plansReq.error || "اطلاعات یافت نشد"} onReload={plansReq.reload} />;

  const plans = plansReq.data.plans;
  const activePublic = plans.filter((p) => p.isActive && p.isPublic && !p.archived).length;
  const totalTenants = plans.reduce((s, p) => s + (p._count?.tenants || 0), 0);
  const estRevenue = plans.reduce((s, p) => s + ((p._count?.subscriptions || 0) * p.priceMonthly), 0);

  const reorder = async (next: Plan[]) => {
    plansReq.setData({ plans: next, currency });
    try {
      await api("/api/admin/plans/reorder", { method: "POST", body: JSON.stringify({ order: next.map((p) => ({ id: p.id })) }) });
      toast.success("ترتیب پلن‌ها ذخیره شد.");
      plansReq.reload();
    } catch (e: any) {
      toast.error(e.message || "خطا در ذخیره ترتیب");
      plansReq.reload();
    }
  };

  const move = (index: number, dir: -1 | 1) => {
    const j = index + dir;
    if (j < 0 || j >= plans.length) return;
    const next = [...plans];
    [next[index], next[j]] = [next[j], next[index]];
    reorder(next);
  };

  const duplicate = async (p: Plan) => {
    setBusyId(p.id);
    try {
      await api(`/api/admin/plans/${p.id}/duplicate`, { method: "POST", body: JSON.stringify({}) });
      toast.success("پلن کپی شد (غیرفعال و خصوصی).");
      plansReq.reload();
    } catch (e: any) { toast.error(e.message || "خطا در کپی پلن"); } finally { setBusyId(null); }
  };

  const quickToggle = async (p: Plan, key: QuickFlag, value: boolean) => {
    setBusyId(p.id);
    plansReq.setData({ plans: plans.map((x) => x.id === p.id ? { ...x, [key]: value } : x), currency });
    try {
      await api(`/api/plans/${p.id}`, { method: "PATCH", body: JSON.stringify({ [key]: value }) });
      const label = key === "isActive" ? "وضعیت فعال بودن" : key === "isPublic" ? "نمایش عمومی" : "خرید آنلاین";
      toast.success(`${label} پلن «${p.name}» ${value ? "فعال" : "غیرفعال"} شد.`);
      plansReq.reload();
    } catch (e: any) {
      toast.error(e.message || "خطا در ذخیره تغییر");
      plansReq.reload();
    } finally { setBusyId(null); }
  };

  const archiveToggle = async (p: Plan) => {
    setBusyId(p.id);
    try {
      if (p.archived) {
        await api(`/api/plans/${p.id}`, { method: "PATCH", body: JSON.stringify({ archived: false, isActive: true }) });
        toast.success("پلن از بایگانی خارج شد.");
      } else {
        const r = await api<any>(`/api/plans/${p.id}`, { method: "DELETE" });
        toast.success(r.message || "پلن بایگانی شد.");
      }
      plansReq.reload();
    } catch (e: any) { toast.error(e.message || "خطا"); } finally { setBusyId(null); }
  };

  const hardDelete = async (p: Plan) => {
    const used = (p._count?.tenants || 0) + (p._count?.subscriptions || 0) + (p._count?.invoices || 0);
    if (used > 0) { toast.error("این پلن اشتراک/فاکتور دارد؛ فقط قابل بایگانی است."); return; }
    setBusyId(p.id);
    try {
      await api(`/api/plans/${p.id}`, { method: "DELETE" });
      toast.success("پلن حذف شد.");
      plansReq.reload();
    } catch (e: any) { toast.error(e.message || "خطا"); } finally { setBusyId(null); }
  };

  const stats = [
    { label: "پلن‌های فعال و عمومی", value: toFa(activePublic), icon: <Eye className="size-4" />, tone: "bg-emerald-500/10 text-emerald-700" },
    { label: "کل پلن‌ها", value: toFa(plans.length), icon: <Layers className="size-4" />, tone: "bg-sky-500/10 text-sky-700" },
    { label: "کسب‌وکارهای روی پلن‌ها", value: formatNumber(totalTenants), icon: <Users className="size-4" />, tone: "bg-violet-500/10 text-violet-700" },
    { label: "درآمد ماهانه تخمینی", value: formatCurrencyAmount(estRevenue, currency), icon: <Coins className="size-4" />, tone: "bg-amber-500/10 text-amber-700" },
  ];

  return (
    <div className="space-y-4">
      <SectionCard
        title="مدیریت پلن‌ها"
        description="قیمت، دوره صورتحساب، محدودیت‌ها و قابلیت‌ها از همین‌جا کنترل می‌شود؛ همه صفحات و سهمیه‌ها از جدول پلن‌ها در پایگاه‌داده می‌خوانند."
        action={
          <Button size="sm" onClick={() => setEditing("new")} className="gap-1.5"><Plus className="size-4" /> پلن جدید</Button>
        }
      >
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {stats.map((s) => (
            <div key={s.label} className="flex items-center gap-3 rounded-xl border bg-muted/20 p-3">
              <div className={cn("grid place-items-center size-9 rounded-lg shrink-0", s.tone)}>{s.icon}</div>
              <div className="min-w-0">
                <div className="text-[11px] text-muted-foreground">{s.label}</div>
                <div className="text-lg font-bold mt-0.5 truncate">{s.value}</div>
              </div>
            </div>
          ))}
        </div>
        <p className="mt-3 text-[11px] text-muted-foreground leading-6">
          واحد پول نمایشی: <strong>{currency === "rial" ? "ریال" : "تومان"}</strong> (قابل تغییر در تنظیمات پلتفرم). تغییر قیمت یا محدودیت فقط روی فاکتورها و تمدیدهای جدید اثر دارد؛ مشترکان فعلی تا تمدید، محدودیت‌های زمان خرید خود را نگه می‌دارند. برای اعمال فوری روی مشترکان فعلی از دکمه «اعمال روی مشترکان» استفاده کنید.
        </p>
      </SectionCard>

      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3 items-start">
        {plans.map((plan, i) => {
          const discount = plan.originalPrice && plan.originalPrice > plan.priceMonthly
            ? Math.round((1 - plan.priceMonthly / plan.originalPrice) * 100)
            : 0;
          const enabledFlags = Object.entries(plan.featureFlags || {}).filter(([, v]) => v);
          const counts = plan._count || {};
          const totalUsed = (counts.tenants || 0) + (counts.subscriptions || 0) + (counts.invoices || 0);
          return (
            <Card
              key={plan.id}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                if (!dragged || dragged === plan.id) return;
                const from = plans.findIndex((p) => p.id === dragged);
                const to = plans.findIndex((p) => p.id === plan.id);
                if (from < 0 || to < 0) return;
                const next = [...plans];
                const [item] = next.splice(from, 1);
                next.splice(to, 0, item);
                setDragged(null);
                reorder(next);
              }}
              className={cn(
                "relative flex flex-col gap-3 overflow-hidden p-5 transition-shadow",
                plan.archived ? "opacity-75 border-dashed" : "hover:shadow-md",
                dragged === plan.id && "ring-2 ring-primary/40"
              )}
            >
              <div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-l from-primary via-teal-400 to-sky-400" />

              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span
                      draggable
                      onDragStart={(e) => { e.stopPropagation(); e.dataTransfer.effectAllowed = "move"; setDragged(plan.id); }}
                      onDragEnd={() => setDragged(null)}
                      title="برای جابه‌جایی بکشید"
                      className="inline-grid place-items-center size-6 rounded-md text-muted-foreground hover:bg-muted cursor-grab active:cursor-grabbing shrink-0"
                    >
                      <GripVertical className="size-4" aria-hidden />
                    </span>
                    <h3 className="font-bold leading-6 break-words text-base">{plan.name}</h3>
                    {plan.popular && <Badge className="text-[10px] gap-1"><Star className="size-2.5" /> محبوب</Badge>}
                  </div>
                  <div className="text-[11px] font-mono text-muted-foreground mt-0.5 pr-7" dir="ltr">
                    {plan.nameEn ? `${plan.nameEn} · ` : ""}{plan.slug || plan.code}{plan.slug && plan.code && plan.slug !== plan.code ? ` · ${plan.code}` : ""}
                  </div>
                </div>
                <div className="flex items-center gap-0.5 shrink-0">
                  <Button variant="ghost" size="icon" className="size-7" onClick={() => move(i, -1)} disabled={i === 0} title="انتقال به بالا" aria-label="انتقال به بالا"><ArrowUp className="size-3.5" /></Button>
                  <Button variant="ghost" size="icon" className="size-7" onClick={() => move(i, 1)} disabled={i === plans.length - 1} title="انتقال به پایین" aria-label="انتقال به پایین"><ArrowDown className="size-3.5" /></Button>
                  <Button variant="outline" size="icon" className="size-7" onClick={() => setEditing(plan)} title="ویرایش پلن" aria-label={`ویرایش ${plan.name}`}><Pencil className="size-3.5" /></Button>
                </div>
              </div>

              <div className="flex flex-wrap gap-1 text-[10px]">
                {plan.archived ? (
                  <Badge variant="secondary" className="text-[10px] gap-1"><Archive className="size-2.5" /> بایگانی</Badge>
                ) : (
                  <Badge variant="secondary" className={`text-[10px] ${plan.isActive ? "bg-emerald-500/15 text-emerald-800" : "bg-muted text-muted-foreground"}`}>{plan.isActive ? "فعال" : "غیرفعال"}</Badge>
                )}
                <Badge variant="outline" className={`text-[10px] ${plan.isPublic ? "" : "text-muted-foreground"}`}>{plan.isPublic ? "عمومی" : "خصوصی"}</Badge>
                <Badge variant="outline" className={`text-[10px] ${plan.selfServe ? "text-sky-700 border-sky-500/30" : "text-muted-foreground"}`}>{plan.selfServe ? "خرید آنلاین" : "فروش دستی"}</Badge>
                {plan.trialEnabled && <Badge variant="outline" className="text-[10px] text-amber-700 border-amber-500/30">دوره آزمایشی</Badge>}
              </div>

              <div>
                <div className="flex items-baseline gap-2 flex-wrap">
                  <div className="text-2xl font-black tracking-tight">{formatCurrencyAmount(plan.priceMonthly, currency)}</div>
                  {plan.originalPrice && plan.originalPrice > plan.priceMonthly && (
                    <div className="text-xs text-muted-foreground line-through">{formatCurrencyAmount(plan.originalPrice, currency)}</div>
                  )}
                  {discount > 0 && <Badge className="text-[10px] bg-rose-500/15 text-rose-800 border-rose-500/30">{toFa(discount)}٪ تخفیف</Badge>}
                </div>
                <div className="text-[11px] text-muted-foreground mt-0.5">{periodLabel(plan)}</div>
                <p className="text-xs text-muted-foreground mt-2 leading-5 min-h-[2.5em] break-words">{plan.description}</p>
              </div>

              {/* Quick enable/disable switches */}
              <div className="grid grid-cols-3 gap-1.5 rounded-xl border bg-muted/30 p-1.5">
                {([
                  ["isActive", "فعال"],
                  ["isPublic", "عمومی"],
                  ["selfServe", "خرید آنلاین"],
                ] as const).map(([key, label]) => (
                  <div key={key} className="flex items-center justify-between gap-1 rounded-lg bg-background px-2 py-1.5">
                    <Label htmlFor={`quick-${plan.id}-${key}`} className="text-[10px] cursor-pointer text-muted-foreground">{label}</Label>
                    <Switch
                      id={`quick-${plan.id}-${key}`}
                      checked={!!(plan as any)[key]}
                      onCheckedChange={(v) => quickToggle(plan, key as QuickFlag, v)}
                      disabled={busyId === plan.id || !!plan.archived}
                      aria-label={`${label} ${plan.name}`}
                    />
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-2 gap-1.5 text-[11px]">
                {PLAN_LIMIT_KEYS.map((k) => {
                  const v = (plan as any)[k] as number | undefined;
                  const kind = planLimitKind(v);
                  return (
                    <div key={k} className="flex items-center justify-between gap-1 rounded-lg bg-muted/40 px-2 py-1.5">
                      <span className="text-muted-foreground truncate">{LIMIT_META[k].label}</span>
                      <span className={cn(
                        "font-medium tabular-nums shrink-0",
                        kind === "unlimited" && "text-sky-700",
                        kind === "disabled" && "text-muted-foreground line-through decoration-muted-foreground/50"
                      )}>
                        {limitLabel(v)}
                      </span>
                    </div>
                  );
                })}
              </div>

              <div className="space-y-1">
                {plan.features.slice(0, 4).map((f, idx) => (
                  <div key={idx} className="flex items-start gap-1.5 text-[11px]">
                    <Check className="size-3 mt-0.5 text-primary shrink-0" />
                    <span className="leading-5 break-words">{f}</span>
                  </div>
                ))}
                {plan.features.length > 4 && (
                  <div className="text-[10px] text-muted-foreground">و {toFa(plan.features.length - 4)} ویژگی دیگر…</div>
                )}
              </div>

              {enabledFlags.length > 0 && (
                <div className="flex flex-wrap gap-1">
                  {enabledFlags.slice(0, 8).map(([k]) => (
                    <Badge key={k} variant="outline" className="text-[9px]">{FEATURE_FLAG_LABELS[k] || k}</Badge>
                  ))}
                </div>
              )}

              <div className="border-t pt-3 grid grid-cols-3 gap-2 text-[11px]">
                <div><div className="text-muted-foreground flex items-center gap-1"><Users className="size-3" /> کسب‌وکار</div><div className="font-bold mt-0.5">{formatNumber(counts.tenants || 0)}</div></div>
                <div><div className="text-muted-foreground flex items-center gap-1"><Layers className="size-3" /> اشتراک</div><div className="font-bold mt-0.5">{formatNumber(counts.subscriptions || 0)}</div></div>
                <div><div className="text-muted-foreground flex items-center gap-1"><Coins className="size-3" /> فاکتور</div><div className="font-bold mt-0.5">{formatNumber(counts.invoices || 0)}</div></div>
              </div>

              <div className="flex flex-wrap gap-1.5 pt-1">
                <Button size="sm" variant="outline" className="h-8 text-[11px] gap-1" onClick={() => duplicate(plan)} disabled={busyId === plan.id}><Copy className="size-3" /> کپی</Button>
                <Button size="sm" variant="outline" className="h-8 text-[11px] gap-1" onClick={() => setConfirmApply(plan)} disabled={busyId === plan.id}><Send className="size-3" /> اعمال روی مشترکان</Button>
                <Button size="sm" variant={plan.archived ? "outline" : "ghost"} className={`h-8 text-[11px] gap-1 ${plan.archived ? "" : "text-amber-700"}`} onClick={() => archiveToggle(plan)} disabled={busyId === plan.id}>
                  {plan.archived ? <ArchiveRestore className="size-3" /> : <Archive className="size-3" />} {plan.archived ? "خروج از بایگانی" : "بایگانی"}
                </Button>
                {totalUsed === 0 && (
                  <Button size="sm" variant="ghost" className="h-8 text-[11px] gap-1 text-destructive hover:text-destructive" onClick={() => hardDelete(plan)} disabled={busyId === plan.id}><Trash2 className="size-3" /> حذف</Button>
                )}
              </div>
            </Card>
          );
        })}
        {plans.length === 0 && (
          <Card className="p-10 text-center col-span-full">
            <div className="mx-auto size-12 rounded-xl bg-primary/10 text-primary grid place-items-center mb-3"><Layers className="size-6" /></div>
            <p className="font-semibold">هنوز پلنی ثبت نشده است</p>
            <p className="text-xs text-muted-foreground mt-1">با دکمه «پلن جدید» اولین پلن را با قیمت و محدودیت‌های دلخواه بسازید.</p>
            <Button className="mt-4 gap-1.5" onClick={() => setEditing("new")}><Plus className="size-4" /> پلن جدید</Button>
          </Card>
        )}
      </div>

      {editing && (
        <PlanEditorDialog
          plan={editing === "new" ? null : editing}
          currency={currency}
          open={!!editing}
          onOpenChange={(o) => !o && setEditing(null)}
          onSave={async (payload) => {
            setSaving(true);
            try {
              if (editing === "new") {
                await api("/api/admin/plans", { method: "POST", body: JSON.stringify(payload) });
                toast.success("پلن جدید ساخته شد.");
              } else {
                await api(`/api/plans/${(editing as Plan).id}`, { method: "PATCH", body: JSON.stringify(payload) });
                toast.success("پلن با موفقیت به‌روزرسانی شد.");
              }
              setEditing(null);
              plansReq.reload();
            } catch (e: any) { toast.error(e.message || "خطا در ذخیره پلن"); } finally { setSaving(false); }
          }}
        />
      )}

      {/* Apply-to-existing-subscribers confirmation */}
      <Dialog open={!!confirmApply} onOpenChange={(o) => { if (!o) setConfirmApply(null); }}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader className="text-right sm:text-right">
            <DialogTitle>اعمال محدودیت‌های جدید روی مشترکان فعلی</DialogTitle>
            <DialogDescription className="leading-6">
              این عملیات محدودیت‌ها و قابلیت‌های فعلی پلن «{confirmApply?.name}» را فوراً روی {toFa(confirmApply?._count?.subscriptions || 0)} مشترک فعلی این پلن اعمال می‌کند (به‌جای انتظار تا تمدید). این کار در گزارش حسابرسی ثبت می‌شود.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmApply(null)}>انصراف</Button>
            <Button
              onClick={async () => {
                if (!confirmApply) return;
                setBusyId(confirmApply.id);
                try {
                  const r = await api<any>(`/api/admin/plans/${confirmApply.id}/apply-to-subscribers`, { method: "POST", body: JSON.stringify({ confirm: true }) });
                  toast.success(r.message || "اعمال شد.");
                  setConfirmApply(null);
                  plansReq.reload();
                } catch (e: any) { toast.error(e.message || "خطا"); } finally { setBusyId(null); }
              }}
              disabled={busyId === confirmApply?.id}
              className="gap-1.5"
            >
              {busyId === confirmApply?.id && <Loader2 className="size-4 animate-spin" />}
              تأیید و اعمال فوری
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

// ────────────────────────── Plan create/edit dialog ──────────────────────────
interface FormState {
  name: string; nameEn: string; slug: string; code: string; description: string;
  price: string; originalPrice: string;
  billingPeriod: string; customPeriodDays: string;
  trialEnabled: boolean; isActive: boolean; isPublic: boolean; selfServe: boolean; popular: boolean;
  sortOrder: string; ctaText: string;
  messageLimit: string; conversationLimit: string; voiceMinutes: string; tokenLimit: string;
  knowledgeItemsLimit: string; knowledgeStorageMb: string; channelsLimit: string; operatorsLimit: string; domainsLimit: string; uploadSizeMb: string;
  features: string[]; featureFlags: Record<string, boolean>;
}

function initialForm(plan: Plan | null): FormState {
  const flagKeys = Object.keys(FEATURE_FLAG_LABELS);
  const featureFlags: Record<string, boolean> = {};
  for (const key of flagKeys) {
    const existing = plan?.featureFlags && typeof plan.featureFlags[key] === "boolean" ? plan.featureFlags[key] : undefined;
    featureFlags[key] = existing !== undefined ? existing : (DEFAULT_FEATURE_FLAGS[key] ?? false);
  }
  return {
    name: plan?.name || "",
    nameEn: plan?.nameEn || "",
    slug: plan?.slug || plan?.code || "",
    code: plan?.code || "",
    description: plan?.description || "",
    price: String(plan?.priceMonthly ?? 0),
    originalPrice: plan?.originalPrice != null ? String(plan.originalPrice) : "",
    billingPeriod: plan?.billingPeriod || "monthly",
    customPeriodDays: plan?.customPeriodDays != null ? String(plan.customPeriodDays) : "30",
    trialEnabled: !!plan?.trialEnabled,
    isActive: plan ? plan.isActive !== false : true,
    isPublic: plan ? plan.isPublic !== false : true,
    selfServe: plan ? plan.selfServe !== false : true,
    popular: !!plan?.popular,
    sortOrder: String(plan?.sortOrder ?? ""),
    ctaText: plan?.ctaText || "خرید پلن",
    messageLimit: String(plan?.messageLimit ?? 1000),
    conversationLimit: String(plan?.conversationLimit ?? 200),
    voiceMinutes: String(plan?.voiceMinutes ?? 0),
    tokenLimit: String(plan?.tokenLimit ?? 200000),
    knowledgeItemsLimit: String(plan?.knowledgeItemsLimit ?? -1),
    knowledgeStorageMb: String(plan?.knowledgeStorageMb ?? -1),
    channelsLimit: String(plan?.channelsLimit ?? -1),
    operatorsLimit: String(plan?.operatorsLimit ?? -1),
    domainsLimit: String(plan?.domainsLimit ?? -1),
    uploadSizeMb: String(plan?.uploadSizeMb ?? -1),
    features: plan?.features?.length ? [...plan.features] : [""],
    featureFlags,
  };
}

function EditorSection({ icon, title, description, children }: { icon: React.ReactNode; title: string; description?: string; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl border bg-card p-4 sm:p-5 space-y-4">
      <div className="flex items-start gap-2.5">
        <div className="grid place-items-center size-8 rounded-lg bg-primary/10 text-primary shrink-0">{icon}</div>
        <div className="min-w-0">
          <h3 className="text-sm font-bold">{title}</h3>
          {description && <p className="text-[11px] text-muted-foreground leading-5 mt-0.5">{description}</p>}
        </div>
      </div>
      {children}
    </section>
  );
}

function Field({ id, label, hint, required, className, children }: { id?: string; label: string; hint?: string; required?: boolean; className?: string; children: React.ReactNode }) {
  return (
    <div className={cn("space-y-1.5 min-w-0", className)}>
      <Label htmlFor={id} className="text-xs font-medium">
        {label}
        {required && <span className="text-destructive"> *</span>}
      </Label>
      {children}
      {hint && <p className="text-[11px] text-muted-foreground leading-5">{hint}</p>}
    </div>
  );
}

function ToggleCard({ id, label, description, checked, onCheckedChange, disabled }: {
  id: string; label: string; description?: string; checked: boolean; onCheckedChange: (v: boolean) => void; disabled?: boolean;
}) {
  return (
    <div className={cn("flex items-start justify-between gap-3 rounded-xl border p-3 transition-colors", checked ? "border-primary/30 bg-primary/[0.03]" : "bg-background")}>
      <div className="min-w-0">
        <Label htmlFor={id} className="text-xs font-semibold cursor-pointer leading-5">{label}</Label>
        {description && <p className="text-[11px] text-muted-foreground leading-5 mt-0.5">{description}</p>}
      </div>
      <Switch id={id} checked={checked} onCheckedChange={onCheckedChange} disabled={disabled} aria-label={label} />
    </div>
  );
}

function PlanEditorDialog({ plan, currency, open, onOpenChange, onSave }: {
  plan: Plan | null; currency: string; open: boolean; onOpenChange: (o: boolean) => void; onSave: (payload: any) => Promise<void>;
}) {
  const [f, setF] = React.useState<FormState>(() => initialForm(plan));
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState("");
  const lastLimitRef = React.useRef<Record<string, string>>({});
  React.useEffect(() => {
    if (open) {
      setF(initialForm(plan));
      setError("");
      lastLimitRef.current = {};
    }
  }, [open, plan]);

  const set = <K extends keyof FormState>(k: K, v: FormState[K]) => setF((prev) => ({ ...prev, [k]: v }));
  const setLimit = (k: PlanLimitKey, v: string) => {
    if (v !== "-1") lastLimitRef.current[k] = v;
    setF((prev) => ({ ...prev, [k]: v }));
  };
  const toggleUnlimited = (k: PlanLimitKey, unlimited: boolean) => {
    if (!unlimited) {
      const previous = lastLimitRef.current[k];
      const restore = previous && previous !== "-1" && previous.trim() !== "" ? previous : "0";
      setF((prev) => ({ ...prev, [k]: restore }));
      return;
    }
    setF((prev) => {
      if (prev[k] !== "-1") lastLimitRef.current[k] = String(prev[k]);
      return { ...prev, [k]: "-1" };
    });
  };

  const buildPayload = () => {
    const price = Number(f.price);
    const original = f.originalPrice.trim() === "" ? null : Number(f.originalPrice);
    const num = (v: string) => Math.round(Number(v));
    return {
      name: f.name.trim(), nameEn: f.nameEn.trim(), slug: f.slug.trim().toLowerCase(),
      ...(plan ? {} : { code: f.code.trim().toLowerCase() || f.slug.trim().toLowerCase() }),
      description: f.description.trim(),
      price, priceMonthly: price, originalPrice: original,
      billingPeriod: f.billingPeriod, customPeriodDays: f.billingPeriod === "custom" ? Number(f.customPeriodDays) : null,
      trialEnabled: f.trialEnabled, isActive: f.isActive, isPublic: f.isPublic, selfServe: f.selfServe,
      popular: f.popular, isHighlighted: f.popular,
      ...(f.sortOrder.trim() !== "" ? { sortOrder: num(f.sortOrder) } : {}),
      ctaText: f.ctaText.trim(),
      messageLimit: num(f.messageLimit), conversationLimit: num(f.conversationLimit),
      voiceMinutes: num(f.voiceMinutes), tokenLimit: num(f.tokenLimit),
      knowledgeItemsLimit: num(f.knowledgeItemsLimit), knowledgeStorageMb: num(f.knowledgeStorageMb),
      channelsLimit: num(f.channelsLimit), operatorsLimit: num(f.operatorsLimit),
      domainsLimit: num(f.domainsLimit), uploadSizeMb: num(f.uploadSizeMb),
      features: f.features.map((x) => x.trim()).filter(Boolean),
      featureFlags: f.featureFlags,
    };
  };

  const validate = (): string => {
    if (f.name.trim().length < 2 || f.name.trim().length > 120) return "نام پلن باید بین ۲ تا ۱۲۰ کاراکتر باشد.";
    if (f.nameEn.trim().length > 120) return "نام انگلیسی حداکثر ۱۲۰ کاراکتر است.";
    if (!/^[a-z0-9][a-z0-9-]{1,40}$/.test(f.slug.trim().toLowerCase())) return "اسلاگ انگلیسی (۲ تا ۴۱ کاراکتر: حروف کوچک، عدد، خط تیره) وارد کنید.";
    if (!plan && f.code.trim() && !/^[a-z0-9][a-z0-9-]{1,40}$/.test(f.code.trim().toLowerCase())) return "کد داخلی نامعتبر است (حروف کوچک انگلیسی، عدد و خط تیره).";
    if (f.description.trim().length < 2 || f.description.trim().length > 500) return "توضیح کوتاه پلن باید بین ۲ تا ۵۰۰ کاراکتر باشد.";
    const price = Number(f.price);
    if (f.price.trim() === "" || !Number.isInteger(price) || price < 0 || price > 10_000_000_000) return "قیمت باید عدد صحیح نامنفی (به تومان) باشد.";
    if (f.originalPrice.trim() !== "") {
      const original = Number(f.originalPrice);
      if (!Number.isInteger(original) || original < 0 || original > 10_000_000_000) return "قیمت اصلی باید عدد صحیح نامنفی باشد.";
      if (original < price) return "قیمت اصلی باید بزرگ‌تر یا مساوی قیمت فروش باشد.";
    }
    if (f.billingPeriod === "custom") {
      const days = Number(f.customPeriodDays);
      if (!Number.isInteger(days) || days < 1 || days > 3650) return "تعداد روز دوره سفارشی باید بین ۱ تا ۳۶۵۰ باشد.";
    }
    if (f.sortOrder.trim() !== "") {
      const sort = Number(f.sortOrder);
      if (!Number.isInteger(sort) || sort < -100000 || sort > 100000) return "ترتیب نمایش باید عدد صحیح باشد.";
    }
    if (f.ctaText.trim().length > 60) return "متن دکمه (CTA) حداکثر ۶۰ کاراکتر است.";
    for (const k of PLAN_LIMIT_KEYS) {
      const raw = String(f[k] ?? "").trim();
      const label = LIMIT_META[k].label;
      if (raw === "") return `مقدار «${label}» را وارد کنید (۰ = غیرفعال، -۱ یا کلید نامحدود = بدون سقف).`;
      const v = Number(raw);
      if (!Number.isInteger(v) || v < -1 || v > 2_000_000_000) return `مقدار «${label}» نامعتبر است؛ عدد صحیح ۰ یا بیشتر وارد کنید یا گزینه نامحدود را روشن کنید.`;
    }
    const featureCount = f.features.map((x) => x.trim()).filter(Boolean).length;
    if (featureCount > 30) return "حداکثر ۳۰ ویژگی نمایشی مجاز است.";
    return "";
  };

  const submit = async () => {
    const v = validate();
    if (v) { setError(v); return; }
    setError("");
    setBusy(true);
    try { await onSave(buildPayload()); } finally { setBusy(false); }
  };

  const previewPrice = Number(f.price) || 0;
  const previewOriginal = f.originalPrice.trim() === "" ? null : Number(f.originalPrice);
  const previewDiscount = previewOriginal && previewOriginal > previewPrice ? Math.round((1 - previewPrice / previewOriginal) * 100) : 0;
  const enabledFlagCount = Object.values(f.featureFlags).filter(Boolean).length;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[92dvh] w-[calc(100vw-1.5rem)] max-w-[calc(100vw-1.5rem)] flex-col gap-0 overflow-hidden rounded-2xl border p-0 shadow-2xl sm:max-w-[1120px]">
        <DialogHeader className="items-start gap-1.5 border-b bg-muted/30 px-5 py-4 pe-12 text-right sm:px-6 sm:text-right">
          <div className="flex flex-wrap items-center gap-2">
            <DialogTitle className="flex items-center gap-2 text-base sm:text-lg">
              <span className="grid place-items-center size-8 rounded-lg bg-primary/10 text-primary"><Pencil className="size-4" /></span>
              {plan ? `ویرایش پلن ${plan.name}` : "ایجاد پلن جدید"}
            </DialogTitle>
            {plan && (
              <div className="flex flex-wrap gap-1">
                <Badge variant="outline" className="text-[10px]">کد: <span dir="ltr" className="font-mono">{plan.code}</span></Badge>
                {plan.archived && <Badge variant="secondary" className="text-[10px]">بایگانی</Badge>}
              </div>
            )}
          </div>
          <DialogDescription className="text-xs leading-6 text-muted-foreground">
            قیمت‌ها به تومان ذخیره می‌شوند و بر اساس واحد پول پلتفرم ({currency === "rial" ? "ریال" : "تومان"}) نمایش داده می‌شوند. تغییرات فقط روی فاکتورهای جدید و تمدیدها اثر دارد.
          </DialogDescription>
        </DialogHeader>

        <div className="min-h-0 flex-1 overflow-y-auto scroll-area">
          <div className="grid gap-5 p-4 sm:p-6 lg:grid-cols-[minmax(0,1fr)_320px]">
            <div className="min-w-0 space-y-4">
              {error && (
                <div role="alert" className="flex items-start gap-2 rounded-xl border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive">
                  <Info className="size-4 shrink-0 mt-0.5" />
                  <span className="leading-5">{error}</span>
                </div>
              )}

              {/* 1. Identity */}
              <EditorSection
                icon={<Layers className="size-4" />}
                title="مشخصات پلن"
                description="نام، شناسه و توضیحاتی که در صفحه قیمت‌ها و فاکتورها نمایش داده می‌شود"
              >
                <div className="grid sm:grid-cols-2 gap-3">
                  <Field id="plan-name" label="نام فارسی" required>
                    <Input id="plan-name" value={f.name} onChange={(e) => set("name", e.target.value)} placeholder="مثلاً پلن حرفه‌ای" />
                  </Field>
                  <Field id="plan-name-en" label="نام انگلیسی (اختیاری)">
                    <Input id="plan-name-en" dir="ltr" value={f.nameEn} onChange={(e) => set("nameEn", e.target.value)} className="text-left" placeholder="Pro" />
                  </Field>
                  <Field id="plan-slug" label="اسلاگ (آدرس/شناسه)" required hint="حروف کوچک انگلیسی، عدد و خط تیره؛ در لینک ثبت‌نام استفاده می‌شود.">
                    <Input id="plan-slug" dir="ltr" value={f.slug} onChange={(e) => set("slug", e.target.value)} className="text-left font-mono" placeholder="pro" />
                  </Field>
                  <Field id="plan-code" label={plan ? "کد داخلی (در صورت استفاده غیرقابل تغییر)" : "کد داخلی (اختیاری)"} hint="خالی بگذارید تا برابر اسلاگ قرار بگیرد.">
                    <Input id="plan-code" dir="ltr" value={f.code} disabled={!!plan} onChange={(e) => set("code", e.target.value)} className="text-left font-mono" placeholder="= اسلاگ" />
                  </Field>
                </div>
                <Field id="plan-desc" label="توضیح کوتاه (نمایش در کارت قیمت)" required>
                  <Textarea id="plan-desc" rows={2} value={f.description} onChange={(e) => set("description", e.target.value)} placeholder="این پلن برای چه کسب‌وکارهایی مناسب است؟" />
                </Field>
                <div className="grid sm:grid-cols-2 gap-3">
                  <Field id="plan-cta" label="متن دکمه (CTA)" hint="حداکثر ۶۰ کاراکتر">
                    <Input id="plan-cta" value={f.ctaText} onChange={(e) => set("ctaText", e.target.value)} placeholder="خرید پلن" />
                  </Field>
                  <Field id="plan-sort" label="ترتیب نمایش" hint="خالی = افزودن خودکار در انتهای لیست">
                    <Input id="plan-sort" dir="ltr" type="number" value={f.sortOrder} onChange={(e) => set("sortOrder", e.target.value)} className="text-left" placeholder="مثلاً 10" />
                  </Field>
                </div>
              </EditorSection>

              {/* 2. Pricing */}
              <EditorSection
                icon={<Coins className="size-4" />}
                title="قیمت و دوره صورتحساب"
                description="قیمت فروش، قیمت قبل از تخفیف و دوره محاسبه صورتحساب"
              >
                <div className="grid sm:grid-cols-2 gap-3">
                  <Field id="plan-price" label="قیمت فروش (تومان)" required>
                    <Input id="plan-price" dir="ltr" type="number" min={0} step={1} value={f.price} onChange={(e) => set("price", e.target.value)} className="text-left font-mono" />
                  </Field>
                  <Field id="plan-original" label="قیمت اصلی قبل از تخفیف (اختیاری)" hint="اگر خالی باشد، تخفیفی نمایش داده نمی‌شود.">
                    <Input id="plan-original" dir="ltr" type="number" min={0} step={1} value={f.originalPrice} onChange={(e) => set("originalPrice", e.target.value)} className="text-left font-mono" placeholder="بدون تخفیف" />
                  </Field>
                  <Field id="plan-period" label="دوره صورتحساب" required>
                    <select
                      id="plan-period"
                      value={f.billingPeriod}
                      onChange={(e) => set("billingPeriod", e.target.value)}
                      className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                    >
                      {Object.entries(BILLING_PERIOD_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                    </select>
                  </Field>
                  <Field id="plan-custom-days" label="تعداد روز دوره سفارشی" hint="فقط برای دوره سفارشی فعال است (۱ تا ۳۶۵۰ روز).">
                    <Input id="plan-custom-days" dir="ltr" type="number" min={1} max={3650} step={1} value={f.customPeriodDays} disabled={f.billingPeriod !== "custom"} onChange={(e) => set("customPeriodDays", e.target.value)} className="text-left font-mono disabled:opacity-50" />
                  </Field>
                </div>
              </EditorSection>

              {/* 3. Status toggles */}
              <EditorSection
                icon={<Settings2 className="size-4" />}
                title="وضعیت و نمایش پلن"
                description="با کلیدهای زیر می‌توانید پلن را فعال/غیرفعال، عمومی/خصوصی یا قابل خرید آنلاین کنید"
              >
                <div className="grid sm:grid-cols-2 gap-2.5">
                  {STATUS_META.map((s) => (
                    <ToggleCard
                      key={s.key}
                      id={`status-${s.key}`}
                      label={s.label}
                      description={s.desc}
                      checked={!!f[s.key]}
                      onCheckedChange={(v) => set(s.key, v)}
                    />
                  ))}
                </div>
              </EditorSection>

              {/* 4. Limits */}
              <EditorSection
                icon={<SlidersHorizontal className="size-4" />}
                title="سهمیه‌ها و محدودیت‌ها"
                description="برای هر مورد می‌توانید سقف عددی تعیین کنید، آن را غیرفعال کنید یا با کلید «نامحدود» بدون سقف قرار دهید"
              >
                <div className="flex flex-wrap items-center gap-2 rounded-xl border border-sky-500/25 bg-sky-500/5 p-3 text-[11px] text-sky-900">
                  <Info className="size-3.5 shrink-0" />
                  <span><strong>عدد مثبت</strong> = سقف مجاز</span>
                  <span className="text-sky-700/50">·</span>
                  <span><strong>۰</strong> = غیرفعال / بدون سهمیه</span>
                  <span className="text-sky-700/50">·</span>
                  <span><strong>نامحدود</strong> = بدون سقف (-۱)</span>
                </div>

                {LIMIT_GROUPS.map((group) => (
                  <div key={group.key} className="space-y-2.5">
                    <div className="flex items-center gap-2 text-xs font-semibold text-muted-foreground">
                      <span className="grid place-items-center size-6 rounded-md bg-muted text-muted-foreground">{group.icon}</span>
                      <div>
                        <div>{group.title}</div>
                        <div className="text-[10px] font-normal text-muted-foreground">{group.description}</div>
                      </div>
                    </div>
                    <div className="grid sm:grid-cols-2 gap-2.5">
                      {PLAN_LIMIT_KEYS.filter((k) => LIMIT_META[k].group === group.key).map((k) => {
                        const meta = LIMIT_META[k];
                        const unlimited = f[k] === "-1";
                        const value = String(f[k] ?? "");
                        const isZero = !unlimited && value.trim() === "0";
                        return (
                          <div key={k} className={cn("rounded-xl border p-3 space-y-2 transition-colors", unlimited ? "border-sky-500/30 bg-sky-500/[0.03]" : "bg-background")}>
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <Label htmlFor={`limit-${k}`} className="text-xs font-semibold leading-5">{meta.label}</Label>
                                <p className="text-[10px] text-muted-foreground leading-4 mt-0.5">{meta.desc}</p>
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0">
                                <Label htmlFor={`unlimited-${k}`} className="text-[10px] cursor-pointer text-muted-foreground">نامحدود</Label>
                                <Switch
                                  id={`unlimited-${k}`}
                                  checked={unlimited}
                                  onCheckedChange={(v) => toggleUnlimited(k, v)}
                                  aria-label={`${meta.label} نامحدود`}
                                />
                              </div>
                            </div>
                            <div className="flex items-center gap-2">
                              <Input
                                id={`limit-${k}`}
                                dir="ltr"
                                type="number"
                                min={0}
                                step={1}
                                inputMode="numeric"
                                disabled={unlimited}
                                value={unlimited ? "" : value}
                                placeholder={unlimited ? "نامحدود (بدون سقف)" : "0 = غیرفعال"}
                                onChange={(e) => setLimit(k, e.target.value)}
                                className="h-9 text-left font-mono disabled:bg-muted/60 disabled:opacity-100"
                              />
                              {unlimited && <Badge variant="secondary" className="shrink-0 text-[10px] border-sky-500/30 text-sky-700">بدون سقف</Badge>}
                              {isZero && <Badge variant="outline" className="shrink-0 text-[10px] text-muted-foreground">غیرفعال</Badge>}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))}

                <p className="text-[10px] text-muted-foreground leading-5">
                  این محدودیت‌ها واقعاً در سامانه اعمال می‌شوند: سقف پیام/گفتگو/توکن در چت، تعداد منابع دانش و حجم آپلود در پایگاه دانش، تعداد کانال‌ها، اپراتورها و دامنه‌های ویجت. مقدار صفر یعنی آن مورد در این پلن در دسترس نیست.
                </p>
              </EditorSection>

              {/* 5. Capabilities & display features */}
              <EditorSection
                icon={<ShieldCheck className="size-4" />}
                title="قابلیت‌های واقعی (Feature Flags)"
                description="کنترل واقعی دسترسی به امکانات؛ با خاموش‌کردن هر کلید، آن قابلیت برای مشترکان این پلن غیرفعال می‌شود"
              >
                <div className="grid sm:grid-cols-2 gap-2.5">
                  {Object.entries(FEATURE_FLAG_LABELS).map(([key, label]) => (
                    <ToggleCard
                      key={key}
                      id={`feature-${key}`}
                      label={label}
                      description={FLAG_DESCRIPTIONS[key]}
                      checked={!!f.featureFlags[key]}
                      onCheckedChange={(v) => setF((prev) => ({ ...prev, featureFlags: { ...prev.featureFlags, [key]: v } }))}
                    />
                  ))}
                </div>
                <div className="flex items-center justify-between rounded-lg bg-muted/40 px-3 py-2 text-[11px] text-muted-foreground">
                  <span>{toFa(enabledFlagCount)} از {toFa(Object.keys(FEATURE_FLAG_LABELS).length)} قابلیت فعال است</span>
                  <Sparkles className="size-3.5 text-primary" />
                </div>
              </EditorSection>

              <EditorSection
                icon={<Check className="size-4" />}
                title="ویژگی‌های نمایشی کارت قیمت"
                description="این متن‌ها فقط برای نمایش روی کارت پلن هستند و محدودیتی ایجاد نمی‌کنند"
              >
                <div className="space-y-2">
                  {f.features.map((feat, i) => (
                    <div key={i} className="flex items-center gap-2">
                      <span className="grid place-items-center size-7 rounded-md bg-muted text-[10px] text-muted-foreground shrink-0">{toFa(i + 1)}</span>
                      <Input value={feat} onChange={(e) => set("features", f.features.map((x, j) => (j === i ? e.target.value : x)))} placeholder={`ویژگی ${toFa(i + 1)}`} />
                      <Button type="button" variant="ghost" size="icon" className="size-8 shrink-0 text-destructive hover:text-destructive" onClick={() => set("features", f.features.filter((_, j) => j !== i))} aria-label="حذف ویژگی"><X className="size-3.5" /></Button>
                    </div>
                  ))}
                  <Button type="button" variant="outline" size="sm" className="gap-1.5" onClick={() => set("features", [...f.features, ""])}><Plus className="size-3.5" /> افزودن ویژگی</Button>
                </div>
              </EditorSection>
            </div>

            {/* Live preview */}
            <aside className="min-w-0">
              <div className="lg:sticky lg:top-0 space-y-3">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground px-1">
                  <Eye className="size-3.5" /> پیش‌نمایش زنده کارت قیمت
                </div>
                <Card className={cn("relative gap-3 p-4", f.popular ? "ring-2 ring-primary shadow-lg" : "")}>
                  {f.popular && (
                    <Badge className="absolute -top-3 right-1/2 translate-x-1/2 gap-1 text-[10px]">
                      <Star className="size-2.5" /> محبوب‌ترین
                    </Badge>
                  )}
                  <div className="flex flex-wrap gap-1">
                    <Badge variant="secondary" className={`text-[10px] ${f.isActive ? "bg-emerald-500/15 text-emerald-800" : "bg-muted text-muted-foreground"}`}>{f.isActive ? "فعال" : "غیرفعال"}</Badge>
                    <Badge variant="outline" className="text-[10px]">{f.isPublic ? "عمومی" : "خصوصی"}</Badge>
                    {f.selfServe && <Badge variant="outline" className="text-[10px] text-sky-700 border-sky-500/30">خرید آنلاین</Badge>}
                    {f.trialEnabled && <Badge variant="outline" className="text-[10px] text-amber-700 border-amber-500/30">دوره آزمایشی</Badge>}
                  </div>
                  <div>
                    <div className="font-bold text-base flex items-center gap-2">
                      <span className="grid place-items-center size-7 rounded-lg bg-primary/10 text-primary shrink-0"><Layers className="size-4" /></span>
                      <span className="break-words">{f.name || "نام پلن"}</span>
                    </div>
                    <p className="text-[11px] text-muted-foreground mt-1.5 leading-5 min-h-[2.5em] break-words">{f.description || "توضیح کوتاه پلن"}</p>
                  </div>
                  <div>
                    <div className="text-2xl font-black tracking-tight">{formatCurrencyAmount(previewPrice, currency)}</div>
                    <div className="text-[11px] text-muted-foreground mt-0.5">
                      {f.billingPeriod === "custom" ? `هر ${toFa(Number(f.customPeriodDays) || 30)} روز` : BILLING_PERIOD_LABELS[f.billingPeriod as keyof typeof BILLING_PERIOD_LABELS]}
                    </div>
                    {previewOriginal && previewOriginal > previewPrice && (
                      <div className="mt-1 flex items-center gap-2 text-[11px]">
                        <span className="line-through text-muted-foreground">{formatCurrencyAmount(previewOriginal, currency)}</span>
                        {previewDiscount > 0 && <Badge className="text-[10px] bg-rose-500/15 text-rose-800 border-rose-500/30">{toFa(previewDiscount)}٪ تخفیف</Badge>}
                      </div>
                    )}
                  </div>
                  <div className={cn("w-full rounded-lg px-4 py-2.5 text-center text-sm font-semibold border", f.popular ? "bg-primary text-primary-foreground border-primary" : "bg-background")}>
                    {f.ctaText || "خرید پلن"}
                  </div>
                  <div className="grid grid-cols-2 gap-1.5 text-[10px]">
                    {PLAN_LIMIT_KEYS.slice(0, 8).map((k) => {
                      const raw = String(f[k] ?? "").trim();
                      const val = raw === "" ? undefined : Number(raw);
                      const kind = planLimitKind(val);
                      return (
                        <div key={k} className={cn("rounded-lg bg-muted/50 p-1.5 text-center", kind === "disabled" && "opacity-60")}>
                          <div className={cn("font-semibold truncate", kind === "unlimited" && "text-sky-700")}>{limitLabel(raw)}</div>
                          <div className="text-muted-foreground mt-0.5 truncate">{LIMIT_META[k].label}</div>
                        </div>
                      );
                    })}
                  </div>
                  <ul className="space-y-1.5 border-t pt-3">
                    {f.features.map((x) => x.trim()).filter(Boolean).slice(0, 6).map((feat, i) => (
                      <li key={i} className="flex items-start gap-1.5 text-[11px]"><Check className="size-3.5 text-primary shrink-0 mt-0.5" /><span className="break-words leading-5">{feat}</span></li>
                    ))}
                    {Object.entries(f.featureFlags).filter(([, v]) => v).map(([k]) => (
                      <li key={k} className="flex items-start gap-1.5 text-[11px] text-muted-foreground"><Check className="size-3.5 shrink-0 mt-0.5" /><span className="break-words leading-5">{FEATURE_FLAG_LABELS[k] || k}</span></li>
                    ))}
                  </ul>
                </Card>
                <p className="text-[10px] text-muted-foreground leading-5 px-1">
                  این پیش‌نمایش تقریبی است؛ نمایش نهایی در صفحه قیمت‌ها و فرآیند ثبت‌نام ممکن است بر اساس اندازه صفحه متفاوت باشد.
                </p>
              </div>
            </aside>
          </div>
        </div>

        <DialogFooter className="border-t bg-background px-4 py-3 sm:px-6">
          <div className="flex flex-1 flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] text-muted-foreground">
              {plan ? "تغییرات پس از ذخیره روی فاکتورهای جدید اعمال می‌شود." : "پس از ایجاد، پلن در لیست مدیریت نمایش داده می‌شود."}
            </span>
            <div className="flex items-center gap-2">
              <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>انصراف</Button>
              <Button onClick={submit} disabled={busy} className="gap-1.5">
                {busy ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}
                {plan ? "ذخیره تغییرات" : "ایجاد پلن"}
              </Button>
            </div>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
