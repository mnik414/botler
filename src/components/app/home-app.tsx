"use client";
import { useEffect, useState } from "react";
import { useApp } from "@/store/app-store";
import { api } from "@/lib/api-client";
import { homeTabForRole, homeViewForRole, PWA_LOGIN_PATH } from "@/lib/auth-routes";
import { isPwaStandalone } from "@/lib/pwa-client";
import { PublicShell } from "@/components/public/public-shell";
import { MarketplacePage } from "@/components/public/marketplace";
import { PricingPage } from "@/components/public/pricing";
import { LoginPage } from "@/components/public/login";
import { SignupPage } from "@/components/public/signup";
import { BusinessProfilePage } from "@/components/public/business-profile";
import { ReferralPage } from "@/components/public/referral";
import { TrackRequestPage } from "@/components/public/track-request";
import { VerifyEmailPage, ResetPasswordPage } from "@/components/public/auth-flows";
import { DashboardView } from "@/components/dashboard";
import { AdminView } from "@/components/admin";
import { OperatorView } from "@/components/operator";
import { WidgetDemoPage } from "@/components/widget/widget-demo";
import { FloatingWidget } from "@/components/widget/chat-widget";
import { PwaProvider } from "@/components/pwa/pwa-provider";
import { Sparkles } from "lucide-react";

const PUBLIC_VIEWS = ["marketplace", "pricing", "login", "signup", "widget-demo", "business", "referral", "track", "verify-email", "reset-password"];

function LoadingSplash() {
  return (
    <div className="min-h-screen grid place-items-center bg-background">
      <div className="flex flex-col items-center gap-4">
        <div className="grid place-items-center size-14 rounded-2xl bg-primary text-primary-foreground shadow-lg animate-pulse">
          <Sparkles className="size-7" />
        </div>
        <div className="text-sm text-muted-foreground">در حال آماده‌سازی پلتفرم منشی هوشمند…</div>
      </div>
    </div>
  );
}

function parseViewFromUrl(): { view: string; tenantSlug?: string; tab?: string } {
  if (typeof window === "undefined") return { view: "landing" };
  const params = new URLSearchParams(window.location.search);
  const viewParam = params.get("view");
  const tabParam = params.get("tab");
  if (window.location.pathname === "/login") return { view: "login" };
  if (window.location.pathname === "/signup") return { view: "signup" };
  // Never treat the legacy PWA entry path as a tenant business slug.
  if (window.location.pathname === "/app") return { view: "landing" };
  if (window.location.pathname && window.location.pathname !== "/") {
    const m = window.location.pathname.match(/^\/([a-zA-Z0-9_-]+)\/?$/);
    if (m) return { view: "business", tenantSlug: decodeURIComponent(m[1]) };
  }
  const tenantSlug = params.get("tenant") || params.get("business");
  const ref = params.get("ref");
  const embed = params.get("embed");

  if (ref) return { view: "referral" };
  if (embed === "1" && params.get("tenantId")) return { view: "landing" };
  if (tenantSlug) return { view: "business", tenantSlug };
  if (viewParam && ["marketplace", "pricing", "login", "signup", "widget-demo", "referral", "track", "dashboard", "admin", "operator", "verify-email", "reset-password"].includes(viewParam)) {
    return { view: viewParam, tab: viewParam === "dashboard" && tabParam ? tabParam : undefined };
  }
  return { view: "landing" };
}

