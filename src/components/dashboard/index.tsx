"use client";
import * as React from "react";
import { useApp } from "@/store/app-store";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTrigger, SheetTitle } from "@/components/ui/sheet";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import {
  LayoutDashboard, BookOpen, MessagesSquare, UserPlus, Bot, BarChart3,
  CreditCard, Gift, Code2, Menu, LogOut, MessageSquare, ExternalLink,
  Sparkles, ChevronLeft, Users, Plug, Lock, Bell, CalendarCheck, HelpCircle, Store, ShieldCheck, AlertTriangle, Mouse, type LucideIcon,
} from "lucide-react";
import { BUSINESS_TYPE_LABELS, ROLE_LABELS, toFa } from "@/lib/format";
import { getBusinessType } from "@/lib/business-types";
import { FloatingWidget } from "@/components/widget/chat-widget";
import { api } from "@/lib/api-client";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { motion, AnimatePresence } from "framer-motion";

import { OverviewTab } from "./overview";
import { KnowledgeTab } from "./knowledge";
import { ConversationsTab } from "./conversations";
import { LeadsTab } from "./leads";
import { AgentTab } from "./agent";
import { AnalyticsTab } from "./analytics";
import { WidgetAnalyticsTab } from "./widget-analytics";
import { BillingTab } from "./billing";
import { ReferralTab } from "./referral";
import { WidgetTab } from "./widget";
import { FlowsTab } from "./flows";
import { OperatorsTab } from "./operators";
import { ChannelsTab } from "./channels";
import { ProfileTab, BookingsTab, UnansweredTab, NotificationsTab, SecurityTab } from "./extras";
import { PaymentAlert } from "./payment-alert";
import { PwaInstallButton, PwaNotificationButton } from "@/components/pwa/pwa-provider";

interface NavItem {
  key: string;
  label: string;
  icon: LucideIcon;
  group?: string;
}

const NAV: NavItem[] = [
  { key: "overview", label: "نمای کلی", icon: LayoutDashboard, group: "اصلی" },
  { key: "knowledge", label: "پایگاه دانش", icon: BookOpen, group: "اصلی" },
  { key: "conversations", label: "گفتگوها", icon: MessagesSquare, group: "اصلی" },
  { key: "leads", label: "لیدها", icon: UserPlus, group: "اصلی" },
  { key: "bookings", label: "رزروها", icon: CalendarCheck, group: "اصلی" },
  { key: "unanswered", label: "سوالات بی‌پاسخ", icon: HelpCircle, group: "اصلی" },
  { key: "notifications", label: "اعلان‌ها", icon: Bell, group: "اصلی" },
  { key: "operators", label: "تیم و اپراتورها", icon: Users, group: "team" },
  { key: "profile", label: "پروفایل کسب‌وکار", icon: Store, group: "team" },
  { key: "agent", label: "تنظیم منشی", icon: Bot, group: "پیکربندی" },
  { key: "flows", label: "مسیر گفتگو", icon: MessageSquare, group: "پیکربندی" },
  { key: "channels", label: "کانال‌ها", icon: Plug, group: "پیکربندی" },
  { key: "analytics", label: "تحلیل‌ها", icon: BarChart3, group: "پیکربندی" },
  { key: "widget-analytics", label: "تعامل با ویجت", icon: Mouse, group: "پیکربندی" },
  { key: "billing", label: "اشتراک و صورتحساب", icon: CreditCard, group: "حساب" },
  { key: "referral", label: "معرفی و درآمد", icon: Gift, group: "حساب" },
  { key: "widget", label: "نصب ویجت", icon: Code2, group: "حساب" },
  { key: "security", label: "امنیت حساب", icon: ShieldCheck, group: "حساب" },
];

