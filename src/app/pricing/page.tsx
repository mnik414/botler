import Link from "next/link";
import { db } from "@/lib/db";
import { getPlatformSettings } from "@/lib/config";
import { planToSnapshot, formatCurrencyAmount, BILLING_PERIOD_LABELS, FEATURE_FLAG_LABELS, type PlanSnapshot } from "@/lib/plans";
import { MarketingShell } from "@/components/marketing/marketing-shell";
import { PageHero, CtaBand } from "@/components/marketing/cta-band";
import { JsonLd } from "@/components/marketing/json-ld";
import { pageMetadata, breadcrumbLd, faqLd, absoluteUrl } from "@/lib/seo";
import { Check, Star, MessageSquare, Bot, Cpu, Database, ArrowLeft, ShieldCheck, Phone } from "lucide-react";

export const dynamic = "force-dynamic";

export const metadata = pageMetadata({
  title: "پلن‌ها و قیمت منشی هوشمند باتلر",
  description: "پلن‌ها و قیمت منشی هوشمند باتلر را مقایسه کنید: سقف پیام، گفتگو، توکن، تعداد منابع دانش، کانال‌ها و امکانات هر پلن؛ پرداخت کارت‌به‌کارت با تأیید رسید و فعال‌سازی سریع.",
  path: "/pricing",
  eyebrow: "پلن‌ها و قیمت",
});

const PRICING_FAQS = [
  { q: "پرداخت اشتراک چگونه انجام می‌شود؟", a: "پس از انتخاب پلن، فاکتوری با شماره یکتا و مبلغ دقیق صادر می‌شود. مبلغ را به کارت بانکی مقصد که در صفحه پرداخت نمایش داده می‌شود واریز می‌کنید و تصویر رسید را بارگذاری می‌کنید. مدیر پلتفرم رسید را بررسی می‌کند و پس از تأیید، پلن فعال می‌شود." },
  { q: "آیا قبل از خرید می‌توانم پلتفرم را امتحان کنم؟", a: "بله. پس از ثبت‌نام یک دوره آزمایشی فعال می‌شود که می‌توانید منشی بسازید، دانش کسب‌وکار را وارد کنید و ویجت را تست کنید. برای استفاده از محدودیت‌های بیشتر و امکانات پلن‌های بالاتر، فاکتور را پرداخت و پلن را انتخاب کنید." },
  { q: "اگر پلنم را ارتقا یا تنزل دهم چه می‌شود؟", a: "ارتقا بلافاصله پس از تأیید پرداخت با شروع دوره جدید اعمال می‌شود. تنزل پلن در زمان تمدید دوره فعلی اعمال خواهد شد. فاکتورهای صادرشده، قیمت و محدودیت‌های زمان خرید خود را حفظ می‌کنند." },
  { q: "مبالغ و محدودیت‌های پلن‌ها چگونه تعیین می‌شوند؟", a: "تمام پلن‌ها، قیمت‌ها، دوره‌های صورتحساب، محدودیت‌ها و امکانات به‌صورت دستی توسط مدیر پلتفرم تعیین می‌شوند و همین صفحه از اطلاعات به‌روز پایگاه‌داده نمایش داده می‌شود. هیچ نرخ ارز خودکار یا قیمت‌گذاری بر پایه تتر در کار نیست." },
];

