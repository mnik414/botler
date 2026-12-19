import type { MetadataRoute } from "next";
import { db } from "@/lib/db";
import { getSiteUrl } from "@/lib/branding";
import { GUIDES } from "@/lib/content/guides";

export const dynamic = "force-dynamic";

const STATIC_PATHS: { path: string; priority: number; changeFrequency: "daily" | "weekly" | "monthly" | "yearly" }[] = [
  { path: "/", priority: 1, changeFrequency: "weekly" },
  { path: "/features", priority: 0.8, changeFrequency: "monthly" },
  { path: "/how-it-works", priority: 0.7, changeFrequency: "monthly" },
  { path: "/pricing", priority: 0.9, changeFrequency: "weekly" },
  { path: "/channels", priority: 0.7, changeFrequency: "monthly" },
  { path: "/use-cases", priority: 0.75, changeFrequency: "monthly" },
  { path: "/faq", priority: 0.7, changeFrequency: "monthly" },
  { path: "/guides", priority: 0.7, changeFrequency: "weekly" },
  { path: "/marketplace", priority: 0.6, changeFrequency: "weekly" },
  { path: "/about", priority: 0.5, changeFrequency: "yearly" },
  { path: "/contact", priority: 0.5, changeFrequency: "yearly" },
  { path: "/privacy", priority: 0.3, changeFrequency: "yearly" },
  { path: "/terms", priority: 0.3, changeFrequency: "yearly" },
];

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = getSiteUrl();
  const now = new Date();
  const entries: MetadataRoute.Sitemap = STATIC_PATHS.map((p) => ({
    url: `${base}${p.path}`,
    lastModified: now,
    changeFrequency: p.changeFrequency,
    priority: p.priority,
  }));
  for (const g of GUIDES) {
    entries.push({
      url: `${base}/guides/${g.slug}`,
      lastModified: new Date(`${g.dateModified}T09:00:00+03:30`),
      changeFrequency: "monthly",
      priority: 0.65,
    });
  }
  try {
    const tenants = await db.tenant.findMany({
      where: { status: "active", deletedAt: null, indexable: true, slug: { not: "botler" } },
      select: { slug: true, updatedAt: true },
      orderBy: { updatedAt: "desc" },
      take: 5000,
    });
    for (const t of tenants) {
      entries.push({ url: `${base}/${t.slug}`, lastModified: t.updatedAt, changeFrequency: "weekly", priority: 0.6 });
    }
  } catch {}
  return entries;
}
