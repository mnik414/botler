import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { MarketingShell } from "@/components/marketing/marketing-shell";
import { CtaBand } from "@/components/marketing/cta-band";
import { JsonLd } from "@/components/marketing/json-ld";
import { GUIDES, getGuide } from "@/lib/content/guides";
import { pageMetadata, breadcrumbLd, faqLd, absoluteUrl } from "@/lib/seo";
import { Clock, CalendarDays, ArrowRight, ArrowLeft, BookOpen, CheckCircle2 } from "lucide-react";

export function generateStaticParams() {
  return GUIDES.map((g) => ({ slug: g.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const guide = getGuide(slug);
  if (!guide) return { title: "راهنما یافت نشد", robots: { index: false, follow: false } };
  return pageMetadata({
    title: guide.title,
    description: guide.description,
    path: `/guides/${guide.slug}`,
    eyebrow: guide.category,
    ogSubtitle: guide.description,
    type: "article",
    publishedTime: `${guide.datePublished}T09:00:00+03:30`,
    modifiedTime: `${guide.dateModified}T09:00:00+03:30`,
  });
}

function faDate(iso: string): string {
  try {
    return new Intl.DateTimeFormat("fa-IR", { year: "numeric", month: "long", day: "numeric", timeZone: "Asia/Tehran" }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export default async function GuidePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const guide = getGuide(slug);
  if (!guide) notFound();
  const related = GUIDES.filter((g) => g.slug !== guide.slug).slice(0, 2);
  const jsonLd: any[] = [
    breadcrumbLd([
      { name: "خانه", path: "/" },
      { name: "راهنماها", path: "/guides" },
      { name: guide.title, path: `/guides/${guide.slug}` },
    ]),
    {
      "@context": "https://schema.org",
      "@type": "Article",
      headline: guide.title,
      description: guide.description,
      inLanguage: "fa-IR",
      datePublished: `${guide.datePublished}T09:00:00+03:30`,
      dateModified: `${guide.dateModified}T09:00:00+03:30`,
      mainEntityOfPage: absoluteUrl(`/guides/${guide.slug}`),
      author: { "@type": "Organization", name: "باتلر (Botler)", url: absoluteUrl("/") },
      publisher: {
        "@type": "Organization",
        name: "باتلر (Botler)",
        url: absoluteUrl("/"),
        logo: { "@type": "ImageObject", url: absoluteUrl("/brand/botler-mark.svg") },
      },
    },
  ];
  if (guide.faq?.length) jsonLd.push(faqLd(guide.faq));

  return (
    <MarketingShell>
      <JsonLd data={jsonLd} />
      <article className="container mx-auto max-w-3xl px-4 py-10 md:py-14">
        <nav aria-label="مسیر صفحه" className="text-xs text-muted-foreground mb-5 flex flex-wrap items-center gap-1.5">
          <Link href="/" className="hover:text-foreground">خانه</Link>
          <span aria-hidden>/</span>
          <Link href="/guides" className="hover:text-foreground">راهنماها</Link>
          <span aria-hidden>/</span>
          <span className="text-foreground">{guide.category}</span>
        </nav>
        <header className="mb-8">
          <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground mb-3">
            <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 text-primary px-2.5 py-0.5"><BookOpen className="size-3.5" /> {guide.category}</span>
            <span className="inline-flex items-center gap-1"><Clock className="size-3.5" /> {guide.readingMinutes} دقیقه مطالعه</span>
            <time dateTime={guide.dateModified} className="inline-flex items-center gap-1"><CalendarDays className="size-3.5" /> به‌روزرسانی: {faDate(guide.dateModified)}</time>
          </div>
          <h1 className="text-2xl sm:text-3xl md:text-4xl font-black leading-[1.5]">{guide.title}</h1>
          <p className="text-base sm:text-lg text-muted-foreground leading-8 mt-4">{guide.intro}</p>
        </header>

        <div className="space-y-7">
          {guide.blocks.map((b, i) => (
            <section key={i} aria-labelledby={b.heading ? `guide-section-${i}` : undefined}>
              {b.heading && <h2 id={`guide-section-${i}`} className="text-xl font-bold mb-3">{b.heading}</h2>}
              {b.paragraphs?.map((p, j) => <p key={j} className="text-sm sm:text-base leading-8 text-muted-foreground mb-3">{p}</p>)}
              {b.list && (
                <ul className="space-y-2 my-3">
                  {b.list.map((li) => <li key={li} className="flex items-start gap-2 text-sm sm:text-base leading-8 text-foreground/90"><CheckCircle2 className="size-4 text-primary shrink-0 mt-1.5" /><span>{li}</span></li>)}
                </ul>
              )}
              {b.note && <div className="rounded-xl border border-primary/25 bg-primary/5 p-4 text-sm leading-7 text-foreground/90 mt-3">{b.note}</div>}
            </section>
          ))}
        </div>

        {guide.faq?.length ? (
          <section className="mt-10" aria-labelledby="guide-faq-title">
            <h2 id="guide-faq-title" className="text-xl font-bold mb-4">سوالات متداول این راهنما</h2>
            <div className="space-y-3">
              {guide.faq.map((f, i) => (
                <details key={i} className="group rounded-xl border bg-card p-4" open={i === 0}>
                  <summary className="cursor-pointer list-none font-semibold text-sm flex items-center justify-between gap-3">{f.q}<span aria-hidden className="text-primary text-lg leading-none group-open:rotate-45 transition-transform">+</span></summary>
                  <p className="text-sm text-muted-foreground leading-7 mt-3">{f.a}</p>
                </details>
              ))}
            </div>
          </section>
        ) : null}

        <div className="mt-10 rounded-2xl border bg-muted/30 p-5">
          <h2 className="font-bold mb-3">راهنماهای مرتبط</h2>
          <div className="grid sm:grid-cols-2 gap-3">
            {related.map((r) => (
              <Link key={r.slug} href={`/guides/${r.slug}`} className="rounded-xl border bg-card p-4 hover:border-primary/40 transition-colors">
                <div className="text-xs text-primary mb-1">{r.category}</div>
                <div className="font-semibold text-sm leading-6">{r.title}</div>
                <span className="inline-flex items-center gap-1 text-xs text-muted-foreground mt-2">مطالعه راهنما <ArrowLeft className="size-3.5" /></span>
              </Link>
            ))}
          </div>
          <div className="flex flex-wrap gap-3 mt-4 text-sm">
            <Link href="/guides" className="inline-flex items-center gap-1 text-primary hover:underline"><ArrowRight className="size-4" /> همه راهنماها</Link>
            <Link href="/pricing" className="inline-flex items-center gap-1 text-primary hover:underline">مشاهده پلن‌ها</Link>
          </div>
        </div>
      </article>
      <CtaBand />
    </MarketingShell>
  );
}
