"use client";
import { useState } from "react";
import { Check, Share2 } from "lucide-react";

export function SharePageButton({ title, className = "" }: { title: string; className?: string }) {
  const [copied, setCopied] = useState(false);

  const share = async () => {
    const url = typeof window !== "undefined" ? window.location.href : "";
    if (!url) return;
    try {
      if (typeof navigator !== "undefined" && navigator.share) {
        await navigator.share({ title, url });
        return;
      }
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      try {
        await navigator.clipboard.writeText(url);
        setCopied(true);
        setTimeout(() => setCopied(false), 1800);
      } catch {}
    }
  };

  return (
    <button
      type="button"
      onClick={share}
      aria-label="اشتراک‌گذاری یا کپی لینک صفحه"
      className={`inline-flex items-center justify-center gap-2 rounded-lg px-3 py-2.5 text-sm font-medium transition ${className}`}
    >
      {copied ? <Check className="size-4" /> : <Share2 className="size-4" />}
      {copied ? "لینک کپی شد" : "اشتراک‌گذاری صفحه"}
    </button>
  );
}
