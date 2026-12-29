"use client";
import * as React from "react";
import { toast } from "sonner";
import { api, type Session } from "@/lib/api-client";
import {
  detectBrowserFamily,
  installGuide,
  notificationBlockedGuide,
  urlBase64ToUint8Array,
  type BrowserFamily,
} from "@/lib/pwa-client";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Bell, BellOff, BellRing, CheckCircle2, Download, Loader2, RefreshCw, Send,
  Share, ShieldAlert, Smartphone, AlertTriangle,
} from "lucide-react";

interface PushConfig {
  enabled: boolean;
  publicKey: string;
}

type PwaDialog = "notify" | "blocked" | "active" | "install" | "ios" | "unavailable" | null;

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform?: string }>;
}

interface PwaContextValue {
  permission: NotificationPermission | "unsupported";
  pushEnabled: boolean;
  supported: boolean;
  subscribed: boolean;
  busy: boolean;
  isStandalone: boolean;
  canInstall: boolean;
  openNotificationDialog: () => void;
  openInstallDialog: () => void;
  promptInstall: () => Promise<void>;
}

const PwaContext = React.createContext<PwaContextValue | null>(null);

export function usePwa(): PwaContextValue | null {
  return React.useContext(PwaContext);
}

// Capture the browser install prompt as early as possible (it can fire before
// the React component mounts).
let deferredInstallPrompt: BeforeInstallPromptEvent | null = null;
if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    deferredInstallPrompt = event as BeforeInstallPromptEvent;
    window.dispatchEvent(new Event("botler:pwa-install-available"));
  });
  window.addEventListener("appinstalled", () => {
    deferredInstallPrompt = null;
    window.dispatchEvent(new Event("botler:pwa-installed"));
  });
}

function isStandaloneNow(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return (
      window.matchMedia("(display-mode: standalone)").matches ||
      window.matchMedia("(display-mode: minimal-ui)").matches ||
      (window.navigator as any).standalone === true
    );
  } catch {
    return false;
  }
}

function notificationSupportedNow(): boolean {
  if (typeof window === "undefined") return false;
  return "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
}

function currentPermission(): NotificationPermission | "unsupported" {
  if (typeof window === "undefined" || !("Notification" in window)) return "unsupported";
  return Notification.permission;
}

function keysEqual(existing: ArrayBuffer | null, expected: Uint8Array): boolean {
  if (!existing) return false;
  const a = new Uint8Array(existing);
  if (a.length !== expected.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== expected[i]) return false;
  return true;
}

function recentlyShown(key: string, days: number): boolean {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return false;
    const t = Number(raw);
    if (!Number.isFinite(t)) return false;
    return Date.now() - t < days * 24 * 60 * 60 * 1000;
  } catch {
    return false;
  }
}

function rememberShown(key: string) {
  try { localStorage.setItem(key, String(Date.now())); } catch {}
}

