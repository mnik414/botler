import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { getBusinessType } from "@/lib/business-types";
import { FloatingWidget } from "@/components/widget/chat-widget";
import { PLATFORM_NAME, SUPPORT_EMAIL, getSiteUrl, LOGO_PATH, OG_IMAGE_PATH } from "@/lib/branding";
import { MapPin, Phone, Clock, Instagram, Globe, MessageSquare, Sparkles, ShieldCheck, Store } from "lucide-react";

export const dynamic = "force-dynamic";

async function getTenant(slug: string) {
  if (!/^[a-zA-Z0-9_-]{1,80}$/.test(slug)) return null;
  return db.tenant.findUnique({
    where: { slug },
    include: {
      agent: { select: { name: true, greetingMessage: true } },
      knowledge: { where: { type: "faq", status: { in: ["ready", "succeeded"] } }, select: { id: true, question: true, title: true, content: true }, orderBy: { createdAt: "desc" }, take: 8 },
    },
  });
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const tenant = await getTenant(slug);
  if (!tenant) return { title: "کسب‌وکار یافت نشد", robots: { index: false, follow: false } };
  const bt = getBusinessType(tenant.businessType);
  const description = (tenant.description || `${tenant.name} — ${bt.label} با پاسخ‌گویی هوشمند ${PLATFORM_NAME}`).slice(0, 160);
  const inactive = tenant.status === "suspended" || tenant.status === "deleted" || !!tenant.deletedAt;
  const base = getSiteUrl();
  const url = base ? `${base}/${tenant.slug}` : `/${tenant.slug}`;
  const image = tenant.logoUrl && /^https?:\/\//.test(tenant.logoUrl) ? tenant.logoUrl : `${base}/api/og?kind=tenant&title=${encodeURIComponent(tenant.name)}&subtitle=${encodeURIComponent(description)}&eyebrow=${encodeURIComponent(bt.label)}`;
  return {
    title: `${tenant.name} | ${bt.label}`,
    description,
    alternates: { canonical: url },
    robots: inactive ? { index: false, follow: false } : { index: true, follow: true },
    openGraph: {
      title: tenant.name,
      description,
      url,
      siteName: PLATFORM_NAME,
      locale: "fa_IR",
      type: "website",
      images: image ? [{ url: image, alt: tenant.name }] : undefined,
    },
    twitter: { card: "summary_large_image", title: tenant.name, description, images: image ? [image] : undefined },
  };
}

function safeJsonLd(obj: any): string {
  return JSON.stringify(obj).replace(/</g, "\\u003c");
}

