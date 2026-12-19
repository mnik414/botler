"use client";
import { useTheme } from "next-themes";
import { useEffect, useState } from "react";
import { Moon, Sun } from "lucide-react";

export function SiteThemeToggle({ className = "" }: { className?: string }) {
  const { theme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setMounted(true), 0);
    return () => clearTimeout(t);
  }, []);
  return (
    <button
      type="button"
      aria-label={mounted && theme === "dark" ? "تغییر به حالت روشن" : "تغییر به حالت تیره"}
      title="تغییر تم روشن/تیره"
      onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
      className={`inline-flex size-11 sm:size-10 items-center justify-center rounded-lg border border-border/70 bg-background/60 text-foreground hover:bg-accent transition-colors ${className}`}
    >
      {mounted && theme === "dark" ? <Sun className="size-4" /> : <Moon className="size-4" />}
    </button>
  );
}
