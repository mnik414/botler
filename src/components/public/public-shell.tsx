"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useApp } from "@/store/app-store";
import { Button } from "@/components/ui/button";
import { Sparkles, Menu, X, Moon, Sun, Bot, Store, Building2, Headphones } from "lucide-react";
import { useEffect, useState } from "react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useTheme } from "next-themes";
import { ROLE_LABELS } from "@/lib/format";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { PLATFORM_NAME, SUPPORT_EMAIL, SUPPORT_PHONE, SUPPORT_ADDRESS } from "@/lib/branding";
import { api } from "@/lib/api-client";
import { BotlerLogo } from "@/components/brand/botler-logo";

const NAV = [
  { key: "landing", label: "خانه", href: "/" },
  { key: "features", label: "امکانات", href: "/features" },
  { key: "pricing", label: "پلن‌ها", href: "/pricing" },
  { key: "channels", label: "کانال‌ها", href: "/channels" },
  { key: "guides", label: "راهنماها", href: "/guides" },
  { key: "marketplace", label: "بازار کسب‌وکارها", href: "/marketplace" },
  { key: "widget-demo", label: "منشی باتلر", href: "/?view=widget-demo" },
] as const;

export function PublicShell({ children }: { children: React.ReactNode }) {
  const { view, setView, session, logout } = useApp();
  const pathname = usePathname();
  const { theme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [announcements, setAnnouncements] = useState<any[]>([]);
  const [dismissed, setDismissed] = useState<string[]>([]);
  useEffect(() => {
    api<any[]>("/api/announcements").then((a) => setAnnouncements(Array.isArray(a) ? a : [])).catch(() => {});
  }, []);
  useEffect(() => {
    // next-themes needs a client-only render to avoid hydration mismatch
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setMounted(true);
  }, []);

  return (
    <div className="min-h-screen flex flex-col bg-background">
      {/* Header */}
      <header className="sticky top-0 z-40 w-full border-b bg-background/80 backdrop-blur-md">
        <div className="container mx-auto flex h-16 items-center justify-between px-4">
          <div className="flex items-center gap-2 shrink-0">
            <BotlerLogo />
          </div>

          <nav className="hidden lg:flex items-center gap-0.5" aria-label="ناوبری اصلی">
            {NAV.map((n) => {
              const active = n.href === "/" ? pathname === "/" : pathname === n.href || (n.key === "widget-demo" && view === "widget-demo");
              return (
                <Link key={n.key} href={n.href} className={`px-3 py-2 rounded-lg text-sm font-medium transition-colors ${active ? "bg-secondary text-secondary-foreground" : "text-muted-foreground hover:text-foreground hover:bg-accent"}`}>
                  {n.label}
                </Link>
              );
            })}
          </nav>

          <div className="flex items-center gap-2">
            {mounted && (
              <Button variant="ghost" size="icon" className="size-11 md:size-9" onClick={() => setTheme(theme === "dark" ? "light" : "dark")} aria-label={theme === "dark" ? "تغییر به حالت روشن" : "تغییر به حالت تاریک"} title="تغییر تم">
                {theme === "dark" ? <Sun className="size-4" /> : <Moon className="size-4" />}
              </Button>
            )}

            {session ? (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="outline" size="sm" className="gap-2">
                    <Avatar className="size-6"><AvatarFallback className="text-[10px] bg-primary/15 text-primary">{session.name?.[0]}</AvatarFallback></Avatar>
                    <span className="hidden sm:inline">{session.name}</span>
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem className="flex flex-col items-start gap-0.5">
                    <span className="font-medium">{session.name}</span>
                    <span className="text-xs text-muted-foreground">{ROLE_LABELS[session.role]}</span>
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={() => useApp.getState().setView(session.role === "super_admin" ? "admin" : session.role === "operator" ? "operator" : "dashboard")}>
                    ورود به پنل
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={logout} className="text-destructive">خروج</DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            ) : (
              <>
                <Button variant="ghost" size="sm" onClick={() => setView("login")} className="hidden sm:inline-flex">ورود</Button>
                <Button size="sm" onClick={() => setView("signup")} className="gap-1.5 h-10 sm:h-9">
                  <Bot className="size-4" />
                  ساخت منشی
                </Button>
              </>
            )}

            <Button variant="ghost" size="icon" className="lg:hidden size-11" onClick={() => setMobileOpen((v) => !v)} aria-label={mobileOpen ? "بستن منو" : "باز کردن منو"}>
              {mobileOpen ? <X className="size-5" /> : <Menu className="size-5" />}
            </Button>
          </div>
        </div>

        {mobileOpen && (
          <div className="lg:hidden border-t bg-background px-4 py-3 flex flex-col gap-1">
            {NAV.map((n) => (
              <Button key={n.key} variant={view === n.key ? "secondary" : "ghost"} className="justify-start" asChild onClick={() => setMobileOpen(false)}>
                <Link href={n.href}>{n.label}</Link>
              </Button>
            ))}
            {!session && (
              <Button variant="ghost" className="justify-start" onClick={() => { setView("login"); setMobileOpen(false); }}>ورود</Button>
            )}
            {session && (
              <Button variant="ghost" className="justify-start" onClick={() => { setView(session.role === "super_admin" ? "admin" : session.role === "operator" ? "operator" : "dashboard"); setMobileOpen(false); }}>ورود به پنل</Button>
            )}
          </div>
        )}
      </header>

      {/* Main */}
      <main id="main-content" className="flex-1">
        {announcements.filter((a) => !dismissed.includes(a.id)).map((a) => (
          <div key={a.id} className="bg-primary/10 border-b border-primary/20 text-sm">
            <div className="container mx-auto px-4 py-2 flex items-center justify-between gap-3">
              <span><strong>{a.title}</strong> — {a.body}</span>
              <button className="text-xs text-muted-foreground hover:text-foreground shrink-0" onClick={() => setDismissed((d) => [...d, a.id])}>بستن</button>
            </div>
          </div>
        ))}
        {children}
      </main>

      {/* Footer (sticky to bottom) */}
      <footer className="mt-auto border-t bg-muted/30">
        <div className="container mx-auto px-4 py-10 grid gap-8 md:grid-cols-4">
          <div className="md:col-span-1">
            <div className="mb-3"><BotlerLogo showTagline /></div>
            <p className="text-sm text-muted-foreground leading-6">پلتفرم ساخت منشی هوش مصنوعی اختصاصی برای کسب‌وکارها. پاسخگویی ۲۴ ساعته، فروش، رزرو و پشتیبانی.</p>
          </div>
          <div>
            <h4 className="font-semibold mb-3 text-sm">محصول</h4>
            <ul className="space-y-2 text-sm text-muted-foreground">
              <li><Link href="/features" className="hover:text-foreground">امکانات منشی هوشمند</Link></li>
              <li><Link href="/pricing" className="hover:text-foreground">پلن‌ها و تعرفه</Link></li>
              <li><Link href="/channels" className="hover:text-foreground">کانال‌ها</Link></li>
              <li><Link href="/guides" className="hover:text-foreground">راهنماها</Link></li>
              <li><Link href="/faq" className="hover:text-foreground">سوالات متداول</Link></li>
            </ul>
          </div>
          <div>
            <h4 className="font-semibold mb-3 text-sm">پلتفرم و قوانین</h4>
            <ul className="space-y-2 text-sm text-muted-foreground">
              <li className="flex items-center gap-2"><Bot className="size-3.5" /> <Link href="/how-it-works" className="hover:text-foreground">نحوه کار باتلر</Link></li>
              <li className="flex items-center gap-2"><Headphones className="size-3.5" /> <Link href="/about" className="hover:text-foreground">درباره ما</Link></li>
              <li className="flex items-center gap-2"><Store className="size-3.5" /> <Link href="/contact" className="hover:text-foreground">تماس با ما</Link></li>
              <li className="flex items-center gap-2"><Building2 className="size-3.5" /> <Link href="/privacy" className="hover:text-foreground">حریم خصوصی</Link></li>
              <li className="flex items-center gap-2"><Link href="/terms" className="hover:text-foreground">قوانین و شرایط استفاده</Link></li>
            </ul>
          </div>
          <div>
            <h4 className="font-semibold mb-3 text-sm">تماس</h4>
            <ul className="space-y-2 text-sm text-muted-foreground">
              <li dir="ltr">{SUPPORT_EMAIL}</li>
              <li>{SUPPORT_PHONE}</li>
              <li>{SUPPORT_ADDRESS}</li>
            </ul>
          </div>
        </div>
        <div className="border-t py-4 text-center text-xs text-muted-foreground">
          © ۱۴۰۵ {PLATFORM_NAME} | منشی هوشمند — تمام حقوق محفوظ است.
        </div>
      </footer>
    </div>
  );
}
