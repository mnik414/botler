import Link from "next/link";
import { MarketingShell } from "@/components/marketing/marketing-shell";
import { PageHero, CtaBand } from "@/components/marketing/cta-band";
import { JsonLd } from "@/components/marketing/json-ld";
import { HOME_STEPS } from "@/lib/content/marketing";
import { pageMetadata, breadcrumbLd } from "@/lib/seo";
import { Bot, FileText, Settings2, Plug, CheckCircle2, ArrowLeft } from "lucide-react";

export const metadata = pageMetadata({
  title: "نحوه کار منشی هوشمند باتلر",
  description: "مراحل راه‌اندازی منشی هوشمند باتلر: ثبت‌نام، وارد کردن دانش کسب‌وکار، تنظیم رفتار و لحن منشی، نصب ویجت یا اتصال ربات تلگرام و بله و شروع پاسخ‌گویی ۲۴ ساعته.",
  path: "/how-it-works",
  eyebrow: "نحوه کار",
});

const STEP_ICONS = [Bot, FileText, Settings2, Plug];

export default function HowItWorksPage() {
  return (
    <MarketingShell>
      <JsonLd data={breadcrumbLd([{ name: "خانه", path: "/" }, { name: "نحوه کار", path: "/how-it-works" }])} />
      <PageHero
        eyebrow="نحوه کار"
        title="منشی هوشمند باتلر در چهار قدم ساده راه‌اندازی می‌شود"
        description="از ثبت‌نام تا اولین پاسخ خودکار به مشتری، مسیر کوتاه و بدون پیچیدگی فنی است. در هر مرحله می‌توانید نتیجه را تست کنید و دانش یا رفتار منشی را تغییر دهید."
      />
      <section className="container mx-auto max-w-4xl px-4 py-14" aria-label="مراحل راه‌اندازی">
        <ol className="space-y-4">
          {HOME_STEPS.map((s, i) => {
            const Icon = STEP_ICONS[i] || Bot;
            return (
              <li key={s.n} className="rounded-2xl border bg-card p-6 flex flex-col sm:flex-row gap-4">
                <div className="flex sm:flex-col items-center sm:items-start gap-2 shrink-0">
                  <span className="grid place-items-center size-11 rounded-xl bg-primary/10 text-primary"><Icon className="size-5" /></span>
                  <span className="text-xs font-bold text-muted-foreground">قدم {["۱","۲","۳","۴"][i]}</span>
                </div>
                <div>
                  <h2 className="font-bold text-lg mb-2">{s.title}</h2>
                  <p className="text-sm sm:text-base text-muted-foreground leading-8">{s.desc}</p>
                  {i === 0 && <Link href="/signup" className="inline-flex items-center gap-1.5 text-sm font-medium text-primary mt-3 hover:underline">شروع ثبت‌نام رایگان <ArrowLeft className="size-4" /></Link>}
                  {i === 1 && <p className="mt-3 text-xs text-muted-foreground">فرمت‌های قابل قبول: سوالات متداول، متن، PDF دارای متن، DOCX، XLSX، CSV، TXT و آدرس صفحات وب‌سایت. <Link href="/guides/prepare-knowledge-base-for-ai-assistant" className="text-primary hover:underline">راهنمای آماده‌سازی دانش</Link></p>}
                  {i === 3 && <p className="mt-3 text-xs text-muted-foreground">راهنمای نصب ویجت: <Link href="/guides/add-ai-chatbot-to-website" className="text-primary hover:underline">افزودن چت‌بات به وب‌سایت</Link> · اتصال پیام‌رسان: <Link href="/guides/connect-bot-to-bale-telegram" className="text-primary hover:underline">تلگرام و بله</Link></p>}
                </div>
              </li>
            );
          })}
        </ol>
      </section>
      <section className="border-t bg-muted/30" aria-labelledby="after-setup-title">
        <div className="container mx-auto max-w-4xl px-4 py-14">
          <h2 id="after-setup-title" className="text-xl font-black mb-5 text-center">بعد از راه‌اندازی چه چیزهایی در اختیار دارید؟</h2>
          <ul className="grid sm:grid-cols-2 gap-3">
            {[
              "پنل گفتگوها برای مشاهده و پیگیری مکالمات مشتریان",
              "بخش لیدها برای پیگیری شماره تماس و ایمیل‌های ثبت‌شده",
              "بخش رزروها برای مدیریت سفارش‌ها، نوبت‌ها و درخواست‌های تماس",
              "گزارش سوالات بی‌پاسخ برای تکمیل پایگاه دانش",
              "تحلیل مصرف و رضایت مشتری",
              "مدیریت کانال‌ها، تیم، پروفایل کسب‌وکار و اشتراک",
            ].map((t) => (
              <li key={t} className="flex items-start gap-2 rounded-xl border bg-card p-3 text-sm"><CheckCircle2 className="size-4 text-primary shrink-0 mt-0.5" /><span className="leading-6">{t}</span></li>
            ))}
          </ul>
        </div>
      </section>
      <CtaBand />
    </MarketingShell>
  );
}