const TITLES: Record<string, { title: string; subtitle: string }> = {
  overview: { title: "نمای کلی", subtitle: "خلاصه‌ای از وضعیت کسب‌وکار شما" },
  knowledge: { title: "پایگاه دانش", subtitle: "مدیریت دانش منشی هوشمند" },
  conversations: { title: "گفتگوها", subtitle: "تاریخچه گفتگوهای مشتریان با منشی" },
  leads: { title: "لیدها", subtitle: "مدیریت سرنخ‌های فروش" },
  bookings: { title: "رزروها و سفارش‌ها", subtitle: "مدیریت درخواست‌ها و تغییر وضعیت" },
  unanswered: { title: "سوالات بی‌پاسخ", subtitle: "گزارش سوالاتی که منشی نتوانست پاسخ دهد" },
  notifications: { title: "اعلان‌ها", subtitle: "لیدها، رزروها و رویدادهای مهم" },
  profile: { title: "پروفایل کسب‌وکار", subtitle: "اطلاعات، لوگو، ساعات کاری و شبکه‌های اجتماعی" },
  security: { title: "امنیت حساب", subtitle: "ورود دو مرحله‌ای و نشست‌های فعال" },
  operators: { title: "اپراتورها", subtitle: "مدیریت کاربران دسترسی‌دار به پنل" },
  agent: { title: "تنظیم منشی", subtitle: "پیکربندی شخصیت و رفتار منشی" },
  flows: { title: "مسیر گفتگو و FAQ", subtitle: "دکمه‌های شروع گفتگو و درخت تصمیم چندگزینه‌ای" },
  channels: { title: "اتصال کانال‌ها", subtitle: "اتصال منشی به اینستاگرام، واتساپ، تلگرام و وب‌سایت" },
  analytics: { title: "تحلیل‌ها", subtitle: "نمودارها و آمار دقیق" },
  "widget-analytics": { title: "تعامل با ویجت", subtitle: "آمار بازی و تعامل کاربران با دکمه و ماسکوت" },
  billing: { title: "اشتراک و صورتحساب", subtitle: "مدیریت پلن و پرداخت" },
  referral: { title: "معرفی و درآمد", subtitle: "برنامه همکاری در فروش" },
  widget: { title: "نصب ویجت", subtitle: "قرار دادن منشی در وب‌سایت خود" },
};

