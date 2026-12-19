"use client";
import * as React from "react";
import { useAsync, ErrorState, SectionCard, StatCard, CHART_COLORS } from "./shared";
import { api, type Plan } from "@/lib/api-client";
import { formatNumber, toFa } from "@/lib/format";
import { formatCurrencyAmount, BILLING_PERIOD_LABELS, FEATURE_FLAG_LABELS, PLAN_LIMIT_KEYS } from "@/lib/plans";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Skeleton } from "@/components/ui/skeleton";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import {
  Check, Star, MessageSquare, Phone, Cpu, Coins, Pencil, Loader2, Plus, X, Copy, Archive,
  ArchiveRestore, Trash2, ArrowUp, ArrowDown, Users, Database, GripVertical, Layers, RefreshCw, Send, Eye,
} from "lucide-react";
import { toast } from "sonner";

const LIMIT_LABELS: Record<string, string> = {
  messageLimit: "پیام / ماه",
  conversationLimit: "گفتگو / ماه",
  voiceMinutes: "دقیقه صوتی",
  tokenLimit: "توکن / ماه",
  knowledgeItemsLimit: "منبع دانش",
  knowledgeStorageMb: "فضای دانش (مگابایت)",
  channelsLimit: "کانال متصل",
  operatorsLimit: "اپراتور",
  domainsLimit: "دامنه ویجت",
  uploadSizeMb: "حجم هر فایل (مگابایت)",
};

