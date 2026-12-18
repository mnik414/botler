import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  const base = (process.env.NEXT_PUBLIC_BASE_URL || "https://botler.help").replace(/\/$/, "");
  return {
    rules: [{ userAgent: "*", allow: "/", disallow: ["/api/", "/?view=dashboard", "/?view=admin", "/?view=operator"] }],
    sitemap: `${base}/sitemap.xml`,
  };
}
