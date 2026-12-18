// Single source of truth for plans, tax and billing cycle constants (D-07).
export const SELF_SERVE_PLANS = ["starter", "growth", "business"] as const;
export type SelfServePlanCode = (typeof SELF_SERVE_PLANS)[number];
export const TAX_RATE = 0.09;
export const CYCLE_MONTHS: Record<string, number> = { monthly: 1, quarterly: 3, yearly: 12 };
// Yearly = 10 months charged (2 free), quarterly = 3 months charged
export const CYCLE_MONTHS_CHARGED: Record<string, number> = { monthly: 1, quarterly: 3, yearly: 10 };
export const OPEN_INVOICE_WINDOW_MS = 30 * 60_000;

export const PLAN_SEED = [
  {
    code: "starter",
    name: "استارتر",
    description: "مناسب کسب‌وکارهای نوپا و کوچک",
    priceMonthly: 290000,
    messageLimit: 1000,
    conversationLimit: 200,
    voiceMinutes: 0,
    tokenLimit: 200000,
    featuresJson: JSON.stringify(["۱ منشی هوشمند", "۱۰۰۰ پیام در ماه", "پشتیبانی وب‌سایت", "۱ کاربر", "گزارش پایه"]),
    popular: false,
  },
  {
    code: "growth",
    name: "گراث",
    description: "برای کسب‌وکارهای در حال رشد",
    priceMonthly: 890000,
    messageLimit: 5000,
    conversationLimit: 1000,
    voiceMinutes: 120,
    tokenLimit: 1200000,
    featuresJson: JSON.stringify(["۱ منشی هوشمند", "۵۰۰۰ پیام در ماه", "پشتیبانی وب و اینستاگرام", "۵ کاربر", "تحلیل گفتگو", "لید خودکار", "۱۲۰ دقیقه تماس صوتی"]),
    popular: true,
  },
  {
    code: "business",
    name: "بیزینس",
    description: "برای کسب‌وکارهای متوسط و بزرگ",
    priceMonthly: 1990000,
    messageLimit: 20000,
    conversationLimit: 5000,
    voiceMinutes: 600,
    tokenLimit: 6000000,
    featuresJson: JSON.stringify(["۳ منشی هوشمند", "۲۰۰۰۰ پیام در ماه", "همه کانال‌ها", "کاربر نامحدود", "تحلیل پیشرفته", "Voice Agent", "API دسترسی", "۶۰۰ دقیقه تماس"]),
    popular: false,
  },
  {
    code: "enterprise",
    name: "سازمانی",
    description: "راهکار اختصاصی برای سازمان‌ها",
    priceMonthly: 4990000,
    messageLimit: 100000,
    conversationLimit: 30000,
    voiceMinutes: 3000,
    tokenLimit: 30000000,
    featuresJson: JSON.stringify(["منشی نامحدود", "پیام نامحدود", "تماس صوتی نامحدود", "سرور اختصاصی", "SLA تضمینی", "پشتیبانی ۲۴/۷", "ادغام سفارشی", "امنیت سازمانی"]),
    popular: false,
  },
];
