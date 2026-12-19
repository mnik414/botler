import Link from "next/link";
import { getSiteUrl } from "@/lib/branding";

// Original Botler brand mark (chat bubble + B + spark). Single SVG source is
// in public/brand/botler-mark.svg; this component inlines it so it inherits
// layout sizing/current color context without extra network requests.
export function BotlerMark({ className = "size-9", title = "Botler", decorative = false }: { className?: string; title?: string; decorative?: boolean }) {
  return (
    <svg viewBox="0 0 64 64" className={className} role={decorative ? undefined : "img"} aria-hidden={decorative ? true : undefined} aria-label={decorative ? undefined : title} xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="botler-mark-bg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#059669" />
          <stop offset="1" stopColor="#0d9488" />
        </linearGradient>
        <linearGradient id="botler-mark-shine" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffffff" stopOpacity=".22" />
          <stop offset="1" stopColor="#ffffff" stopOpacity="0" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="16" fill="url(#botler-mark-bg)" />
      <rect width="64" height="32" rx="16" fill="url(#botler-mark-shine)" />
      <path d="M19 16v32" fill="none" stroke="#fff" strokeWidth="6" strokeLinecap="round" />
      <path d="M19 17h12a8.5 8.5 0 0 1 0 17H19" fill="none" stroke="#fff" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M19 34h13a8 8 0 0 1 0 16H19" fill="none" stroke="#fff" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="52" cy="14" r="4" fill="#fbbf24" stroke="#059669" strokeWidth="2" />
    </svg>
  );
}

export function BotlerLogo({
  variant = "horizontal",
  tone = "auto",
  className = "",
  href = "/",
  showTagline = false,
}: {
  variant?: "horizontal" | "stacked" | "mark";
  tone?: "light" | "dark" | "auto";
  className?: string;
  href?: string | null;
  showTagline?: boolean;
}) {
  const textTone =
    tone === "light" ? "text-white" : tone === "dark" ? "text-slate-900" : "text-foreground";
  const subTone =
    tone === "light" ? "text-emerald-100/80" : tone === "dark" ? "text-slate-500" : "text-muted-foreground";
  const content =
    variant === "mark" ? (
      <BotlerMark className="size-10 shrink-0" decorative={!!href} />
    ) : variant === "stacked" ? (
      <span className={`flex flex-col items-center gap-1.5 ${textTone}`}>
        <BotlerMark className="size-12" decorative />
        <span className="leading-tight text-center">
          <span className="block text-xl font-black">باتلر</span>
          <span className={`block text-[11px] font-semibold tracking-wide ${subTone}`} dir="ltr">Botler</span>
        </span>
      </span>
    ) : (
      <span className={`inline-flex items-center gap-2.5 ${textTone}`}>
        <BotlerMark className="size-9 shrink-0" decorative />
        <span className="text-right leading-tight">
          <span className="flex items-baseline gap-1.5">
            <span className="block text-base font-black">باتلر</span>
            <span className={`text-[11px] font-semibold ${subTone}`} dir="ltr">Botler</span>
          </span>
          {showTagline && <span className={`block text-[10px] ${subTone}`}>منشی هوشمند کسب‌وکارها</span>}
        </span>
      </span>
    );
  if (!href) return <span className={className}>{content}</span>;
  return (
    <Link href={href} className={`inline-flex items-center ${className}`} aria-label={variant === "mark" ? "باتلر (Botler) — صفحه اصلی" : undefined}>
      {content}
    </Link>
  );
}

export function siteUrl() {
  return getSiteUrl();
}
