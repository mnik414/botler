import Link from "next/link";
import { Store, ArrowRight } from "lucide-react";

export default function NotFound() {
  return (
    <div dir="rtl" className="min-h-screen grid place-items-center bg-background p-6 text-center">
      <div className="max-w-md space-y-4">
        <div className="size-16 mx-auto rounded-2xl bg-muted text-muted-foreground grid place-items-center"><Store className="size-8" /></div>
        <h1 className="text-2xl font-bold">صفحه مورد نظر پیدا نشد</h1>
        <p className="text-sm text-muted-foreground">ممکن است این کسب‌وکار وجود نداشته باشد یا آدرس تغییر کرده باشد.</p>
        <div className="flex gap-2 justify-center">
          <Link href="/" className="inline-flex items-center gap-2 rounded-lg bg-primary text-primary-foreground px-4 py-2 text-sm">صفحه اصلی <ArrowRight className="size-4" /></Link>
          <Link href="/?view=marketplace" className="inline-flex items-center gap-2 rounded-lg border px-4 py-2 text-sm">بازار کسب‌وکارها</Link>
        </div>
      </div>
    </div>
  );
}
