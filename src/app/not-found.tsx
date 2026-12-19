import Link from "next/link";
import type { Metadata } from "next";
import { BotlerLogo } from "@/components/brand/botler-logo";
import { Home, Search, MessageCircle, ArrowLeft } from "lucide-react";

export const metadata: Metadata = {
  title: "صفحه پیدا نشد",
  robots: { index: false, follow: false },
};

export default function NotFound() {
  return (
    <div dir="rtl" className="min-h-screen flex flex-col bg-background">
      <header className="border-b">
        <div className="container mx-auto max-w-5xl px-4 h-16 flex items-center justify-between">
          <BotlerLogo />
          <Link href="/" className="text-sm text-muted-foreground hover:text-foreground">بازگشت به خانه</Link>
        </div>
      </header>
      <main id="main-content" className="flex-1 grid place-items-center p-6 text-center">
        <div className="max-w-lg space-y-5">
          <img src="/illustrations/error-404.svg" alt="" width={320} height={220} className="mx-auto w-[260px] sm:w-[320px] h-auto" />
          <div>
            <div className="text-sm font-semibold text-primary mb-1">خطای ۴۰۴</div>
            <h1 className="text-2xl font-black">این صفحه پیدا نشد</h1>
            <p className="text-sm text-muted-foreground leading-7 mt-2">
              ممکن است آدرس اشتباه باشد، صفحه جابه‌جا شده باشد یا کسب‌وکار موردنظر هنوز منتشر نشده باشد. از مسیرهای زیر ادامه دهید.
            </p>
          </div>
          <div className="flex flex-wrap gap-2 justify-center">
            <Link href="/" className="inline-flex items-center gap-2 rounded-lg bg-primary text-primary-foreground px-4 py-2 text-sm font-medium hover:opacity-90">
              <Home className="size-4" /> صفحه اصلی
            </Link>
            <Link href="/pricing" className="inline-flex items-center gap-2 rounded-lg border px-4 py-2 text-sm font-medium hover:bg-accent">
              پلن‌ها و قیمت‌ها
            </Link>
            <Link href="/marketplace" className="inline-flex items-center gap-2 rounded-lg border px-4 py-2 text-sm font-medium hover:bg-accent">
              <Search className="size-4" /> بازار کسب‌وکارها
            </Link>
            <Link href="/contact" className="inline-flex items-center gap-2 rounded-lg border px-4 py-2 text-sm font-medium hover:bg-accent">
              <MessageCircle className="size-4" /> تماس با پشتیبانی
            </Link>
          </div>
          <p className="text-xs text-muted-foreground">اگر فکر می‌کنید این یک خطای فنی است، با پشتیبانی باتلر تماس بگیرید.</p>
        </div>
      </main>
    </div>
  );
}
