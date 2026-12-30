#!/usr/bin/env node
// Generates raster brand assets (favicons, PWA icons, ICO, default OG image)
// from the original SVG mark in public/brand. Run: node scripts/generate-brand-assets.mjs
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { spawnSync } from "node:child_process";
import sharp from "sharp";

const root = process.cwd();
const pub = path.join(root, "public");
const markSvg = fs.readFileSync(path.join(pub, "brand", "botler-mark.svg"), "utf8");
const gradientBg = `<defs><linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#059669"/><stop offset="1" stop-color="#0d9488"/></linearGradient></defs>`;

async function iconPng(size, opts = {}) {
  const { maskable = false, rounded = true } = opts;
  let svg;
  if (maskable) {
    // Full-bleed gradient background with the mark inside the 80% safe zone.
    const inner = markSvg.replace(/^<svg[^>]*>/, "").replace(/<\/svg>\s*$/, "")
      .replace(/id="bg"/g, 'id="bgm"').replace(/url\(#bg\)/g, 'url(#bgm)');
    const scale = (size * 0.62) / 64;
    const off = (size - 64 * scale) / 2;
    svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">${gradientBg}<rect width="${size}" height="${size}" fill="url(#bg)"/><g transform="translate(${off} ${off}) scale(${scale})"><rect width="64" height="64" rx="16" fill="none"/>${markSvg.replace(/^<svg[^>]*>/, "").replace(/<\/svg>\s*$/, "").replace(/<rect width="64" height="64"[^>]*\/>/, "").replace(/id="bg"/g, 'id="bgI"').replace(/url\(#bg\)/g, 'url(#bgI)').replace(/id="shine"/g, 'id="shineI"').replace(/url\(#shine\)/g, 'url(#shineI)')}</g></svg>`;
  } else {
    const bg = rounded
      ? `<rect width="512" height="512" rx="112" fill="#ffffff"/>`
      : "";
    const inner = markSvg.replace(/^<svg[^>]*>/, "").replace(/<\/svg>\s*$/, "")
      .replace(/id="bg"/g, 'id="bgIcon"').replace(/url\(#bg\)/g, 'url(#bgIcon)')
      .replace(/id="shine"/g, 'id="shineIcon"').replace(/url\(#shine\)/g, 'url(#shineIcon)');
    svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 512 512">${gradientBg}${bg}<g transform="translate(32 32) scale(7)">${inner}</g></svg>`;
  }
  return sharp(Buffer.from(svg)).png().toBuffer();
}

async function main() {
  const sizes = { 16: "favicon-16x16.png", 32: "favicon-32x32.png", 48: "favicon-48x48.png", 180: "apple-touch-icon.png", 192: "android-chrome-192x192.png", 512: "android-chrome-512x512.png" };
  const png16 = await iconPng(16);
  const png32 = await iconPng(32);
  const png48 = await iconPng(48);
  for (const [size, name] of Object.entries(sizes)) {
    const n = Number(size);
    const buf = n === 16 ? png16 : n === 32 ? png32 : n === 48 ? png48 : await iconPng(n);
    fs.writeFileSync(path.join(pub, name), buf);
  }
  const maskable = await iconPng(512, { maskable: true });
  fs.writeFileSync(path.join(pub, "maskable-icon-512x512.png"), maskable);

  // Multi-size ICO containing PNG entries (16, 32, 48)
  const entries = [[16, png16], [32, png32], [48, png48]];
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); header.writeUInt16LE(1, 2); header.writeUInt16LE(entries.length, 4);
  const dirs = [];
  let offset = 6 + 16 * entries.length;
  for (const [size, buf] of entries) {
    const d = Buffer.alloc(16);
    d.writeUInt8(size >= 256 ? 0 : size, 0);
    d.writeUInt8(size >= 256 ? 0 : size, 1);
    d.writeUInt8(0, 2); d.writeUInt8(0, 3);
    d.writeUInt16LE(1, 4); d.writeUInt16LE(32, 6);
    d.writeUInt32LE(buf.length, 8); d.writeUInt32LE(offset, 12);
    offset += buf.length;
    dirs.push(d);
  }
  fs.writeFileSync(path.join(pub, "favicon.ico"), Buffer.concat([header, ...dirs, ...entries.map(([, b]) => b)]));

  // Web manifest
  fs.writeFileSync(path.join(pub, "site.webmanifest"), JSON.stringify({
    name: "باتلر | منشی هوشمند کسب‌وکارها",
    short_name: "باتلر",
    description: "اپلیکیشن مدیران کسب‌وکار باتلر برای مدیریت گفتگوها، منشی هوشمند و اعلان‌ها",
    lang: "fa",
    dir: "rtl",
    start_url: "/app/login",
    scope: "/",
    display: "standalone",
    background_color: "#ffffff",
    theme_color: "#059669",
    icons: [
      { src: "/android-chrome-192x192.png", sizes: "192x192", type: "image/png" },
      { src: "/android-chrome-512x512.png", sizes: "512x512", type: "image/png" },
      { src: "/maskable-icon-512x512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  }, null, 2) + "\n");

  // Default Persian OG image rendered with the bundled Vazirmatn font in Chrome.
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "botler-og-"));
  const fontUrl = "file://" + path.join(pub, "fonts", "Vazirmatn-Bold.ttf");
  const html = `<!doctype html><html lang="fa" dir="rtl"><head><meta charset="utf-8"><style>
@font-face{font-family:Vazirmatn;src:url("${fontUrl}") format("truetype");font-weight:800}
*{box-sizing:border-box;margin:0;padding:0}
html,body{width:1200px;height:630px;overflow:hidden}
body{font-family:Vazirmatn,sans-serif;background:linear-gradient(135deg,#052e2b 0%,#064e3b 48%,#0f766e 100%);color:#fff;position:relative}
.grid{position:absolute;inset:0;background-image:radial-gradient(rgba(255,255,255,.10) 1.2px,transparent 1.2px);background-size:32px 32px}
.glow{position:absolute;width:520px;height:520px;border-radius:50%;filter:blur(10px);opacity:.28}
.g1{left:-130px;top:-140px;background:#34d399}.g2{right:-120px;bottom:-180px;background:#14b8a6}
.wrap{position:relative;height:100%;padding:72px 80px;display:flex;flex-direction:column;justify-content:space-between}
.brand{display:flex;align-items:center;gap:20px}
.mark{width:96px;height:96px;border-radius:26px;background:linear-gradient(135deg,#10b981,#0d9488);display:flex;align-items:center;justify-content:center;box-shadow:0 20px 60px rgba(0,0,0,.28)}
.mark svg{width:70px;height:70px}
.brand-name{font-size:56px;font-weight:800;line-height:1}.brand-sub{font-size:22px;color:#a7f3d0;margin-top:8px;letter-spacing:1px}
h1{font-size:62px;line-height:1.35;font-weight:800;max-width:980px}
h1 span{color:#6ee7b7}
.footer{display:flex;align-items:center;justify-content:space-between;font-size:24px;color:#d1fae5}
.pill{border:2px solid rgba(167,243,208,.45);border-radius:999px;padding:12px 26px;background:rgba(6,78,59,.5)}
.domain{font-family:Vazirmatn,sans-serif;direction:ltr;font-size:26px;color:#ecfdf5;letter-spacing:.5px}
</style></head><body><div class="grid"></div><div class="glow g1"></div><div class="glow g2"></div>
<div class="wrap">
 <div class="brand"><div class="mark"><svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg">${markSvg.replace(/^<svg[^>]*>/, "").replace(/<\/svg>\s*$/, "").replace(/id="bg"/g, 'id="bgOG"').replace(/url\(#bg\)/g, 'url(#bgOG)').replace(/id="shine"/g, 'id="shineOG"').replace(/url\(#shine\)/g, 'url(#shineOG)')}</svg></div>
 <div><div class="brand-name">باتلر</div><div class="brand-sub">Botler · botler.help</div></div></div>
 <h1>منشی هوشمند <span>هوش مصنوعی</span><br>اختصاصی برای کسب‌وکار شما</h1>
 <div class="footer"><div class="pill">پاسخ‌گویی ۲۴ ساعته · پایگاه دانش اختصاصی · لید و رزرو</div><div class="domain">https://botler.help</div></div>
</div></body></html>`;
  const htmlPath = path.join(tmp, "og.html");
  const pngPath = path.join(pub, "og", "og-default.png");
  fs.mkdirSync(path.dirname(pngPath), { recursive: true });
  fs.writeFileSync(htmlPath, html);
  const chrome = process.env.CHROME_BIN || "google-chrome";
  const shot = spawnSync(chrome, [
    "--headless=new", "--no-sandbox", "--disable-gpu", "--hide-scrollbars", "--force-device-scale-factor=1",
    `--user-data-dir=${path.join(tmp, "profile")}`, "--window-size=1200,630", "--screenshot=" + pngPath,
    "file://" + htmlPath,
  ], { encoding: "utf8" });
  if (shot.status !== 0 || !fs.existsSync(pngPath)) {
    throw new Error("OG screenshot failed: " + (shot.stderr || shot.stdout));
  }
  const meta = await sharp(pngPath).metadata();
  if (meta.width !== 1200 || meta.height !== 630) {
    // Crop/pad exact dimensions if headless chrome produced a different viewport.
    await sharp(pngPath).resize(1200, 630, { fit: "cover" }).png().toFile(pngPath + ".tmp");
    fs.renameSync(pngPath + ".tmp", pngPath);
  }
  // Recompress to keep repo small
  const optimized = await sharp(pngPath).png({ compressionLevel: 9, palette: false }).toBuffer();
  fs.writeFileSync(pngPath, optimized);
  fs.rmSync(tmp, { recursive: true, force: true });
  console.log("brand assets generated:", Object.keys(sizes).length + 3, "files + og-default.png");
}
main().catch((e) => { console.error(e); process.exit(1); });
