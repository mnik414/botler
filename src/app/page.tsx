import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { getPlatformSettings } from "@/lib/config";
import { planToSnapshot, type PlanSnapshot } from "@/lib/plans";
import { HomeApp } from "@/components/app/home-app";
import { getServerSession } from "@/lib/server-session";
import { homePathForRole } from "@/lib/auth-routes";
import { MarketingShell } from "@/components/marketing/marketing-shell";
import { HomeContent } from "@/components/marketing/home-content";
import { JsonLd } from "@/components/marketing/json-ld";
import {
  PLATFORM_BRAND, PLATFORM_NAME, PLATFORM_NAME_EN, PLATFORM_META_TITLE,
  PLATFORM_META_DESCRIPTION, SUPPORT_EMAIL, SUPPORT_PHONE, SUPPORT_ADDRESS, getSiteUrl,
} from "@/lib/branding";

type SP = Record<string, string | string[] | undefined>;
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

export async function generateMetadata({ searchParams }: { searchParams: Promise<SP> }): Promise<Metadata> {
  const sp = await searchParams;
  const legacy = !!(first(sp.view) || first(sp.embed) || first(sp.ref) || first(sp.tenant) || first(sp.business));
  const siteUrl = getSiteUrl();
  if (legacy) {
    return { title: "باتلر (Botler)", robots: { index: false, follow: false } };
  }
  const ogTitle = `${PLATFORM_BRAND} | منشی هوشمند هوش مصنوعی کسب‌وکارها`;
  return {
    title: { absolute: PLATFORM_META_TITLE },
    description: PLATFORM_META_DESCRIPTION,
    alternates: { canonical: `${siteUrl}/` },
    robots: { index: true, follow: true },
    openGraph: {
      title: ogTitle,
      description: PLATFORM_META_DESCRIPTION,
      url: `${siteUrl}/`,
      siteName: PLATFORM_BRAND,
      locale: "fa_IR",
      type: "website",
      images: [{ url: "/api/og", width: 1200, height: 630, alt: `${PLATFORM_BRAND} — منشی هوشمند کسب‌وکارها` }],
    },
    twitter: {
      card: "summary_large_image",
      title: ogTitle,
      description: PLATFORM_META_DESCRIPTION,
      images: ["/api/og"],
    },
  };
}

export default async function HomePage({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const view = first(sp.view);
  if (view === "pricing") redirect("/pricing");
  if (view === "marketplace") redirect("/marketplace");
  if (view === "landing") redirect("/");
  if (view === "login" || view === "signup") {
    const session = await getServerSession();
    if (session) redirect(homePathForRole(session.role));
  }
  const needsSpa = !!(view || first(sp.embed) || first(sp.ref) || first(sp.tenant) || first(sp.business) || sp.invoice);
  if (needsSpa) {
    const embedTenantId = first(sp.embed) === "1" ? first(sp.tenantId) : undefined;
    const rawEmbedAccent = first(sp.accent) || "";
    const initialEmbed = embedTenantId
      ? { tenantId: embedTenantId, accentColor: /^#[0-9a-fA-F]{3,8}$/.test(rawEmbedAccent) ? rawEmbedAccent : "" }
      : null;
    return <HomeApp initialEmbed={initialEmbed} />;
  }

  let plans: PlanSnapshot[] = [];
  let currency = "toman";
  try {
    const [rows, settings] = await Promise.all([
      db.plan.findMany({ where: { archivedAt: null, isActive: true, isPublic: true }, orderBy: [{ sortOrder: "asc" }, { priceMonthly: "asc" }], take: 8 }),
      getPlatformSettings(),
    ]);
    currency = settings.currency;
    plans = rows.map((p) => planToSnapshot(p, settings.currency === "rial" ? "IRR" : "IRT"));
  } catch {}

  const siteUrl = getSiteUrl();
  const orgId = `${siteUrl}/#organization`;
  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Organization",
        "@id": orgId,
        name: PLATFORM_BRAND,
        alternateName: ["Botler", PLATFORM_NAME, PLATFORM_NAME_EN],
        url: siteUrl,
        logo: { "@type": "ImageObject", url: `${siteUrl}/brand/botler-mark.svg` },
        email: SUPPORT_EMAIL,
        telephone: "+98-21-91002030",
        address: { "@type": "PostalAddress", addressLocality: SUPPORT_ADDRESS, addressCountry: "IR" },
        areaServed: { "@type": "Country", name: "Iran" },
        description: PLATFORM_META_DESCRIPTION,
      },
      {
        "@type": "WebSite",
        "@id": `${siteUrl}/#website`,
        url: siteUrl,
        name: PLATFORM_BRAND,
        inLanguage: "fa-IR",
        publisher: { "@id": orgId },
      },
    ],
  };

  return (
    <MarketingShell>
      <JsonLd data={jsonLd} />
      <HomeContent plans={plans} currency={currency} />
    </MarketingShell>
  );
}
