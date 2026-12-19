import Link from "next/link";
import { MarketingShell } from "@/components/marketing/marketing-shell";
import { PageHero, CtaBand } from "@/components/marketing/cta-band";
import { JsonLd } from "@/components/marketing/json-ld";
import { pageMetadata, breadcrumbLd } from "@/lib/seo";
import { PLATFORM_BRAND, PLATFORM_DOMAIN } from "@/lib/branding";
import { ShieldCheck, MessageSquare, FileText, Headset, HeartHandshake } from "lucide-react";

export const metadata = pageMetadata({
  title: "درباره باتلر",
  description: "آشنایی با باتلر (Botler): پلتفرم ایرانی ساخت منشی هوشمند هوش مصنوعی چندکاناله برای کسب‌وکارها با تمرکز بر پاسخ‌گویی دقیق بر پایه دانش اختصاصی و تجربه فارسی.",
  path: "/about",
  eyebrow: "درباره ما",
});

export default function AboutPage() {
  return (
    <MarketingShell>
      <JsonLd data={breadcrumbLd([{ name: "خانه", path: "/" }, { name: "درباره باتلر", path: "/about" }])} />
      <PageHero
        eyebrow="درباره باتلر"
        title="باتلر؛ منشی هوشمندی که کسب‌وکار شما را می‌شناسد"
        description="باتلر با هدف ساده‌تر کردن پاسخ‌گویی به مشتریان برای کسب‌وکارهای ایرانی ساخته شده است. تمرکز ما بر دقت پاسخ‌ها از روی دانش واقعی کسب‌وکار، تجربه کاربری فارسی و کنترل کامل مدیر بر داده‌ها و پرداخت‌هاست."
      />
      <section className="container mx-auto max-w-4xl px-4 py-14 space-y-10" aria-label="درباره محصول">
        <div className="grid sm:grid-cols-2 gap-4">
          <article className="rounded-2xl border bg-card p-5">
            <MessageSquare className="size-6 text-primary mb-3" />
            <h2 className="font-bold mb-2">چرا باتلر ساخته شد؟</h2>
            <p className="text-sm text-muted-foreground leading-7">بسیاری از کسب‌وکارهای کوچک و متوسط زمان کافی برای پاسخ‌گویی ۲۴ ساعته به سوالات تکراری مشتریان ندارند و پاسخ‌های دیرهنگام باعث از دست رفتن فرصت‌های فروش می‌شود. باتلر این پاسخ‌گویی را خودکار می‌کند، بدون اینکه کسب‌وکار مجبور باشد پاسخ‌های ساختگی یا عمومی را تحمل کند.</p>
          </article>
          <article className="rounded-2xl border bg-card p-5">
            <ShieldCheck className="size-6 text-primary mb-3" />
            <h2 className="font-bold mb-2">اصل ما: پاسخ از دانش خودتان</h2>
            <p className="text-sm text-muted-foreground leading-7">منشی باتلر فقط از پایگاه دانشی پاسخ می‌دهد که شما وارد کرده‌اید و اگر پاسخ معتبری پیدا نکند، صادقانه اعلام می‌کند و گفتگو را به اپراتور انسانی می‌سپارد. این رویکرد اعتماد مشتری و دقت پاسخ‌ها را حفظ می‌کند.</p>
          </article>
          <article className="rounded-2xl border bg-card p-5">
            <FileText className="size-6 text-primary mb-3" />
            <h2 className="font-bold mb-2">شفافیت در پرداخت و پلن‌ها</h2>
            <p className="text-sm text-muted-foreground leading-7">پلن‌ها، قیمت‌ها و محدودیت‌ها به‌صورت دستی توسط مدیر پلتفرم تعیین می‌شوند و در صفحه قیمت‌ها از پایگاه‌داده نمایش داده می‌شوند. پرداخت به‌صورت کارت‌به‌کارت با فاکتور و رسید انجام می‌شود و هیچ قیمت‌گذاری خودکار ارزی یا وابستگی به نرخ تتر وجود ندارد.</p>
          </article>
          <article className="rounded-2xl border bg-card p-5">
            <Headset className="size-6 text-primary mb-3" />
            <h2 className="font-bold mb-2">انسان در کنار هوش مصنوعی</h2>
            <p className="text-sm text-muted-foreground leading-7">باتلر جایگزین تیم شما نیست؛ کارهای تکراری را انجام می‌دهد و در موارد حساس چراغ را به اپراتور انسانی می‌سپارد. اپراتورها از همان پنل گفتگو را می‌بینند و پاسخ می‌دهند.</p>
          </article>
        </div>
        <div className="rounded-2xl border bg-muted/30 p-6">
          <div className="flex items-center gap-2 mb-3"><HeartHandshake className="size-5 text-primary" /><h2 className="font-bold">{PLATFORM_BRAND}</h2></div>
          <p className="text-sm text-muted-foreground leading-8">
            وب‌سایت رسمی باتلر در نشانی <span dir="ltr" className="font-mono text-foreground">https://{PLATFORM_DOMAIN}</span> است. برای آشنایی با امکانات به صفحه <Link href="/features" className="text-primary hover:underline">امکانات</Link> و برای مشاهده پلن‌ها به صفحه <Link href="/pricing" className="text-primary hover:underline">قیمت‌ها</Link> مراجعه کنید. اگر سوالی دارید، از صفحه <Link href="/contact" className="text-primary hover:underline">تماس با ما</Link> با تیم باتلر در ارتباط باشید.
          </p>
        </div>
      </section>
      <CtaBand />
    </MarketingShell>
  );
}
