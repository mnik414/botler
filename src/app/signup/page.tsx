import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { pageMetadata } from "@/lib/seo";
import { HomeApp } from "@/components/app/home-app";
import { getServerSession } from "@/lib/server-session";
import { homePathForRole } from "@/lib/auth-routes";

export const metadata: Metadata = pageMetadata({
  title: "ثبت‌نام و ساخت منشی هوشمند",
  description: "ثبت‌نام رایگان در باتلر (Botler) و ساخت منشی هوشمند اختصاصی کسب‌وکار در چند دقیقه، بدون نیاز به دانش فنی و با دوره آزمایشی.",
  path: "/signup",
  noindex: true,
});

export default async function SignupRoute() {
  const session = await getServerSession();
  if (session) redirect(homePathForRole(session.role));
  return <HomeApp />;
}
