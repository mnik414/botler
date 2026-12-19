import Link from "next/link";
import { MarketingShell } from "@/components/marketing/marketing-shell";
import { PageHero, CtaBand } from "@/components/marketing/cta-band";
import { JsonLd } from "@/components/marketing/json-ld";
import { USE_CASES } from "@/lib/content/marketing";
import { pageMetadata, breadcrumbLd } from "@/lib/seo";
import { CheckCircle2, ArrowLeft, Store } from "lucide-react";

export const metadata = pageMetadata({
  title: "کاربرد منشی هوشمند به تفکیک نوع کسب‌وکار",
  description: "کاربرد منشی هوشمند باتلر برای رستوران و کافه، کلینیک و مطب، فروشگاه، هتل و آژانس مسافرتی، آموزشگاه و کسب‌وکارهای خدماتی؛ پاسخ‌گویی ۲۴ ساعته و ثبت لید و رزرو.",
  path: "/use-cases",
  eyebrow: "کاربردها",
});

export default function UseCasesPage() {
  return (
    <MarketingShell>
      <JsonLd data={breadcrumbLd([{ name: "خانه", path: "/" }, { name: "کاربردها", path: "/use-cases" }])} />
      <PageHero
        eyebrow="کاربردها"
        title="منشی هوشمند باتلر برای هر نوع کسب‌وکار"
        description="ساختار پاسخ‌گویی یکسان است، اما دانش و سناریوهای هر کسب‌وکار متفاوت است. در ادامه چند نمونه رایج از کاربرد باتلر را ببینید و بر اساس نیاز خود آن را تنظیم کنید."
      />
      <section className="container mx-auto max-w-6xl px-4 py-14" aria-label="کاربردها به تفکیک کسب‌وکار">
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {USE_CASES.map((u) => (
            <article key={u.key} id={u.key} className="rounded-2xl border bg-card p-5">
              <div className="grid place-items-center size-10 rounded-xl bg-primary/10 text-primary mb-3"><Store className="size-5" /></div>
              <h2 className="font-bold text-base mb-2">{u.title}</h2>
              <p className="text-sm text-muted-foreground leading-7">{u.desc}</p>
              <ul className="mt-3 space-y-2">
                {u.bullets.map((b) => (
                  <li key={b} className="flex items-start gap-2 text-xs sm:text-sm text-muted-foreground"><CheckCircle2 className="size-3.5 text-primary shrink-0 mt-1" /><span className="leading-6">{b}</span></li>
                ))}
              </ul>
            </article>
          ))}
        </div>
      </section>
      <section className="border-y bg-muted/30">
        <div className="container mx-auto max-w-4xl px-4 py-12 text-center">
          <h2 className="text-xl font-black mb-3">پیشنهاد راه‌اندازی برای کسب‌وکار شما</h2>
          <p className="text-sm sm:text-base text-muted-foreground leading-8">ابتدا ۱۰ سوال پرتکرار مشتریان خود را در پایگاه دانش بنویسید، سپس منشی را به ویجت سایت یا ربات پیام‌رسان متصل کنید و پاسخ‌ها را در چند روز اول بررسی و اصلاح کنید.</p>
          <div className="flex flex-wrap gap-3 justify-center mt-5">
            <Link href="/guides/prepare-knowledge-base-for-ai-assistant" className="inline-flex items-center gap-1.5 rounded-xl border px-4 py-2.5 text-sm font-medium hover:bg-accent">راهنمای آماده‌سازی دانش <ArrowLeft className="size-4" /></Link>
            <Link href="/signup" className="inline-flex items-center gap-1.5 rounded-xl bg-primary text-primary-foreground px-4 py-2.5 text-sm font-semibold hover:opacity-90">ساخت منشی رایگان</Link>
          </div>
        </div>
      </section>
      <CtaBand />
    </MarketingShell>
  );
}
