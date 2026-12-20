"use client";
import { useEffect, useState } from "react";
import { useApp } from "@/store/app-store";
import { api, type Plan } from "@/lib/api-client";
import { toFa, formatNumber } from "@/lib/format";
import { formatCurrencyAmount, formatPlanLimit, planLimitKind, BILLING_PERIOD_LABELS, FEATURE_FLAG_LABELS } from "@/lib/plans";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Accordion, AccordionItem, AccordionTrigger, AccordionContent } from "@/components/ui/accordion";
import { Check, Sparkles, Bot, MessageSquare, Users, Cpu, Star, Database } from "lucide-react";
import { toast } from "sonner";

const FAQS = [
  { q: "آیا می‌توانم قبل از پرداخت، پلتفرم را تست کنم؟", a: "بله. پس از ثبت‌نام، یک دوره آزمایشی فعال می‌شود. برای فعال‌سازی پلن‌های بالاتر، فاکتور صادر می‌کنید، مبلغ را کارت‌به‌کارت واریز و تصویر رسید را بارگذاری می‌کنید؛ پس از تأیید مدیر، پلن فعال می‌شود." },
  { q: "پرداخت چگونه انجام می‌شود؟", a: "پرداخت به‌صورت کارت‌به‌کارت به شماره کارت اعلام‌شده در صفحه پرداخت انجام می‌شود. مبلغ دقیق، شماره کارت و راهنمای واریز در همان صفحه نمایش داده می‌شود و سپس تصویر رسید را بارگذاری می‌کنید." },
  { q: "تفاوت پلن‌ها در چیست؟", a: "هر پلن سقف پیام، گفتگو، توکن، منابع دانش، تعداد کانال و کاربران و امکانات مشخصی دارد. همه این مقادیر در صفحه قیمت‌ها از تنظیمات فعلی پلتفرم نمایش داده می‌شوند." },
  { q: "اگر پلنم را ارتقا یا تنزل دهم چه می‌شود؟", a: "ارتقا بلافاصله با شروع دوره جدید اعمال می‌شود. تنزل در زمان تمدید دوره فعلی اعمال خواهد شد. فاکتورهای صادرشده، قیمت و محدودیت‌های زمان خرید خود را حفظ می‌کنند." },
];

