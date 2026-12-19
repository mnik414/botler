import type { Metadata } from "next";
import Link from "next/link";
import { db } from "@/lib/db";
import { getBusinessType } from "@/lib/business-types";
import { MarketingShell } from "@/components/marketing/marketing-shell";
import { PageHero } from "@/components/marketing/cta-band";
import { JsonLd } from "@/components/marketing/json-ld";
import { pageMetadata, breadcrumbLd } from "@/lib/seo";
import { Store, MapPin, ArrowLeft, MessageSquare } from "lucide-react";

export const dynamic = "force-dynamic";

export const metadata = pageMetadata({
  title: "بازار کسب‌وکارهای باتلر",
  description: "فهرست کسب‌وکارهایی که صفحه عمومی و منشی هوشمند آن‌ها در باتلر فعال است؛ صفحه هر کسب‌وکار را ببینید و با منشی آن گفتگو کنید یا با اطلاعات تماس آن ارتباط بگیرید.",
  path: "/marketplace",
  eyebrow: "بازار کسب‌وکارها",
});

export default async function MarketplacePage() {
  let tenants: { id: string; slug: string; name: string; description: string; businessType: string; accentColor: string; address: string; logoUrl: string }[] = [];
  try {
    tenants = await db.tenant.findMany({
      where: { status: "active", deletedAt: null, slug: { not: "botler" } },
      select: { id: true, slug: true, name: true, description: true, businessType: true, accentColor: true, address: true, logoUrl: true },
      orderBy: { updatedAt: "desc" },
      take: 60,
    });
  } catch {}

  return (
    <MarketingShell>
      <JsonLd data={breadcrumbLd([{ name: "خانه", path: "/" }, { name: "بازار کسب‌وکارها", path: "/marketplace" }])} />
      <PageHero
        eyebrow="بازار کسب‌وکارها"
        title="کسب‌وکارهایی با منشی هوشمند فعال"
        description="در این صفحه کسب‌وکارهایی نمایش داده می‌شوند که صفحه عمومی آن‌ها در باتلر منتشر شده است. با ورود به هر صفحه می‌توانید اطلاعات تماس و خدمات آن کسب‌وکار را ببینید و با منشی هوشمند آن گفتگو کنید."
      />
      <section className="container mx-auto max-w-6xl px-4 py-12" aria-label="فهرست کسب‌وکارها">
        {tenants.length === 0 ? (
          <div className="rounded-2xl border border-dashed bg-card p-10 text-center max-w-lg mx-auto">
            <img src="/illustrations/empty-conversations.svg" alt="" width={210} height={158} className="mx-auto w-[190px] h-auto mb-3" />
            <h2 className="font-bold">هنوز کسب‌وکاری در بازار عمومی ثبت نشده است</h2>
            <p className="text-sm text-muted-foreground leading-7 mt-2">کسب‌وکارها پس از ثبت‌نام و انتشار صفحه عمومی در این فهرست نمایش داده می‌شوند. شما می‌توانید اولین کسب‌وکار باشید.</p>
            <Link href="/signup" className="inline-flex items-center gap-1.5 mt-4 rounded-lg bg-primary text-primary-foreground px-4 py-2 text-sm font-semibold hover:opacity-90">ساخت منشی رایگان <ArrowLeft className="size-4" /></Link>
          </div>
        ) : (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {tenants.map((t) => {
              const bt = getBusinessType(t.businessType);
              const accent = /^#[0-9a-fA-F]{3,8}$/.test(t.accentColor) ? t.accentColor : "#10b981";
              return (
                <article key={t.id} className="min-w-0 rounded-2xl border bg-card p-5 flex flex-col gap-3">
                  <div className="flex items-center gap-3">
                    <div className="grid place-items-center size-12 rounded-xl text-white shrink-0 overflow-hidden" style={{ background: accent }}>
                      {t.logoUrl ? <img src={t.logoUrl} alt={`لوگوی ${t.name}`} width={48} height={48} className="size-full object-cover" /> : <Store className="size-6" />}
                    </div>
                    <div className="min-w-0">
                      <h2 className="font-bold break-words line-clamp-2 leading-7">{t.name}</h2>
                      <div className="text-xs text-muted-foreground">{bt.label}</div>
                    </div>
                  </div>
                  {t.description && <p className="text-sm text-muted-foreground leading-7 line-clamp-3 break-words">{t.description}</p>}
                  {t.address && <div className="flex items-start gap-1.5 text-xs text-muted-foreground"><MapPin className="size-3.5 shrink-0 mt-0.5" /><span>{t.address}</span></div>}
                  <Link href={`/${t.slug}`} className="mt-auto inline-flex items-center justify-center gap-1.5 rounded-xl border px-4 py-2.5 text-sm font-medium hover:bg-accent">
                    <MessageSquare className="size-4" /> مشاهده صفحه و گفتگو <ArrowLeft className="size-4" />
                  </Link>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </MarketingShell>
  );
}
