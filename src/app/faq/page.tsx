import Link from "next/link";
import { MarketingShell } from "@/components/marketing/marketing-shell";
import { PageHero, CtaBand } from "@/components/marketing/cta-band";
import { JsonLd } from "@/components/marketing/json-ld";
import { MARKETING_FAQS } from "@/lib/content/marketing";
import { pageMetadata, breadcrumbLd, faqLd } from "@/lib/seo";

export const metadata = pageMetadata({
  title: "سوالات متداول باتلر",
  description: "پاسخ سوالات متداول درباره منشی هوشمند باتلر: نحوه ساخت منشی، پایگاه دانش، اتصال ویجت و پیام‌رسان‌ها، پرداخت کارت‌به‌کارت، حریم خصوصی و تغییر پلن اشتراک.",
  path: "/faq",
  eyebrow: "سوالات متداول",
});

export default function FaqPage() {
  return (
    <MarketingShell>
      <JsonLd data={[breadcrumbLd([{ name: "خانه", path: "/" }, { name: "سوالات متداول", path: "/faq" }]), faqLd(MARKETING_FAQS)]} />
      <PageHero
        eyebrow="سوالات متداول"
        title="پاسخ پرسش‌های رایج درباره منشی هوشمند باتلر"
        description="اگر پاسخ سوال خود را اینجا پیدا نکردید، از طریق صفحه تماس با ما یا بخش پشتیبانی پنل با تیم باتلر در ارتباط باشید."
      />
      <section className="container mx-auto max-w-3xl px-4 py-14" aria-label="سوالات متداول">
        <div className="space-y-3">
          {MARKETING_FAQS.map((f, i) => (
            <details key={i} className="group rounded-xl border bg-card p-4 open:shadow-sm" open={i === 0}>
              <summary className="cursor-pointer list-none font-semibold text-sm sm:text-base flex items-center justify-between gap-3">
                {f.q}
                <span aria-hidden className="text-primary text-lg leading-none group-open:rotate-45 transition-transform">+</span>
              </summary>
              <p className="text-sm sm:text-base text-muted-foreground leading-8 mt-3">{f.a}</p>
            </details>
          ))}
        </div>
        <div className="mt-8 rounded-2xl border bg-card p-5 text-center">
          <h2 className="font-bold mb-2">پاسخ سوال خود را پیدا نکردید؟</h2>
          <p className="text-sm text-muted-foreground leading-7">صفحه تماس با ما راه‌های ارتباط با پشتیبانی باتلر را نشان می‌دهد. اگر حساب دارید، می‌توانید از بخش پشتیبانی پنل تیکت ثبت کنید.</p>
          <Link href="/contact" className="inline-flex items-center rounded-lg border px-4 py-2 text-sm font-medium hover:bg-accent mt-4">تماس با پشتیبانی</Link>
        </div>
      </section>
      <CtaBand />
    </MarketingShell>
  );
}
