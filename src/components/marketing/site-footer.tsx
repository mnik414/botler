import Link from "next/link";
import { BotlerLogo } from "@/components/brand/botler-logo";
import { PLATFORM_NAME, PLATFORM_NAME_EN, SUPPORT_EMAIL, SUPPORT_PHONE, SUPPORT_ADDRESS } from "@/lib/branding";
import { getServerSession } from "@/lib/server-session";
import { homePathForRole } from "@/lib/auth-routes";

const PRODUCT_LINKS = [
  { href: "/features", label: "امکانات" },
  { href: "/how-it-works", label: "نحوه کار" },
  { href: "/pricing", label: "پلن‌ها و قیمت" },
  { href: "/channels", label: "کانال‌ها" },
  { href: "/use-cases", label: "کاربردها" },
  { href: "/marketplace", label: "بازار کسب‌وکارها" },
];
const RESOURCE_LINKS = [
  { href: "/guides", label: "راهنماها و مقالات" },
  { href: "/faq", label: "سوالات متداول" },
  { href: "/about", label: "درباره باتلر" },
  { href: "/contact", label: "تماس با ما" },
];
const LEGAL_LINKS = [
  { href: "/privacy", label: "حریم خصوصی" },
  { href: "/terms", label: "قوانین و شرایط استفاده" },
];

export async function SiteFooter() {
  const session = await getServerSession();
  const panelPath = session ? homePathForRole(session.role) : "/login";
  const panelLabel = session?.role === "super_admin" ? "پنل مدیریت" : session?.role === "operator" ? "پنل اپراتور" : "داشبورد من";
  return (
    <footer className="border-t bg-muted/30 mt-auto">
      <div className="container mx-auto max-w-6xl px-4 py-10 grid gap-8 md:grid-cols-4">
        <div>
          <BotlerLogo showTagline />
          <p className="text-sm text-muted-foreground leading-7 mt-3">
            پلتفرم ایرانی ساخت منشی هوشمند هوش مصنوعی برای کسب‌وکارها؛ پاسخ‌گویی ۲۴ ساعته بر پایه دانش اختصاصی هر کسب‌وکار، با ثبت لید و رزرو و انتقال به اپراتور انسانی.
          </p>
        </div>
        <nav aria-label="لینک‌های محصول">
          <h2 className="font-semibold text-sm mb-3">محصول</h2>
          <ul className="space-y-2 text-sm text-muted-foreground">
            {PRODUCT_LINKS.map((l) => <li key={l.href}><Link href={l.href} className="hover:text-foreground transitions-colors">{l.label}</Link></li>)}
          </ul>
        </nav>
        <nav aria-label="لینک‌های منابع">
          <h2 className="font-semibold text-sm mb-3">منابع و پشتیبانی</h2>
          <ul className="space-y-2 text-sm text-muted-foreground">
            {RESOURCE_LINKS.map((l) => <li key={l.href}><Link href={l.href} className="hover:text-foreground transitions-colors">{l.label}</Link></li>)}
            {LEGAL_LINKS.map((l) => <li key={l.href}><Link href={l.href} className="hover:text-foreground transitions-colors">{l.label}</Link></li>)}
          </ul>
        </nav>
        <div>
          <h2 className="font-semibold text-sm mb-3">تماس با ما</h2>
          <ul className="space-y-2 text-sm text-muted-foreground">
            <li>ایمیل: <a href={`mailto:${SUPPORT_EMAIL}`} className="text-primary hover:underline" dir="ltr">{SUPPORT_EMAIL}</a></li>
            <li>تلفن: <span dir="ltr">{SUPPORT_PHONE}</span></li>
            <li>نشانی: {SUPPORT_ADDRESS}</li>
          </ul>
          <div className="mt-4 flex flex-wrap gap-2">
            {session ? (
              <Link href={panelPath} className="inline-flex items-center rounded-lg bg-primary px-3 py-2 text-xs font-semibold text-primary-foreground hover:opacity-90">
                {panelLabel}{session.name ? ` — ${session.name}` : ""}
              </Link>
            ) : (
              <>
                <Link href="/signup" className="inline-flex items-center rounded-lg bg-primary px-3 py-2 text-xs font-semibold text-primary-foreground hover:opacity-90">ساخت منشی رایگان</Link>
                <Link href="/login" className="inline-flex items-center rounded-lg border px-3 py-2 text-xs font-medium hover:bg-accent">ورود به پنل</Link>
              </>
            )}
          </div>
        </div>
      </div>
      <div className="border-t">
        <div className="container mx-auto max-w-6xl px-4 py-4 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-muted-foreground">
          <span>© ۱۴۰۵ {PLATFORM_NAME} ({PLATFORM_NAME_EN}) — تمام حقوق محفوظ است.</span>
          <span dir="ltr">https://botler.help</span>
        </div>
      </div>
    </footer>
  );
}
