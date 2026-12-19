import type { MetadataRoute } from "next";
import { getSiteUrl } from "@/lib/branding";

export const dynamic = "force-dynamic";

export default function robots(): MetadataRoute.Robots {
  const base = getSiteUrl();
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        disallow: [
          "/api/",
          "/checkout/",
          "/login",
          "/signup",
          "/?view=dashboard",
          "/?view=admin",
          "/?view=operator",
          "/?view=login",
          "/?view=signup",
          "/?view=verify-email",
          "/?view=reset-password",
          "/?view=widget-demo",
          "/?view=track",
          "/?embed=1",
        ],
      },
    ],
    sitemap: `${base}/sitemap.xml`,
    host: base,
  };
}
