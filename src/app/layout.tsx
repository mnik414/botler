import type { Metadata, Viewport } from "next";
import { Vazirmatn } from "next/font/google";
import Script from "next/script";
import "./globals.css";
import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { ThemeProvider } from "@/components/theme/theme-provider";
import { ServiceWorkerRegistrar } from "@/components/pwa/service-worker-registrar";
import {
  PLATFORM_BRAND,
  PLATFORM_NAME,
  PLATFORM_NAME_EN,
  PLATFORM_META_DESCRIPTION,
  PLATFORM_META_TITLE,
  LOGO_PATH,
  OG_IMAGE_PATH,
  getSiteUrl,
} from "@/lib/branding";

const vazirmatn = Vazirmatn({
  subsets: ["arabic", "latin"],
  variable: "--font-vazirmatn",
  display: "swap",
  preload: true,
  fallback: ["Tahoma", "Arial", "sans-serif"],
  adjustFontFallback: true,
});

export const dynamic = "force-dynamic";

const siteUrl = getSiteUrl();

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: { default: PLATFORM_META_TITLE, template: `%s | ${PLATFORM_NAME} (${PLATFORM_NAME_EN})` },
  description: PLATFORM_META_DESCRIPTION,
  applicationName: PLATFORM_NAME_EN,
  appleWebApp: {
    capable: true,
    title: "باتلر",
    statusBarStyle: "default",
  },
  keywords: ["منشی هوشمند", "منشی هوش مصنوعی", "باتلر", "Botler", "چت‌بات هوشمند", "پاسخگوی خودکار", "ویجت چت", "پایگاه دانش"],
  authors: [{ name: PLATFORM_BRAND, url: siteUrl }],
  creator: PLATFORM_NAME_EN,
  publisher: PLATFORM_BRAND,
  manifest: "/site.webmanifest?v=3",
  icons: {
    icon: [
      { url: "/favicon.ico", sizes: "any" },
      { url: "/favicon-16x16.png", sizes: "16x16", type: "image/png" },
      { url: "/favicon-32x32.png", sizes: "32x32", type: "image/png" },
      { url: "/favicon-48x48.png", sizes: "48x48", type: "image/png" },
      { url: LOGO_PATH, type: "image/svg+xml" },
    ],
    apple: [{ url: "/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
    other: [{ rel: "mask-icon", url: "/brand/safari-pinned-tab.svg", color: "#059669" }],
  },
  openGraph: {
    title: PLATFORM_META_TITLE,
    description: PLATFORM_META_DESCRIPTION,
    siteName: PLATFORM_BRAND,
    locale: "fa_IR",
    type: "website",
    url: siteUrl,
    images: [{ url: OG_IMAGE_PATH, width: 1200, height: 630, alt: `${PLATFORM_BRAND} — منشی هوشمند کسب‌وکارها` }],
  },
  twitter: {
    card: "summary_large_image",
    title: PLATFORM_META_TITLE,
    description: PLATFORM_META_DESCRIPTION,
    images: [{ url: OG_IMAGE_PATH, alt: `${PLATFORM_BRAND} — منشی هوشمند کسب‌وکارها` }],
  },
  verification: {
    google: process.env.GOOGLE_SITE_VERIFICATION || undefined,
    yandex: process.env.YANDEX_VERIFICATION || undefined,
    other: {
      ...(process.env.BING_SITE_VERIFICATION ? { "msvalidate.01": process.env.BING_SITE_VERIFICATION } : {}),
    },
  },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#059669" },
    { media: "(prefers-color-scheme: dark)", color: "#0b1220" },
  ],
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="fa" dir="rtl" suppressHydrationWarning>
      <body className={`${vazirmatn.variable} font-sans antialiased bg-background text-foreground`}>
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:right-2 focus:z-[9999] focus:rounded-lg focus:bg-primary focus:px-4 focus:py-2 focus:text-sm focus:text-primary-foreground"
        >
          پرش به محتوای اصلی
        </a>
        <ThemeProvider attribute="class" defaultTheme="light" enableSystem={false}>
          <ServiceWorkerRegistrar />
          {children}
          <Toaster />
          <Sonner position="top-center" richColors closeButton />
        </ThemeProvider>
        {process.env.NEXT_PUBLIC_ANALYTICS_SRC ? (
          <Script
            defer
            src={process.env.NEXT_PUBLIC_ANALYTICS_SRC}
            data-domain={process.env.NEXT_PUBLIC_ANALYTICS_DOMAIN || "botler.help"}
            strategy="afterInteractive"
          />
        ) : null}
      </body>
    </html>
  );
}
