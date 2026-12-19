// Dynamic OpenGraph/Twitter image generator (Persian-first, RTL).
// Renders an SVG social card with the bundled Vazirmatn fonts via resvg
// (HarfBuzz/Pango shaping preserves Persian letter joining; Satori's Arabic
// shaping is not reliable, so we use resvg for correct typography).
import fs from "node:fs";
import path from "node:path";
import { Resvg } from "@resvg/resvg-js";
import { PLATFORM_DOMAIN, PLATFORM_META_DESCRIPTION, PLATFORM_META_TITLE } from "@/lib/branding";

export const runtime = "nodejs";

function findFont(name: string): string | null {
  const candidates = [
    path.join(process.cwd(), "public", "fonts", name),
    path.join(process.cwd(), ".next", "standalone", "public", "fonts", name),
    path.join(process.cwd(), "src", "assets", "fonts", name),
  ];
  for (const p of candidates) {
    try { if (fs.existsSync(p)) return p; } catch {}
  }
  return null;
}

function clean(v: string | null, fallback: string, max = 90): string {
  const s = (v || "").replace(/[\u0000-\u001f<>]/g, " ").replace(/\s+/g, " ").trim();
  return (s || fallback).slice(0, max);
}

function esc(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");
}

// Greedy word-wrap tuned for Persian (breaks on spaces).
function wrap(text: string, maxChars: number, maxLines: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let cur = "";
  for (const w of words) {
    const next = cur ? `${cur} ${w}` : w;
    if (next.length > maxChars && cur) {
      lines.push(cur);
      cur = w;
    } else cur = next;
  }
  if (cur) lines.push(cur);
  return lines.slice(0, maxLines).map((l, i) => (i === maxLines - 1 && lines.length > maxLines ? l.slice(0, Math.max(0, maxChars - 1)) + "…" : l));
}

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const title = clean(searchParams.get("title"), PLATFORM_META_TITLE, 96);
  const subtitle = clean(searchParams.get("subtitle"), PLATFORM_META_DESCRIPTION, 170);
  const eyebrow = clean(searchParams.get("eyebrow"), "باتلر (Botler) · منشی هوشمند هوش مصنوعی", 60);
  const kind = searchParams.get("kind") === "tenant" ? "tenant" : "page";

  const titleLines = wrap(title, 30, 2);
  const subtitleLines = wrap(subtitle, 58, 2);
  const titleSize = titleLines.some((l) => l.length > 23) || titleLines.length > 1 ? 54 : 64;
  const titleY0 = titleLines.length > 1 ? 330 : 360;
  const subtitleY0 = titleY0 + (titleLines.length > 1 ? 155 : 105);

  const titleSvg = titleLines.map((l, i) => `<text x="1128" y="${titleY0 + i * 78}" text-anchor="end" font-family="Vazirmatn" font-weight="800" font-size="${titleSize}" fill="#ffffff">${esc(l)}</text>`).join("");
  const subtitleSvg = subtitleLines.map((l, i) => `<text x="1128" y="${subtitleY0 + i * 46}" text-anchor="end" font-family="Vazirmatn" font-size="26" fill="#d1fae5">${esc(l)}</text>`).join("");

  const bgA = kind === "tenant" ? "#0f172a" : "#052e2b";
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="${bgA}"/><stop offset="0.5" stop-color="#064e3b"/><stop offset="1" stop-color="#0f766e"/>
    </linearGradient>
    <radialGradient id="glow" cx="0.12" cy="0.18" r="0.65"><stop offset="0" stop-color="#34d399" stop-opacity=".4"/><stop offset="1" stop-color="#34d399" stop-opacity="0"/></radialGradient>
    <linearGradient id="markg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#10b981"/><stop offset="1" stop-color="#0d9488"/></linearGradient>
    <pattern id="dots" width="32" height="32" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r="1.2" fill="#ffffff" opacity=".1"/></pattern>
  </defs>
  <rect width="1200" height="630" fill="url(#bg)"/>
  <rect width="1200" height="630" fill="url(#dots)"/>
  <rect width="1200" height="630" fill="url(#glow)"/>
  <circle cx="1130" cy="650" r="260" fill="#14b8a6" opacity=".14"/>
  <g transform="translate(72 56) scale(1.25)">
    <rect width="64" height="64" rx="16" fill="url(#markg)"/>
    <path d="M19 16v32" fill="none" stroke="#fff" stroke-width="6" stroke-linecap="round"/>
    <path d="M19 17h12a8.5 8.5 0 0 1 0 17H19" fill="none" stroke="#fff" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M19 34h13a8 8 0 0 1 0 16H19" fill="none" stroke="#fff" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>
    <circle cx="52" cy="14" r="4" fill="#fbbf24" stroke="#059669" stroke-width="2"/>
  </g>
  <text x="190" y="86" font-family="Vazirmatn" font-weight="800" font-size="40" fill="#ffffff">باتلر</text>
  <text x="190" y="116" font-family="Vazirmatn" font-size="20" fill="#a7f3d0">Botler · ${esc(PLATFORM_DOMAIN)}</text>
  <rect x="${1128 - Math.min(660, eyebrow.length * 14 + 52)}" y="168" width="${Math.min(660, eyebrow.length * 14 + 52)}" height="48" rx="24" fill="#064e3b" fill-opacity=".65" stroke="#a7f3d0" stroke-opacity=".4" stroke-width="2"/>
  <text x="1104" y="201" text-anchor="end" font-family="Vazirmatn" font-size="22" fill="#a7f3d0">${esc(eyebrow)}</text>
  ${titleSvg}
  ${subtitleSvg}
  <text x="1128" y="580" text-anchor="end" font-family="Vazirmatn" font-size="20" fill="#a7f3d0">پاسخ‌گویی ۲۴ ساعته · پایگاه دانش اختصاصی · لید و رزرو</text>
  <text x="72" y="580" font-family="Vazirmatn" font-size="20" fill="#ecfdf5">https://${esc(PLATFORM_DOMAIN)}</text>
</svg>`;

  const bold = findFont("Vazirmatn-Bold.ttf");
  const regular = findFont("Vazirmatn-Regular.ttf");
  const fontFiles = [bold, regular].filter(Boolean) as string[];
  const resvg = new Resvg(svg, {
    fitTo: { mode: "width", value: 1200 },
    font: fontFiles.length
      ? { fontFiles, loadSystemFonts: false, defaultFontFamily: "Vazirmatn" }
      : { loadSystemFonts: true, defaultFontFamily: "sans-serif" },
  });
  const png = Buffer.from(resvg.render().asPng());
  return new Response(png, {
    status: 200,
    headers: {
      "Content-Type": "image/png",
      "Cache-Control": "public, max-age=86400, stale-while-revalidate=604800",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
