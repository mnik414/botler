"use client";

import { useEffect } from "react";

// Register the PWA service worker on every page (including the app login and
// public pages), not only inside authenticated panels. This ensures installs
// made from any page have the navigation recovery logic available on launch.
export function ServiceWorkerRegistrar() {
  useEffect(() => {
    if (typeof window === "undefined" || !("serviceWorker" in navigator)) return;
    let cancelled = false;
    const register = () => {
      navigator.serviceWorker
        .register("/sw.js", { scope: "/", updateViaCache: "none" })
        .then((reg) => {
          if (!cancelled) reg.update().catch(() => {});
        })
        .catch((e) => console.warn("[pwa] service worker registration failed", e));
    };
    register();
    return () => { cancelled = true; };
  }, []);
  return null;
}