export function DashboardView() {
  const { session, dashboardTab, setDashboardTab, setView, logout } = useApp();
  const [chatOpen, setChatOpen] = React.useState(false);
  const [mobileNavOpen, setMobileNavOpen] = React.useState(false);
  const [passwordDialogOpen, setPasswordDialogOpen] = React.useState(false);
  const [currentPassword, setCurrentPassword] = React.useState("");
  const [newPassword, setNewPassword] = React.useState("");
  const [changingPassword, setChangingPassword] = React.useState(false);

  if (!session || !session.tenant) {
    const isAdmin = session?.role === "super_admin";
    return (
      <div className="min-h-screen grid place-items-center bg-background p-4">
        <div className="max-w-md w-full text-center space-y-4">
          <div className="grid place-items-center size-14 rounded-2xl bg-primary text-primary-foreground mx-auto shadow-lg">
            <Sparkles className="size-7" />
          </div>
          <h1 className="text-xl font-bold">{isAdmin ? "این بخش مخصوص کسب‌وکارهاست" : "ورود به پنل مدیریت"}</h1>
          <p className="text-sm text-muted-foreground">
            {isAdmin
              ? "شما به‌عنوان مدیر پلتفرم وارد شده‌اید. برای مدیریت کسب‌وکارها به پنل مدیریت بروید."
              : "برای دسترسی به داشبورد مدیریت کسب‌وکار، ابتدا وارد حساب کاربری خود شوید."}
          </p>
          <Button size="lg" onClick={() => setView(isAdmin ? "admin" : "login")} className="gap-2">
            <LogOut className="size-4" /> {isAdmin ? "پنل مدیریت" : "ورود به حساب"}
          </Button>
        </div>
      </div>
    );
  }

  const tenant = session.tenant;
  const bt = getBusinessType(tenant.businessType);
  const isPlatform = session.role === "super_admin" || !!tenant.isPlatform;
  const navItems = isPlatform ? NAV.filter((item) => item.key !== "billing" && item.key !== "referral") : NAV;
  const tab = dashboardTab in TITLES && (!isPlatform || (dashboardTab !== "billing" && dashboardTab !== "referral"))
    ? dashboardTab
    : "overview";
  const meta = TITLES[tab];

  const SidebarBody = (
    <div className="flex flex-col h-full">
      {/* Tenant brand */}
      <div className="p-4 border-b">
        <button
          onClick={() => setView(isPlatform ? "admin" : "marketplace")}
          className="flex items-center gap-3 w-full text-right hover:bg-accent rounded-lg p-2 -m-2 transition"
        >
          <div
            className="grid place-items-center size-10 rounded-xl text-white shrink-0 font-bold"
            style={{ background: tenant.accentColor }}
          >
            {tenant.name.charAt(0)}
          </div>
          <div className="flex-1 min-w-0">
            <div className="font-bold text-sm truncate">{tenant.name}</div>
            {isPlatform ? (
              <div className="text-[10px] text-primary font-medium">پلتفرم باتلر · نامحدود</div>
            ) : (
              <div className="text-[11px] text-muted-foreground">{BUSINESS_TYPE_LABELS[tenant.businessType] || bt.label}</div>
            )}
          </div>
        </button>
      </div>

      {/* Nav */}
      <nav className="flex-1 overflow-y-auto scroll-area p-2 space-y-0.5">
        {navItems.map((item) => {
          const active = tab === item.key;
          return (
            <button
              key={item.key}
              onClick={() => {
                setDashboardTab(item.key);
                setMobileNavOpen(false);
              }}
              className={`flex items-center gap-3 w-full px-3 py-2 rounded-lg text-sm transition-all ${
                active
                  ? "bg-primary text-primary-foreground shadow-sm"
                  : "text-muted-foreground hover:bg-accent hover:text-foreground"
              }`}
            >
              <item.icon className="size-4 shrink-0" />
              <span className="flex-1 text-right">{item.label}</span>
              {active && <ChevronLeft className="size-4" />}
            </button>
          );
        })}
      </nav>

      {/* User menu */}
      <div className="p-3 border-t">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button className="flex items-center gap-3 w-full p-2 rounded-lg hover:bg-accent transition text-right">
              <Avatar className="size-9 border">
                <AvatarFallback className="bg-primary/15 text-primary text-xs font-bold">
                  {session.name?.charAt(0) || "U"}
                </AvatarFallback>
              </Avatar>
              <div className="flex-1 min-w-0">
                <div className="text-sm font-medium truncate">{session.name}</div>
                <div className="text-[11px] text-muted-foreground truncate">{ROLE_LABELS[session.role] || session.role}</div>
              </div>
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-56">
            <DropdownMenuLabel className="text-xs text-muted-foreground">
              {session.email}
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            {isPlatform ? (
              <DropdownMenuItem onClick={() => setView("admin")}>
                <ShieldCheck className="size-4" /> بازگشت به پنل مدیریت
              </DropdownMenuItem>
            ) : (
              <DropdownMenuItem onClick={() => setView("marketplace")}>
                <ExternalLink className="size-4" /> مشاهده در بازار کسب‌وکارها
              </DropdownMenuItem>
            )}
            <DropdownMenuItem onSelect={() => { setPasswordDialogOpen(true); setCurrentPassword(""); setNewPassword(""); }}>
              <Lock className="size-4" /> تغییر رمز عبور
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              onClick={() => {
                logout();
                toast.success("از حساب کاربری خارج شدید.");
              }}
              className="text-destructive focus:text-destructive"
            >
              <LogOut className="size-4" /> خروج از حساب
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-muted/30" dir="rtl">
      {/* Desktop sidebar (right side in RTL) */}
      <aside className="hidden lg:flex w-64 shrink-0 border-l bg-card">
        {SidebarBody}
      </aside>

      {/* Mobile sidebar */}
      <Sheet open={mobileNavOpen} onOpenChange={setMobileNavOpen}>
        <SheetContent side="right" className="p-0 pr-10 w-72 max-w-[85vw]">
          <SheetTitle className="sr-only">منو</SheetTitle>
          {SidebarBody}
        </SheetContent>
      </Sheet>

      {/* Main */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top bar */}
        <header className="sticky top-0 z-20 bg-card/80 backdrop-blur-md border-b">
          <div className="flex items-center justify-between gap-2 px-3 py-2.5 sm:gap-3 sm:px-4 sm:py-3 lg:px-6">
            <div className="flex items-center gap-2 min-w-0">
              <Button
                variant="outline"
                size="icon"
                className="lg:hidden size-10 shrink-0"
                onClick={() => setMobileNavOpen(true)}
                aria-label="باز کردن منوی داشبورد"
              >
                <Menu className="size-5" />
              </Button>
              <div className="min-w-0">
                <h1 className="text-sm sm:text-base lg:text-lg font-bold leading-tight truncate">{meta.title}</h1>
                <p className="text-[11px] lg:text-xs text-muted-foreground hidden sm:block truncate">{meta.subtitle}</p>
              </div>
            </div>
            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              {isPlatform ? (
                <Button
                  variant="ghost"
                  size="sm"
                  className="gap-1.5 text-muted-foreground"
                  onClick={() => setView("admin")}
                  title="بازگشت به پنل مدیریت"
                >
                  <ShieldCheck className="size-4" />
                  <span className="hidden sm:inline">پنل مدیریت</span>
                </Button>
              ) : (
                <Button
                  variant="ghost"
                  size="sm"
                  className="hidden sm:inline-flex gap-1.5 text-muted-foreground"
                  onClick={() => setView("marketplace")}
                >
                  <ExternalLink className="size-4" />
                  <span className="hidden md:inline">صفحه عمومی</span>
                </Button>
              )}
              <Sheet open={chatOpen} onOpenChange={setChatOpen}>
                <SheetTrigger asChild>
                  <Button size="sm" className="gap-1.5 h-10 sm:h-9 px-2.5 sm:px-3">
                    <MessageSquare className="size-4" />
                    <span className="hidden sm:inline">گفتگو با منشی</span>
                    <span className="sm:hidden">منشی</span>
                  </Button>
                </SheetTrigger>
                <SheetContent side="left" className="p-0 w-full sm:max-w-md" overlayClassName="bg-slate-950/40 backdrop-blur-[4px] dark:bg-black/55">
                  <SheetTitle className="sr-only">گفتگو با منشی</SheetTitle>
                  <div className="h-full">
                    <FloatingWidget tenantId={tenant.id} variant="panel" initialOpen disablePageContext />
                  </div>
                </SheetContent>
              </Sheet>
              <PwaInstallButton />
              <PwaNotificationButton />
            </div>
          </div>
        </header>

        {/* Tab content */}
        <main id="main-content" className="flex-1 overflow-y-auto">
          <div className="container mx-auto px-3 py-4 sm:px-4 sm:py-5 lg:px-6 lg:py-6 max-w-7xl">
            {!isPlatform && <PaymentAlert tenantId={tenant.id} />}
            <Banners session={session} />
            <AnimatePresence mode="wait">
              <motion.div
                key={tab}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.18 }}
              >
                {tab === "overview" && <OverviewTab tenantId={tenant.id} />}
                {tab === "knowledge" && <KnowledgeTab tenantId={tenant.id} />}
                {tab === "conversations" && <ConversationsTab tenantId={tenant.id} />}
                {tab === "leads" && <LeadsTab tenantId={tenant.id} />}
                {tab === "bookings" && <BookingsTab tenantId={tenant.id} />}
                {tab === "unanswered" && <UnansweredTab tenantId={tenant.id} />}
                {tab === "notifications" && <NotificationsTab tenantId={tenant.id} />}
                {tab === "profile" && <ProfileTab tenantId={tenant.id} />}
                {tab === "security" && <SecurityTab />}
                {tab === "operators" && <OperatorsTab tenantId={tenant.id} />}
                {tab === "agent" && <AgentTab tenantId={tenant.id} />}
                {tab === "flows" && <FlowsTab tenantId={tenant.id} />}
                {tab === "channels" && <ChannelsTab tenantId={tenant.id} />}
                {tab === "analytics" && <AnalyticsTab tenantId={tenant.id} />}
                {tab === "widget-analytics" && <WidgetAnalyticsTab tenantId={tenant.id} />}
                {tab === "billing" && !isPlatform && <BillingTab tenantId={tenant.id} />}
                {tab === "referral" && !isPlatform && <ReferralTab tenantId={tenant.id} />}
                {tab === "widget" && <WidgetTab tenantId={tenant.id} />}
              </motion.div>
            </AnimatePresence>
          </div>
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
              <Label htmlFor="currentPassword">رمز عبور فعلی</Label>
              <Input
                id="currentPassword"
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
              <Label htmlFor="newPassword">رمز عبور جدید</Label>
              <Input
                id="newPassword"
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


