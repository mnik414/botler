import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { getBusinessType } from "@/lib/business-types";
import { FloatingWidget } from "@/components/widget/chat-widget";
import { BotlerLogo } from "@/components/brand/botler-logo";
import { JsonLd } from "@/components/marketing/json-ld";
import { PLATFORM_NAME, SUPPORT_EMAIL, getSiteUrl, PLATFORM_BRAND } from "@/lib/branding";
import { normalizeDescription, ogImageUrl, breadcrumbLd, faqLd } from "@/lib/seo";
import { toFa } from "@/lib/format";
import { SharePageButton } from "@/components/public/share-page-button";
import { MapPin, Phone, Clock, Instagram, Globe, MessageSquare, Sparkles, ShieldCheck, Store, MessageCircle } from "lucide-react";

export const dynamic = "force-dynamic";

function safeHttpUrl(v: unknown): string {
  if (typeof v !== "string") return "";
  const s = v.trim();
  if (!s) return "";
  try {
    const candidate = /^[a-z][a-z0-9+.-]*:/i.test(s) ? s : `https://${s}`;
    const u = new URL(candidate);
    if (u.protocol !== "http:" && u.protocol !== "https:") return "";
    return u.toString();
  } catch {
    return "";
  }
}

function instagramHref(v: string): string {
  const s = (v || "").trim();
  if (!s) return "";
  if (/^https?:\/\//i.test(s)) return safeHttpUrl(s);
  const handle = s.replace(/^@/, "").replace(/[^a-zA-Z0-9._]/g, "");
  return handle ? `https://instagram.com/${handle}` : "";
}

function whatsappHref(v: string): string {
  const s = (v || "").trim();
  if (!s) return "";
  if (/^https?:\/\//i.test(s)) return safeHttpUrl(s);
  let digits = s.replace(/[^\d]/g, "");
  if (!digits) return "";
  if (digits.startsWith("00")) digits = digits.slice(2);
  if (digits.startsWith("0")) digits = `98${digits.slice(1)}`;
  else if (digits.startsWith("9") && digits.length >= 10) digits = `98${digits}`;
  return `https://wa.me/${digits}`;
}

function socialLabel(key: string, url: string): string {
  const labels: Record<string, string> = {
    telegram: "تلگرام",
    linkedin: "لینکدین",
    twitter: "X / توییتر",
    x: "X / توییتر",
    youtube: "یوتیوب",
    aparat: "آپارات",
    facebook: "فیسبوک",
    instagram: "اینستاگرام",
    whatsapp: "واتساپ",
    website: "وب‌سایت",
  };
  if (labels[key.toLowerCase()]) return labels[key.toLowerCase()];
  try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return key; }
}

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

function isInactive(t: { status: string; deletedAt: Date | null }): boolean {
  return t.deletedAt !== null || t.status === "suspended" || t.status === "deleted";
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const tenant = await getTenant(slug);
  if (!tenant || isInactive(tenant)) {
    return { title: "کسب‌وکار یافت نشد", robots: { index: false, follow: false } };
  }
  const bt = getBusinessType(tenant.businessType);
  const base = getSiteUrl();
  const url = `${base}/${tenant.slug}`;
  const description = normalizeDescription(tenant.description || `${tenant.name} — ${bt.label} با پاسخ‌گویی هوشمند ${PLATFORM_NAME}؛ اطلاعات تماس، ساعات کاری و خدمات.`);
  const og = ogImageUrl({ kind: "tenant", title: tenant.name, subtitle: description, eyebrow: `${bt.label} · ${PLATFORM_BRAND}` });
  const indexable = tenant.indexable !== false;
  return {
    title: `${tenant.name} | ${bt.label}`,
    description,
    alternates: { canonical: url },
    robots: indexable ? { index: true, follow: true } : { index: false, follow: false },
    openGraph: {
      title: `${tenant.name} | ${bt.label}`,
      description,
      url,
      siteName: PLATFORM_BRAND,
      locale: "fa_IR",
      type: "website",
      images: [{ url: og, width: 1200, height: 630, alt: `${tenant.name} — ${bt.label}` }],
    },
    twitter: { card: "summary_large_image", title: tenant.name, description, images: [og] },
  };
}

export default async function BusinessPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const tenant = await getTenant(slug);
  if (!tenant || isInactive(tenant)) notFound();

  const bt = getBusinessType(tenant.businessType);
  const base = getSiteUrl();
  const url = `${base}/${tenant.slug}`;
  const accent = /^#[0-9a-fA-F]{3,8}$/.test(tenant.accentColor) ? tenant.accentColor : "#10b981";
  let social: Record<string, unknown> = {};
  try { social = JSON.parse(tenant.socialJson || "{}"); } catch {}
  if (!social || typeof social !== "object" || Array.isArray(social)) social = {};
  const socialEntries = Object.entries(social)
    .map(([key, value]) => ({ key, href: safeHttpUrl(value) }))
    .filter((s) => !!s.href)
    .slice(0, 8);
  const socialLinks = socialEntries.map((s) => s.href);
  const websiteHref = safeHttpUrl(tenant.website);
  const instagramLink = instagramHref(tenant.instagram);
  const whatsappLink = whatsappHref(tenant.whatsapp);
  const faqs = tenant.publicFaqEnabled ? tenant.knowledge : [];
  const hasContact = !!(tenant.phone || tenant.hours || tenant.instagram || tenant.whatsapp || websiteHref || tenant.address || socialEntries.length);

  const localBusiness: Record<string, any> = {
    "@type": "LocalBusiness",
    "@id": `${url}#business`,
    name: tenant.name,
    description: tenant.description || `${tenant.name} — ${bt.label}`,
    url,
    inLanguage: "fa-IR",
    image: /^https?:\/\//.test(tenant.logoUrl) ? tenant.logoUrl : `${base}${ogImageUrl({ kind: "tenant", title: tenant.name, subtitle: bt.label })}`,
    ...(tenant.phone ? { telephone: tenant.phone } : {}),
    ...(tenant.address ? { address: { "@type": "PostalAddress", streetAddress: tenant.address, addressCountry: "IR" } } : {}),
    ...(tenant.hours ? { openingHours: tenant.hours } : {}),
    ...(socialLinks.length || websiteHref ? { sameAs: websiteHref ? [...socialLinks, websiteHref] : socialLinks } : {}),
    ...(tenant.businessType ? { additionalType: `https://schema.org/${bt.code === "restaurant" ? "Restaurant" : bt.code === "store" ? "Store" : bt.code === "clinic" || bt.code === "doctor" ? "MedicalBusiness" : bt.code === "hotel" ? "Hotel" : bt.code === "travel" ? "TravelAgency" : bt.code === "academy" ? "EducationalOrganization" : "LocalBusiness"}` } : {}),
  };
  const graph: any[] = [
    localBusiness,
    breadcrumbLd([{ name: "خانه", path: "/" }, { name: tenant.name, path: `/${tenant.slug}` }]),
  ];
  if (faqs.length) {
    graph.push(faqLd(faqs.map((f) => ({ q: f.question || f.title, a: f.content }))));
  }

  return (
    <div dir="rtl" className="min-h-screen bg-background text-foreground flex flex-col">
      <JsonLd data={graph} />
      <header className="border-b bg-background/90 sticky top-0 z-30 backdrop-blur">
        <div className="container mx-auto px-4 h-16 flex items-center justify-between max-w-6xl gap-3">
          <BotlerLogo />
          <nav aria-label="ناوبری" className="flex items-center gap-1 sm:gap-2 text-xs sm:text-sm">
            <Link href="/" className="px-2 py-2 rounded-lg text-muted-foreground hover:text-foreground hover:bg-accent hidden sm:inline-flex">خانه باتلر</Link>
            <Link href="/pricing" className="px-2 py-2 rounded-lg text-muted-foreground hover:text-foreground hover:bg-accent hidden sm:inline-flex">پلن‌ها</Link>
            <Link href="/signup" className="rounded-lg bg-primary text-primary-foreground px-3 py-2 font-medium hover:opacity-90">ساخت منشی برای کسب‌وکارم</Link>
          </nav>
        </div>
      </header>

      <section className="relative overflow-hidden" style={{ background: `linear-gradient(135deg, ${accent}, ${accent}bb)` }}>
        <div className="container mx-auto px-4 py-10 md:py-14 max-w-6xl relative text-white">
          <div className="flex flex-col md:flex-row items-start md:items-center gap-5">
            <div className="size-20 rounded-2xl bg-white/20 border border-white/30 grid place-items-center overflow-hidden shrink-0">
              {tenant.logoUrl ? <img src={tenant.logoUrl} alt={`لوگوی ${tenant.name}`} width={80} height={80} className="w-full h-full object-cover" /> : <Store className="size-9" />}
            </div>
            <div className="flex-1 min-w-0 w-full">
              <div className="flex flex-wrap items-center gap-2 mb-2">
                <span className="text-xs rounded-full bg-white/20 px-2.5 py-1">{bt.label}</span>
                <span className="text-xs rounded-full bg-emerald-400/30 px-2.5 py-1 flex items-center gap-1"><span className="size-1.5 rounded-full bg-emerald-200" /> پاسخ‌گویی خودکار ۲۴ ساعته</span>
              </div>
              <h1 className="text-2xl md:text-4xl font-black mb-1 break-words">{tenant.name}</h1>
              {tenant.description && <p className="text-white/90 text-sm md:text-base leading-7 max-w-2xl">{tenant.description}</p>}
              <div className="flex flex-wrap items-center gap-2 mt-4">
                <a
                  href="#chat-section"
                  className="inline-flex items-center gap-2 rounded-lg bg-white text-foreground px-4 py-2.5 text-sm font-semibold shadow hover:bg-white/90 transition"
                >
                  <MessageSquare className="size-4" /> گفتگو با منشی هوشمند
                </a>
                <SharePageButton
                  title={tenant.name}
                  className="border border-white/30 bg-white/15 text-white hover:bg-white/25"
                />
              </div>
            </div>
          </div>
        </div>
      </section>

      <main id="main-content" className="container mx-auto px-4 py-8 max-w-6xl grid grid-cols-1 lg:grid-cols-5 gap-6 flex-1">
        <div className="min-w-0 lg:col-span-3 space-y-5">
          {hasContact && (
            <section className="rounded-2xl border p-5" aria-labelledby="contact-info-title">
              <h2 id="contact-info-title" className="font-bold mb-4 flex items-center gap-2"><MapPin className="size-4 text-primary" /> اطلاعات تماس و ساعات کاری</h2>
              <div className="grid sm:grid-cols-2 gap-2 text-sm">
                {tenant.phone && (
                  <a href={`tel:${tenant.phone.replace(/[^\d+]/g, "")}`} className="flex items-center gap-2 rounded-lg p-2.5 hover:bg-muted border border-transparent hover:border-border transition">
                    <Phone className="size-4 text-muted-foreground shrink-0" /><span dir="ltr" className="truncate">{toFa(tenant.phone)}</span>
                  </a>
                )}
                {whatsappLink && (
                  <a href={whatsappLink} target="_blank" rel="noopener noreferrer" className="flex items-center gap-2 rounded-lg p-2.5 hover:bg-muted border border-transparent hover:border-border transition">
                    <MessageCircle className="size-4 text-emerald-700 shrink-0" /><span className="truncate">واتساپ{tenant.whatsapp ? `: ${toFa(tenant.whatsapp)}` : ""}</span>
                  </a>
                )}
                {tenant.hours && (
                  <div className="flex items-center gap-2 rounded-lg p-2.5 sm:col-span-2 bg-primary/5 border border-primary/15">
                    <Clock className="size-4 text-primary shrink-0" /><span>{tenant.hours}</span>
                  </div>
                )}
                {instagramLink && (
                  <a href={instagramLink} target="_blank" rel="noopener noreferrer" className="flex items-center gap-2 rounded-lg p-2.5 hover:bg-muted border border-transparent hover:border-border transition">
                    <Instagram className="size-4 text-pink-700 shrink-0" /><span dir="ltr" className="truncate">{tenant.instagram}</span>
                  </a>
                )}
                {websiteHref && (
                  <a href={websiteHref} target="_blank" rel="noopener noreferrer" className="flex items-center gap-2 rounded-lg p-2.5 hover:bg-muted border border-transparent hover:border-border transition">
                    <Globe className="size-4 text-muted-foreground shrink-0" /><span dir="ltr" className="truncate">{websiteHref.replace(/^https?:\/\//, "").replace(/\/$/, "")}</span>
                  </a>
                )}
                {tenant.address && (
                  <div className="flex items-start gap-2 rounded-lg p-2.5 sm:col-span-2">
                    <MapPin className="size-4 text-muted-foreground mt-0.5 shrink-0" /><span>{tenant.address}</span>
                  </div>
                )}
                {socialEntries.map((s) => (
                  <a key={s.key + s.href} href={s.href} target="_blank" rel="noopener noreferrer" className="flex items-center gap-2 rounded-lg p-2.5 hover:bg-muted border border-transparent hover:border-border transition text-xs">
                    <Globe className="size-3.5 text-muted-foreground shrink-0" /><span className="truncate">{socialLabel(s.key, s.href)}</span>
                  </a>
                ))}
              </div>
            </section>
          )}

          {faqs.length > 0 && (
            <section className="rounded-2xl border p-5" aria-labelledby="tenant-faq-title">
              <h2 id="tenant-faq-title" className="font-bold mb-4 flex items-center gap-2"><Sparkles className="size-4 text-primary" /> سوالات متداول</h2>
              <div className="space-y-3">
                {faqs.map((f) => (
                  <div key={f.id} className="border rounded-xl p-3">
                    <h3 className="font-medium text-sm mb-1">{f.question || f.title}</h3>
                    <p className="text-sm text-muted-foreground leading-6 whitespace-pre-wrap">{f.content}</p>
                  </div>
                ))}
              </div>
            </section>
          )}

          <section className="rounded-2xl border p-5 grid grid-cols-3 gap-3 text-center text-xs" aria-label="ویژگی‌های پاسخ‌گویی">
            <div><div className="mx-auto size-10 rounded-xl bg-emerald-500/10 text-emerald-800 grid place-items-center mb-2"><ShieldCheck className="size-5" /></div>پاسخ‌گویی خودکار</div>
            <div><div className="mx-auto size-10 rounded-xl bg-amber-500/10 text-amber-800 grid place-items-center mb-2"><Clock className="size-5" /></div>پاسخ ۲۴ ساعته</div>
            <div><div className="mx-auto size-10 rounded-xl bg-primary/10 text-primary grid place-items-center mb-2"><Sparkles className="size-5" /></div>هوش مصنوعی</div>
          </section>

          <p className="text-xs text-muted-foreground leading-6">
            این صفحه توسط پلتفرم <Link href="/" className="text-primary hover:underline">{PLATFORM_BRAND}</Link> ارائه می‌شود. برای آشنایی با <Link href="/features" className="text-primary hover:underline">امکانات منشی هوشمند</Link> و <Link href="/pricing" className="text-primary hover:underline">پلن‌ها</Link> کلیک کنید.
          </p>
        </div>

        <aside className="min-w-0 lg:col-span-2 scroll-mt-24" id="chat-section">
          <div className="lg:sticky lg:top-20">
            <div className="rounded-2xl border p-3 bg-card">
              <div className="flex items-center justify-between mb-2 px-1">
                <h2 className="font-bold text-sm flex items-center gap-2"><MessageSquare className="size-4 text-primary" /> گفتگوی زنده با منشی</h2>
                <span className="text-[10px] rounded-full border px-2 py-0.5 flex items-center gap-1"><span className="size-1.5 rounded-full bg-emerald-500" /> آنلاین</span>
              </div>
              <div className="h-[min(560px,calc(100dvh-12rem))] min-h-[420px] w-full min-w-0 rounded-xl overflow-hidden">
                <FloatingWidget tenantId={tenant.id} variant="panel" initialOpen accentColor={accent} businessName={tenant.name} />
              </div>
            </div>
            <p className="text-[11px] text-center text-muted-foreground mt-3">
              منشی هوشمند این کسب‌وکار توسط <Link href="/" className="text-primary hover:underline">{PLATFORM_NAME}</Link> ارائه می‌شود.
            </p>
          </div>
        </aside>
      </main>

      <footer className="border-t mt-8 py-6 text-center text-xs text-muted-foreground">
        <div className="container mx-auto px-4 max-w-6xl flex flex-col sm:flex-row items-center justify-between gap-3">
          <span>© {new Date().getFullYear()} {PLATFORM_BRAND} — پشتیبانی: <span dir="ltr">{SUPPORT_EMAIL}</span></span>
          <span className="flex items-center gap-3">
            <Link href="/privacy" className="hover:text-foreground">حریم خصوصی</Link>
            <Link href="/terms" className="hover:text-foreground">قوانین</Link>
            <Link href="/contact" className="hover:text-foreground">تماس با ما</Link>
          </span>
        </div>
      </footer>
    </div>
  );
}
