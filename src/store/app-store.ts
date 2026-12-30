"use client";
import { create } from "zustand";
import { persist } from "zustand/middleware";
import { csrfHeader, type Session } from "@/lib/api-client";
import { isPwaStandalone } from "@/lib/pwa-client";
import { PWA_LOGIN_PATH } from "@/lib/auth-routes";

export type View =
  | "landing"
  | "marketplace"
  | "pricing"
  | "login"
  | "signup"
  | "dashboard"
  | "admin"
  | "operator"
  | "widget-demo"
  | "business"
  | "referral"
  | "track"
  | "verify-email"
  | "reset-password";

// Map view → URL path (for browser history sync)
const VIEW_PATHS: Record<string, string> = {
  landing: "/",
  marketplace: "/",
  pricing: "/?view=pricing",
  login: "/?view=login",
  signup: "/?view=signup",
  "widget-demo": "/?view=widget-demo",
  business: "", // dynamic: uses /?tenant=SLUG
  referral: "/?view=referral",
  track: "/?view=track",
  "verify-email": "/?view=verify-email",
  "reset-password": "/?view=reset-password",
  dashboard: "/?view=dashboard",
  admin: "/?view=admin",
  operator: "/?view=operator",
};

export function updateUrl(view: View, slug?: string | null, dashboardTab?: string | null) {
  if (typeof window === "undefined") return;
  // The canonical homepage is server-rendered at "/" (MarketingShell). Never
  // render a client-side "landing" view inside the SPA shell; do a full
  // navigation so the server page and its metadata load correctly.
  if (view === "landing") {
    window.location.assign("/");
    return;
  }
  let path: string;
  if (view === "business" && slug) {
    path = `/${encodeURIComponent(slug)}`;
  } else if (view === "dashboard" && dashboardTab && dashboardTab !== "overview") {
    path = `/?view=dashboard&tab=${encodeURIComponent(dashboardTab)}`;
  } else {
    path = VIEW_PATHS[view] || "/";
  }
  window.history.pushState({ view, slug, dashboardTab }, "", path);
}

interface AppState {
  view: View;
  session: Session | null;
  activeTenantId: string | null;
  activeTenantSlug: string | null;
  referralCode: string | null;
  dashboardTab: string;
  adminTab: string;
  widgetOpen: boolean;
  setView: (v: View) => void;
  setSession: (s: Session | null) => void;
  restoreSession: (s: Session | null) => void;
  clearSession: () => void;
  logout: () => Promise<void>;
  setActiveTenant: (id: string | null, slug?: string | null) => void;
  setReferralCode: (c: string | null) => void;
  setDashboardTab: (t: string) => void;
  setAdminTab: (t: string) => void;
  setWidgetOpen: (b: boolean) => void;
}

export const useApp = create<AppState>()(
  persist(
    (set, get) => ({
      view: "landing",
      session: null,
      activeTenantId: null,
      activeTenantSlug: null,
      referralCode: null,
      dashboardTab: "overview",
      adminTab: "overview",
      widgetOpen: false,
      setView: (view) => {
        set({ view });
        const { activeTenantSlug, dashboardTab } = get();
        updateUrl(view, activeTenantSlug, view === "dashboard" ? dashboardTab : undefined);
      },
      setSession: (session) => {
        const role = session?.role;
        const view = session
          ? (role === "super_admin" ? "admin" : role === "operator" ? "operator" : "dashboard")
          : "landing";
        const dashboardTab = session && role !== "super_admin" && role !== "operator" ? "conversations" : get().dashboardTab;
        set(session ? { session, view, dashboardTab } : { session: null, view });
        updateUrl(view, undefined, view === "dashboard" ? dashboardTab : undefined);
      },
      // Set the session without changing the current view (used on boot rehydration)
      restoreSession: (session) => set({ session }),
      // Drop the session. Public views stay addressable — only kick the user
      // out of protected views (expired session on dashboard/admin/operator).
      clearSession: () =>
        set((state) => {
          const protectedViews: View[] = ["dashboard", "admin", "operator"];
          const view = protectedViews.includes(state.view) ? "landing" : state.view;
          if (view !== state.view) {
            if (typeof window !== "undefined" && isPwaStandalone()) window.location.replace(PWA_LOGIN_PATH);
            else updateUrl(view);
          }
          return { session: null, view };
        }),
      logout: async () => {
        try {
          if (typeof navigator !== "undefined" && "serviceWorker" in navigator) {
            const reg = await navigator.serviceWorker.getRegistration().catch(() => null);
            const sub = reg ? await reg.pushManager.getSubscription().catch(() => null) : null;
            if (sub) {
              await fetch("/api/push/subscribe", {
                method: "DELETE",
                credentials: "include",
                headers: { "Content-Type": "application/json", ...csrfHeader() },
                body: JSON.stringify({ endpoint: sub.endpoint }),
              }).catch(() => {});
              await sub.unsubscribe().catch(() => {});
            }
          }
        } catch {}
        try {
          await fetch("/api/auth/logout", { method: "POST", credentials: "include", headers: csrfHeader() });
        } catch {}
        set({ session: null, view: "landing", activeTenantId: null, activeTenantSlug: null, dashboardTab: "overview", adminTab: "overview" });
        if (typeof window !== "undefined") window.location.replace(isPwaStandalone() ? PWA_LOGIN_PATH : "/");
      },
      setActiveTenant: (activeTenantId, activeTenantSlug = null) =>
        set({ activeTenantId, activeTenantSlug }),
      setReferralCode: (referralCode) => set({ referralCode }),
      setDashboardTab: (dashboardTab) => {
        set({ dashboardTab });
        const { view, activeTenantSlug } = get();
        if (view === "dashboard") updateUrl("dashboard", activeTenantSlug, dashboardTab);
      },
      setAdminTab: (adminTab) => set({ adminTab }),
      setWidgetOpen: (widgetOpen) => set({ widgetOpen }),
    }),
    {
      name: "ai-receptionist",
      // Never persist the session/role — it is re-fetched from the server on boot.
      partialize: (state) => ({
        activeTenantId: state.activeTenantId,
        activeTenantSlug: state.activeTenantSlug,
        dashboardTab: state.dashboardTab,
        adminTab: state.adminTab,
      }),
    }
  )
);
