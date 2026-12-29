"use client";
import * as React from "react";
import { api } from "@/lib/api-client";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { SectionCard, ErrorState, useAsync } from "./shared";
import { formatDate, timeAgo, toFa } from "@/lib/format";
import {
  BellRing, KeyRound, RefreshCw, Loader2, Copy, Send, ShieldCheck, AlertTriangle,
  Smartphone, Users, CheckCircle2, Sparkles,
} from "lucide-react";

export function AdminPushSettings() {
  const { data, loading, error, reload } = useAsync<any>(() => api("/api/admin/push"), []);
  const [settings, setSettings] = React.useState<any>(null);
  const [subject, setSubject] = React.useState("");
  const [busy, setBusy] = React.useState<string | null>(null);
  const [confirmRegen, setConfirmRegen] = React.useState(false);

  React.useEffect(() => {
    if (!data?.settings) return;
    setSettings(data.settings);
    setSubject(data.settings.subject || "mailto:support@botler.help");
  }, [data]);

  const applySettings = (next: any) => {
    if (!next) return;
    setSettings(next);
    setSubject(next.subject || "mailto:support@botler.help");
  };

  const patch = async (body: Record<string, unknown>, successMsg: string, key: string) => {
    setBusy(key);
    try {
      const r = await api<any>("/api/admin/push", { method: "PATCH", body: JSON.stringify(body) });
      applySettings(r.settings);
      toast.success(successMsg);
      reload();
      return r.settings;
    } catch (e: any) {
      toast.error(e?.message || "ذخیره تنظیمات اعلان‌های وب ناموفق بود");
      return null;
    } finally {
      setBusy(null);
    }
  };

  const toggleEnabled = async (enabled: boolean) => {
    const wasConfigured = !!settings?.configured;
    const next = await patch(
      { enabled },
      enabled
        ? wasConfigured
          ? "اعلان‌های وب فعال شد."
          : "اعلان‌های وب فعال شد و کلیدهای VAPID به‌صورت خودکار تولید شدند."
        : "اعلان‌های وب غیرفعال شد.",
      "toggle",
    );
    if (!next) reload();
  };

  const saveSubject = async () => {
    await patch({ subject: subject.trim() }, "موضوع VAPID ذخیره شد.", "subject");
  };

  const regenerate = async () => {
    setConfirmRegen(false);
    await patch(
      { regenerate: true },
      "کلیدهای VAPID جدید به‌صورت خودکار تولید شدند. اشتراک‌های قبلی باطل شدند.",
      "regen",
    );
  };

  const sendTest = async () => {
    setBusy("test");
    try {
      await api("/api/push/test", { method: "POST", body: "{}" });
      toast.success("اعلان آزمایشی ارسال شد. اگر روی این مرورگر نمایش داده نشد، ابتدا از آیکون زنگ بالای پنل اعلان‌ها را فعال کنید.");
    } catch (e: any) {
      toast.error(e?.message || "ارسال اعلان آزمایشی ناموفق بود");
    } finally {
      setBusy(null);
    }
  };

  const copyPublicKey = async () => {
    try {
      await navigator.clipboard.writeText(settings?.publicKey || "");
      toast.success("کلید عمومی VAPID کپی شد.");
    } catch {
      toast.error("کپی کلید ممکن نشد");
    }
  };

  if (loading) return <Skeleton className="h-64 w-full" />;
  if (error || !data || !settings) return <ErrorState message={error || "خطا در بارگذاری تنظیمات اعلان‌های وب"} onReload={reload} />;

  return (
    <SectionCard
      title="اعلان‌های وب (PWA Push)"
      description="اعلان درخواست اتصال به اپراتور برای مدیران کسب‌وکار روی اپلیکیشن نصب‌شده — با فعال‌سازی، کلیدهای VAPID به‌صورت خودکار تولید می‌شوند"
      action={
        <div className="flex items-center gap-2 flex-wrap">
          <Badge variant="outline" className={settings.ready ? "text-emerald-700 border-emerald-500/30" : settings.enabled ? "text-amber-700 border-amber-500/30" : "text-muted-foreground"}>
            {settings.ready ? "فعال و آماده" : settings.enabled ? "کلید ناقص" : "غیرفعال"}
          </Badge>
          <Badge variant="outline" className="gap-1">
            <Users className="size-3" /> {toFa(settings.subscriberCount || 0)} کاربر / {toFa(settings.subscriptionCount || 0)} دستگاه
          </Badge>
        </div>
      }
    >
      <div className="space-y-4">
        <div className="flex items-start justify-between gap-3 rounded-xl border p-3.5">
          <div className="flex items-start gap-3 min-w-0">
            <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
              <BellRing className="size-4" />
            </span>
            <div className="min-w-0">
              <div className="text-sm font-medium">فعال‌سازی اعلان‌های وب و تولید خودکار کلیدهای VAPID</div>
              <div className="mt-0.5 text-[11px] leading-5 text-muted-foreground">
                وقتی فعال باشد، به‌محض روشن کردن کاربران در پنل، مرورگرشان مشترک اعلان‌ها می‌شود. فقط درخواست‌های اتصال به اپراتور Push می‌شوند؛ لیدها، رزروها و سایر رویدادها همچنان فقط در بخش اعلان‌های پنل می‌مانند. کلیدهای VAPID در سرور تولید و کلید خصوصی به‌صورت رمزنگاری‌شده ذخیره می‌شود.
              </div>
            </div>
          </div>
          <Switch
            checked={!!settings.enabled}
            disabled={busy === "toggle"}
            onCheckedChange={(v) => { void toggleEnabled(v); }}
            aria-label="فعال‌سازی اعلان‌های وب PWA"
          />
        </div>

        {settings.configured ? (
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="push-public-key" className="flex items-center gap-1.5">
                <KeyRound className="size-3.5" /> کلید عمومی VAPID (خودکار تولید شده)
              </Label>
              <div className="flex gap-2">
                <Input
                  id="push-public-key"
                  dir="ltr"
                  readOnly
                  value={settings.publicKey || ""}
                  className="font-mono text-[11px]"
                />
                <Button type="button" size="icon" variant="outline" onClick={copyPublicKey} title="کپی کلید عمومی" aria-label="کپی کلید عمومی">
                  <Copy className="size-4" />
                </Button>
              </div>
              <p className="text-[10px] leading-4 text-muted-foreground">
                این کلید فقط برای اشتراک‌سازی مرورگر استفاده می‌شود؛ کلید خصوصی هرگز به مرورگر ارسال نمی‌شود.
                {settings.generatedAt ? ` زمان تولید: ${formatDate(settings.generatedAt)} (${timeAgo(settings.generatedAt)})` : ""}
              </p>
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="push-subject">موضوع VAPID (ایمیل پشتیبانی یا آدرس HTTPS)</Label>
              <div className="flex gap-2">
                <Input
                  id="push-subject"
                  dir="ltr"
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder="mailto:support@botler.help"
                  className="font-mono text-xs"
                />
                <Button
                  type="button"
                  variant="outline"
                  onClick={saveSubject}
                  disabled={busy === "subject" || !subject.trim() || subject.trim() === settings.subject}
                  className="shrink-0 gap-1.5"
                >
                  {busy === "subject" ? <Loader2 className="size-3.5 animate-spin" /> : <ShieldCheck className="size-3.5" />}
                  ذخیره
                </Button>
              </div>
            </div>
          </div>
        ) : (
          <div className="flex items-start gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-[11px] leading-5 text-amber-900 dark:text-amber-200">
            <AlertTriangle className="size-4 shrink-0 mt-0.5 text-amber-600" />
            <span>هنوز کلید VAPID تولید نشده است. با روشن کردن سوییچ بالا یا زدن دکمه «تولید خودکار کلیدها»، جفت‌کلید به‌صورت خودکار ساخته و ذخیره می‌شود.</span>
          </div>
        )}

        <div className="flex flex-wrap gap-2">
          {!settings.configured && (
            <Button
              type="button"
              onClick={() => { void patch({ regenerate: true }, "کلیدهای VAPID به‌صورت خودکار تولید شدند.", "regen"); }}
              disabled={!!busy}
              className="gap-1.5"
            >
              {busy === "regen" ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />}
              تولید خودکار کلیدها (VAPID)
            </Button>
          )}
          {settings.configured && (
            <Button type="button" variant="outline" onClick={() => setConfirmRegen(true)} disabled={!!busy} className="gap-1.5">
              {busy === "regen" ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />}
              تولید مجدد کلیدها
            </Button>
          )}
          <Button type="button" variant="outline" onClick={sendTest} disabled={!!busy || !settings.ready} className="gap-1.5">
            {busy === "test" ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
            ارسال اعلان آزمایشی به این مرورگر
          </Button>
        </div>

        <div className="grid gap-2 sm:grid-cols-3 rounded-xl border bg-muted/20 p-3 text-[11px] leading-5 text-muted-foreground">
          <div className="flex items-start gap-2">
            <CheckCircle2 className="size-4 text-emerald-600 shrink-0 mt-0.5" />
            <span>اعلان فقط برای درخواست اتصال مشتری به اپراتور ارسال می‌شود.</span>
          </div>
          <div className="flex items-start gap-2">
            <Smartphone className="size-4 text-primary shrink-0 mt-0.5" />
            <span>مدیران و اپراتورها از دکمه «نصب اپلیکیشن» و آیکون زنگ در بالای پنل استفاده می‌کنند؛ در iOS ابتدا باید اپ را به صفحه اصلی اضافه کنند.</span>
          </div>
          <div className="flex items-start gap-2">
            <ShieldCheck className="size-4 text-sky-600 shrink-0 mt-0.5" />
            <span>اگر اعلان در مرورگر مسدود شده باشد، یک پنجره راهنمای فعال‌سازی دستی برای کاربر نمایش داده می‌شود.</span>
          </div>
        </div>

        <p className="text-[10px] leading-4 text-muted-foreground">
          برای تست کامل: ابتدا اعلان‌های همین مرورگر را از آیکون زنگ در بالای پنل فعال کنید، سپس روی «ارسال اعلان آزمایشی» بزنید. چرخش کلیدها (تولید مجدد) همه اشتراک‌های فعلی را باطل می‌کند و کاربران باید دوباره اعلان را فعال کنند.
        </p>
      </div>

      <Dialog open={confirmRegen} onOpenChange={setConfirmRegen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2"><AlertTriangle className="size-5 text-amber-600" /> تولید مجدد کلیدهای VAPID</DialogTitle>
            <DialogDescription>
              با تولید کلیدهای جدید، همه اشتراک‌های اعلان فعلی باطل می‌شوند و مدیران کسب‌وکارها باید یک‌بار دیگر اعلان‌ها را فعال کنند. ادامه می‌دهید؟
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmRegen(false)}>انصراف</Button>
            <Button onClick={regenerate} disabled={busy === "regen"} className="gap-1.5">
              {busy === "regen" ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />}
              بله، کلیدها را دوباره بساز
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </SectionCard>
  );
}
