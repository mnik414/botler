"use client";
import { useEffect } from "react";
import Link from "next/link";
import { RefreshCw, Home, MessageCircle } from "lucide-react";

// Route-level error boundary (500). Keeps navigation usable and does not leak
// error details to visitors.
export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error("Route error", error?.digest || error?.message);
  }, [error]);
  return (
    <div id="main-content" dir="rtl" className="min-h-screen grid place-items-center bg-background p-6 text-center">
      <title>خطای سرور | باتلر (Botler)</title>
      <div className="max-w-lg space-y-5">
        <img src="/illustrations/error-500.svg" alt="" width={320} height={220} className="mx-auto w-[260px] sm:w-[320px] h-auto" />
        <div>
          <div className="text-sm font-semibold text-destructive mb-1">خطای ۵۰۰</div>
          <h1 className="text-2xl font-black">مشکلی در سرور پیش آمد</h1>
          <p className="text-sm text-muted-foreground leading-7 mt-2">
            درخواست شما انجام نشد. لطفاً چند لحظه دیگر دوباره تلاش کنید. اگر مشکل ادامه داشت با پشتیبانی باتلر در تماس باشید.
          </p>
        </div>
        <div className="flex flex-wrap gap-2 justify-center">
          <button onClick={() => reset()} className="inline-flex items-center gap-2 rounded-lg bg-primary text-primary-foreground px-4 py-2 text-sm font-medium hover:opacity-90">
            <RefreshCw className="size-4" /> تلاش مجدد
          </button>
          <Link href="/" className="inline-flex items-center gap-2 rounded-lg border px-4 py-2 text-sm font-medium hover:bg-accent">
            <Home className="size-4" /> صفحه اصلی
          </Link>
          <Link href="/contact" className="inline-flex items-center gap-2 rounded-lg border px-4 py-2 text-sm font-medium hover:bg-accent">
            <MessageCircle className="size-4" /> تماس با پشتیبانی
          </Link>
        </div>
      </div>
    </div>
  );
}