export function PwaProvider({ session, children }: { session: Session; children: React.ReactNode }) {
  const [pushConfig, setPushConfig] = React.useState<PushConfig | null>(null);
  const [permission, setPermission] = React.useState<NotificationPermission | "unsupported">("default");
  const [supported, setSupported] = React.useState(false);
  const [subscribed, setSubscribed] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [isStandalone, setIsStandalone] = React.useState(false);
  const [family, setFamily] = React.useState<BrowserFamily>("other");
  const [isIOS, setIsIOS] = React.useState(false);
  const [canInstall, setCanInstall] = React.useState(false);
  const [configLoaded, setConfigLoaded] = React.useState(false);
  const [dialog, setDialog] = React.useState<PwaDialog>(null);
  const regRef = React.useRef<ServiceWorkerRegistration | null>(null);
  const syncingRef = React.useRef<Promise<boolean> | null>(null);

  const pushEnabled = !!(pushConfig?.enabled && pushConfig.publicKey);
  const role = session.role;

  // Register the service worker and load PWA/environment state.
  React.useEffect(() => {
    const ua = navigator.userAgent || "";
    const maxTouch = navigator.maxTouchPoints || 0;
    const fam = detectBrowserFamily(ua, maxTouch);
    setFamily(fam);
    setIsIOS(fam === "ios");
    setIsStandalone(isStandaloneNow());
    setSupported(notificationSupportedNow());
    setPermission(currentPermission());
    setCanInstall(!!deferredInstallPrompt);

    const onInstallAvailable = () => setCanInstall(!!deferredInstallPrompt);
    const onInstalled = () => { setCanInstall(false); setIsStandalone(true); };
    window.addEventListener("botler:pwa-install-available", onInstallAvailable);
    window.addEventListener("botler:pwa-installed", onInstalled);

    if ("serviceWorker" in navigator) {
      navigator.serviceWorker
        .register("/sw.js", { scope: "/", updateViaCache: "none" })
        .then((reg) => { regRef.current = reg; })
        .catch((e) => console.warn("[pwa] service worker registration failed", e));
    }

    api<PushConfig>("/api/push/config")
      .then((cfg) => setPushConfig({ enabled: !!cfg.enabled, publicKey: cfg.publicKey || "" }))
      .catch(() => setPushConfig({ enabled: false, publicKey: "" }))
      .finally(() => setConfigLoaded(true));

    const refreshPermission = () => {
      const perm = currentPermission();
      setPermission(perm);
      if (perm === "granted") setSupported(notificationSupportedNow());
    };
    const onVisible = () => { if (document.visibilityState === "visible") refreshPermission(); };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", refreshPermission);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", refreshPermission);
      window.removeEventListener("botler:pwa-install-available", onInstallAvailable);
      window.removeEventListener("botler:pwa-installed", onInstalled);
    };
  }, []);

  const syncSubscriptionWith = React.useCallback((cfg: PushConfig, silent = true): Promise<boolean> => {
    // Share an in-flight sync so concurrent calls (auto-sync + button click)
    // both observe the same result instead of one falsely reporting failure.
    if (syncingRef.current) return syncingRef.current;
    if (!cfg.enabled || !cfg.publicKey) return Promise.resolve(false);
    if (!notificationSupportedNow()) return Promise.resolve(false);
    if (Notification.permission !== "granted") return Promise.resolve(false);
    const task = (async (): Promise<boolean> => {
      try {
        const reg = regRef.current || (await navigator.serviceWorker.ready);
        let sub = await reg.pushManager.getSubscription();
        const desiredKey = urlBase64ToUint8Array(cfg.publicKey);
        if (sub && !keysEqual(sub.options.applicationServerKey as ArrayBuffer | null, desiredKey)) {
          try { await sub.unsubscribe(); } catch {}
          sub = null;
        }
        if (!sub) {
          sub = await reg.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: desiredKey as unknown as BufferSource,
          });
        }
        const payload = typeof sub.toJSON === "function" ? sub.toJSON() : null;
        if (!payload || !payload.endpoint) throw new Error("اشتراک مرورگر ناقص است");
        await api("/api/push/subscribe", { method: "POST", body: JSON.stringify(payload) });
        setSubscribed(true);
        return true;
      } catch (e: any) {
        if (!silent) toast.error(e?.message || "ثبت اشتراک اعلان‌ها ناموفق بود");
        return false;
      }
    })();
    syncingRef.current = task.finally(() => { syncingRef.current = null; });
    return syncingRef.current;
  }, []);

  // Sync an existing granted subscription whenever config/permission is ready.
  React.useEffect(() => {
    if (!configLoaded || !pushConfig || !pushEnabled || !supported) return;
    if (permission === "granted") void syncSubscriptionWith(pushConfig, true);
  }, [configLoaded, pushConfig, pushEnabled, supported, permission, syncSubscriptionWith]);

  // Automatic, non-nagging prompts: ask once for permission, and show the
  // manual "unblock notifications" guide whenever the browser has blocked them.
  React.useEffect(() => {
    if (!configLoaded || !pushConfig || !pushEnabled) return;

    if (permission === "denied") {
      let shown = false;
      try { shown = sessionStorage.getItem("botler:pwa-blocked-shown") === "1"; } catch {}
      if (shown) return;
      const t = setTimeout(() => {
        try { sessionStorage.setItem("botler:pwa-blocked-shown", "1"); } catch {}
        setDialog("blocked");
      }, 900);
      return () => clearTimeout(t);
    }
    if (permission !== "default") return;

    if (!supported && isIOS && !isStandalone) {
      if (recentlyShown("botler:pwa-ios-install-prompt", 7)) return;
      const t = setTimeout(() => {
        rememberShown("botler:pwa-ios-install-prompt");
        setDialog("ios");
      }, 1300);
      return () => clearTimeout(t);
    }
    if (!supported) return;
    if (recentlyShown("botler:pwa-notify-prompt", 7)) return;
    const t = setTimeout(() => {
      rememberShown("botler:pwa-notify-prompt");
      setDialog("notify");
    }, 1200);
    return () => clearTimeout(t);
  }, [configLoaded, pushConfig, pushEnabled, permission, supported, isIOS, isStandalone]);

  const refreshConfig = React.useCallback(async (): Promise<PushConfig | null> => {
    try {
      const fresh = await api<PushConfig>("/api/push/config");
      const cfg = { enabled: !!fresh.enabled, publicKey: fresh.publicKey || "" };
      setPushConfig((prev) => (prev && prev.enabled === cfg.enabled && prev.publicKey === cfg.publicKey ? prev : cfg));
      return cfg;
    } catch {
      return pushConfig;
    }
  }, [pushConfig]);

  const enableNotifications = React.useCallback(async () => {
    setBusy(true);
    try {
      if (!notificationSupportedNow()) {
        setDialog(isIOS && !isStandaloneNow() ? "ios" : "unavailable");
        return;
      }
      // Keep Notification.requestPermission() in the original click gesture:
      // do not await anything before it when the config is already loaded
      // (Safari/iOS reject permission prompts that lost user activation).
      let cfg = pushConfig;
      if (!cfg || !cfg.enabled || !cfg.publicKey) {
        cfg = await refreshConfig();
        if (!cfg || !cfg.enabled || !cfg.publicKey) {
          setDialog("unavailable");
          return;
        }
      }
      let perm = Notification.permission;
      if (perm !== "granted") perm = await Notification.requestPermission();
      setPermission(perm);
      setSupported(true);
      if (perm === "denied") {
        setDialog("blocked");
        return;
      }
      if (perm !== "granted") return;
      const freshCfg = (await refreshConfig()) || cfg;
      if (!freshCfg.enabled || !freshCfg.publicKey) {
        setDialog("unavailable");
        return;
      }
      const ok = await syncSubscriptionWith(freshCfg, false);
      if (ok) {
        setDialog(null);
        toast.success("اعلان‌ها فعال شد؛ درخواست‌های اتصال به اپراتور به شما اطلاع داده می‌شود.");
      } else {
        toast.error("ثبت اشتراک اعلان‌ها ناموفق بود؛ لطفاً دوباره تلاش کنید.");
      }
    } catch (e: any) {
      if (typeof Notification !== "undefined" && Notification.permission === "denied") {
        setPermission("denied");
        setDialog("blocked");
      } else {
        toast.error(e?.message || "فعال‌سازی اعلان‌ها ناموفق بود");
      }
    } finally {
      setBusy(false);
    }
  }, [isIOS, isStandalone, pushConfig, refreshConfig, syncSubscriptionWith]);

  const recheckPermission = React.useCallback(async () => {
    if (!notificationSupportedNow()) {
      setDialog(isIOS && !isStandaloneNow() ? "ios" : "unavailable");
      return;
    }
    const perm = Notification.permission;
    setPermission(perm);
    if (perm === "granted") {
      const cfg = (await refreshConfig()) || { enabled: false, publicKey: "" };
      const ok = await syncSubscriptionWith(cfg, false);
      if (ok) {
        setDialog("active");
        toast.success("اعلان‌ها فعال شد.");
        return;
      }
      toast.error("اعلان‌ها مجاز شد اما ثبت اشتراک ناموفق بود؛ دوباره تلاش کنید.");
      return;
    }
    toast.error("هنوز اعلان‌ها در مرورگر مسدود است. مراحل بالا را کامل انجام دهید و دوباره بررسی کنید.");
  }, [isIOS, isStandalone, refreshConfig, syncSubscriptionWith]);

  const disableOnThisDevice = React.useCallback(async () => {
    setBusy(true);
    try {
      const reg = regRef.current || (await navigator.serviceWorker.ready);
      const sub = await reg.pushManager.getSubscription();
      if (sub) {
        try {
          await api("/api/push/subscribe", { method: "DELETE", body: JSON.stringify({ endpoint: sub.endpoint }) });
        } catch {}
        try { await sub.unsubscribe(); } catch {}
      }
      setSubscribed(false);
      setDialog(null);
      toast.success("اعلان‌ها روی این دستگاه غیرفعال شد.");
    } catch (e: any) {
      toast.error(e?.message || "غیرفعال‌سازی اعلان‌ها ناموفق بود");
    } finally {
      setBusy(false);
    }
  }, []);

  const sendTestNotification = React.useCallback(async () => {
    setBusy(true);
    try {
      await api("/api/push/test", { method: "POST", body: "{}" });
      toast.success("اعلان آزمایشی ارسال شد؛ اگر نمایش داده نشد تنظیمات اعلان دستگاه را بررسی کنید.");
    } catch (e: any) {
      toast.error(e?.message || "ارسال اعلان آزمایشی ناموفق بود");
    } finally {
      setBusy(false);
    }
  }, []);

  const openNotificationDialog = React.useCallback(async () => {
    setBusy(true);
    try {
      const cfg = (await refreshConfig()) || { enabled: false, publicKey: "" };
      const perm = currentPermission();
      const supportedNow = notificationSupportedNow();
      setPermission(perm);
      setSupported(supportedNow);
      setIsStandalone(isStandaloneNow());
      if (!cfg.enabled || !cfg.publicKey) {
        setDialog("unavailable");
        return;
      }
      if (!supportedNow) {
        setDialog(isIOS && !isStandaloneNow() ? "ios" : "unavailable");
        return;
      }
      if (perm === "denied") {
        setDialog("blocked");
        return;
      }
      if (perm === "granted") {
        const reg = regRef.current || (await navigator.serviceWorker.ready.catch(() => null));
        const sub = reg ? await reg.pushManager.getSubscription().catch(() => null) : null;
        setSubscribed(!!sub);
        setDialog(sub ? "active" : "notify");
        return;
      }
      setDialog("notify");
    } finally {
      setBusy(false);
    }
  }, [isIOS, refreshConfig]);

  const promptInstall = React.useCallback(async () => {
    const ev = deferredInstallPrompt;
    if (ev) {
      try {
        await ev.prompt();
        const choice = await ev.userChoice.catch(() => null);
        deferredInstallPrompt = null;
        setCanInstall(false);
        if (choice?.outcome === "accepted") {
          setDialog(null);
          toast.success("باتلر در حال نصب است…");
        }
        return;
      } catch {}
    }
    setDialog("install");
  }, []);

  const openInstallDialog = React.useCallback(async () => {
    if (deferredInstallPrompt) {
      await promptInstall();
      return;
    }
    setDialog("install");
  }, [promptInstall]);

  const onDialogOpenChange = (open: boolean) => {
    if (open) return;
    if (dialog === "notify") rememberShown("botler:pwa-notify-prompt");
    setDialog(null);
  };

  const ctxValue = React.useMemo<PwaContextValue>(() => ({
    permission,
    pushEnabled,
    supported,
    subscribed,
    busy,
    isStandalone,
    canInstall,
    openNotificationDialog: () => { void openNotificationDialog(); },
    openInstallDialog: () => { void openInstallDialog(); },
    promptInstall,
  }), [permission, pushEnabled, supported, subscribed, busy, isStandalone, canInstall, openNotificationDialog, openInstallDialog, promptInstall]);

  const blockedGuide = notificationBlockedGuide(family, { isStandalone });
  const installInstructions = installGuide(family);

  return (
    <PwaContext.Provider value={ctxValue}>
      {children}

      <Dialog open={dialog !== null} onOpenChange={onDialogOpenChange}>
        <DialogContent className="sm:max-w-md overflow-hidden p-0 gap-0" dir="rtl">
          {/* ── Enable notifications ── */}
          {dialog === "notify" && (
            <>
              <div className="relative bg-gradient-to-br from-emerald-500 via-teal-500 to-emerald-600 px-6 pt-7 pb-8 text-white">
                <div className="mx-auto mb-4 grid size-16 place-items-center rounded-2xl bg-white/20 ring-1 ring-white/30 backdrop-blur-sm">
                  <BellRing className="size-8" />
                </div>
                <DialogHeader className="text-center space-y-2">
                  <DialogTitle className="text-center text-lg font-bold text-white">
                    {role === "super_admin" ? "اعلان‌های وب را فعال کنید" : "اعلان درخواست اپراتور را از دست ندهید"}
                  </DialogTitle>
                  <DialogDescription className="text-center text-emerald-50/90 leading-6 text-[13px]">
                    {role === "super_admin"
                      ? "اعلان‌های وب را روی این مرورگر فعال کنید تا بتوانید ارسال اعلان آزمایشی را بررسی کنید و از آمادگی سیستم مطمئن شوید."
                      : "وقتی مشتری درخواست اتصال به اپراتور می‌دهد، حتی اگر داشبورد باز نباشد یا برنامه نصب شده باشد، فوراً روی این دستگاه مطلع می‌شوید."}
                  </DialogDescription>
                </DialogHeader>
              </div>
              <div className="p-6 space-y-4">
                <div className="space-y-2.5">
                  {[
                    "اعلان فوری فقط برای درخواست‌های اتصال به اپراتور",
                    "با کلیک روی اعلان، مستقیم به صف اپراتور می‌روید",
                    "بدون اعلان تبلیغاتی یا مزاحم؛ کاملاً قابل کنترل",
                  ].map((line) => (
                    <div key={line} className="flex items-center gap-2.5 text-[13px] text-foreground">
                      <CheckCircle2 className="size-4 text-emerald-600 shrink-0" />
                      <span>{line}</span>
                    </div>
                  ))}
                </div>
                <p className="rounded-lg bg-muted/60 px-3 py-2 text-[11px] leading-5 text-muted-foreground">
                  با زدن دکمه زیر، مرورگر از شما اجازه نمایش اعلان را می‌خواهد؛ گزینه «اجازه دادن / Allow» را انتخاب کنید.
                </p>
                <div className="flex flex-col sm:flex-row gap-2">
                  <Button onClick={enableNotifications} disabled={busy} className="flex-1 gap-2 bg-emerald-600 hover:bg-emerald-700">
                    {busy ? <Loader2 className="size-4 animate-spin" /> : <BellRing className="size-4" />}
                    فعال‌سازی اعلان‌ها
                  </Button>
                  <Button variant="outline" onClick={() => onDialogOpenChange(false)} className="sm:w-24">بعداً</Button>
                </div>
              </div>
            </>
          )}

          {/* ── Blocked in browser: manual re-enable guide ── */}
          {dialog === "blocked" && (
            <>
              <div className="relative bg-gradient-to-br from-rose-500 via-red-500 to-orange-500 px-6 pt-7 pb-7 text-white">
                <div className="mx-auto mb-4 grid size-16 place-items-center rounded-2xl bg-white/20 ring-1 ring-white/30 backdrop-blur-sm">
                  <BellOff className="size-8" />
                </div>
                <DialogHeader className="text-center space-y-2">
                  <DialogTitle className="text-center text-lg font-bold text-white">اعلان‌ها در مرورگر مسدود شده است</DialogTitle>
                  <DialogDescription className="text-center text-rose-50/95 leading-6 text-[13px]">
                    تا وقتی محدودیت اعلان برداشته نشود، درخواست‌های اتصال به اپراتور به شما اطلاع داده نمی‌شود. لطفاً طبق مراحل زیر دسترسی را دستی فعال کنید.
                  </DialogDescription>
                </DialogHeader>
              </div>
              <div className="p-6 space-y-4 max-h-[65vh] overflow-y-auto">
                <div className="flex items-center gap-2 flex-wrap">
                  <Badge variant="outline" className="text-[11px]">{blockedGuide.browserLabel}</Badge>
                  {isIOS && !isStandalone && <Badge variant="outline" className="text-[11px]">نیازمند نصب روی صفحه اصلی</Badge>}
                  <Badge variant="outline" className="text-[11px] border-rose-500/30 text-rose-700">مسدود (Blocked)</Badge>
                </div>
                <ol className="space-y-2.5">
                  {blockedGuide.steps.map((step, index) => (
                    <li key={index} className="flex items-start gap-3 rounded-xl border bg-muted/30 p-3">
                      <span className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full bg-rose-500/15 text-rose-700 text-[11px] font-bold">
                        {(index + 1).toLocaleString("fa-IR")}
                      </span>
                      <span className="text-[12px] leading-6 text-foreground">{step}</span>
                    </li>
                  ))}
                </ol>
                {blockedGuide.note && (
                  <div className="flex items-start gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-[11px] leading-5 text-amber-900 dark:text-amber-200">
                    <AlertTriangle className="size-4 shrink-0 mt-0.5 text-amber-600" />
                    <span>{blockedGuide.note}</span>
                  </div>
                )}
                <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-3 text-[11px] leading-5 text-muted-foreground">
                  بعد از اینکه در تنظیمات مرورگر گزینه <span className="font-semibold text-foreground">Allow / اجازه دادن</span> را انتخاب کردید، به همین صفحه برگردید و روی «بررسی مجدد» بزنید.
                </div>
                <div className="flex flex-col sm:flex-row gap-2">
                  <Button onClick={recheckPermission} disabled={busy} className="flex-1 gap-2">
                    {busy ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />}
                    بررسی مجدد
                  </Button>
                  {isIOS && !isStandalone && (
                    <Button variant="outline" onClick={() => setDialog("ios")} className="gap-2">
                      <Smartphone className="size-4" /> راهنمای نصب
                    </Button>
                  )}
                  <Button variant="outline" onClick={() => onDialogOpenChange(false)}>بستن</Button>
                </div>
              </div>
            </>
          )}

          {/* ── Active ── */}
          {dialog === "active" && (
            <>
              <div className="relative bg-gradient-to-br from-emerald-500 to-green-600 px-6 pt-7 pb-8 text-white">
                <div className="mx-auto mb-4 grid size-16 place-items-center rounded-2xl bg-white/20 ring-1 ring-white/30">
                  <CheckCircle2 className="size-8" />
                </div>
                <DialogHeader className="text-center space-y-2">
                  <DialogTitle className="text-center text-lg font-bold text-white">اعلان‌ها فعال است</DialogTitle>
                  <DialogDescription className="text-center text-emerald-50/95 leading-6 text-[13px]">
                    درخواست‌های اتصال به اپراتور فوراً روی این دستگاه به شما اطلاع داده می‌شوند و با کلیک روی اعلان مستقیم به صف اپراتور می‌روید.
                  </DialogDescription>
                </DialogHeader>
              </div>
              <div className="p-6 space-y-3">
                <Button onClick={sendTestNotification} disabled={busy} variant="outline" className="w-full gap-2">
                  {busy ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
                  ارسال اعلان آزمایشی
                </Button>
                <Button onClick={() => onDialogOpenChange(false)} className="w-full">بستن</Button>
                <button
                  type="button"
                  onClick={disableOnThisDevice}
                  disabled={busy}
                  className="w-full text-center text-[11px] text-muted-foreground hover:text-destructive transition py-1 disabled:opacity-50"
                >
                  غیرفعال‌سازی اعلان‌ها روی این دستگاه
                </button>
              </div>
            </>
          )}

          {/* ── Install app ── */}
          {dialog === "install" && (
            <>
              <div className="relative bg-gradient-to-br from-emerald-500 via-teal-500 to-cyan-600 px-6 pt-7 pb-8 text-white">
                <div className="mx-auto mb-4 grid size-16 place-items-center rounded-2xl bg-white/20 ring-1 ring-white/30">
                  <Download className="size-8" />
                </div>
                <DialogHeader className="text-center space-y-2">
                  <DialogTitle className="text-center text-lg font-bold text-white">نصب اپلیکیشن باتلر</DialogTitle>
                  <DialogDescription className="text-center text-emerald-50/95 leading-6 text-[13px]">
                    پنل مدیریت و اپراتور را مثل یک برنامه مستقل روی دسکتاپ یا صفحه اصلی موبایل داشته باشید و اعلان‌های درخواست اپراتور را به موقع دریافت کنید.
                  </DialogDescription>
                </DialogHeader>
              </div>
              <div className="p-6 space-y-4 max-h-[65vh] overflow-y-auto">
                <div className="flex items-center gap-2">
                  <Badge variant="outline" className="text-[11px]">{installInstructions.browserLabel}</Badge>
                </div>
                <ol className="space-y-2.5">
                  {installInstructions.steps.map((step, index) => (
                    <li key={index} className="flex items-start gap-3 rounded-xl border bg-muted/30 p-3">
                      <span className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full bg-primary/10 text-primary text-[11px] font-bold">
                        {(index + 1).toLocaleString("fa-IR")}
                      </span>
                      <span className="text-[12px] leading-6 text-foreground">{step}</span>
                    </li>
                  ))}
                </ol>
                {installInstructions.note && (
                  <p className="rounded-xl border bg-muted/30 p-3 text-[11px] leading-5 text-muted-foreground">{installInstructions.note}</p>
                )}
                {canInstall && (
                  <Button onClick={promptInstall} className="w-full gap-2">
                    <Download className="size-4" /> نصب اپلیکیشن
                  </Button>
                )}
                <Button variant="outline" onClick={() => onDialogOpenChange(false)} className="w-full">بستن</Button>
              </div>
            </>
          )}

          {/* ── iOS: install first to enable push ── */}
          {dialog === "ios" && (
            <>
              <div className="relative bg-gradient-to-br from-sky-500 to-blue-600 px-6 pt-7 pb-8 text-white">
                <div className="mx-auto mb-4 grid size-16 place-items-center rounded-2xl bg-white/20 ring-1 ring-white/30">
                  <Smartphone className="size-8" />
                </div>
                <DialogHeader className="text-center space-y-2">
                  <DialogTitle className="text-center text-lg font-bold text-white">برای اعلان، باتلر را نصب کنید</DialogTitle>
                  <DialogDescription className="text-center text-sky-50/95 leading-6 text-[13px]">
                    در iPhone و iPad اعلان‌های وب فقط وقتی کار می‌کنند که باتلر را از Safari به صفحه اصلی اضافه کرده و از همان آیکون باز کنید (iOS 16.4 به بعد).
                  </DialogDescription>
                </DialogHeader>
              </div>
              <div className="p-6 space-y-4">
                <ol className="space-y-2.5">
                  {installGuide("ios").steps.map((step, index) => (
                    <li key={index} className="flex items-start gap-3 rounded-xl border bg-muted/30 p-3">
                      <span className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full bg-sky-500/15 text-sky-700 text-[11px] font-bold">
                        {(index + 1).toLocaleString("fa-IR")}
                      </span>
                      <span className="text-[12px] leading-6 text-foreground">{step}</span>
                    </li>
                  ))}
                </ol>
                <div className="flex items-start gap-2 rounded-xl border bg-muted/40 p-3 text-[11px] leading-5 text-muted-foreground">
                  <Share className="size-4 shrink-0 mt-0.5 text-sky-600" />
                  <span>پس از باز کردن باتلر از صفحه اصلی، از آیکون زنگ در بالای پنل اعلان‌ها را فعال کنید.</span>
                </div>
                <Button onClick={() => onDialogOpenChange(false)} className="w-full">متوجه شدم</Button>
              </div>
            </>
          )}

          {/* ── Unavailable / disabled by platform ── */}
          {dialog === "unavailable" && (
            <>
              <div className="relative bg-gradient-to-br from-slate-600 to-slate-800 px-6 pt-7 pb-8 text-white">
                <div className="mx-auto mb-4 grid size-16 place-items-center rounded-2xl bg-white/15 ring-1 ring-white/25">
                  <ShieldAlert className="size-8" />
                </div>
                <DialogHeader className="text-center space-y-2">
                  <DialogTitle className="text-center text-lg font-bold text-white">اعلان‌های وب در دسترس نیست</DialogTitle>
                  <DialogDescription className="text-center text-slate-200 leading-6 text-[13px]">
                    {role === "super_admin"
                      ? "ابتدا در تنظیمات پلتفرم → «اعلان‌های وب (PWA Push)» گزینه فعال‌سازی و تولید خودکار کلیدها را انجام دهید."
                      : "اعلان‌های وب هنوز توسط مدیر پلتفرم فعال نشده یا مرورگر شما از آن پشتیبانی نمی‌کند. می‌توانید از بخش تنظیمات مرورگر یا نصب اپلیکیشن باتلر استفاده کنید."}
                  </DialogDescription>
                </DialogHeader>
              </div>
              <div className="p-6 space-y-3">
                {!pushEnabled && <p className="text-[11px] leading-5 text-muted-foreground text-center">اگر مدیر پلتفرم هستید، از بخش تنظیمات پلتفرم کلیدهای VAPID را فعال کنید.</p>}
                <Button variant="outline" onClick={() => onDialogOpenChange(false)} className="w-full">بستن</Button>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </PwaContext.Provider>
  );
}

export function PwaInstallButton({ compact = false }: { compact?: boolean }) {
  const pwa = usePwa();
  if (!pwa || pwa.isStandalone) return null;
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      onClick={pwa.openInstallDialog}
      className="gap-1.5 h-9"
      title="نصب اپلیکیشن باتلر"
      aria-label="نصب اپلیکیشن باتلر"
    >
      <Download className="size-4" />
      {!compact && <span className="hidden md:inline">نصب اپلیکیشن</span>}
    </Button>
  );
}

export function PwaNotificationButton({ compact = false }: { compact?: boolean }) {
  const pwa = usePwa();
  if (!pwa) return null;
  const denied = pwa.permission === "denied";
  const granted = pwa.permission === "granted" && pwa.subscribed;
  const label = denied
    ? "اعلان‌ها مسدود شده — راهنمای فعال‌سازی"
    : granted
      ? "اعلان‌ها فعال است"
      : "فعال‌سازی اعلان‌ها";
  const dotClass = denied
    ? "bg-rose-500"
    : granted
      ? "bg-emerald-500"
      : pwa.pushEnabled
        ? "bg-amber-500"
        : "bg-zinc-400";
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      onClick={pwa.openNotificationDialog}
      className="relative gap-1.5 h-9"
      title={label}
      aria-label={label}
    >
      {denied ? <BellOff className="size-4 text-rose-600" /> : granted ? <BellRing className="size-4 text-emerald-600" /> : <Bell className="size-4" />}
      {!compact && <span className="hidden md:inline">{granted ? "اعلان‌ها فعال" : denied ? "اعلان مسدود" : "اعلان‌ها"}</span>}
      <span className={`absolute -top-0.5 -right-0.5 size-2.5 rounded-full ring-2 ring-background ${dotClass}`} aria-hidden="true" />
    </Button>
  );
}
