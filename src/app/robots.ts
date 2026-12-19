import type { MetadataRoute } from "next";
import { getSiteUrl } from "@/lib/branding";

export default function robots(): MetadataRoute.Robots {
  const base = getSiteUrl();
  return {
    rules: [{ userAgent: "*", allow: "/", disallow: ["/api/", "/?view=dashboard", "/?view=admin", "/?view=operator"] }],
    sitemap: `${base}/sitemap.xml`,
  };
}