function limitText(key: string, value: number | undefined): string {
  if (value === undefined || value === null) return "—";
  if (value === -1) return "نامحدود";
  if (["messageLimit", "conversationLimit", "voiceMinutes", "tokenLimit"].includes(key) && value === 0) return "نامحدود";
  if (key === "tokenLimit") return formatNumber(value);
  return formatNumber(value);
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
        <Card className="p-5"><Skeleton className="h-20 w-full" /></Card>
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 4 }).map((_, i) => <Card key={i} className="p-5"><Skeleton className="h-72 w-full" /></Card>)}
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

  return (
    <div className="space-y-4">
      <SectionCard
        title="مدیریت پلن‌ها"
        description="قیمت، دوره صورتحساب، محدودیت‌ها و قابلیت‌ها از همین‌جا کنترل می‌شود؛ همه صفحات و سهمیه‌ها از جدول پلن‌ها در پایگاه‌داده می‌خوانند."
        action={
          <Button size="sm" onClick={() => setEditing("new")} className="gap-1.5"><Plus className="size-4" /> پلن جدید</Button>
        }
      >
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 text-sm">
          <div className="rounded-lg border p-3"><div className="text-xs text-muted-foreground">پلن‌های فعال و عمومی</div><div className="text-xl font-bold mt-1">{toFa(activePublic)}</div></div>
          <div className="rounded-lg border p-3"><div className="text-xs text-muted-foreground">کل پلن‌ها</div><div className="text-xl font-bold mt-1">{toFa(plans.length)}</div></div>
          <div className="rounded-lg border p-3"><div className="text-xs text-muted-foreground">کسب‌وکارهای روی پلن‌ها</div><div className="text-xl font-bold mt-1">{formatNumber(totalTenants)}</div></div>
          <div className="rounded-lg border p-3"><div className="text-xs text-muted-foreground">درآمد ماهانه تخمینی</div><div className="text-xl font-bold mt-1">{formatCurrencyAmount(estRevenue, currency)}</div></div>
        </div>
        <p className="mt-3 text-[11px] text-muted-foreground leading-6">
          واحد پول نمایشی: <strong>{currency === "rial" ? "ریال" : "تومان"}</strong> (قابل تغییر در تنظیمات پلتفرم). تغییر قیمت یا محدودیت فقط روی فاکتورها و تمدیدهای جدید اثر دارد؛ مشترکان فعلی تا تمدید، محدودیت‌های زمان خرید خود را نگه می‌دارند. برای اعمال فوری روی مشترکان فعلی از دکمه «اعمال روی مشترکان» استفاده کنید.
        </p>
      </SectionCard>

      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {plans.map((plan, i) => {
          const accent = CHART_COLORS[i % CHART_COLORS.length];
          const discount = plan.originalPrice && plan.originalPrice > plan.priceMonthly
            ? Math.round((1 - plan.priceMonthly / plan.originalPrice) * 100)
            : 0;
          return (
            <Card
              key={plan.id}
              draggable
              onDragStart={() => setDragged(plan.id)}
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
              onDragEnd={() => setDragged(null)}
              className={`p-5 gap-0 relative overflow-hidden ${plan.archived ? "opacity-70 border-dashed" : ""}`}
            >
              <div className="absolute inset-x-0 top-0 h-1" style={{ background: accent }} />
              <div className="flex items-start justify-between gap-2 mb-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <GripVertical className="size-3.5 text-muted-foreground cursor-grab" aria-hidden />
                    <h3 className="font-semibold leading-6 break-words line-clamp-2">{plan.name}</h3>
                    {plan.popular && <Badge className="text-[10px] gap-0.5"><Star className="size-2.5" /> محبوب</Badge>}
                  </div>
                  <div className="text-[11px] font-mono text-muted-foreground mt-0.5" dir="ltr">{plan.slug || plan.code} · {plan.code}</div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <Button variant="ghost" size="icon" className="size-7" onClick={() => move(i, -1)} disabled={i === 0} title="انتقال به بالا" aria-label="انتقال به بالا"><ArrowUp className="size-3.5" /></Button>
                  <Button variant="ghost" size="icon" className="size-7" onClick={() => move(i, 1)} disabled={i === plans.length - 1} title="انتقال به پایین" aria-label="انتقال به پایین"><ArrowDown className="size-3.5" /></Button>
                  <Button variant="outline" size="icon" className="size-7" onClick={() => setEditing(plan)} title="ویرایش پلن" aria-label={`ویرایش ${plan.name}`}><Pencil className="size-3.5" /></Button>
                </div>
              </div>

              <div className="flex flex-wrap gap-1 mb-3 text-[10px]">
                {plan.archived ? <Badge variant="secondary" className="text-[10px]">بایگانی</Badge> :
                  <Badge variant="secondary" className={`text-[10px] ${plan.isActive ? "bg-emerald-500/15 text-emerald-800" : "bg-muted text-muted-foreground"}`}>{plan.isActive ? "فعال" : "غیرفعال"}</Badge>}
                {plan.isPublic ? <Badge variant="outline" className="text-[10px]">عمومی</Badge> : <Badge variant="outline" className="text-[10px] text-muted-foreground">خصوصی</Badge>}
                {plan.selfServe ? <Badge variant="outline" className="text-[10px] text-sky-700 border-sky-500/30">خرید آنلاین</Badge> : <Badge variant="outline" className="text-[10px] text-muted-foreground">فروش دستی</Badge>}
                {plan.trialEnabled && <Badge variant="outline" className="text-[10px] text-amber-700 border-amber-500/30">دوره آزمایشی</Badge>}
              </div>

              <div className="mb-3">
                <div className="flex items-baseline gap-2 flex-wrap">
                  <div className="text-2xl font-bold">{formatCurrencyAmount(plan.priceMonthly, currency)}</div>
                  {plan.originalPrice && plan.originalPrice > plan.priceMonthly && (
                    <div className="text-xs text-muted-foreground line-through">{formatCurrencyAmount(plan.originalPrice, currency)}</div>
                  )}
                  {discount > 0 && <Badge className="text-[10px] bg-rose-500/15 text-rose-800 border-rose-500/30">{toFa(discount)}٪ تخفیف</Badge>}
                </div>
                <div className="text-[11px] text-muted-foreground mt-0.5">{periodLabel(plan)}</div>
              </div>

              <p className="text-xs text-muted-foreground mb-3 min-h-[2.5em] leading-5">{plan.description}</p>

              <div className="grid grid-cols-2 gap-1.5 mb-3 text-[11px]">
                {PLAN_LIMIT_KEYS.slice(0, 6).map((k) => (
                  <div key={k} className="flex justify-between gap-1 rounded bg-muted/50 px-2 py-1">
                    <span className="text-muted-foreground truncate">{LIMIT_LABELS[k]}</span>
                    <span className="font-medium tabular-nums shrink-0">{limitText(k, (plan as any)[k])}</span>
                  </div>
                ))}
              </div>

              <div className="space-y-1 mb-3 min-h-[4.5em]">
                {plan.features.slice(0, 4).map((f, idx) => (
                  <div key={idx} className="flex items-start gap-1.5 text-[11px]">
                    <Check className="size-3 mt-0.5 text-primary shrink-0" />
                    <span className="leading-5">{f}</span>
                  </div>
                ))}
              </div>

              <div className="flex flex-wrap gap-1 mb-3">
                {Object.entries(plan.featureFlags || {}).filter(([, v]) => v).slice(0, 6).map(([k]) => (
                  <Badge key={k} variant="outline" className="text-[9px]">{FEATURE_FLAG_LABELS[k] || k}</Badge>
                ))}
              </div>

              <div className="border-t pt-3 grid grid-cols-3 gap-2 text-[11px] mb-3">
                <div><div className="text-muted-foreground flex items-center gap-1"><Users className="size-3" /> کسب‌وکار</div><div className="font-bold mt-0.5">{formatNumber(plan._count?.tenants || 0)}</div></div>
                <div><div className="text-muted-foreground flex items-center gap-1"><Layers className="size-3" /> اشتراک</div><div className="font-bold mt-0.5">{formatNumber(plan._count?.subscriptions || 0)}</div></div>
                <div><div className="text-muted-foreground flex items-center gap-1"><Coins className="size-3" /> فاکتور</div><div className="font-bold mt-0.5">{formatNumber(plan._count?.invoices || 0)}</div></div>
              </div>

              <div className="flex flex-wrap gap-1.5">
                <Button size="sm" variant="outline" className="h-7 text-[11px] gap-1" onClick={() => duplicate(plan)} disabled={busyId === plan.id}><Copy className="size-3" /> کپی</Button>
                <Button size="sm" variant="outline" className="h-7 text-[11px] gap-1" onClick={() => setConfirmApply(plan)} disabled={busyId === plan.id}><Send className="size-3" /> اعمال روی مشترکان</Button>
                <Button size="sm" variant={plan.archived ? "outline" : "ghost"} className={`h-7 text-[11px] gap-1 ${plan.archived ? "" : "text-amber-700"}`} onClick={() => archiveToggle(plan)} disabled={busyId === plan.id}>
                  {plan.archived ? <ArchiveRestore className="size-3" /> : <Archive className="size-3" />} {plan.archived ? "خروج از بایگانی" : "بایگانی"}
                </Button>
                {(plan._count?.tenants || 0) + (plan._count?.subscriptions || 0) + (plan._count?.invoices || 0) === 0 && (
                  <Button size="sm" variant="ghost" className="h-7 text-[11px] gap-1 text-destructive" onClick={() => hardDelete(plan)} disabled={busyId === plan.id}><Trash2 className="size-3" /> حذف</Button>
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
        <DialogContent>
          <DialogHeader>
            <DialogTitle>اعمال محدودیت‌های جدید روی مشترکان فعلی</DialogTitle>
            <DialogDescription>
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
  return {
    name: plan?.name || "",
    nameEn: plan?.nameEn || "",
    slug: plan?.slug || "",
    code: plan?.code || "",
    description: plan?.description || "",
    price: String(plan?.priceMonthly ?? 0),
    originalPrice: plan?.originalPrice != null ? String(plan.originalPrice) : "",
    billingPeriod: plan?.billingPeriod || "monthly",
    customPeriodDays: plan?.customPeriodDays != null ? String(plan.customPeriodDays) : "",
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
    features: plan?.features?.length ? plan.features : [""],
    featureFlags: {
      humanHandoff: plan?.featureFlags?.humanHandoff !== false,
      bookings: plan?.featureFlags?.bookings !== false,
      leadCapture: plan?.featureFlags?.leadCapture !== false,
      export: plan?.featureFlags?.export !== false,
      customBranding: plan?.featureFlags?.customBranding !== false,
      apiAccess: plan?.featureFlags?.apiAccess !== false,
      prioritySupport: !!plan?.featureFlags?.prioritySupport,
    },
  };
}

function PlanEditorDialog({ plan, currency, open, onOpenChange, onSave }: {
  plan: Plan | null; currency: string; open: boolean; onOpenChange: (o: boolean) => void; onSave: (payload: any) => Promise<void>;
}) {
  const [f, setF] = React.useState<FormState>(() => initialForm(plan));
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState("");
  React.useEffect(() => { if (open) { setF(initialForm(plan)); setError(""); } }, [open, plan]);

  const set = <K extends keyof FormState>(k: K, v: FormState[K]) => setF((prev) => ({ ...prev, [k]: v }));
  const setNum = (k: keyof FormState, v: string) => setF((prev) => ({ ...prev, [k]: v }));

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
    if (f.name.trim().length < 2) return "نام پلن (فارسی) را وارد کنید.";
    if (!/^[a-z0-9][a-z0-9-]{1,40}$/.test(f.slug.trim().toLowerCase())) return "اسلاگ انگلیسی (۲ تا ۴۱ کاراکتر: حروف کوچک، عدد، خط تیره) وارد کنید.";
    if (f.description.trim().length < 2) return "توضیح کوتاه پلن را وارد کنید.";
    if (!Number.isFinite(Number(f.price)) || Number(f.price) < 0) return "قیمت باید عدد صحیح نامنفی باشد.";
    if (f.originalPrice.trim() !== "" && (!Number.isFinite(Number(f.originalPrice)) || Number(f.originalPrice) < Number(f.price))) return "قیمت اصلی باید بزرگ‌تر یا مساوی قیمت فروش باشد.";
    if (f.billingPeriod === "custom" && (!Number.isFinite(Number(f.customPeriodDays)) || Number(f.customPeriodDays) < 1)) return "تعداد روز دوره سفارشی را وارد کنید.";
    for (const k of PLAN_LIMIT_KEYS) {
      const v = Number(f[k as keyof FormState]);
      if (!Number.isFinite(v) || v < -1) return `مقدار ${LIMIT_LABELS[k]} نامعتبر است.`;
    }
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

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-5xl max-h-[92vh] overflow-y-auto scroll-area">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Pencil className="size-4" /> {plan ? `ویرایش پلن ${plan.name}` : "ایجاد پلن جدید"}
          </DialogTitle>
          <DialogDescription>
            قیمت‌ها به تومان ذخیره می‌شوند و بسته به تنظیم واحد پول پلتفرم ({currency === "rial" ? "ریال" : "تومان"}) نمایش داده می‌شوند. تغییرات فقط روی فاکتورهای جدید و تمدیدها اثر دارد.
          </DialogDescription>
        </DialogHeader>

        <div className="grid lg:grid-cols-3 gap-5">
          <div className="lg:col-span-2 space-y-5">
            {error && <div role="alert" className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive">{error}</div>}

            {/* Identity */}
            <section className="space-y-3">
              <h4 className="text-xs font-bold text-muted-foreground">مشخصات پلن</h4>
              <div className="grid sm:grid-cols-2 gap-3">
                <div className="space-y-1.5"><Label htmlFor="plan-name">نام فارسی *</Label><Input id="plan-name" value={f.name} onChange={(e) => set("name", e.target.value)} placeholder="مثلاً پلن حرفه‌ای" /></div>
                <div className="space-y-1.5"><Label htmlFor="plan-name-en">نام انگلیسی (اختیاری)</Label><Input id="plan-name-en" dir="ltr" value={f.nameEn} onChange={(e) => set("nameEn", e.target.value)} className="text-left" placeholder="Pro" /></div>
                <div className="space-y-1.5"><Label htmlFor="plan-slug">اسلاگ (آدرس/شناسه) *</Label><Input id="plan-slug" dir="ltr" value={f.slug} onChange={(e) => set("slug", e.target.value)} className="text-left font-mono" placeholder="pro" /></div>
                <div className="space-y-1.5"><Label htmlFor="plan-code">کد داخلی {plan ? "(غیرقابل تغییر در صورت استفاده)" : "(اختیاری)"}</Label><Input id="plan-code" dir="ltr" value={f.code} disabled={!!plan} onChange={(e) => set("code", e.target.value)} className="text-left font-mono" placeholder="= اسلاگ" /></div>
              </div>
              <div className="space-y-1.5"><Label htmlFor="plan-desc">توضیح کوتاه (نمایش در کارت قیمت) *</Label><Textarea id="plan-desc" rows={2} value={f.description} onChange={(e) => set("description", e.target.value)} /></div>
              <div className="grid sm:grid-cols-2 gap-3">
                <div className="space-y-1.5"><Label htmlFor="plan-cta">متن دکمه (CTA)</Label><Input id="plan-cta" value={f.ctaText} onChange={(e) => set("ctaText", e.target.value)} placeholder="خرید پلن" /></div>
                <div className="space-y-1.5"><Label htmlFor="plan-sort">ترتیب نمایش (خالی = خودکار)</Label><Input id="plan-sort" dir="ltr" type="number" value={f.sortOrder} onChange={(e) => set("sortOrder", e.target.value)} className="text-left" /></div>
              </div>
            </section>

            {/* Pricing */}
            <section className="space-y-3">
              <h4 className="text-xs font-bold text-muted-foreground">قیمت و دوره صورتحساب</h4>
              <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="space-y-1.5"><Label htmlFor="plan-price">قیمت (تومان) *</Label><Input id="plan-price" dir="ltr" type="number" min={0} value={f.price} onChange={(e) => set("price", e.target.value)} className="text-left font-mono" /></div>
                <div className="space-y-1.5"><Label htmlFor="plan-original">قیمت اصلی قبل از تخفیف (اختیاری)</Label><Input id="plan-original" dir="ltr" type="number" min={0} value={f.originalPrice} onChange={(e) => set("originalPrice", e.target.value)} className="text-left font-mono" placeholder="بدون تخفیف" /></div>
                <div className="space-y-1.5">
                  <Label htmlFor="plan-period">دوره صورتحساب *</Label>
                  <select id="plan-period" value={f.billingPeriod} onChange={(e) => set("billingPeriod", e.target.value)} className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring">
                    {Object.entries(BILLING_PERIOD_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                  </select>
                </div>
                <div className="space-y-1.5"><Label htmlFor="plan-custom-days">روز دوره سفارشی</Label><Input id="plan-custom-days" dir="ltr" type="number" min={1} max={3650} value={f.customPeriodDays} disabled={f.billingPeriod !== "custom"} onChange={(e) => set("customPeriodDays", e.target.value)} className="text-left font-mono" /></div>
              </div>
              <div className="flex flex-wrap gap-x-5 gap-y-2 pt-1">
                {([
                  ["trialEnabled", "دوره آزمایشی دارد"],
                  ["isActive", "فعال (قابل خرید/استفاده)"],
                  ["isPublic", "نمایش در صفحه قیمت‌ها (عمومی)"],
                  ["selfServe", "خرید آنلاین بدون دخالت مدیر"],
                  ["popular", "برجسته / محبوب‌ترین"],
                ] as const).map(([key, label]) => (
                  <label key={key} className="flex items-center gap-2 text-xs cursor-pointer">
                    <Switch checked={!!f[key]} onCheckedChange={(v) => set(key, v)} />
                    {label}
                  </label>
                ))}
              </div>
            </section>

            {/* Limits */}
            <section className="space-y-3">
              <h4 className="text-xs font-bold text-muted-foreground">محدودیت‌های اعمال‌شده (۰ یا -۱ = نامحدود؛ برای پلن‌های محدودشده عدد وارد کنید)</h4>
              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {PLAN_LIMIT_KEYS.map((k) => (
                  <div key={k} className="space-y-1.5">
                    <Label htmlFor={`limit-${k}`} className="text-xs">{LIMIT_LABELS[k]}</Label>
                    <Input id={`limit-${k}`} dir="ltr" type="number" min={-1} value={f[k as keyof FormState] as string} onChange={(e) => setNum(k as keyof FormState, e.target.value)} className="text-left font-mono" />
                  </div>
                ))}
              </div>
              <p className="text-[10px] text-muted-foreground leading-5">
                این محدودیت‌ها واقعاً در سامانه اعمال می‌شوند: سقف پیام/گفتگو/توکن/صوتی در چت و وب‌هوک، تعداد منابع دانش و حجم آپلود در پایگاه دانش، تعداد کانال‌ها، اپراتورها و دامنه‌های ویجت.
              </p>
            </section>

            {/* Features & flags */}
            <section className="space-y-3">
              <h4 className="text-xs font-bold text-muted-foreground">قابلیت‌ها (قابل نمایش روی کارت قیمت + کنترل واقعی دسترسی)</h4>
              <div className="grid sm:grid-cols-2 gap-2">
                {Object.entries(FEATURE_FLAG_LABELS).map(([key, label]) => (
                  <label key={key} className="flex items-center justify-between gap-3 rounded-lg border p-2.5 text-xs cursor-pointer">
                    <span>{label}</span>
                    <Switch checked={!!f.featureFlags[key]} onCheckedChange={(v) => setF((prev) => ({ ...prev, featureFlags: { ...prev.featureFlags, [key]: v } }))} />
                  </label>
                ))}
              </div>
              <div className="space-y-1.5">
                <Label>فهرست ویژگی‌های نمایشی (متن آزاد روی کارت)</Label>
                {f.features.map((feat, i) => (
                  <div key={i} className="flex items-center gap-2">
                    <Input value={feat} onChange={(e) => set("features", f.features.map((x, j) => (j === i ? e.target.value : x)))} placeholder={`ویژگی ${toFa(i + 1)}`} />
                    <Button type="button" variant="ghost" size="icon" className="size-8 shrink-0 text-destructive" onClick={() => set("features", f.features.filter((_, j) => j !== i))} aria-label="حذف ویژگی"><X className="size-3.5" /></Button>
                  </div>
                ))}
                <Button type="button" variant="outline" size="sm" className="gap-1.5 mt-1" onClick={() => set("features", [...f.features, ""])}><Plus className="size-3.5" /> افزودن ویژگی</Button>
              </div>
            </section>
          </div>

          {/* Live preview */}
          <aside className="lg:col-span-1">
            <div className="sticky top-2 space-y-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground"><Eye className="size-3.5" /> پیش‌نمایش زنده کارت قیمت</div>
              <Card className={`relative p-5 gap-3 ${f.popular ? "ring-2 ring-primary shadow-lg" : ""}`}>
                {f.popular && <Badge className="absolute -top-3 right-1/2 translate-x-1/2 gap-1 text-[10px]"><Star className="size-2.5" /> محبوب‌ترین</Badge>}
                <div>
                  <div className="font-bold text-lg flex items-center gap-2">
                    <span className="grid place-items-center size-7 rounded-lg bg-primary/10 text-primary"><Layers className="size-4" /></span>
                    {f.name || "نام پلن"}
                  </div>
                  <p className="text-xs text-muted-foreground mt-1 leading-5 min-h-[2.5em]">{f.description || "توضیح کوتاه پلن"}</p>
                </div>
                <div>
                  <div className="text-2xl font-black">{formatCurrencyAmount(previewPrice, currency)}</div>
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
                <Button className="w-full" variant={f.popular ? "default" : "outline"} type="button">{f.ctaText || "خرید پلن"}</Button>
                <div className="grid grid-cols-2 gap-1.5 text-[10px]">
                  {PLAN_LIMIT_KEYS.slice(0, 6).map((k) => (
                    <div key={k} className="rounded bg-muted/60 p-1.5 text-center">
                      <div className="font-semibold">{limitText(k, Number(f[k as keyof FormState]))}</div>
                      <div className="text-muted-foreground mt-0.5">{LIMIT_LABELS[k]}</div>
                    </div>
                  ))}
                </div>
                <ul className="space-y-1.5 border-t pt-3">
                  {f.features.filter((x) => x.trim()).map((feat, i) => (
                    <li key={i} className="flex items-start gap-1.5 text-[11px]"><Check className="size-3.5 text-primary shrink-0 mt-0.5" /><span>{feat}</span></li>
                  ))}
                  {Object.entries(f.featureFlags).filter(([, v]) => v).map(([k]) => (
                    <li key={k} className="flex items-start gap-1.5 text-[11px] text-muted-foreground"><Check className="size-3.5 shrink-0 mt-0.5" /><span>{FEATURE_FLAG_LABELS[k] || k}</span></li>
                  ))}
                </ul>
              </Card>
            </div>
          </aside>
        </div>

        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={() => onOpenChange(false)}>انصراف</Button>
          <Button onClick={submit} disabled={busy} className="gap-1.5">
            {busy ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />}
            {plan ? "ذخیره تغییرات" : "ایجاد پلن"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
