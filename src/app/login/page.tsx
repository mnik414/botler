import type { Metadata } from "next";
import { pageMetadata } from "@/lib/seo";
import { HomeApp } from "@/components/app/home-app";

export const metadata: Metadata = pageMetadata({
  title: "ورود به پنل",
  description: "ورود به پنل مدیریت منشی هوشمند باتلر (Botler) برای مدیریت کسب‌وکار، گفتگوها، پایگاه دانش، کانال‌ها و اشتراک.",
  path: "/login",
  noindex: true,
});

export default function LoginRoute() {
  return <HomeApp />;
}