function Banners({ session }: { session: any }) {
  const [announcements, setAnnouncements] = React.useState<any[]>([]);
  const [dismissed, setDismissed] = React.useState<string[]>([]);
  const [sending, setSending] = React.useState(false);
  const [trialDays, setTrialDays] = React.useState<number | null>(null);
  React.useEffect(() => {
    api<any[]>("/api/announcements").then(setAnnouncements).catch(() => {});
    api<{ trialDays?: number }>("/api/public/settings")
      .then((s) => { if (typeof s.trialDays === "number") setTrialDays(s.trialDays); })
      .catch(() => {});
  }, []);
  const resend = async () => {
    setSending(true);
    try {
      const r = await api<{ message?: string }>("/api/auth/resend-verification", { method: "POST", body: JSON.stringify({}) });
      toast.success(r.message || "ایمیل تأیید ارسال شد.");
    } catch (e: any) { toast.error(e.message || "خطا در ارسال"); } finally { setSending(false); }
  };
  return (
    <div className="space-y-2 mb-4">
      {session.emailVerified === false && (
        <div className="flex items-center justify-between gap-2 flex-wrap rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-800">
          <span className="flex items-center gap-2"><AlertTriangle className="size-4" /> ایمیل شما هنوز تأیید نشده است؛ دوره آزمایشی فعلی {trialDays !== null ? `محدود به ${toFa(trialDays)} روز` : "فعال"} است. پس از تأیید ایمیل، دوره آزمایشی کامل فعال می‌شود. اگر ایمیلی دریافت نکرده‌اید، مدیر پلتفرم می‌تواند ایمیل شما را به‌صورت دستی تأیید کند.</span>
          <Button size="sm" variant="outline" onClick={resend} disabled={sending}>{sending ? "در حال ارسال…" : "ارسال مجدد ایمیل تأیید"}</Button>
        </div>
      )}
      {announcements.filter((a) => !dismissed.includes(a.id)).map((a) => (
        <div key={a.id} className="rounded-lg border border-primary/30 bg-primary/5 p-3 text-xs flex items-start justify-between gap-3">
          <div><strong>{a.title}</strong><div className="text-muted-foreground mt-0.5 whitespace-pre-wrap">{a.body}</div></div>
          <button className="text-muted-foreground hover:text-foreground shrink-0" onClick={() => setDismissed((d) => [...d, a.id])}>بستن</button>
        </div>
      ))}
    </div>
  );
}