export function PricingPage() {
  const { setView, session } = useApp();
  const [plans, setPlans] = useState<Plan[]>([]);
  const [loading, setLoading] = useState(true);
  const [currency, setCurrency] = useState("toman");
  const [starting, setStarting] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      try {
        const [planData, settings] = await Promise.all([
          api<Plan[]>("/api/plans"),
          api<{ currency: string }>("/api/public/settings").catch(() => ({ currency: "toman" })),
        ]);
        setPlans(planData);
        setCurrency(settings.currency || "toman");
      } catch {} finally { setLoading(false); }
    })();
  }, []);

  const choosePlan = async (plan: Plan) => {
    if (session?.tenant && (session.role === "business_owner" || session.role === "super_admin")) {
      setStarting(plan.id);
      try {
        const r = await api<any>("/api/billing/checkout", {
          method: "POST",
          body: JSON.stringify({ tenantId: session.tenant.id, planId: plan.id }),
        });
        window.location.assign(`/checkout/${r.invoiceId}`);
      } catch (e: any) {
        toast.error(e.message || "صدور فاکتور ممکن نشد");
        setStarting(null);
      }
      return;
    }
    try { sessionStorage.setItem("selected-plan", plan.code); } catch {}
    try { localStorage.setItem("selected-plan", plan.code); } catch {}
    setView("signup");
  };

  return (
    <div className="container mx-auto px-4 py-10 md:py-14">
      <div className="text-center max-w-2xl mx-auto mb-8">
        <Badge variant="secondary" className="mb-3 gap-1.5"><Sparkles className="size-3.5" /> پلن‌ها و تعرفه</Badge>
        <h1 className="text-3xl md:text-4xl font-black tracking-tight">پلن مناسب کسب‌وکار خود را انتخاب کنید</h1>
        <p className="text-muted-foreground mt-3 leading-7">قیمت‌ها، دوره‌ها و محدودیت‌ها مستقیماً از تنظیمات پلتفرم خوانده می‌شوند. پرداخت کارت‌به‌کارت با تأیید رسید توسط مدیر انجام می‌شود.</p>
      </div>

      {loading ? (
        <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-4">
          {Array.from({ length: 4 }).map((_, i) => <Card key={i} className="p-6"><Skeleton className="h-5 w-1/3" /><Skeleton className="h-8 w-2/3 mt-3" /><Skeleton className="h-4 w-full mt-2" /><Skeleton className="h-24 w-full mt-4" /><Skeleton className="h-9 w-full mt-4" /></Card>)}
        </div>
      ) : plans.length === 0 ? (
        <Card className="p-10 text-center text-sm text-muted-foreground">در حال حاضر پلن فعالی برای نمایش وجود ندارد.</Card>
      ) : (
        <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-4 items-stretch">
          {plans.map((plan) => {
            const popular = !!plan.popular;
            const original = plan.originalPrice && plan.originalPrice > plan.priceMonthly ? Math.round((1 - plan.priceMonthly / plan.originalPrice) * 100) : 0;
            const period = plan.billingPeriod === "custom" ? `هر ${toFa(plan.customPeriodDays || 30)} روز` : BILLING_PERIOD_LABELS[(plan.billingPeriod || "monthly") as keyof typeof BILLING_PERIOD_LABELS];
            return (
              <Card key={plan.id} className={`relative flex flex-col gap-4 py-6 transition-all ${popular ? "ring-2 ring-primary shadow-lg" : ""}`}>
                {popular && <div className="absolute -top-3 right-1/2 translate-x-1/2"><Badge className="border-transparent gap-1 shadow"><Star className="size-3" /> محبوب‌ترین</Badge></div>}
                <CardHeader className="gap-2">
                  <CardTitle className="flex items-center gap-2"><span className="grid place-items-center size-7 rounded-lg bg-primary/10 text-primary"><Sparkles className="size-4" /></span>{plan.name}</CardTitle>
                  <CardDescription>{plan.description}</CardDescription>
                </CardHeader>
                <CardContent className="flex-1 flex flex-col gap-4">
                  <div>
                    <div className="text-2xl font-black">{formatCurrencyAmount(plan.priceMonthly, currency)}</div>
                    <div className="text-xs text-muted-foreground mt-0.5">{period}</div>
                    {plan.originalPrice && plan.originalPrice > plan.priceMonthly && (
                      <div className="flex items-center gap-2 mt-1.5 text-[11px]">
                        <span className="line-through text-muted-foreground">{formatCurrencyAmount(plan.originalPrice, currency)}</span>
                        {original > 0 && <Badge className="text-[10px] bg-rose-500/15 text-rose-800 border-rose-500/30">{toFa(original)}٪ تخفیف</Badge>}
                      </div>
                    )}
                  </div>
                  <Button className="w-full" variant={popular ? "default" : "outline"} disabled={starting === plan.id || !plan.selfServe} onClick={() => choosePlan(plan)}>
                    {starting === plan.id ? "در حال صدور فاکتور…" : !plan.selfServe ? "تماس با فروش" : (plan.ctaText || "انتخاب پلن")}
                  </Button>
                  <div className="grid grid-cols-2 gap-1.5">
                    <div className="flex flex-col items-center justify-center gap-0.5 bg-muted/60 rounded-md py-2 px-1 text-center"><MessageSquare className="size-3.5 text-primary" /><div className="text-[11px] font-semibold">{formatPlanLimit(plan.messageLimit)}</div><div className="text-[9px] text-muted-foreground">پیام/ماه</div></div>
                    <div className="flex flex-col items-center justify-center gap-0.5 bg-muted/60 rounded-md py-2 px-1 text-center"><Bot className="size-3.5 text-primary" /><div className="text-[11px] font-semibold">{formatPlanLimit(plan.conversationLimit)}</div><div className="text-[9px] text-muted-foreground">گفتگو/ماه</div></div>
                    <div className="flex flex-col items-center justify-center gap-0.5 bg-muted/60 rounded-md py-2 px-1 text-center"><Database className="size-3.5 text-primary" /><div className="text-[11px] font-semibold">{formatPlanLimit(plan.knowledgeItemsLimit)}</div><div className="text-[9px] text-muted-foreground">منبع دانش</div></div>
                    <div className="flex flex-col items-center justify-center gap-0.5 bg-muted/60 rounded-md py-2 px-1 text-center"><Cpu className="size-3.5 text-primary" /><div className="text-[11px] font-semibold">{formatPlanLimit(plan.tokenLimit)}</div><div className="text-[9px] text-muted-foreground">توکن/ماه</div></div>
                    {planLimitKind(plan.voiceMinutes) !== "disabled" && planLimitKind(plan.voiceMinutes) !== "missing" && (
                      <div className="flex flex-col items-center justify-center gap-0.5 bg-muted/60 rounded-md py-2 px-1 text-center col-span-2">
                        <div className="text-[11px] font-semibold">
                          {planLimitKind(plan.voiceMinutes) === "unlimited" ? "دقیقه صوتی نامحدود" : `${formatNumber(plan.voiceMinutes)} دقیقه صوتی`}
                        </div>
                      </div>
                    )}
                  </div>
                  <div className="border-t pt-3 mt-1">
                    <div className="text-xs font-semibold text-muted-foreground mb-2">امکانات</div>
                    <ul className="space-y-2">
                      {plan.features.map((f, i) => <li key={i} className="flex items-start gap-2 text-sm"><Check className="size-4 text-primary shrink-0 mt-0.5" /><span className="leading-6">{f}</span></li>)}
                      {Object.entries(plan.featureFlags || {}).filter(([, v]) => v).map(([k]) => (
                        <li key={k} className="flex items-start gap-2 text-xs text-muted-foreground"><Check className="size-3.5 text-emerald-500 shrink-0 mt-0.5" /><span>{FEATURE_FLAG_LABELS[k] || k}</span></li>
                      ))}
                      {plan.trialEnabled && <li className="flex items-start gap-2 text-xs text-amber-700"><Sparkles className="size-3.5 shrink-0 mt-0.5" /><span>دارای دوره آزمایشی رایگان</span></li>}
                    </ul>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      <div className="max-w-3xl mx-auto mt-14">
        <h2 className="text-xl font-bold text-center mb-4">سؤالات متداول پلن‌ها و پرداخت</h2>
        <Accordion type="single" collapsible className="w-full">
          {FAQS.map((f, i) => (
            <AccordionItem key={i} value={`faq-${i}`}>
              <AccordionTrigger className="text-right text-sm font-medium">{f.q}</AccordionTrigger>
              <AccordionContent className="text-sm text-muted-foreground leading-7">{f.a}</AccordionContent>
            </AccordionItem>
          ))}
        </Accordion>
      </div>
    </div>
  );
}
