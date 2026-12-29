import Link from "next/link";
import { BotlerLogo } from "@/components/brand/botler-logo";
import { SiteThemeToggle } from "./theme-toggle";
import { MARKETING_NAV } from "@/lib/content/marketing";
import { Menu, ArrowLeft, LogIn, LayoutDashboard, UserCircle2 } from "lucide-react";
import { getServerSession } from "@/lib/server-session";
import { homePathForRole } from "@/lib/auth-routes";

function panelLabel(role?: string | null): string {
  if (role === "super_admin") return "پنل مدیریت";
  if (role === "operator") return "پنل اپراتور";
  return "داشبورد من";
}

export async function SiteHeader() {
  const session = await getServerSession();
  const panelPath = session ? homePathForRole(session.role) : "/login";
  const label = panelLabel(session?.role);
  const firstName = (session?.name || "").trim().split(/\s+/)[0] || "";
  return (
    <header className="sticky top-0 z-40 w-full border-b border-border/60 bg-background/85 backdrop-blur-md">
      <div className="container mx-auto max-w-6xl px-4 h-16 flex items-center justify-between gap-3">
        <BotlerLogo className="shrink-0" />
        <nav aria-label="ناوبری اصلی" className="hidden lg:flex items-center gap-1">
          {MARKETING_NAV.map((n) => (
            <Link key={n.href} href={n.href} className="px-3 h-10 inline-flex items-center rounded-lg text-sm font-medium text-muted-foreground hover:text-foreground hover:bg-accent transition-colors">
              {n.label}
            </Link>
          ))}
        </nav>
        <div className="flex items-center gap-2">
          <span className="hidden sm:inline-flex"><SiteThemeToggle /></span>
          {session ? (
            <>
              <Link href={panelPath} title="شما وارد شده‌اید — رفتن به پنل" className="hidden md:inline-flex items-center gap-2 px-3 h-11 rounded-lg text-sm font-medium text-muted-foreground hover:text-foreground hover:bg-accent">
                <LayoutDashboard className="size-4" /> {label}
                {firstName && <span className="text-[11px] text-muted-foreground/80">({firstName})</span>}
              </Link>
              <Link href={panelPath} className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 sm:px-4 h-11 text-sm font-semibold text-primary-foreground shadow-sm hover:opacity-90 transition-opacity whitespace-nowrap">
                <UserCircle2 className="size-4" />
                {firstName ? `${firstName} عزیز، ${label}` : label}
                <ArrowLeft className="size-4" />
              </Link>
            </>
          ) : (
            <>
              <Link href="/login" className="hidden md:inline-flex items-center gap-1.5 px-3 h-11 rounded-lg text-sm font-medium text-muted-foreground hover:text-foreground hover:bg-accent">
                <LogIn className="size-4" /> ورود
              </Link>
              <Link href="/signup" className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 sm:px-4 h-11 text-sm font-semibold text-primary-foreground shadow-sm hover:opacity-90 transition-opacity whitespace-nowrap">
                ساخت منشی
                <ArrowLeft className="size-4" />
              </Link>
            </>
          )}
          <details className="lg:hidden relative">
            <summary className="list-none inline-flex size-11 items-center justify-center rounded-lg border border-border/70 cursor-pointer hover:bg-accent" aria-label="باز کردن منو">
              <Menu className="size-5" />
            </summary>
            <div className="absolute left-0 top-11 w-64 rounded-xl border bg-background shadow-xl p-2 z-50">
              <nav aria-label="منوی موبایل" className="flex flex-col">
                {[...MARKETING_NAV, { href: "/about", label: "درباره ما" }, { href: "/contact", label: "تماس با ما" }].map((n) => (
                  <Link key={n.href} href={n.href} className="rounded-lg px-3 py-2.5 text-sm hover:bg-accent">
                    {n.label}
                  </Link>
                ))}
                <div className="border-t my-1" />
                {session ? (
                  <Link href={panelPath} className="rounded-lg px-3 py-2.5 text-sm font-semibold text-primary hover:bg-accent">
                    {firstName ? `${firstName} عزیز — ${label}` : label}
                  </Link>
                ) : (
                  <>
                    <Link href="/login" className="rounded-lg px-3 py-2.5 text-sm hover:bg-accent">ورود</Link>
                    <Link href="/signup" className="rounded-lg px-3 py-2.5 text-sm font-semibold text-primary hover:bg-accent">ساخت منشی رایگان</Link>
                  </>
                )}
                <div className="px-3 py-2"><SiteThemeToggle /></div>
              </nav>
            </div>
          </details>
        </div>
      </div>
    </header>
  );
}