export default async function BusinessPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const tenant = await getTenant(slug);
  if (!tenant) notFound();
  const bt = getBusinessType(tenant.businessType);
  const inactive = tenant.status === "suspended" || tenant.status === "deleted" || !!tenant.deletedAt;

  if (inactive) {
    return (
      <div dir="rtl" className="min-h-screen grid place-items-center bg-background p-6 text-center">
        <div className="max-w-md space-y-4">
          <div className="size-16 mx-auto rounded-2xl bg-amber-500/10 text-amber-600 grid place-items-center"><Store className="size-8" /></div>
          <h1 className="text-2xl font-bold">این کسب‌وکار موقتاً غیرفعال است</h1>
          <p className="text-sm text-muted-foreground">صفحه «{tenant.name}» در حال حاضر در دسترس نیست. لطفاً بعداً مراجعه کنید یا با کسب‌وکار تماس بگیرید.</p>
          <Link href="/" className="inline-flex items-center gap-2 rounded-lg bg-primary text-primary-foreground px-4 py-2 text-sm">بازگشت به صفحه اصلی</Link>
        </div>
      </div>
    );
  }

  const accent = /^#[0-9a-fA-F]{3,8}$/.test(tenant.accentColor) ? tenant.accentColor : "#10b981";
  let social: Record<string, string> = {};
  try { social = JSON.parse(tenant.socialJson || "{}"); } catch {}
  const jsonLd = safeJsonLd({
    "@context": "https://schema.org",
    "@type": "LocalBusiness",
    name: tenant.name,
    description: tenant.description,
    telephone: tenant.phone || undefined,
    address: tenant.address || undefined,
    image: tenant.logoUrl || undefined,
    url: `${getSiteUrl()}/${tenant.slug}`,
    openingHours: tenant.hours || undefined,
  });

  return (
    <div dir="rtl" className="min-h-screen bg-background text-foreground">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd }} />
      <header className="border-b bg-background/90 sticky top-0 z-30 backdrop-blur">
        <div className="container mx-auto px-4 h-14 flex items-center justify-between max-w-6xl">
          <Link href="/" className="flex items-center gap-2 font-bold"><Sparkles className="size-5 text-primary" /> {PLATFORM_NAME}</Link>
          <nav className="flex items-center gap-3 text-xs text-muted-foreground">
            <Link href="/?view=marketplace" className="hover:text-foreground">بازار کسب‌وکارها</Link>
            <Link href="/?view=signup" className="rounded-lg bg-primary text-primary-foreground px-3 py-1.5 hover:opacity-90">ساخت منشی برای کسب‌وکارم</Link>
          </nav>
        </div>
      </header>

      <section className="relative overflow-hidden" style={{ background: `linear-gradient(135deg, ${accent}, ${accent}bb)` }}>
        <div className="container mx-auto px-4 py-10 md:py-14 max-w-6xl relative text-white">
          <div className="flex flex-col md:flex-row items-start md:items-center gap-5">
            <div className="size-20 rounded-2xl bg-white/20 border border-white/30 grid place-items-center overflow-hidden shrink-0">
              {tenant.logoUrl ? <img src={tenant.logoUrl} alt={`لوگوی ${tenant.name}`} className="w-full h-full object-cover" /> : <Store className="size-9" />}
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex flex-wrap items-center gap-2 mb-2">
                <span className="text-xs rounded-full bg-white/20 px-2.5 py-1">{bt.label}</span>
                <span className="text-xs rounded-full bg-emerald-400/30 px-2.5 py-1 flex items-center gap-1"><span className="size-1.5 rounded-full bg-emerald-200" /> پاسخ‌گویی خودکار ۲۴ ساعته</span>
              </div>
              <h1 className="text-2xl md:text-4xl font-black mb-1">{tenant.name}</h1>
              {tenant.description && <p className="text-white/90 text-sm md:text-base leading-7 max-w-2xl">{tenant.description}</p>}
            </div>
          </div>
        </div>
      </section>

      <main className="container mx-auto px-4 py-8 max-w-6xl grid lg:grid-cols-5 gap-6">
        <div className="lg:col-span-3 space-y-5">
          <section className="rounded-2xl border p-5">
            <h2 className="font-bold mb-4 flex items-center gap-2"><MapPin className="size-4 text-primary" /> اطلاعات تماس و ساعات کاری</h2>
            <div className="grid sm:grid-cols-2 gap-3 text-sm">
              {tenant.phone && <a href={`tel:${tenant.phone}`} className="flex items-center gap-2 rounded-lg p-2 hover:bg-muted"><Phone className="size-4 text-muted-foreground" /><span dir="ltr">{tenant.phone}</span></a>}
              {tenant.hours && <div className="flex items-center gap-2 rounded-lg p-2"><Clock className="size-4 text-muted-foreground" /><span>{tenant.hours}</span></div>}
              {tenant.instagram && <div className="flex items-center gap-2 rounded-lg p-2"><Instagram className="size-4 text-muted-foreground" /><span dir="ltr">{tenant.instagram}</span></div>}
              {tenant.website && <a href={tenant.website} target="_blank" rel="noopener noreferrer" className="flex items-center gap-2 rounded-lg p-2 hover:bg-muted"><Globe className="size-4 text-muted-foreground" /><span dir="ltr" className="truncate">{tenant.website}</span></a>}
              {tenant.address && <div className="flex items-start gap-2 rounded-lg p-2 sm:col-span-2"><MapPin className="size-4 text-muted-foreground mt-0.5" /><span>{tenant.address}</span></div>}
              {Object.entries(social).filter(([, v]) => v).map(([k, v]) => (
                <a key={k} href={v} target="_blank" rel="noopener noreferrer" className="flex items-center gap-2 rounded-lg p-2 hover:bg-muted text-xs"><Globe className="size-3.5 text-muted-foreground" /><span className="truncate" dir="ltr">{v}</span></a>
              ))}
            </div>
          </section>

          {tenant.knowledge.length > 0 && (
            <section className="rounded-2xl border p-5">
              <h2 className="font-bold mb-4 flex items-center gap-2"><Sparkles className="size-4 text-primary" /> سوالات متداول</h2>
              <div className="space-y-3">
                {tenant.knowledge.map((f) => (
                  <div key={f.id} className="border rounded-xl p-3">
                    <div className="font-medium text-sm mb-1">{f.question || f.title}</div>
                    <p className="text-sm text-muted-foreground leading-6 whitespace-pre-wrap">{f.content}</p>
                  </div>
                ))}
              </div>
            </section>
          )}

          <section className="rounded-2xl border p-5 grid grid-cols-3 gap-3 text-center text-xs">
            <div><div className="mx-auto size-10 rounded-xl bg-emerald-500/10 text-emerald-600 grid place-items-center mb-2"><ShieldCheck className="size-5" /></div>پاسخ‌گویی خودکار</div>
            <div><div className="mx-auto size-10 rounded-xl bg-amber-500/10 text-amber-600 grid place-items-center mb-2"><Clock className="size-5" /></div>پاسخ ۲۴ ساعته</div>
            <div><div className="mx-auto size-10 rounded-xl bg-primary/10 text-primary grid place-items-center mb-2"><Sparkles className="size-5" /></div>هوش مصنوعی</div>
          </section>
        </div>

        <aside className="lg:col-span-2" id="chat-section">
          <div className="lg:sticky lg:top-20">
            <div className="rounded-2xl border p-3 bg-card">
              <div className="flex items-center justify-between mb-2 px-1">
                <h2 className="font-bold text-sm flex items-center gap-2"><MessageSquare className="size-4 text-primary" /> گفتگوی زنده با منشی</h2>
                <span className="text-[10px] rounded-full border px-2 py-0.5 flex items-center gap-1"><span className="size-1.5 rounded-full bg-emerald-500" /> آنلاین</span>
              </div>
              <div className="h-[520px] rounded-xl overflow-hidden">
                <FloatingWidget tenantId={tenant.id} variant="panel" initialOpen accentColor={accent} businessName={tenant.name} />
              </div>
            </div>
            <p className="text-[11px] text-center text-muted-foreground mt-3">
              این منشی توسط پلتفرم <Link href="/" className="text-primary hover:underline">{PLATFORM_NAME}</Link> ارائه می‌شود.
            </p>
          </div>
        </aside>
      </main>

      <footer className="border-t mt-8 py-6 text-center text-xs text-muted-foreground">
        © {new Date().getFullYear()} {PLATFORM_NAME} — پشتیبانی: <span dir="ltr">{SUPPORT_EMAIL}</span>
      </footer>
    </div>
  );
}
