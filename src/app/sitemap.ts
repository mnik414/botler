import type { MetadataRoute } from "next";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = (process.env.NEXT_PUBLIC_BASE_URL || "https://botler.help").replace(/\/$/, "");
  const entries: MetadataRoute.Sitemap = [
    { url: `${base}/`, lastModified: new Date(), changeFrequency: "weekly", priority: 1 },
    { url: `${base}/?view=marketplace`, lastModified: new Date(), changeFrequency: "daily", priority: 0.8 },
    { url: `${base}/?view=pricing`, lastModified: new Date(), changeFrequency: "weekly", priority: 0.7 },
  ];
  try {
    const tenants = await db.tenant.findMany({
      where: { status: "active", deletedAt: null, slug: { not: "botler" } },
      select: { slug: true, updatedAt: true },
      orderBy: { updatedAt: "desc" },
      take: 5000,
    });
    for (const t of tenants) entries.push({ url: `${base}/${t.slug}`, lastModified: t.updatedAt, changeFrequency: "weekly", priority: 0.6 });
  } catch {}
  return entries;
}
