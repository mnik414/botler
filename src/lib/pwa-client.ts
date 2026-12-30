// Client-side PWA helpers: browser detection + manual instructions for
// notification permissions / app installation, and VAPID key conversion.

export type BrowserFamily =
  | "ios"
  | "android-chrome"
  | "chrome"
  | "edge"
  | "firefox"
  | "safari"
  | "other";

export function isPwaStandalone(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return (
      window.matchMedia("(display-mode: standalone)").matches ||
      window.matchMedia("(display-mode: minimal-ui)").matches ||
      (window.navigator as any).standalone === true
    );
  } catch {
    return false;
  }
}

export function detectBrowserFamily(userAgent: string, maxTouchPoints = 0): BrowserFamily {
  const ua = String(userAgent || "");
  const isIPadOS = /Macintosh/i.test(ua) && maxTouchPoints > 1;
  if (/iPad|iPhone|iPod/i.test(ua) || isIPadOS) return "ios";
  if (/Edg\//i.test(ua) || /EdgiOS|EdgA/i.test(ua)) return "edge";
  if (/Firefox\//i.test(ua) || /FxiOS/i.test(ua)) return "firefox";
  if (/Android/i.test(ua) && /Chrome\//i.test(ua)) return "android-chrome";
  if (/Chrome\//i.test(ua) || /CriOS/i.test(ua) || /OPR\//i.test(ua)) return "chrome";
  if (/Safari\//i.test(ua)) return "safari";
  return "other";
}

export function browserDisplayName(family: BrowserFamily): string {
  switch (family) {
    case "ios": return "سافاری در iPhone / iPad";
    case "android-chrome": return "کروم در اندروید";
    case "chrome": return "کروم (Chrome)";
    case "edge": return "مایکروسافت اج (Edge)";
    case "firefox": return "فایرفاکس (Firefox)";
    case "safari": return "سافاری (Safari)";
    default: return "مرورگر شما";
  }
}

export interface ManualGuide {
  browserLabel: string;
  steps: string[];
  note?: string;
}

export function notificationBlockedGuide(family: BrowserFamily, opts: { isStandalone?: boolean } = {}): ManualGuide {
  const browserLabel = browserDisplayName(family);
  switch (family) {
    case "chrome":
      return {
        browserLabel,
        steps: [
          "روی آیکون قفل یا «تنظیمات سایت» در سمت چپ نوار آدرس (کنار آدرس botler.help) کلیک کنید.",
          "گزینه «اعلان‌ها» (Notifications) را پیدا کنید و آن را روی «اجازه دادن» (Allow) قرار دهید.",
          "این پنجره را ببندید، صفحه را رفرش کنید و دوباره روی «بررسی مجدد» بزنید.",
        ],
        note: "اگر گزینه‌ای در نوار آدرس ندیدید، آدرس chrome://settings/content/notifications را در مرورگر باز کنید و botler.help را از حالت Block خارج و Allow کنید.",
      };
    case "edge":
      return {
        browserLabel,
        steps: [
          "روی آیکون قفل کنار آدرس botler.help در نوار آدرس کلیک کنید.",
          "وارد «مجوزهای این سایت» (Permissions for this site) شوید و «اعلان‌ها» (Notifications) را روی «اجازه دادن» (Allow) بگذارید.",
          "پنجره را ببندید، صفحه را رفرش کنید و روی «بررسی مجدد» بزنید.",
        ],
        note: "یا در نوار آدرس edge://settings/content/notifications را باز کنید و botler.help را Allow کنید.",
      };
    case "firefox":
      return {
        browserLabel,
        steps: [
          "روی آیکون قفل یا سپر کنار آدرس botler.help کلیک کنید و «مجوزها» / «Clear permission» را باز کنید.",
          "در بخش «اعلان‌ها» (Notifications)، گزینه مسدودسازی این سایت را بردارید و «اجازه دادن» را انتخاب کنید.",
          "صفحه را رفرش کنید و دوباره روی «بررسی مجدد» بزنید.",
        ],
        note: "اگر لازم بود، از منوی Firefox وارد Settings → Privacy & Security → Permissions → Notifications شوید و botler.help را Allow کنید.",
      };
    case "android-chrome":
      return {
        browserLabel,
        steps: [
          "روی آیکون قفل کنار آدرس سایت در کروم اندروید ضربه بزنید.",
          "وارد «تنظیمات سایت» (Site settings) → «اعلان‌ها» (Notifications) شوید و «اجازه دادن» (Allow) را انتخاب کنید.",
          "به باتلر برگردید و روی «بررسی مجدد» بزنید.",
        ],
        note: "یا از منوی سه‌نقطه کروم وارد Settings → Site settings → Notifications شوید و botler.help را Allow کنید.",
      };
    case "safari":
      return {
        browserLabel,
        steps: [
          "در منوی Safari گزینه Settings (یا Preferences) را باز کنید.",
          "وارد تب Websites → Notifications شوید و کنار botler.help گزینه Allow را انتخاب کنید.",
          "به باتلر برگردید و روی «بررسی مجدد» بزنید.",
        ],
        note: "اگر سافاری در تنظیمات سیستم هم اعلان را مسدود کرده باشد، در System Settings → Notifications → Safari اجازه نمایش اعلان را فعال کنید.",
      };
    case "ios":
      return {
        browserLabel,
        steps: opts.isStandalone
          ? [
              "برنامه تنظیمات iPhone/iPad (Settings) را باز کنید.",
              "وارد بخش Notifications → «باتلر» (Botler) شوید.",
              "گزینه «Allow Notifications» را فعال کنید.",
              "به برنامه باتلر برگردید و روی «بررسی مجدد» بزنید.",
            ]
          : [
              "اعلان‌های وب در iPhone/iPad فقط برای باتلرِ نصب‌شده روی صفحه اصلی کار می‌کنند (iOS 16.4 به بعد).",
              "در Safari روی دکمه اشتراک‌گذاری (Share) بزنید و «Add to Home Screen» را انتخاب کنید.",
              "برنامه باتلر را از صفحه اصلی باز کنید و از همان‌جا اعلان‌ها را فعال کنید.",
            ],
        note: "اگر قبلاً نصب کرده‌اید، برنامه را از صفحه اصلی باز کنید؛ سپس در Settings → Notifications → باتلر گزینه Allow Notifications را روشن کنید.",
      };
    default:
      return {
        browserLabel,
        steps: [
          "تنظیمات مرورگر خود را باز کنید و بخش Site settings / Permissions → Notifications را پیدا کنید.",
          "برای سایت botler.help گزینه Allow (اجازه دادن) را انتخاب کنید.",
          "صفحه را رفرش کنید و روی «بررسی مجدد» بزنید.",
        ],
      };
  }
}

export function installGuide(family: BrowserFamily): ManualGuide {
  const browserLabel = browserDisplayName(family);
  switch (family) {
    case "chrome":
      return {
        browserLabel,
        steps: [
          "در نوار آدرس کروم، آیکون نصب برنامه (مانیتور با فلش رو به پایین) را کنار آدرس botler.help کلیک کنید.",
          "روی «نصب» (Install) بزنید؛ باتلر به‌صورت یک برنامه مستقل باز می‌شود.",
        ],
        note: "اگر آیکون را نمی‌بینید، از منوی سه‌نقطه کروم گزینه Install app / Save and share → Install page as app را انتخاب کنید.",
      };
    case "edge":
      return {
        browserLabel,
        steps: [
          "در نوار آدرس Edge روی آیکون نصب برنامه (App available) کلیک کنید.",
          "روی «نصب» (Install) بزنید.",
        ],
        note: "یا از منوی سه‌نقطه Edge وارد Apps → Install this site as an app شوید.",
      };
    case "android-chrome":
      return {
        browserLabel,
        steps: [
          "از منوی سه‌نقطه کروم گزینه «افزودن به صفحه اصلی» (Add to Home screen) یا «نصب برنامه» (Install app) را بزنید.",
          "نام باتلر را تأیید کنید؛ آیکون برنامه روی صفحه اصلی ساخته می‌شود.",
        ],
      };
    case "ios":
      return {
        browserLabel,
        steps: [
          "در Safari روی دکمه اشتراک‌گذاری (Share) در پایین صفحه بزنید.",
          "گزینه «Add to Home Screen» را انتخاب کنید و روی Add بزنید.",
          "باتلر را از آیکون روی صفحه اصلی باز کنید تا اعلان‌ها هم فعال شوند.",
        ],
        note: "اعلان‌های وب در iOS فقط در حالت نصب‌شده روی صفحه اصلی پشتیبانی می‌شوند (iOS 16.4 به بعد).",
      };
    case "firefox":
      return {
        browserLabel,
        steps: [
          "در فایرفاکس اندروید از منوی مرورگر گزینه Install را انتخاب کنید.",
          "در نسخه دسکتاپ، برای نصب PWA از کروم یا Edge استفاده کنید یا سایت را در مرورگر باز نگه دارید.",
        ],
      };
    case "safari":
      return {
        browserLabel,
        steps: [
          "در Safari نسخه macOS از منوی File گزینه «Add to Dock» را انتخاب کنید.",
          "سپس باتلر را از Dock یا Launchpad باز کنید.",
        ],
      };
    default:
      return {
        browserLabel,
        steps: [
          "از منوی مرورگر خود گزینه Install app یا Add to Home Screen را پیدا کنید.",
          "باتلر را نصب کنید تا مثل یک برنامه مستقل باز شود.",
        ],
      };
  }
}

export function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(base64);
  const output = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) output[i] = raw.charCodeAt(i);
  return output;
}
