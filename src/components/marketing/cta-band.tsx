import Link from "next/link";
import { ArrowLeft, Sparkles } from "lucide-react";

export function CtaBand({ title = "آماده ساخت منشی هوشمند کسب‌وکار خود هستید؟", desc = "ثبت‌نام رایگان است؛ منشی خود را بسازید، دانش کسب‌وکار را وارد کنید و ویجت را روی سایت قرار دهید." }: { title?: string; desc?: string }) {
  return (
    <section className="container mx-auto max-w-6xl px-4 pb-16 pt-4" aria-label="دعوت به اقدام">
      <div className="rounded-3xl bg-gradient-to-l from-primary to-teal-600 text-primary-foreground p-8 md:p-12 text-center shadow-lg">
        <Sparkles className="size-8 mx-auto mb-3" />
        <h2 className="text-2xl md:text-3xl font-black">{title}</h2>
        <p className="opacity-90 max-w-2xl mx-auto leading-8 mt-3">{desc}</p>
        <div className="flex flex-col sm:flex-row gap-3 justify-center mt-7">
          <Link href="/signup" className="inline-flex items-center justify-center gap-2 rounded-xl bg-background text-foreground px-5 h-12 text-base font-semibold hover:bg-background/90">
            ساخت منشی رایگان <ArrowLeft className="size-4" />
          </Link>
          <Link href="/pricing" className="inline-flex items-center justify-center rounded-xl border border-white/40 px-5 h-12 text-base font-medium hover:bg-white/10">
            مشاهده پلن‌ها
          </Link>
        </div>
      </div>
    </section>
  );
}

export function PageHero({ eyebrow, title, description }: { eyebrow: string; title: string; description: string }) {
  return (
    <section className="relative overflow-hidden border-b border-border/50" aria-labelledby="page-title">
      <div aria-hidden className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_80%_0%,rgba(16,185,129,.12),transparent_45%)]" />
      <div className="container mx-auto max-w-4xl px-4 py-12 md:py-16 text-center relative">
        <span className="inline-flex items-center gap-1.5 rounded-full border border-primary/25 bg-primary/10 text-primary px-3 py-1 text-xs font-medium">
          <Sparkles className="size-3.5" /> {eyebrow}
        </span>
        <h1 id="page-title" className="text-2xl sm:text-3xl md:text-4xl font-black leading-[1.5] mt-4">{title}</h1>
        <p className="text-muted-foreground leading-8 mt-4 max-w-2xl mx-auto">{description}</p>
      </div>
    </section>
  );
}
