"use client";
import * as React from "react";
import { useApp } from "@/store/app-store";
import { ROLE_LABELS } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import {
  Sheet, SheetContent, SheetTrigger, SheetHeader, SheetTitle,
} from "@/components/ui/sheet";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger, DropdownMenuLabel, DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import {
  LayoutDashboard, Building2, CreditCard, Wallet, Cpu, Sparkles, LogOut, Menu, ShieldAlert, Moon, Sun, ChevronLeft, Receipt, Lock,
  Users, Settings, Activity, FileText, LifeBuoy, ShieldCheck, Mouse, Store,
} from "lucide-react";
import { useTheme } from "next-themes";
import { motion } from "framer-motion";
import { AdminOverview } from "./overview";
import { AdminWidgetAnalytics } from "./widget-analytics";
import { AdminTenants } from "./tenants";
import { AdminPlans } from "./plans";
import { AdminRevenue } from "./revenue";
import { AdminTokens } from "./tokens";
import { AdminPayments } from "./payments";
import { AdminPaymentSettings } from "./payment-settings";
import { AdminAiProviders } from "./ai-providers";
import { AdminUsers, AdminSettings, AdminHealth, AdminAudit, AdminSupport } from "./ops";
import { SecurityTab } from "@/components/dashboard/extras";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { toast } from "sonner";
import { api } from "@/lib/api-client";
import { BotlerLogo } from "@/components/brand/botler-logo";
import { PwaInstallButton, PwaNotificationButton } from "@/components/pwa/pwa-provider";

const NAV = [
  { key: "overview", label: "نمای کلی", icon: LayoutDashboard, title: "نمای کلی پلتفرم" },
  { key: "widget-analytics", label: "تعامل با ویجت", icon: Mouse, title: "آمار تعامل کاربران با دکمه و ماسکوت" },
  { key: "tenants", label: "کسب‌وکارها", icon: Building2, title: "مدیریت کسب‌وکارها" },
  { key: "users", label: "کاربران", icon: Users, title: "مدیریت کاربران" },
  { key: "payments", label: "پرداخت‌ها", icon: Receipt, title: "بررسی رسیدها و صورتحساب‌ها" },
  { key: "payment-settings", label: "اطلاعات کارت و پرداخت", icon: Wallet, title: "تنظیمات پرداخت کارت‌به‌کارت" },
  { key: "plans", label: "تعرفه‌ها و پلن‌ها", icon: CreditCard, title: "مدیریت تعرفه و پلن‌ها" },
  { key: "revenue", label: "درآمد", icon: Wallet, title: "تحلیل درآمد پلتفرم" },
  { key: "tokens", label: "توکن‌ها", icon: Cpu, title: "مصرف توکن هوش مصنوعی" },
  { key: "ai-providers", label: "موتور هوش مصنوعی", icon: Cpu, title: "مدیریت مدل‌ها و APIهای هوش مصنوعی" },
  { key: "settings", label: "تنظیمات پلتفرم", icon: Settings, title: "تنظیمات سراسری پلتفرم" },
  { key: "health", label: "سلامت سیستم", icon: Activity, title: "پایش سلامت، صف‌ها و هشدارها" },
  { key: "audit", label: "Audit Log", icon: FileText, title: "گزارش تغییرات حساس" },
  { key: "support", label: "پشتیبانی و اطلاعیه", icon: LifeBuoy, title: "تیکت‌های پشتیبانی و اطلاعیه‌ها" },
  { key: "security", label: "امنیت حساب", icon: ShieldCheck, title: "امنیت حساب مدیر" },
] as const;

