import type { Metadata } from "next";
import { getSiteUrl, PLATFORM_BRAND } from "@/lib/branding";

export function normalizeDescription(text: string): string {
  let out = String(text || "").replace(/\s+/g, " ").trim();
  if (out.length > 160) {
    out = out.slice(0, 159);
    const cut = Math.max(out.lastIndexOf(" "), out.lastIndexOf("،"), out.lastIndexOf("."));
    out = (cut > 110 ? out.slice(0, cut) : out.slice(0, 159)).trim();
  }
  if (out.length < 140) {
    const suffix = " | راهنمای کامل باتلر (Botler) برای کسب‌وکارهای ایرانی.";
    while (out.length + suffix.length > 160 && suffix.length > 10) {
      out += " ";
      out = out.slice(0, 160 - suffix.length).trim();
    }
    out = (out + suffix).slice(0, 160);
  }
  return out;
}

export function absoluteUrl(path: string): string {
  if (/^https?:\/\//.test(path)) return path;
  return `${getSiteUrl()}${path.startsWith("/") ? path : `/${path}`}`;
}

export function ogImageUrl(opts: { title: string; subtitle?: string; eyebrow?: string; kind?: "page" | "tenant" }): string {
  const p = new URLSearchParams();
  p.set("title", opts.title.slice(0, 90));
  if (opts.subtitle) p.set("subtitle", opts.subtitle.slice(0, 150));
  if (opts.eyebrow) p.set("eyebrow", opts.eyebrow.slice(0, 60));
  if (opts.kind === "tenant") p.set("kind", "tenant");
  return `/api/og?${p.toString()}`;
}

export function pageMetadata(opts: {
  title: string;
  description: string;
  path: string;
  eyebrow?: string;
  ogSubtitle?: string;
  type?: "website" | "article";
  publishedTime?: string;
  modifiedTime?: string;
  noindex?: boolean;
}): Metadata {
  const description = normalizeDescription(opts.description);
  const url = absoluteUrl(opts.path);
  const image = ogImageUrl({ title: opts.title, subtitle: opts.ogSubtitle || description, eyebrow: opts.eyebrow });
  return {
    title: opts.title,
    description,
    alternates: { canonical: url },
    robots: opts.noindex ? { index: false, follow: false } : { index: true, follow: true },
    openGraph: {
      title: `${opts.title} | ${PLATFORM_BRAND}`,
      description,
      url,
      siteName: PLATFORM_BRAND,
      locale: "fa_IR",
      type: opts.type || "website",
      images: [{ url: image, width: 1200, height: 630, alt: opts.title }],
      ...(opts.type === "article" ? { publishedTime: opts.publishedTime, modifiedTime: opts.modifiedTime } : {}),
    },
    twitter: {
      card: "summary_large_image",
      title: `${opts.title} | ${PLATFORM_BRAND}`,
      description,
      images: [image],
    },
  };
}

export function breadcrumbLd(items: { name: string; path: string }[]) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((it, i) => ({
      "@type": "ListItem",
      position: i + 1,
      name: it.name,
      item: absoluteUrl(it.path),
    })),
  };
}

export function faqLd(items: { q: string; a: string }[]) {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: items.map((f) => ({
      "@type": "Question",
      name: f.q,
      acceptedAnswer: { "@type": "Answer", text: f.a },
    })),
  };
}
