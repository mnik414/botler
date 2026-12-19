import Link from "next/link";
import Image from "next/image";
import {
  Sparkles, MessageSquare, Brain, Plug, UserPlus, CalendarCheck, Headset, BarChart3, ShieldCheck,
  ArrowLeft, CheckCircle2, Globe, Bot, Star, Zap, Clock, Smartphone, FileText,
} from "lucide-react";
import { MARKETING_FEATURES, MARKETING_CHANNELS, HOME_STEPS, MARKETING_FAQS } from "@/lib/content/marketing";
import { formatCurrencyAmount, BILLING_PERIOD_LABELS } from "@/lib/plans";
import type { PlanSnapshot } from "@/lib/plans";

const ICONS: Record<string, any> = {
  brain: Brain, message: MessageSquare, plug: Plug, user: UserPlus,
  calendar: CalendarCheck, headset: Headset, chart: BarChart3, shield: ShieldCheck,
};

export type HomePlan = PlanSnapshot;

export function HomeContent({ plans, currency }: { plans: HomePlan[]; currency: string }) {
  return (
    <>
      {/* Hero */}
      <section className="relative overflow-hidden border-b border-border/50" aria-labelledby="hero-title">
        <div aria-hidden className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_85%_10%,rgba(16,185,129,.14),transparent_42%),radial-gradient(circle_at_10%_90%,rgba(13,148,136,.10),transparent_40%)]" />
        <div className="container mx-auto max-w-6xl px-4 py-14 md:py-20 grid lg:grid-cols-2 gap-10 items-center relative">
          <div className="text-center lg:text-right">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-primary/25 bg-primary/10 text-primary px-3 py-1 text-xs font-medium">
              <Sparkles className="size-3.5" /> پلتفرم ایرانی منشی هوش مصنوعی
            </span>
            <h1 id="hero-title" className="text-[1.65rem] sm:text-4xl md:text-5xl lg:text-[3.15rem] font-black leading-[1.5] tracking-tight mt-4">
              <span className="block">منشی هوشمند <span className="text-primary whitespace-nowrap">هوش مصنوعی</span></span>
              <span className="block">اختصاصی برای کسب‌وکار شما</span>
            </h1>
            <p className="text-base md:text-lg text-muted-foreground leading-8 mt-5 max-w-xl mx-auto lg:mx-0">
              باتلر به سوالات مشتریان شما در ویجت سایت، تلگرام و بله مسنجر پاسخ می‌دهد، از پایگاه دانش خودتان استفاده می‌کند، لید و رزرو ثبت می‌کند و در موارد حساس گفتگو را به اپراتور انسانی می‌سپارد.
            </p>
            <div className="flex flex-col sm:flex-row gap-3 justify-center lg:justify-start mt-7">
              <Link href="/signup" className="inline-flex items-center justify-center gap-2 rounded-xl bg-primary px-5 h-12 text-base font-semibold text-primary-foreground shadow-sm hover:opacity-90 transition-opacity">
                <Bot className="size-5" /> ساخت منشی رایگان
                <ArrowLeft className="size-4" />
              </Link>
              <Link href="/how-it-works" className="inline-flex items-center justify-center gap-2 rounded-xl border px-5 h-12 text-base font-medium hover:bg-accent transition-colors">
                <MessageSquare className="size-5" /> نحوه کار باتلر
              </Link>
            </div>
            <ul className="flex flex-wrap items-center justify-center lg:justify-start gap-x-5 gap-y-2 mt-6 text-xs sm:text-sm text-muted-foreground">
              <li className="flex items-center gap-1.5"><CheckCircle2 className="size-4 text-primary" /> راه‌اندازی بدون کدنویسی</li>
              <li className="flex items-center gap-1.5"><CheckCircle2 className="size-4 text-primary" /> پاسخ فقط از دانش خودتان</li>
              <li className="flex items-center gap-1.5"><CheckCircle2 className="size-4 text-primary" /> انتقال به اپراتور انسانی</li>
            </ul>
          </div>
          <div className="relative mx-auto w-full max-w-lg lg:max-w-xl">
            <div aria-hidden className="absolute -z-10 -inset-4 rounded-[2rem] bg-primary/5 blur-2xl" />
            <Image src="/illustrations/hero-chat.svg" alt="نمای گفتگوی مشتری با منشی هوشمند باتلر و پاسخ خودکار بر پایه پایگاه دانش کسب‌وکار" width={560} height={420} priority unoptimized sizes="(max-width: 1024px) 90vw, 560px" className="w-full h-auto" />
            <div className="mt-3 grid grid-cols-3 gap-2 text-center text-[11px] sm:text-xs text-muted-foreground">
              <div className="rounded-xl border bg-card/70 px-2 py-2"><Clock className="size-4 text-primary mx-auto mb-1" /> پاسخ ۲۴ ساعته</div>
              <div className="rounded-xl border bg-card/70 px-2 py-2"><FileText className="size-4 text-primary mx-auto mb-1" /> دانش اختصاصی شما</div>
              <div className="rounded-xl border bg-card/70 px-2 py-2"><Smartphone className="size-4 text-primary mx-auto mb-1" /> موبایل و دسکتاپ</div>
            </div>
          </div>
        </div>
      </section>

      {/* Feature highlights */}
      <section className="container mx-auto max-w-6xl px-4 py-14 md:py-20" aria-labelledby="features-title">
        <div className="text-center max-w-2xl mx-auto">
          <span className="inline-flex items-center gap-1.5 rounded-full border bg-muted/60 px-3 py-1 text-xs font-medium text-muted-foreground"><Zap className="size-3.5 text-primary" /> امکانات کلیدی</span>
          <h2 id="features-title" className="text-2xl md:text-3xl font-black mt-3">هر آنچه برای یک منشی حرفه‌ای لازم دارید</h2>
          <p className="text-muted-foreground leading-7 mt-3">از پایگاه دانش اختصاصی و پاسخ‌گویی چندکاناله تا ثبت لید، رزرو و تحلیل گفتگو؛ همه در یک پنل فارسی.</p>
        </div>
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4 mt-10">
          {MARKETING_FEATURES.map((f) => {
            const Icon = ICONS[f.icon] || Sparkles;
            return (
              <article key={f.id} className="rounded-2xl border bg-card p-5 hover:shadow-md transition-shadow">
                <div className="grid place-items-center size-10 rounded-xl bg-primary/10 text-primary mb-3"><Icon className="size-5" /></div>
                <h3 className="font-bold text-sm mb-2">{f.title}</h3>
                <p className="text-xs sm:text-sm text-muted-foreground leading-6">{f.desc}</p>
              </article>
            );
          })}
        </div>
        <div className="text-center mt-8">
          <Link href="/features" className="inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:underline">مشاهده همه امکانات <ArrowLeft className="size-4" /></Link>
        </div>
      </section>

      {/* How it works */}
      <section className="border-y bg-muted/30" aria-labelledby="steps-title">
        <div className="container mx-auto max-w-6xl px-4 py-14 md:py-20">
          <div className="text-center max-w-2xl mx-auto">
            <span className="inline-flex items-center gap-1.5 rounded-full border bg-background px-3 py-1 text-xs font-medium text-muted-foreground"><Sparkles className="size-3.5 text-primary" /> شروع سریع</span>
            <h2 id="steps-title" className="text-2xl md:text-3xl font-black mt-3">در چهار قدم، منشی خود را راه‌اندازی کنید</h2>
          </div>
          <ol className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4 mt-10">
            {HOME_STEPS.map((s) => (
              <li key={s.n} className="rounded-2xl border bg-card p-5 relative">
                <span className="grid place-items-center size-9 rounded-full bg-primary text-primary-foreground font-black text-sm mb-3">{["۱","۲","۳","۴"][s.n-1]}</span>
                <h3 className="font-bold text-sm mb-1.5">{s.title}</h3>
                <p className="text-xs sm:text-sm text-muted-foreground leading-6">{s.desc}</p>
              </li>
            ))}
          </ol>
          <div className="text-center mt-8">
            <Link href="/how-it-works" className="inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:underline">جزئیات مراحل راه‌اندازی <ArrowLeft className="size-4" /></Link>
          </div>
        </div>
      </section>

      {/* Channels */}
      <section className="container mx-auto max-w-6xl px-4 py-14 md:py-20" aria-labelledby="channels-home-title">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8">
          <div className="max-w-2xl">
            <span className="inline-flex items-center gap-1.5 rounded-full border bg-muted/60 px-3 py-1 text-xs font-medium text-muted-foreground"><Globe className="size-3.5 text-primary" /> کانال‌ها</span>
            <h2 id="channels-home-title" className="text-2xl md:text-3xl font-black mt-3">یک منشی، روی همه کانال‌های مشتریان</h2>
            <p className="text-muted-foreground leading-7 mt-2">ویجت سبک وب‌سایت، تلگرام و بله مسنجر آماده اتصال هستند و اتصال اینستاگرام و واتساپ بیزینس با اعتبارنامه Meta انجام می‌شود.</p>
          </div>
          <Link href="/channels" className="inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:underline shrink-0">جزئیات کانال‌ها <ArrowLeft className="size-4" /></Link>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          {MARKETING_CHANNELS.map((c) => (
            <div key={c.id} className="rounded-2xl border bg-card p-4 text-center">
              <Image src={c.image} alt={`نشان ${c.name}`} width={44} height={44} unoptimized className="mx-auto rounded-xl" />
              <div className="font-semibold text-xs mt-2.5">{c.name}</div>
              <div className="text-[10px] text-muted-foreground mt-1">{c.status}</div>
            </div>
          ))}
        </div>
      </section>

      {/* Pricing preview from DB */}
      {plans.length > 0 && (
        <section className="border-y bg-muted/30" aria-labelledby="plans-home-title">
          <div className="container mx-auto max-w-6xl px-4 py-14 md:py-20">
            <div className="text-center max-w-2xl mx-auto">
              <span className="inline-flex items-center gap-1.5 rounded-full border bg-background px-3 py-1 text-xs font-medium text-muted-foreground"><Star className="size-3.5 text-primary" /> پلن‌ها</span>
              <h2 id="plans-home-title" className="text-2xl md:text-3xl font-black mt-3">پلن متناسب با کسب‌وکار خود را انتخاب کنید</h2>
              <p className="text-muted-foreground leading-7 mt-3">قیمت‌ها، دوره‌ها و محدودیت‌ها از تنظیمات فعلی پلتفرم خوانده می‌شوند. پرداخت کارت‌به‌کارت با تأیید رسید انجام می‌شود.</p>
            </div>
            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4 mt-10 items-stretch">
              {plans.slice(0, 4).map((p) => (
                <article key={p.id} className={`rounded-2xl border bg-card p-5 flex flex-col gap-3 relative ${p.popular ? "ring-2 ring-primary shadow-md" : ""}`}>
                  {p.popular && <span className="absolute -top-3 right-5 rounded-full bg-primary text-primary-foreground text-[10px] font-semibold px-2.5 py-1">محبوب‌ترین</span>}
                  <div>
                    <h3 className="font-bold">{p.name}</h3>
                    <p className="text-xs text-muted-foreground mt-1 leading-5 min-h-[2.5em]">{p.description}</p>
                  </div>
                  <div>
                    <div className="text-xl font-black">{formatCurrencyAmount(p.price, currency)}</div>
                    <div className="text-[11px] text-muted-foreground mt-0.5">
                      {p.billingPeriod === "custom" ? `هر ${p.customPeriodDays || 30} روز` : BILLING_PERIOD_LABELS[p.billingPeriod]}
                    </div>
                    {p.originalPrice && p.originalPrice > p.price && (
                      <div className="text-[11px] text-muted-foreground line-through mt-0.5">{formatCurrencyAmount(p.originalPrice, currency)}</div>
                    )}
                  </div>
                  <Link href={`/signup?plan=${encodeURIComponent(p.slug || p.code)}`} className="inline-flex items-center justify-center rounded-lg border px-3 py-2 text-xs font-semibold hover:bg-accent">
                    {p.ctaText || "انتخاب پلن"}
                  </Link>
                  <ul className="text-[11px] text-muted-foreground space-y-1.5 mt-auto pt-2 border-t">
                    {p.features.slice(0, 4).map((f, i) => <li key={i} className="flex items-start gap-1.5"><CheckCircle2 className="size-3.5 text-primary shrink-0 mt-0.5" /><span>{f}</span></li>)}
                  </ul>
                </article>
              ))}
            </div>
            <div className="text-center mt-8">
              <Link href="/pricing" className="inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:underline">مقایسه کامل پلن‌ها و امکانات <ArrowLeft className="size-4" /></Link>
            </div>
          </div>
        </section>
      )}

      {/* FAQ preview */}
      <section className="container mx-auto max-w-4xl px-4 py-14 md:py-20" aria-labelledby="faq-home-title">
        <div className="text-center max-w-2xl mx-auto mb-8">
          <h2 id="faq-home-title" className="text-2xl md:text-3xl font-black">سوالات پرتکرار درباره باتلر</h2>
          <p className="text-muted-foreground leading-7 mt-2">پاسخ چند سوال اصلی؛ فهرست کامل در صفحه سوالات متداول موجود است.</p>
        </div>
        <div className="space-y-3">
          {MARKETING_FAQS.slice(0, 4).map((f, i) => (
            <details key={i} className="group rounded-xl border bg-card p-4 open:shadow-sm">
              <summary className="cursor-pointer list-none font-semibold text-sm flex items-center justify-between gap-3">
                {f.q}
                <span aria-hidden className="text-primary text-lg leading-none group-open:rotate-45 transition-transform">+</span>
              </summary>
              <p className="text-sm text-muted-foreground leading-7 mt-3">{f.a}</p>
            </details>
          ))}
        </div>
        <div className="text-center mt-7">
          <Link href="/faq" className="inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:underline">مشاهده همه سوالات متداول <ArrowLeft className="size-4" /></Link>
        </div>
      </section>

      {/* Final CTA */}
      <section className="container mx-auto max-w-6xl px-4 pb-16">
        <div className="rounded-3xl bg-gradient-to-l from-primary to-teal-600 text-primary-foreground p-8 md:p-12 text-center shadow-lg">
          <Sparkles className="size-8 mx-auto mb-3" />
          <h2 className="text-2xl md:text-3xl font-black">امروز منشی هوشمند کسب‌وکار خود را بسازید</h2>
          <p className="opacity-90 max-w-2xl mx-auto leading-8 mt-3">بدون نیاز به دانش فنی؛ دانش کسب‌وکار خود را وارد کنید، ویجت را روی سایت قرار دهید و پاسخ‌گویی ۲۴ ساعته را شروع کنید.</p>
          <div className="flex flex-col sm:flex-row gap-3 justify-center mt-7">
            <Link href="/signup" className="inline-flex items-center justify-center gap-2 rounded-xl bg-background text-foreground px-5 h-12 text-base font-semibold hover:bg-background/90">ساخت منشی رایگان</Link>
            <Link href="/pricing" className="inline-flex items-center justify-center rounded-xl border border-white/40 px-5 h-12 text-base font-medium hover:bg-white/10">مشاهده پلن‌ها</Link>
          </div>
        </div>
      </section>
    </>
  );
}
