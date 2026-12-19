// Single source of branding / contact / platform identity constants (D-08).
export const PLATFORM_NAME = "باتلر";
export const PLATFORM_NAME_EN = "Botler";
export const PLATFORM_BRAND = "باتلر (Botler)";
export const PLATFORM_DOMAIN = "botler.help";
export const PLATFORM_TAGLINE = "منشی هوشمند کسب‌وکارها";
export const PLATFORM_META_TITLE = "باتلر (Botler) | منشی هوشمند هوش مصنوعی کسب‌وکارها";
export const PLATFORM_META_DESCRIPTION = "باتلر پلتفرم چندمستاجری ساخت و مدیریت منشی‌های هوش مصنوعی اختصاصی برای کسب‌وکارهاست: پاسخ‌گویی ۲۴ ساعته، پایگاه دانش، لید، رزرو و پشتیبانی سریع.";
export const SUPPORT_EMAIL = "support@botler.help";
export const SUPPORT_PHONE = "۰۲۱-۹۱۰۰۲۰۳۰";
export const SUPPORT_ADDRESS = "تهران";
export const LOGO_PATH = "/brand/botler-mark.svg";
export const LOGO_HORIZONTAL_LIGHT = "/brand/botler-logo-horizontal-light.svg";
export const LOGO_HORIZONTAL_DARK = "/brand/botler-logo-horizontal-dark.svg";
export const OG_IMAGE_PATH = "/og/og-default.png";
export const DEFAULT_BASE_URL = "https://botler.help";

// Canonical public site origin. NEXT_PUBLIC_SITE_URL is the primary setting;
// NEXT_PUBLIC_BASE_URL is kept as a backward-compatible alias.
export function readRuntimeEnv(name: string): string {
  // Dynamic property access prevents Next.js from inlining NEXT_PUBLIC_* at
  // build time for server-side code, so runtime (deployment/test) values win.
  const env = process.env as Record<string, string | undefined>;
  return env[name] || "";
}

export function getSiteUrl(): string {
  const configured = (readRuntimeEnv("NEXT_PUBLIC_SITE_URL") || readRuntimeEnv("NEXT_PUBLIC_BASE_URL") || DEFAULT_BASE_URL).trim();
  const withProtocol = /^https?:\/\//i.test(configured) ? configured : `https://${configured}`;
  return withProtocol.replace(/\/+$/, "");
}
