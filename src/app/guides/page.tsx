import Link from "next/link";
import { MarketingShell } from "@/components/marketing/marketing-shell";
import { PageHero, CtaBand } from "@/components/marketing/cta-band";
import { JsonLd } from "@/components/marketing/json-ld";
import { GUIDES } from "@/lib/content/guides";
import { pageMetadata, breadcrumbLd } from "@/lib/seo";
import { Clock, ArrowLeft, BookOpen } from "lucide-react";

export const metadata = pageMetadata({
  title: "راهنماها و مقالات منشی هوشمند",
  description: "راهنماهای کاربردی باتلر: افزودن چت‌بات هوش مصنوعی به وب‌سایت، اتصال ربات به تلگرام و بله، آماده‌سازی پایگاه دانش و پرداخت کارت‌به‌کارت و فعال‌سازی پلن.",
  path: "/guides",
  eyebrow: "راهنماها",
});

export default function GuidesPage() {
  return (
    <MarketingShell>
      <JsonLd data={breadcrumbLd([{ name: "خانه", path: "/" }, { name: "راهنماها", path: "/guides" }])} />
      <PageHero
        eyebrow="راهنماها و مقالات"
        title="راهنمای عملی راه‌اندازی و استفاده از منشی هوشمند"
        description="در این بخش تجربه‌های کاربردی درباره نصب ویجت، اتصال پیام‌رسان‌ها، نوشتن پایگاه دانش دقیق و مدیریت پرداخت و اشتراک را به زبان ساده بخوانید."
      />
      <section className="container mx-auto max-w-5xl px-4 py-14" aria-label="فهرست راهنماها">
        <div className="grid md:grid-cols-2 gap-4">
          {GUIDES.map((g) => (
            <article key={g.slug} className="rounded-2xl border bg-card p-5 flex flex-col gap-3">
              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 text-primary px-2.5 py-0.5"><BookOpen className="size-3.5" /> {g.category}</span>
                <span className="inline-flex items-center gap-1"><Clock className="size-3.5" /> {g.readingMinutes} دقیقه مطالعه</span>
              </div>
              <h2 className="font-bold text-lg leading-8"><Link href={`/guides/${g.slug}`} className="hover:text-primary transition-colors">{g.title}</Link></h2>
              <p className="text-sm text-muted-foreground leading-7 flex-1">{g.description}</p>
              <Link href={`/guides/${g.slug}`} className="inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:underline">خواندن راهنما <ArrowLeft className="size-4" /></Link>
            </article>
          ))}
        </div>
      </section>
      <CtaBand />
    </MarketingShell>
  );
}