export function HomeApp({ initialEmbed = null }: { initialEmbed?: { tenantId: string; accentColor?: string } | null } = {}) {
  const { view, session, activeTenantId, setView, restoreSession, setActiveTenant, setReferralCode } = useApp();
  const [booting, setBooting] = useState(!initialEmbed);
  const [assistantTenantId, setAssistantTenantId] = useState<string | null>(null);

  // Initial boot: parse URL, resolve embed tenant, rehydrate session from server
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const embedTenantId = params.get("embed") === "1" ? params.get("tenantId") : null;
    // Embed mode intentionally does NOT persist activeTenantId in the visitor's
    // localStorage — it must not leak into their later browsing session.
    // The widget iframe never needs the dashboard auth bootstrap, so skip it
    // entirely to avoid the platform loading splash.
    if (embedTenantId) {
      // Never call setView here: it rewrites the URL and would strip embed params.
      setBooting(false);
      return;
    }

    const { view: initialView, tenantSlug, tab: initialTab } = parseViewFromUrl();
    if (initialView === "referral") {
      const ref = params.get("ref");
      if (ref) {
        setReferralCode(ref.toUpperCase());
        // Survive a refresh on the signup page (mobile back/forward, reload).
        try {
          sessionStorage.setItem("ref-code", ref.toUpperCase());
        } catch {}
      }
      if (!embedTenantId) setView("referral");
    } else if (initialView === "business" && tenantSlug) {
      (async () => {
        try {
          const items = await api<any[]>("/api/marketplace");
          const found = items.find((m) => m.slug === tenantSlug);
          if (found) {
            setActiveTenant(found.id, found.slug);
            setView("business");
          }
        } catch {}
      })();
    } else if (!embedTenantId && initialView !== "landing") {
      if (initialView === "dashboard" && initialTab) useApp.getState().setDashboardTab(initialTab);
      setView(initialView as any);
    }

    // Rehydrate the session from the httpOnly cookie; the store never persists it.
    (async () => {
      try {
        const me = await api<any>("/api/auth/me");
        restoreSession(me);
      } catch {
        restoreSession(null);
      } finally {
        setBooting(false);
      }
    })();
  }, []);

  // If a standalone PWA ever lands on the marketing login/signup route, keep
  // it inside the app-shaped login experience instead. Also recover legacy
  // installs whose service worker masked a redirect under /app.
  useEffect(() => {
    if (window.location.pathname === "/app") {
      window.location.replace(PWA_LOGIN_PATH);
      return;
    }
    if (!isPwaStandalone()) return;
    if (window.location.pathname === "/login" || window.location.pathname === "/signup") {
      window.location.replace(PWA_LOGIN_PATH);
    }
  }, []);

  // Global 401 handling — drop the local session when the token expires
  useEffect(() => {
    const onUnauthorized = () => useApp.getState().clearSession();
    window.addEventListener("auth:unauthorized", onUnauthorized);
    return () => window.removeEventListener("auth:unauthorized", onUnauthorized);
  }, []);

  // Already-authenticated users should never see login/signup again; send
  // them straight to their role's panel (dashboard / admin / operator).
  useEffect(() => {
    if (booting) return;
    if (session && (view === "login" || view === "signup")) {
      const tab = homeTabForRole(session.role);
      if (tab) useApp.getState().setDashboardTab(tab);
      setView(homeViewForRole(session.role));
    }
  }, [booting, session, view, setView]);

  // The public site promotes Botler's own assistant, never a customer business.
  useEffect(() => {
    (async () => {
      try {
        const a = await api<{ id: string }>("/api/public/assistant");
        if (a?.id) setAssistantTenantId(a.id);
      } catch {}
    })();
  }, []);

  // Handle popstate (browser back/forward)
  useEffect(() => {
    const onPopState = () => {
      const { view: newView, tenantSlug, tab: newTab } = parseViewFromUrl();
      if (newView === "business" && tenantSlug) {
        (async () => {
          try {
            const items = await api<any[]>("/api/marketplace");
            const found = items.find((m) => m.slug === tenantSlug);
            if (found) {
              setActiveTenant(found.id, found.slug);
              useApp.setState({ view: "business" });
            }
          } catch {}
        })();
      } else {
        // Avoid pushing another history entry while the browser is navigating back
        useApp.setState({
          view: newView as any,
          ...(newView === "dashboard" && newTab ? { dashboardTab: newTab } : {}),
        });
      }
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  // The homepage is server-rendered at "/". Any client state that resolves to
  // landing (logout, back button, unknown view) must load the real page instead
  // of rendering a stale client-side copy inside the SPA shell.
  useEffect(() => {
    if (booting) return;
    const p = new URLSearchParams(window.location.search);
    if (p.get("embed") === "1" && p.get("tenantId")) return;
    const allowedPublic = PUBLIC_VIEWS.includes(view);
    const allowedProtected =
      (view === "dashboard" && !!session && (session.role === "business_owner" || session.role === "super_admin")) ||
      (view === "admin" && session?.role === "super_admin") ||
      (view === "operator" && !!session && (session.role === "operator" || session.role === "business_owner"));
    if (view === "landing" || (!allowedPublic && !allowedProtected)) {
      const standaloneProtected = !allowedPublic && !allowedProtected && isPwaStandalone();
      window.location.replace(standaloneProtected ? PWA_LOGIN_PATH : "/");
    }
  }, [booting, view, session]);

  // Embedded widget mode: render ONLY the widget full-viewport. The server
  // passes initialEmbed so even the very first SSR HTML is the chat shell
  // (never the platform's green LoadingSplash).
  const params = typeof window !== "undefined" ? new URLSearchParams(window.location.search) : null;
  const embedTenantId = (params?.get("embed") === "1" ? params?.get("tenantId") : null) || initialEmbed?.tenantId || null;
  if (embedTenantId) {
    const embedAccent = params?.get("accent") || initialEmbed?.accentColor || undefined;
    return (
      <div className="fixed inset-0 overflow-hidden" style={{ height: "100dvh" }}>
        <FloatingWidget tenantId={embedTenantId} variant="panel" initialOpen accentColor={embedAccent} />
      </div>
    );
  }
  if (booting) return <LoadingSplash />;
  if (view === "landing") return <LoadingSplash />;

  // The bottom "chat with assistant" button always belongs to Botler's own
  // assistant on every page of the site — never to a sample/customer business.
  const isPublic = PUBLIC_VIEWS.includes(view);
  // Botler assistant appears only on marketing/help views — never on tenant business pages,
  // admin panel or dashboards.
  const floatingTenantId = assistantTenantId;
  const showFloating = !!floatingTenantId && ["marketplace", "pricing", "login", "signup", "widget-demo", "referral", "track"].includes(view);

  const protectedPanel =
    view === "dashboard" && session && (session.role === "business_owner" || session.role === "super_admin") ? (
      <DashboardView />
    ) : view === "admin" && session?.role === "super_admin" ? (
      <AdminView />
    ) : view === "operator" && session && (session.role === "operator" || session.role === "business_owner") ? (
      <OperatorView />
    ) : null;

  return (
    <>
      {protectedPanel && session ? (
        <PwaProvider session={session}>{protectedPanel}</PwaProvider>
      ) : isPublic ? (
        <PublicShell>
          {view === "marketplace" && <MarketplacePage />}
          {view === "pricing" && <PricingPage />}
          {view === "login" && <LoginPage />}
          {view === "signup" && <SignupPage />}
          {view === "widget-demo" && <WidgetDemoPage />}
          {view === "business" && <BusinessProfilePage />}
          {view === "referral" && <ReferralPage />}
          {view === "track" && <TrackRequestPage />}
          {view === "verify-email" && <VerifyEmailPage />}
          {view === "reset-password" && <ResetPasswordPage />}
        </PublicShell>
      ) : (
        <LoadingSplash />
      )}

      {showFloating && <FloatingWidget tenantId={floatingTenantId as string} />}
    </>
  );
}