export default async function PricingPage() {
  let plans: PlanSnapshot[] = [];
  let currency = "toman";
  try {
    const [rows, settings] = await Promise.all([
      db.plan.findMany({ where: { archivedAt: null, isActive: true, isPublic: true }, orderBy: [{ sortOrder: "asc" }, { priceMonthly: "asc" }] }),
      getPlatformSettings(),
    ]);
    currency = settings.currency;
    plans = rows.map((p) => planToSnapshot(p, settings.currency === "rial" ? "IRR" : "IRT"));
  } catch {}

  const siteUrl = absoluteUrl("/pricing");
  const offers = plans.map((p) => ({
    "@type": "Offer",
    name: p.name,
    description: p.description,
    price: String(Math.round(p.price * 10)), // stored in Toman → IRR (Rial) ×10
    priceCurrency: "IRR",
    availability: "https://schema.org/InStock",
    url: absoluteUrl(`/signup?plan=${encodeURIComponent(p.slug || p.code)}`),
    category: "Paid",
  }));
  const structured = [
    breadcrumbLd([{ name: "خانه", path: "/" }, { name: "پلن‌ها و قیمت", path: "/pricing" }]),
    faqLd(PRICING_FAQS),
    {
      "@context": "https://schema.org",
      "@type": "SoftwareApplication",
      name: "باتلر (Botler) — منشی هوشمند کسب‌وکارها",
      applicationCategory: "BusinessApplication",
      operatingSystem: "Web",
      url: siteUrl,
      inLanguage: "fa-IR",
      description: "پلتفرم ساخت و مدیریت منشی هوشمند هوش مصنوعی چندکاناله برای کسب‌وکارها",
      ...(offers.length ? { offers } : {}),
    },
  ];

  return (
    <MarketingShell>
      <JsonLd data={structured} />
      <PageHero
        eyebrow="پلن‌ها و قیمت"
        title="پلن مناسب کسب‌وکار خود را انتخاب کنید"
        description="قیمت‌ها، دوره‌های صورتحساب، محدودیت‌ها و امکانات هر پلن به‌صورت مستقیم از تنظیمات فعلی پلتفرم نمایش داده می‌شوند. پرداخت به‌صورت کارت‌به‌کارت و با تأیید رسید توسط مدیر انجام می‌شود."
      />
      <section className="container mx-auto max-w-6xl px-4 py-12" aria-label="کارت‌های پلن">
        {plans.length === 0 ? (
          <div className="rounded-2xl border border-dashed bg-card p-10 text-center">
            <img src="/illustrations/empty-payments.svg" alt="" width={200} height={150} className="mx-auto w-[180px] h-auto mb-3" />
            <h2 className="font-bold">در حال حاضر پلن فعالی برای نمایش وجود ندارد</h2>
            <p className="text-sm text-muted-foreground mt-2 leading-7">مدیر پلتفرم می‌تواند پلن‌ها را از پنل مدیریت تعریف و فعال کند. برای اطلاع از تعرفه‌ها با پشتیبانی باتلر تماس بگیرید.</p>
            <Link href="/contact" className="inline-flex items-center gap-1.5 mt-4 rounded-lg border px-4 py-2 text-sm font-medium hover:bg-accent">تماس با پشتیبانی <ArrowLeft className="size-4" /></Link>
          </div>
        ) : (
          <div className={`grid gap-4 items-stretch ${plans.length >= 4 ? "sm:grid-cols-2 lg:grid-cols-4" : plans.length === 3 ? "md:grid-cols-3" : plans.length === 2 ? "md:grid-cols-2 max-w-3xl mx-auto" : "max-w-md mx-auto"}`}>
            {plans.map((plan) => {
              const original = plan.originalPrice && plan.originalPrice > plan.price ? Math.round((1 - plan.price / plan.originalPrice) * 100) : 0;
              const period = plan.billingPeriod === "custom" ? `هر ${plan.customPeriodDays || 30} روز` : BILLING_PERIOD_LABELS[plan.billingPeriod];
              return (
                <article key={plan.id} className={`relative flex flex-col rounded-2xl border bg-card p-5 gap-3 ${plan.popular ? "ring-2 ring-primary shadow-lg" : ""}`}>
                  {plan.popular && (
                    <span className="absolute -top-3 right-5 inline-flex items-center gap-1 rounded-full bg-primary px-2.5 py-1 text-[10px] font-semibold text-primary-foreground shadow">
                      <Star className="size-3" /> محبوب‌ترین
                    </span>
                  )}
                  <div>
                    <h2 className="font-black text-lg flex items-center gap-2"><span className="grid place-items-center size-7 rounded-lg bg-primary/10 text-primary"><Star className="size-4" /></span>{plan.name}</h2>
                    <p className="text-xs sm:text-sm text-muted-foreground leading-6 mt-2 min-h-[3em]">{plan.description}</p>
                  </div>
                  <div>
                    <div className="text-2xl font-black">{formatCurrencyAmount(plan.price, currency)}</div>
                    <div className="text-xs text-muted-foreground mt-1">{period}</div>
                    {plan.originalPrice && plan.originalPrice > plan.price && (
                      <div className="flex items-center gap-2 mt-1.5 text-xs">
                        <span className="line-through text-muted-foreground">{formatCurrencyAmount(plan.originalPrice, currency)}</span>
                        {original > 0 && <span className="rounded-full bg-rose-500/15 text-rose-800 border border-rose-500/30 px-2 py-0.5 text-[10px]">{original}٪ تخفیف</span>}
                      </div>
                    )}
                  </div>
                  {plan.selfServe ? (
                    <Link href={`/signup?plan=${encodeURIComponent(plan.slug || plan.code)}`} className={`inline-flex items-center justify-center rounded-xl px-4 py-2.5 text-sm font-semibold transition ${plan.popular ? "bg-primary text-primary-foreground hover:opacity-90" : "border hover:bg-accent"}`}>
                      {plan.ctaText || "انتخاب پلن"} <ArrowLeft className="size-4 mr-1.5" />
                    </Link>
                  ) : (
                    <Link href="/contact" className="inline-flex items-center justify-center rounded-xl border px-4 py-2.5 text-sm font-semibold hover:bg-accent">
                      {plan.ctaText || "تماس با فروش"} <Phone className="size-4 mr-1.5" />
                    </Link>
                  )}
                  <div className="grid grid-cols-2 gap-1.5">
                    <div className="rounded-lg bg-muted/60 p-2 text-center"><MessageSquare className="size-4 text-primary mx-auto mb-1" /><div className="text-xs font-semibold">{plan.messageLimit <= 0 ? "نامحدود" : plan.messageLimit.toLocaleString("fa-IR")}</div><div className="text-[10px] text-muted-foreground">پیام در ماه</div></div>
                    <div className="rounded-lg bg-muted/60 p-2 text-center"><Bot className="size-4 text-primary mx-auto mb-1" /><div className="text-xs font-semibold">{plan.conversationLimit <= 0 ? "نامحدود" : plan.conversationLimit.toLocaleString("fa-IR")}</div><div className="text-[10px] text-muted-foreground">گفتگو در ماه</div></div>
                    <div className="rounded-lg bg-muted/60 p-2 text-center"><Database className="size-3.5 text-primary mx-auto mb-1" /><div className="text-xs font-semibold">{plan.knowledgeItemsLimit === -1 ? "نامحدود" : plan.knowledgeItemsLimit.toLocaleString("fa-IR")}</div><div className="text-[10px] text-muted-foreground">منبع دانش</div></div>
                    <div className="rounded-lg bg-muted/60 p-2 text-center"><Cpu className="size-4 text-primary mx-auto mb-1" /><div className="text-xs font-semibold">{plan.tokenLimit <= 0 ? "نامحدود" : plan.tokenLimit.toLocaleString("fa-IR")}</div><div className="text-[10px] text-muted-foreground">توکن ماهانه</div></div>
                  </div>
                  <div className="border-t pt-3 mt-1 flex-1">
                    <div className="text-xs font-semibold text-muted-foreground mb-2">امکانات این پلن</div>
                    <ul className="space-y-2">
                      {plan.features.map((f, i) => (
                        <li key={i} className="flex items-start gap-2 text-xs sm:text-sm"><Check className="size-4 text-primary shrink-0 mt-0.5" /><span className="leading-6">{f}</span></li>
                      ))}
                      {Object.entries(plan.featureFlags).filter(([, v]) => v).map(([k]) => (
                        <li key={k} className="flex items-start gap-2 text-xs text-muted-foreground"><Check className="size-3.5 text-emerald-500 shrink-0 mt-0.5" /><span>{FEATURE_FLAG_LABELS[k] || k}</span></li>
                      ))}
                    </ul>
                  </div>
                </article>
              );
            })}
          </div>
        )}
        <div className="mt-8 flex flex-col sm:flex-row items-center justify-center gap-2 text-xs text-muted-foreground">
          <ShieldCheck className="size-4 text-primary" />
          <span>پرداخت امن کارت‌به‌کارت با بررسی رسید توسط مدیر؛ بدون ذخیره اطلاعات حساس کارت. تغییر قیمت‌ها فقط روی فاکتورهای جدید و تمدیدها اثر دارد.</span>
        </div>
      </section>
      <section className="border-y bg-muted/30" aria-labelledby="pricing-faq-title">
        <div className="container mx-auto max-w-3xl px-4 py-14">
          <h2 id="pricing-faq-title" className="text-2xl font-black text-center mb-6">سوالات متداول پلن‌ها و پرداخت</h2>
          <div className="space-y-3">
            {PRICING_FAQS.map((f, i) => (
              <details key={i} className="group rounded-xl border bg-card p-4 open:shadow-sm">
                <summary className="cursor-pointer list-none font-semibold text-sm flex items-center justify-between gap-3">
                  {f.q}
                  <span aria-hidden className="text-primary text-lg leading-none group-open:rotate-45 transition-transform">+</span>
                </summary>
                <p className="text-sm text-muted-foreground leading-7 mt-3">{f.a}</p>
              </details>
            ))}
          </div>
          <div className="text-center mt-6">
            <Link href="/faq" className="text-sm font-medium text-primary hover:underline">مشاهده همه سوالات متداول</Link>
          </div>
        </div>
      </section>
      <CtaBand title="پلن خود را انتخاب کردید؟" desc="ثبت‌نام کنید، پلن را انتخاب کنید و فاکتور کارت‌به‌کارت را در صفحه پرداخت ببینید. پس از بارگذاری رسید و تأیید مدیر، پلن فعال می‌شود." />
    </MarketingShell>
  );
}
