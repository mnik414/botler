import Image from "next/image";
import Link from "next/link";
import { MarketingShell } from "@/components/marketing/marketing-shell";
import { PageHero, CtaBand } from "@/components/marketing/cta-band";
import { JsonLd } from "@/components/marketing/json-ld";
import { MARKETING_CHANNELS } from "@/lib/content/marketing";
import { pageMetadata, breadcrumbLd } from "@/lib/seo";
import { ShieldCheck, Clock, CheckCircle2, ArrowLeft } from "lucide-react";

export const metadata = pageMetadata({
  title: "کانال‌های اتصال منشی هوشمند",
  description: "اتصال منشی هوشمند باتلر به ویجت وب‌سایت، تلگرام، بله مسنجر و کانال‌های اینستاگرام و واتساپ بیزینس با اعتبارنامه Meta؛ یک دانش مشترک برای همه کانال‌های مشتریان شما.",
  path: "/channels",
  eyebrow: "کانال‌ها",
});

export default function ChannelsPage() {
  return (
    <MarketingShell>
      <JsonLd data={breadcrumbLd([{ name: "خانه", path: "/" }, { name: "کانال‌ها", path: "/channels" }])} />
      <PageHero
        eyebrow="کانال‌ها"
        title="منشی هوشمند باتلر روی کانال‌های مشتریان شما"
        description="یک پایگاه دانش مشترک و یک پنل واحد برای گفتگوها؛ چه مشتری در ویجت سایت شما پیام بدهد، چه در تلگرام یا بله مسنجر. اتصال هر کانال پیش از فعال‌سازی اعتبارسنجی می‌شود."
      />
      <section className="container mx-auto max-w-6xl px-4 py-14" aria-label="فهرست کانال‌ها">
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {MARKETING_CHANNELS.map((c) => (
            <article key={c.id} className="rounded-2xl border bg-card p-5 flex gap-4">
              <Image src={c.image} alt={`نشان ${c.name}`} width={48} height={48} unoptimized className="rounded-xl shrink-0" />
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="font-bold">{c.name}</h2>
                  <span className="rounded-full border bg-muted/60 px-2 py-0.5 text-[10px] text-muted-foreground">{c.status}</span>
                </div>
                <p className="text-sm text-muted-foreground leading-7 mt-2">{c.desc}</p>
              </div>
            </article>
          ))}
        </div>
      </section>
      <section className="border-y bg-muted/30" aria-labelledby="channels-security-title">
        <div className="container mx-auto max-w-5xl px-4 py-14 grid md:grid-cols-3 gap-4">
          <div className="rounded-2xl border bg-card p-5">
            <ShieldCheck className="size-6 text-primary mb-3" />
            <h2 id="channels-security-title" className="font-bold mb-2 text-sm">اعتبارسنجی پیش از اتصال</h2>
            <p className="text-sm text-muted-foreground leading-7">پیش از نمایش وضعیت «متصل»، توکن یا اعتبارنامه کانال بررسی و وب‌هوک تنظیم می‌شود. خطاها با پیام روشن نمایش داده می‌شوند و اتصال ناقص فعال نمی‌شود.</p>
          </div>
          <div className="rounded-2xl border bg-card p-5">
            <CheckCircle2 className="size-6 text-primary mb-3" />
            <h2 className="font-bold mb-2 text-sm">پاسخ‌گویی ایمن وب‌هوک</h2>
            <p className="text-sm text-muted-foreground leading-7">امضای وب‌هوک روی بدنه خام درخواست بررسی می‌شود، رویدادهای تکراری با شناسه یکتا تشخیص داده می‌شوند و خطاهای ارسال با تلاش مجدد و هشدار مدیریت می‌شوند.</p>
          </div>
          <div className="rounded-2xl border bg-card p-5">
            <Clock className="size-6 text-primary mb-3" />
            <h2 className="font-bold mb-2 text-sm">تحویل یکپارچه به اپراتور</h2>
            <p className="text-sm text-muted-foreground leading-7">گفتگوی منتقل‌شده به اپراتور در پنل نمایش داده می‌شود و پاسخ اپراتور از همان کانال پیام‌رسان یا ویجت برای مشتری ارسال می‌شود.</p>
          </div>
        </div>
      </section>
      <section className="container mx-auto max-w-4xl px-4 py-12">
        <h2 className="text-xl font-black text-center mb-4">راهنمای اتصال کانال‌ها</h2>
        <div className="flex flex-col sm:flex-row gap-3 justify-center">
          <Link href="/guides/connect-bot-to-bale-telegram" className="inline-flex items-center justify-center gap-1.5 rounded-xl border px-4 py-3 text-sm font-medium hover:bg-accent">
            اتصال به تلگرام و بله <ArrowLeft className="size-4" />
          </Link>
          <Link href="/guides/add-ai-chatbot-to-website" className="inline-flex items-center justify-center gap-1.5 rounded-xl border px-4 py-3 text-sm font-medium hover:bg-accent">
            نصب ویجت روی وب‌سایت <ArrowLeft className="size-4" />
          </Link>
        </div>
      </section>
      <CtaBand />
    </MarketingShell>
  );
}