export function AdminView() {
  const { session, adminTab, setAdminTab, setView, logout } = useApp();
  const { theme, setTheme } = useTheme();
  const [mounted, setMounted] = React.useState(false);
  const [mobileOpen, setMobileOpen] = React.useState(false);
  const [passwordDialogOpen, setPasswordDialogOpen] = React.useState(false);
  const [currentPassword, setCurrentPassword] = React.useState("");
  const [newPassword, setNewPassword] = React.useState("");
  const [changingPassword, setChangingPassword] = React.useState(false);
  const [healthStatus, setHealthStatus] = React.useState<"ok" | "degraded" | "down" | "loading">("loading");
  const [receiptBadge, setReceiptBadge] = React.useState(0);

  // Safe-mount flag for theme toggle (avoids hydration mismatch)
  React.useEffect(() => {
    setMounted(true);
  }, []);
  React.useEffect(() => {
    if (!session || session.role !== "super_admin") return;
    let active = true;
    const check = () => api<{ status: string }>("/api/admin/health").then((h) => active && setHealthStatus((h.status as any) || "degraded")).catch(() => active && setHealthStatus("down"));
    check();
    const t = setInterval(check, 20000);
    return () => { active = false; clearInterval(t); };
  }, [session]);
  // Badge count for receipts waiting admin review (nav + mobile sheet).
  React.useEffect(() => {
    if (!session || session.role !== "super_admin") return;
    let active = true;
    const load = () => api<{ receipt_submitted?: number }>("/api/admin/invoices/counts").then((c) => { if (active) setReceiptBadge(c.receipt_submitted || 0); }).catch(() => {});
    const onChanged = () => load();
    load();
    const t = setInterval(load, 20000);
    window.addEventListener("admin:payments-changed", onChanged);
    return () => { active = false; clearInterval(t); window.removeEventListener("admin:payments-changed", onChanged); };
  }, [session]);
  React.useEffect(() => {
    if (adminTab === "payments" && session?.role === "super_admin") {
      api<{ receipt_submitted?: number }>("/api/admin/invoices/counts").then((c) => setReceiptBadge(c.receipt_submitted || 0)).catch(() => {});
    }
  }, [adminTab, session]);

  // Internal guard: super_admin only
  if (!session || session.role !== "super_admin") {
    return (
      <div className="min-h-screen grid place-items-center bg-background p-4">
        <div className="flex flex-col items-center gap-4 text-center max-w-sm">
          <div className="grid place-items-center size-16 rounded-2xl bg-destructive/10 text-destructive">
            <ShieldAlert className="size-8" />
          </div>
          <div>
            <h1 className="text-xl font-bold mb-1">دسترسی غیرمجاز</h1>
            <p className="text-sm text-muted-foreground">برای ورود به پنل مدیریت سیستم، نیاز به نقش مدیر سیستم دارید.</p>
          </div>
          <Button variant="destructive" onClick={logout} className="gap-1.5">
            <LogOut className="size-4" />
            خروج
          </Button>
        </div>
      </div>
    );
  }

  const active = NAV.find((n) => n.key === adminTab) || NAV[0];

  const sidebarContent = (
    <>
      <div className="px-4 py-4 border-b">
        <div className="flex items-center gap-2 w-full">
          <BotlerLogo />
          <div className="text-right leading-tight">
            <div className="text-[10px] text-muted-foreground">پنل مدیریت پلتفرم</div>
          </div>
        </div>
      </div>

      <div className="px-3 pt-3">
        <Button
          variant="outline"
          className="w-full justify-start gap-2"
          onClick={() => { setView("dashboard"); setMobileOpen(false); }}
        >
          <Store className="size-4" /> داشبورد باتلر
        </Button>
      </div>

      <nav className="flex-1 px-2 py-3 space-y-1 overflow-y-auto scroll-area">
        {NAV.map((n) => {
          const Icon = n.icon;
          const isActive = adminTab === n.key;
          return (
            <button
              key={n.key}
              onClick={() => {
                setAdminTab(n.key);
                setMobileOpen(false);
              }}
              className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm transition-colors ${
                isActive
                  ? "bg-primary text-primary-foreground shadow-sm font-medium"
                  : "text-muted-foreground hover:bg-muted hover:text-foreground"
              }`}
            >
              <Icon className="size-4 shrink-0" />
              <span className="flex-1 text-right">{n.label}</span>
              {n.key === "payments" && receiptBadge > 0 && (
                <span className="min-w-5 h-5 px-1 rounded-full bg-rose-500 text-white text-[10px] font-bold grid place-items-center" aria-label={`${receiptBadge} رسید در انتظار بررسی`}>{receiptBadge.toLocaleString("fa-IR")}</span>
              )}
              {isActive && <ChevronLeft className="size-4" />}
            </button>
          );
        })}
      </nav>

      <div className="border-t p-3">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" className="w-full justify-start gap-2 h-auto py-2">
              <Avatar className="size-8">
                <AvatarFallback className="bg-primary/15 text-primary text-xs">
                  {session.name?.[0] || "A"}
                </AvatarFallback>
              </Avatar>
              <div className="text-right leading-tight flex-1 min-w-0">
                <div className="text-sm font-medium truncate">{session.name}</div>
                <div className="text-[10px] text-muted-foreground">{ROLE_LABELS[session.role]}</div>
              </div>
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56">
            <DropdownMenuLabel>
              <div className="flex flex-col gap-0.5">
                <span className="text-sm font-medium">{session.name}</span>
                <span className="text-xs text-muted-foreground font-mono">{session.email}</span>
              </div>
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => { setPasswordDialogOpen(true); setCurrentPassword(""); setNewPassword(""); }}>
              <Lock className="size-4" /> تغییر رمز عبور
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={logout} className="text-destructive gap-2">
              <LogOut className="size-4" />
              خروج از حساب
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </>
  );

  return (
    <div className="min-h-screen flex flex-row-reverse bg-muted/30">
      {/* Desktop Sidebar (right in RTL) */}
      <aside className="hidden md:flex w-64 flex-col bg-background border-l shrink-0">
        {sidebarContent}
      </aside>

      {/* Mobile Sidebar (Sheet) */}
      <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
        <SheetContent side="right" className="w-72 p-0 pr-10">
          <SheetHeader className="sr-only">
            <SheetTitle>منوی مدیریت</SheetTitle>
          </SheetHeader>
          <div className="flex flex-col h-full">{sidebarContent}</div>
        </SheetContent>
      </Sheet>

      {/* Main */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top bar */}
        <header className="sticky top-0 z-30 bg-background/80 backdrop-blur-md border-b">
          <div className="flex items-center justify-between gap-2 px-3 py-2.5 sm:gap-3 sm:px-4 sm:py-3">
            <div className="flex items-center gap-2 min-w-0">
              {/* Mobile menu trigger */}
              <Button variant="ghost" size="icon" className="md:hidden size-11" onClick={() => setMobileOpen(true)} aria-label="باز کردن منوی مدیریت">
                <Menu className="size-5" />
              </Button>
              <div className="min-w-0">
                <h1 className="text-base font-bold truncate">{active.title}</h1>
                <p className="text-[11px] text-muted-foreground hidden sm:block">پنل مدیریت پلتفرم منشی هوشمند</p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              {mounted && (
                <Button
                  variant="ghost"
                  size="icon"
                  className="size-11 sm:size-9"
                  onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
                  title="تغییر تم"
                  aria-label={theme === "dark" ? "تغییر به حالت روشن" : "تغییر به حالت تاریک"}
                >
                  {theme === "dark" ? <Sun className="size-4" /> : <Moon className="size-4" />}
                </Button>
              )}
              <button onClick={() => setAdminTab("health")} className="hidden sm:flex items-center gap-2 text-xs rounded-full border px-2.5 py-1 hover:bg-accent transition">
                <span className={`size-2 rounded-full ${healthStatus === "ok" ? "bg-emerald-500" : healthStatus === "degraded" ? "bg-amber-500" : healthStatus === "down" ? "bg-rose-500" : "bg-zinc-400 animate-pulse"}`} />
                <span className="text-muted-foreground">{healthStatus === "ok" ? "سیستم سالم" : healthStatus === "degraded" ? "ناتراز — بررسی شود" : healthStatus === "down" ? "خطای سیستم" : "در حال بررسی…"}</span>
              </button>
              <PwaInstallButton compact />
              <PwaNotificationButton compact />
            </div>
          </div>
        </header>

        {/* Content */}
        <main id="main-content" className="flex-1 overflow-y-auto p-3 sm:p-4">
          <motion.div
            key={adminTab}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.2 }}
            className="mx-auto max-w-7xl"
          >
            {adminTab === "overview" && <AdminOverview />}
            {adminTab === "widget-analytics" && <AdminWidgetAnalytics />}
            {adminTab === "tenants" && <AdminTenants />}
            {adminTab === "users" && <AdminUsers />}
            {adminTab === "payments" && <AdminPayments />}
            {adminTab === "payment-settings" && <AdminPaymentSettings />}
            {adminTab === "plans" && <AdminPlans />}
            {adminTab === "revenue" && <AdminRevenue />}
            {adminTab === "tokens" && <AdminTokens />}
            {adminTab === "ai-providers" && <AdminAiProviders />}
            {adminTab === "settings" && <AdminSettings />}
            {adminTab === "health" && <AdminHealth />}
            {adminTab === "audit" && <AdminAudit />}
            {adminTab === "support" && <AdminSupport />}
            {adminTab === "security" && <div className="max-w-3xl"><SecurityTab /></div>}
          </motion.div>
        </main>
      </div>

      {/* Change password dialog */}
      <Dialog open={passwordDialogOpen} onOpenChange={setPasswordDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>تغییر رمز عبور</DialogTitle>
          </DialogHeader>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!currentPassword || newPassword.length < 8) {
                toast.error("رمز عبور جدید باید حداقل ۸ کاراکتر باشد");
                return;
              }
              setChangingPassword(true);
              try {
                await api("/api/auth/change-password", {
                  method: "POST",
                  body: JSON.stringify({ currentPassword, newPassword }),
                  skipAuthEvent: true,
                });
                toast.success("رمز عبور با موفقیت تغییر کرد");
                setPasswordDialogOpen(false);
                setCurrentPassword("");
                setNewPassword("");
              } catch (err: any) {
                toast.error(err.message || "تغییر رمز عبور ناموفق بود");
              } finally {
                setChangingPassword(false);
              }
            }}
            className="space-y-4"
          >
            <div className="space-y-2">
              <Label htmlFor="admin-current-password">رمز عبور فعلی</Label>
              <Input
                id="admin-current-password"
                type="password"
                dir="ltr"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                placeholder="••••••••"
                className="text-left"
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="admin-new-password">رمز عبور جدید</Label>
              <Input
                id="admin-new-password"
                type="password"
                dir="ltr"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="حداقل ۸ کاراکتر"
                className="text-left"
                required
                minLength={8}
              />
            </div>
            <div className="flex items-center justify-end gap-2 pt-2">
              <Button type="button" variant="ghost" onClick={() => setPasswordDialogOpen(false)}>
                انصراف
              </Button>
              <Button type="submit" disabled={changingPassword}>
                {changingPassword ? "در حال تغییر…" : "تغییر رمز عبور"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}