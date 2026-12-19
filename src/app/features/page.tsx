import { MarketingShell } from "@/components/marketing/marketing-shell";
import { PageHero, CtaBand } from "@/components/marketing/cta-band";
import { JsonLd } from "@/components/marketing/json-ld";
import { MARKETING_FEATURES } from "@/lib/content/marketing";
import { pageMetadata, breadcrumbLd } from "@/lib/seo";
import { Brain, MessageSquare, Plug, UserPlus, CalendarCheck, Headset, BarChart3, ShieldCheck, CheckCircle2 } from "lucide-react";

const ICONS: Record<string, any> = {
  brain: Brain, message: MessageSquare, plug: Plug, user: UserPlus,
  calendar: CalendarCheck, headset: Headset, chart: BarChart3, shield: ShieldCheck,
};

export const metadata = pageMetadata({
  title: "امکانات منشی هوشمند باتلر",
  description: "امکانات منشی هوشمند باتلر: پایگاه دانش اختصاصی RAG، ویجت سبک وب‌سایت، کانال‌های تلگرام و بله، ثبت لید و رزرو، انتقال به اپراتور انسانی و امنیت داده‌ها.",
  path: "/features",
  eyebrow: "امکانات باتلر",
});

const EXTRAS = [
  { title: "پاسخ‌گویی مبتنی بر دانش خودتان", desc: "جستجوی ترکیبی واژگانی و معنایی با نرمال‌سازی فارسی، بازیابی مرتبط‌ترین بخش‌های دانش و پاسخ‌گویی بدون ساختن اطلاعات نادرست. اگر پاسخ معتبری نباشد، صادقانه اعلام می‌شود." },
  { title: "محافظت در برابر تزریق دستور", desc: "ورودی کاربر و منابع دانش به‌عنوان داده غیرقابل اعتماد بررسی می‌شوند و تلاش برای تغییر نقش، افشای دستور سیستم یا پاسخ خارج از موضوع کسب‌وکار مسدود می‌شود." },
  { title: "ثبت سوالات بی‌پاسخ", desc: "سوالاتی که منشی نتوانسته پاسخ دهد در پنل ثبت می‌شوند تا دانش کسب‌وکار را کامل کنید و کیفیت پاسخ‌ها را ارتقا دهید." },
  { title: "مدیریت تیم و نقش‌ها", desc: "مالک کسب‌وکار می‌تواند اپراتور اضافه کند، رمز عبور و دسترسی‌ها را مدیریت کند و نشست‌های فعال را باطل کند." },
  { title: "پشتیبانی از فایل‌ها و وب‌سایت", desc: "سوالات متداول، متن، PDF دارای متن، DOCX، XLSX، CSV، TXT و صفحات وب‌سایت با خزنده امن و رعایت robots.txt پردازش می‌شوند." },
  { title: "پنل فارسی و موبایل‌پسند", desc: "تمام صفحات پنل راست‌به‌چپ و فارسی هستند و روی موبایل، تبلت و دسکتاپ قابل استفاده‌اند؛ از تم روشن و تیره پشتیبانی می‌شود." },
];

export default function FeaturesPage() {
  return (
    <MarketingShell>
      <JsonLd data={breadcrumbLd([{ name: "خانه", path: "/" }, { name: "امکانات", path: "/features" }])} />
      <PageHero
        eyebrow="امکانات باتلر"
        title="امکانات منشی هوشمند باتلر برای کسب‌وکارهای ایرانی"
        description="باتلر ابزارهای لازم برای ساخت، اتصال و مدیریت یک منشی هوشمند اختصاصی را در یک پنل فارسی جمع کرده است؛ از پایگاه دانش و ویجت سبک تا ثبت لید، رزرو و انتقال به اپراتور."
      />
      <section className="container mx-auto max-w-6xl px-4 py-14" aria-label="فهرست امکانات">
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {MARKETING_FEATURES.map((f) => {
            const Icon = ICONS[f.icon] || Brain;
            return (
              <article key={f.id} id={f.id} className="rounded-2xl border bg-card p-5">
                <div className="grid place-items-center size-10 rounded-xl bg-primary/10 text-primary mb-3"><Icon className="size-5" /></div>
                <h2 className="font-bold text-base mb-2">{f.title}</h2>
                <p className="text-sm text-muted-foreground leading-7">{f.desc}</p>
              </article>
            );
          })}
        </div>
      </section>
      <section className="border-y bg-muted/30" aria-labelledby="more-features-title">
        <div className="container mx-auto max-w-6xl px-4 py-14">
          <h2 id="more-features-title" className="text-2xl font-black text-center mb-8">امکانات تکمیلی برای کیفیت و امنیت</h2>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {EXTRAS.map((x) => (
              <article key={x.title} className="rounded-2xl border bg-card p-5">
                <h3 className="font-bold text-sm mb-2 flex items-center gap-2"><CheckCircle2 className="size-4 text-primary" /> {x.title}</h3>
                <p className="text-sm text-muted-foreground leading-7">{x.desc}</p>
              </article>
            ))}
          </div>
        </div>
      </section>
      <CtaBand />
    </MarketingShell>
  );
}
