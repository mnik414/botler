import type { Metadata } from "next";
import { Vazirmatn } from "next/font/google";
import "./globals.css";
import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { ThemeProvider } from "@/components/theme/theme-provider";
import { PLATFORM_META_DESCRIPTION, PLATFORM_META_TITLE, LOGO_PATH } from "@/lib/branding";

const vazirmatn = Vazirmatn({
  subsets: ["arabic", "latin"],
  variable: "--font-vazirmatn",
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_BASE_URL || "http://localhost:3000"),
  title: { default: PLATFORM_META_TITLE, template: "%s | باتلر" },
  description: PLATFORM_META_DESCRIPTION,
  keywords: ["منشی هوشمند", "منشی هوش مصنوعی", "باتلر", "چت بات", "پاسخگوی خودکار", "SaaS"],
  icons: { icon: LOGO_PATH },
  openGraph: { title: PLATFORM_META_TITLE, description: PLATFORM_META_DESCRIPTION, siteName: "باتلر", locale: "fa_IR", type: "website" },
  twitter: { card: "summary_large_image", title: PLATFORM_META_TITLE, description: PLATFORM_META_DESCRIPTION },
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="fa" dir="rtl" suppressHydrationWarning>
      <body className={`${vazirmatn.variable} font-sans antialiased bg-background text-foreground`}>
        <ThemeProvider attribute="class" defaultTheme="light" enableSystem={false}>
          {children}
          <Toaster />
          <Sonner position="top-center" richColors closeButton />
        </ThemeProvider>
      </body>
    </html>
  );
}
