// Single source of truth for the widget embed snippet (Dashboard, onboarding,
// admin, docs and widget demo all use this generator).
import { LAUNCHER_STYLES, type LauncherStyle } from "@/lib/avatar/config";

export const WIDGET_VERSION = "3.4.2";
export const WIDGET_CONTENT_HASH = "c77f33c28e";
export const WIDGET_FILE = `widget-c77f33c28e.js`;
// Legacy content-hashed loader URLs that customers may already have installed.
export const LEGACY_WIDGET_FILES = ["widget-c62f91e81d.js","widget-05489a9749.js","widget-9efbdece70.js","widget-7984c7e6a1.js","widget-2a110963f9.js","widget-eec81eaaf4.js","widget-517d840926.js","widget-1d46821a73.js","widget-cb02be1ab3.js","widget-a396ac8b03.js","widget-3c96a1c87a.js","widget-ba0ca711ac.js","widget-08f7744f6f.js","widget-1ca970c7ee.js","widget-cfc11b7d3d.js","widget-cda450b711.js","widget-f7e63dbd3e.js","widget-dd00c992d1.js","widget-bf73955b28.js","widget-b016bed5b2.js","widget-11fda63565.js","widget-ad0cd69949.js","widget-7dc4a9c867.js","widget-3e426bc709.js","widget-7cde2e3a86.js","widget-9c2b9a1d0e.js","widget-4cccb766d2.js","widget-22943def3f.js","widget-52788b92e0.js","widget-572c151bfa.js","widget-7eb5b2240c.js","widget-eab8c2c4a3.js","widget-8b534d7931.js","widget-e72a308370.js","widget-c96d984a2d.js","widget-043cee643a.js","widget-0bf7350c34.js","widget-67b5d0514e.js","widget-5bfc86a1f8.js","widget-d345ef4699.js","widget-15caa099cf.js","widget-8c265ad596.js"];

export interface WidgetSnippetOptions {
  origin: string;
  tenantId: string;
  accentColor?: string;
  position?: "left" | "right";
  launcherStyle?: LauncherStyle;
  smartPlacementEnabled?: boolean;
  smartPlacementMode?: "smooth" | "hide";
  bubbleText?: string;
  logoUrl?: string;
  name?: string;
  fontFamily?: string;
  fontUrl?: string;
}

function sanitizeComment(name?: string): string {
  return (name || "").replace(/--/g, "-").replace(/[<>]/g, "").slice(0, 80);
}

export function buildWidgetSnippet(opts: WidgetSnippetOptions): string {
  const origin = (opts.origin || "").replace(/\/+$/, "");
  const accent = opts.accentColor && /^#[0-9a-fA-F]{3,8}$/.test(opts.accentColor) ? opts.accentColor : "#10b981";
  const config: Record<string, any> = {
    tenantId: opts.tenantId,
    accentColor: accent,
    position: opts.position === "right" ? "right" : "left",
  };
  if ((LAUNCHER_STYLES as readonly string[]).includes(opts.launcherStyle || "")) config.launcherStyle = opts.launcherStyle;
  if (opts.smartPlacementEnabled === true) {
    config.smartPlacementEnabled = true;
    config.smartPlacementMode = opts.smartPlacementMode === "hide" ? "hide" : "smooth";
  }
  if (opts.bubbleText) config.bubbleText = String(opts.bubbleText).slice(0, 80);
  if (opts.logoUrl && /^(https:\/\/|data:image\/)/.test(opts.logoUrl)) config.logoUrl = opts.logoUrl;
  const fontFamily = typeof opts.fontFamily === "string" ? opts.fontFamily.trim() : "";
  if (fontFamily && /^[a-zA-Z0-9 _-]{1,80}$/.test(fontFamily)) config.fontFamily = fontFamily;
  const fontUrl = typeof opts.fontUrl === "string" ? opts.fontUrl.trim() : "";
  if (fontUrl && /^https?:\/\/[^\s"'<>]{1,500}$/i.test(fontUrl)) config.fontUrl = fontUrl;
  return `<!-- Botler widget${opts.name ? ` for ${sanitizeComment(opts.name)}` : ""} (v${WIDGET_VERSION}) -->
<script>
  window.AIReceptionist = window.AIReceptionist || {
    _q: [],
    init: function (o) { (this._q = this._q || []).push(o); if (this.__ready && this._init) this._init(o); },
    open: function () { (this._q = this._q || []).push({ __open: true }); if (this.__ready && this._open) this._open(); },
    close: function () { (this._q = this._q || []).push({ __close: true }); if (this.__ready && this._close) this._close(); }
  };
</script>
<script src="${origin}/${WIDGET_FILE}?v=${WIDGET_VERSION}" async></script>
<script>
  AIReceptionist.init(${JSON.stringify(config)});
</script>`;
}

// Integration instructions block reused by dashboard/docs.
export const WIDGET_INTEGRATION_GUIDE = {
  wordpress:
    "وردپرس: افزونه «Insert Headers and Footers» یا «WPCode» را نصب کنید و این کد را در بخش Footer (یا Header) قرار دهید. اگر قالب از قابلیت Custom Code/WPCode استفاده می‌کند، اسنیپت را در Footer وارد کنید.",
  shopify:
    "Shopify: پیشخوان → Online Store → Themes → Edit code → theme.liquid → قبل از تگ </body> کد را قرار دهید و ذخیره کنید.",
  wix:
    "Wix: Settings → Custom Code → Add Custom Code → Paste snippet in <body> (All pages) و Apply را بزنید.",
  gtm:
    "Google Tag Manager: Tag جدید از نوع Custom HTML → کد را Paste کنید → Trigger: All Pages.",
  spa:
    "سایت‌های SPA (React/Vue): کد را یک‌بار در index.html قرار دهید؛ اسکریپت idempotent است و در مسیرهای مختلف دوباره ساخته نمی‌شود.",
};
