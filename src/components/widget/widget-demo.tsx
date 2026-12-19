"use client";
import { useEffect, useState } from "react";
import { useApp } from "@/store/app-store";
import { api, type MarketplaceItem } from "@/lib/api-client";
import { FloatingWidget } from "@/components/widget/chat-widget";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { ArrowRight, Code2, Copy, Check, Store } from "lucide-react";
import { toast } from "sonner";
import { toFa } from "@/lib/format";
import { buildWidgetSnippet } from "@/lib/widget-snippet";

export function WidgetDemoPage() {
  const { setActiveTenant } = useApp();
  const [items, setItems] = useState<MarketplaceItem[]>([]);
  const [selected, setSelected] = useState<MarketplaceItem | null>(null);
  const [copied, setCopied] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let mounted = true;
    Promise.all([
      api<MarketplaceItem[]>("/api/marketplace"),
      api<any>("/api/public/assistant").catch(() => null),
    ])
      .then(([businesses, assistant]) => {
        if (!mounted) return;
        const assistantItem: MarketplaceItem | null = assistant?.id
          ? {
              id: assistant.id,
              slug: assistant.slug,
              name: assistant.agentName || assistant.name,
              description: assistant.greetingMessage || assistant.description || "",
              businessType: assistant.businessType,
              businessTypeLabel: "منشی باتلر · راهنمای پلتفرم",
              icon: assistant.icon || "Briefcase",
              category: assistant.category || "service",
              accentColor: assistant.accentColor || "#10b981",
              instagram: assistant.instagram || "",
              phone: assistant.phone || "",
              address: assistant.address || "",
            }
          : null;
        const list = assistantItem ? [assistantItem, ...businesses] : businesses;
        setItems(list);
        const params = new URLSearchParams(window.location.search);
        const requestedId = params.get("tenantId");
        const target = (requestedId && list.find((x) => x.id === requestedId)) || list[0];
        if (target) {
          setSelected(target);
          setActiveTenant(target.id, target.slug);
        }
      })
      .catch((e: any) => mounted && setLoadError(e?.message || "خطا در دریافت لیست کسب‌وکارها"))
      .finally(() => mounted && setLoading(false));
    return () => { mounted = false; };
  }, [setActiveTenant]);

  const embedCode = selected
    ? buildWidgetSnippet({
        origin: typeof window !== "undefined" ? (process.env.NEXT_PUBLIC_SITE_URL || window.location.origin).replace(/\/$/, "") : "https://botler.help",
        tenantId: selected.id,
        accentColor: selected.accentColor,
        position: "left",
        name: selected.name,
      })
    : "";

  return (
    <div className="container mx-auto px-4 py-10">
      <div className="text-center max-w-2xl mx-auto mb-10">
        <h1 className="text-3xl md:text-4xl font-extrabold mb-3">دموی زنده منشی هوشمند</h1>
        <p className="text-muted-foreground">ابتدا با <span className="font-semibold text-foreground">منشی هوشمند باتلر</span> درباره خود پلتفرم گفتگو کنید؛ سپس می‌توانید یک نمونه کسب‌وکار را انتخاب کنید و تجربه‌ای را که مشتریان شما خواهند داشت ببینید.</p>
      </div>

      <div className="grid lg:grid-cols-3 gap-6">
        <Card className="p-4 min-w-0">
          <div className="flex items-center gap-2 mb-3">
            <Store className="size-4 text-primary" />
            <h3 className="font-semibold">کسب‌وکارها</h3>
            <span className="text-xs text-muted-foreground mr-auto">{toFa(items.length)} کسب‌وکار</span>
          </div>
          <div className="space-y-2 max-h-[480px] overflow-y-auto scroll-area">
            {items.map((it) => (
              <button key={it.id} onClick={() => { setSelected(it); setActiveTenant(it.id, it.slug); }} className={`w-full text-right p-3 rounded-xl border transition flex items-center gap-3 ${selected?.id === it.id ? "border-primary bg-primary/5" : "hover:bg-accent"}`}>
                <div className="grid place-items-center size-10 rounded-lg text-white shrink-0" style={{ background: it.accentColor }}><Store className="size-5" /></div>
                <div className="min-w-0 flex-1">
                  <div className="font-medium text-sm truncate">{it.name}</div>
                  <div className="text-xs text-muted-foreground truncate">{it.businessTypeLabel}</div>
                </div>
                {selected?.id === it.id && <Check className="size-4 text-primary shrink-0" />}
              </button>
            ))}
          </div>
        </Card>

        <Card className="p-4 min-w-0">
          <div className="flex items-center gap-2 mb-3">
            <Code2 className="size-4 text-primary" />
            <h3 className="font-semibold">کد امبد</h3>
          </div>
          <p className="text-xs text-muted-foreground mb-3 leading-5">این کد (اسنیپت واحد پلتفرم) را در سایت خود قرار دهید تا منشی هوشمند فعال شود:</p>
          <pre tabIndex={0} aria-label="کد امبد ویجت" className="bg-muted rounded-lg p-3 text-[11px] leading-5 overflow-x-auto scroll-area text-left max-w-full w-full" dir="ltr"><code className="block min-w-max">{embedCode}</code></pre>
          <Button variant="outline" size="sm" className="w-full mt-3 gap-2" onClick={() => { navigator.clipboard.writeText(embedCode); setCopied(true); toast.success("کد کپی شد"); setTimeout(() => setCopied(false), 1500); }}>
            {copied ? <Check className="size-4 text-emerald-700" /> : <Copy className="size-4" />} کپی کد
          </Button>
          <div className="mt-4 pt-4 border-t space-y-2 text-xs text-muted-foreground">
            <div className="flex items-center justify-between"><span>Shadow DOM Isolation</span><Check className="size-3.5 text-emerald-700" /></div>
            <div className="flex items-center justify-between"><span>Lazy Iframe Load</span><Check className="size-3.5 text-emerald-700" /></div>
            <div className="flex items-center justify-between"><span>RTL / LTR</span><Check className="size-3.5 text-emerald-700" /></div>
            <div className="flex items-center justify-between"><span>Mobile Safe Area</span><Check className="size-3.5 text-emerald-700" /></div>
            <div className="flex items-center justify-between"><span>Async / Defer Safe</span><Check className="size-3.5 text-emerald-700" /></div>
          </div>
        </Card>

        <Card className="p-4 min-w-0">
          <h3 className="font-semibold mb-3">پیش‌نمایش زنده</h3>
          {selected ? (
            <div className="h-[480px]">
              <FloatingWidget key={selected.id} tenantId={selected.id} variant="panel" initialOpen accentColor={selected.accentColor} businessName={selected.name} />
            </div>
          ) : (
            <div className="h-[480px] grid place-items-center text-sm text-muted-foreground px-6 text-center">{loading ? "در حال بارگذاری…" : loadError || "کسب‌وکاری برای پیش‌نمایش یافت نشد"}</div>
          )}
          <Button variant="ghost" size="sm" className="w-full mt-3" onClick={() => useApp.getState().setView("signup")}>می‌خواهم برای کسب‌وکارم بسازم <ArrowRight className="size-4" /></Button>
        </Card>
      </div>
    </div>
  );
}
