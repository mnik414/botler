import type { Metadata } from "next";
import { pageMetadata } from "@/lib/seo";
import { HomeApp } from "@/components/app/home-app";

export const metadata: Metadata = pageMetadata({
  title: "ثبت‌نام و ساخت منشی هوشمند",
  description: "ثبت‌نام رایگان در باتلر (Botler) و ساخت منشی هوشمند اختصاصی کسب‌وکار در چند دقیقه، بدون نیاز به دانش فنی و با دوره آزمایشی.",
  path: "/signup",
  noindex: true,
});

export default function SignupRoute() {
  return <HomeApp />;
}
