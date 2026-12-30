import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { LoginPage } from "@/components/public/login";
import { getServerSession } from "@/lib/server-session";
import { homePathForRole } from "@/lib/auth-routes";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "ورود به اپ مدیران | باتلر",
  description: "ورود مدیر کسب‌وکار به اپلیکیشن باتلر",
  robots: { index: false, follow: false },
};

// PWA start URL: when signed in, go straight to the role workspace (talks
// list for business owners); otherwise render the dedicated app-shaped login
// screen without the marketing header/footer.
export default async function AppLoginRoute() {
  const session = await getServerSession();
  if (session) redirect(homePathForRole(session.role));
  return <LoginPage variant="app" />;
}
