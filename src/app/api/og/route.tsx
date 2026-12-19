import { ImageResponse } from "next/og";
import fs from "node:fs";
import path from "node:path";
import { PLATFORM_BRAND, PLATFORM_META_DESCRIPTION, PLATFORM_META_TITLE, PLATFORM_DOMAIN } from "@/lib/branding";

export const runtime = "nodejs";

function findFont(name: string): Buffer | null {
  const candidates = [
    path.join(process.cwd(), "src", "assets", "fonts", name),
    path.join(process.cwd(), "public", "fonts", name),
    path.join(process.cwd(), ".next", "standalone", "public", "fonts", name),
  ];
  for (const p of candidates) {
    try { if (fs.existsSync(p)) return fs.readFileSync(p); } catch {}
  }
  return null;
}

function clean(v: string | null, fallback: string, max = 90): string {
  const s = (v || "").replace(/[\u0000-\u001f<>]/g, " ").replace(/\s+/g, " ").trim();
  return (s || fallback).slice(0, max);
}

// Dynamic OpenGraph/Twitter image generator (Persian-first, RTL, Vazirmatn).
// GET /api/og?title=...&subtitle=...&eyebrow=...&kind=page|tenant
export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const title = clean(searchParams.get("title"), PLATFORM_META_TITLE);
  const subtitle = clean(searchParams.get("subtitle"), PLATFORM_META_DESCRIPTION, 150);
  const eyebrow = clean(searchParams.get("eyebrow"), "باتلر (Botler) · منشی هوشمند هوش مصنوعی", 60);
  const kind = searchParams.get("kind") === "tenant" ? "tenant" : "page";
  const regular = findFont("Vazirmatn-Regular.ttf");
  const bold = findFont("Vazirmatn-Bold.ttf");

  const fonts: any[] = [];
  if (regular) fonts.push({ name: "Vazirmatn", data: regular, weight: 400, style: "normal" });
  if (bold) fonts.push({ name: "Vazirmatn", data: bold, weight: 800, style: "normal" });
  const imageOptions: any = { width: 1200, height: 630 };
  if (fonts.length) imageOptions.fonts = fonts;

  return new ImageResponse(
    (
      <div
        dir="rtl"
        lang="fa"
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "64px 72px",
          background: kind === "tenant"
            ? "linear-gradient(135deg, #0f172a 0%, #064e3b 60%, #0f766e 100%)"
            : "linear-gradient(135deg, #052e2b 0%, #064e3b 48%, #0f766e 100%)",
          color: "#ffffff",
          fontFamily: "Vazirmatn, sans-serif",
          direction: "rtl",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
          <div style={{ width: 78, height: 78, borderRadius: 22, background: "linear-gradient(135deg,#10b981,#0d9488)", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 46, fontWeight: 800 }}>
            B
          </div>
          <div style={{ display: "flex", flexDirection: "column" }}>
            <div style={{ display: "flex", fontSize: 36, fontWeight: 800, lineHeight: 1.1 }}>باتلر</div>
            <div style={{ display: "flex", fontSize: 18, color: "#a7f3d0", direction: "ltr" }}>{`Botler · ${PLATFORM_DOMAIN}`}</div>
          </div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <div style={{ display: "flex" }}>
            <div style={{ display: "flex", fontSize: 22, color: "#a7f3d0", border: "2px solid rgba(167,243,208,.4)", borderRadius: 999, padding: "8px 20px", background: "rgba(6,78,59,.45)" }}>
              {eyebrow}
            </div>
          </div>
          <div style={{ display: "flex", fontSize: title.length > 46 ? 50 : 62, fontWeight: 800, lineHeight: 1.35, maxWidth: 1040 }}>{title}</div>
          <div style={{ display: "flex", fontSize: 26, color: "#d1fae5", lineHeight: 1.6, maxWidth: 1000 }}>{subtitle}</div>
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 20, color: "#a7f3d0" }}>
          <span>پاسخ‌گویی ۲۴ ساعته · پایگاه دانش اختصاصی · لید و رزرو</span>
          <span style={{ display: "flex", direction: "ltr", color: "#ecfdf5" }}>{`https://${PLATFORM_DOMAIN}`}</span>
        </div>
      </div>
    ),
    imageOptions
  );
}
