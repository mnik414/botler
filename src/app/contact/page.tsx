import Link from "next/link";
import { MarketingShell } from "@/components/marketing/marketing-shell";
import { PageHero } from "@/components/marketing/cta-band";
import { JsonLd } from "@/components/marketing/json-ld";
import { pageMetadata, breadcrumbLd } from "@/lib/seo";
import { SUPPORT_EMAIL, SUPPORT_PHONE, SUPPORT_ADDRESS, PLATFORM_DOMAIN } from "@/lib/branding";
import { Mail, Phone, MapPin, LifeBuoy, Clock, ArrowLeft } from "lucide-react";

export const metadata = pageMetadata({
  title: "تماس با پشتیبانی باتلر",
  description: "راه‌های ارتباط با تیم پشتیبانی باتلر: ایمیل پشتیبانی، شماره تماس، ثبت تیکت از پنل کسب‌وکار و نکات لازم پیش از تماس برای پیگیری سریع‌تر مشکلات.",
  path: "/contact",
  eyebrow: "تماس با ما",
});

export default function ContactPage() {
  return (
    <MarketingShell>
      <JsonLd data={breadcrumbLd([{ name: "خانه", path: "/" }, { name: "تماس با ما", path: "/contact" }])} />
      <PageHero
        eyebrow="تماس با ما"
        title="با تیم باتلر در ارتباط باشید"
        description="برای سوالات فنی، هماهنگی پلن‌ها، پیگیری پرداخت یا پیشنهاد بهبود محصول می‌توانید از راه‌های زیر با پشتیبانی باتلر تماس بگیرید. مشتریان دارای حساب می‌توانند از بخش پشتیبانی پنل نیز تیکت ثبت کنند."
      />
      <section className="container mx-auto max-w-5xl px-4 py-14" aria-label="راه‌های تماس">
        <div className="grid sm:grid-cols-3 gap-4">
          <div className="rounded-2xl border bg-card p-5">
            <div className="grid place-items-center size-10 rounded-xl bg-primary/10 text-primary mb-3"><Mail className="size-5" /></div>
            <h2 className="font-bold mb-2">ایمیل پشتیبانی</h2>
            <a href={`mailto:${SUPPORT_EMAIL}`} dir="ltr" className="text-sm text-primary hover:underline break-all">{SUPPORT_EMAIL}</a>
            <p className="text-xs text-muted-foreground leading-6 mt-2">برای پیگیری سریع‌تر، ایمیل حساب و شماره فاکتور را در متن پیام بنویسید.</p>
          </div>
          <div className="rounded-2xl border bg-card p-5">
            <div className="grid place-items-center size-10 rounded-xl bg-primary/10 text-primary mb-3"><Phone className="size-5" /></div>
            <h2 className="font-bold mb-2">تماس تلفنی</h2>
            <a href="tel:+982191002030" dir="ltr" className="text-sm text-primary hover:underline">{SUPPORT_PHONE}</a>
            <p className="text-xs text-muted-foreground leading-6 mt-2">در ساعات کاری پاسخ‌گوی همکاران پشتیبانی هستیم؛ پیام‌های خارج از ساعت کاری در اولین فرصت بررسی می‌شوند.</p>
          </div>
          <div className="rounded-2xl border bg-card p-5">
            <div className="grid place-items-center size-10 rounded-xl bg-primary/10 text-primary mb-3"><MapPin className="size-5" /></div>
            <h2 className="font-bold mb-2">نشانی</h2>
            <p className="text-sm text-muted-foreground leading-7">{SUPPORT_ADDRESS}</p>
            <p className="text-xs text-muted-foreground leading-6 mt-2">وب‌سایت رسمی: <span dir="ltr" className="font-mono">https://{PLATFORM_DOMAIN}</span></p>
          </div>
        </div>

        <div className="mt-8 grid md:grid-cols-2 gap-4">
          <div className="rounded-2xl border bg-card p-5">
            <h2 className="font-bold mb-3 flex items-center gap-2"><LifeBuoy className="size-5 text-primary" /> پشتیبانی در پنل کسب‌وکار</h2>
            <p className="text-sm text-muted-foreground leading-7">اگر حساب کاربری دارید، وارد پنل شوید و از بخش «پشتیبانی و تیکت‌ها» یا بخش اعلان‌ها درخواست خود را ثبت کنید. برای مشکلات مربوط به پرداخت، شماره فاکتور و تصویر رسید را همراه درخواست بنویسید.</p>
            <Link href="/login" className="inline-flex items-center gap-1.5 rounded-lg border px-4 py-2 text-sm font-medium hover:bg-accent mt-4">ورود به پنل <ArrowLeft className="size-4" /></Link>
          </div>
          <div className="rounded-2xl border bg-card p-5">
            <h2 className="font-bold mb-3 flex items-center gap-2"><Clock className="size-5 text-primary" /> پیش از تماس</h2>
            <ul className="text-sm text-muted-foreground leading-7 list-disc pr-5 space-y-1">
              <li>نام کسب‌وکار و ایمیل حساب خود را آماده کنید.</li>
              <li>نشانی صفحه یا نام کانال (ویجت، تلگرام، بله) را ذکر کنید.</li>
              <li>در صورت خطای پرداخت، شماره فاکتور را بفرستید؛ هرگز رمز کارت، CVV2 یا کد یک‌بارمصرف را برای هیچ‌کس ارسال نکنید.</li>
              <li>برای راهنمایی سریع‌تر، صفحه سوالات متداول و راهنماها را ببینید.</li>
            </ul>
          </div>
        </div>
      </section>
    </MarketingShell>
  );
}
