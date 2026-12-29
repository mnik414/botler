import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { pageMetadata } from "@/lib/seo";
import { HomeApp } from "@/components/app/home-app";
import { getServerSession } from "@/lib/server-session";
import { homePathForRole } from "@/lib/auth-routes";

export const metadata: Metadata = pageMetadata({
  title: "ورود به پنل",
  description: "ورود به پنل مدیریت منشی هوشمند باتلر (Botler) برای مدیریت کسب‌وکار، گفتگوها، پایگاه دانش، کانال‌ها و اشتراک.",
  path: "/login",
  noindex: true,
});

export default async function LoginRoute() {
  const session = await getServerSession();
  if (session) redirect(homePathForRole(session.role));
  return <HomeApp />;
}
