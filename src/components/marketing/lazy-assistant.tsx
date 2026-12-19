"use client";
import dynamic from "next/dynamic";
import { useEffect, useState } from "react";

// Deferred marketing-site assistant: the widget bundle and iframe load only
// after idle (or first interaction) so marketing pages stay fast and get a
// better LCP/INP score while the Botler assistant remains available.
const FloatingWidget = dynamic(() => import("@/components/widget/chat-widget").then((m) => m.FloatingWidget), { ssr: false });

export function LazyAssistant() {
  const [tenantId, setTenantId] = useState<string | null>(null);
  const [show, setShow] = useState(false);
  const [revealed, setRevealed] = useState(false);

  // On phones keep the hero/primary CTAs unobstructed: reveal the floating
  // launcher only after the visitor scrolls past the first screen. On larger
  // screens it is shown as soon as the assistant is ready.
  useEffect(() => {
    const check = () => {
      if (window.innerWidth >= 640 || window.scrollY > 240) setRevealed(true);
    };
    check();
    window.addEventListener("scroll", check, { passive: true });
    window.addEventListener("resize", check);
    return () => {
      window.removeEventListener("scroll", check);
      window.removeEventListener("resize", check);
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    let started = false;
    const start = () => {
      if (started || cancelled) return;
      started = true;
      fetch("/api/public/assistant")
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          if (!cancelled && d?.id) setTenantId(d.id);
          if (!cancelled) setShow(true);
        })
        .catch(() => { if (!cancelled) setShow(true); });
    };
    const ric = (window as any).requestIdleCallback;
    const idleId = ric ? ric(start, { timeout: 4500 }) : window.setTimeout(start, 3200);
    const onInteract = () => start();
    window.addEventListener("pointerdown", onInteract, { once: true, passive: true });
    window.addEventListener("keydown", onInteract, { once: true });
    return () => {
      cancelled = true;
      if (ric && typeof idleId === "number") (window as any).cancelIdleCallback?.(idleId);
      else clearTimeout(idleId as number);
      window.removeEventListener("pointerdown", onInteract);
      window.removeEventListener("keydown", onInteract);
    };
  }, []);

  if (!show || !tenantId || !revealed) return null;
  return <FloatingWidget tenantId={tenantId} />;
}
