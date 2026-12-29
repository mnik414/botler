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
import { SectionCard, ErrorState, useAsync } from "./shared";
import { formatDate, timeAgo, toFa } from "@/lib/format";
import { Cloud, Upload, Play, RefreshCw, Loader2, CheckCircle2, XCircle, Save, Clock, Database, KeyRound, AlertTriangle } from "lucide-react";

function formatBytes(bytes: number): string {
  const n = Number(bytes) || 0;
  if (n < 1024) return `${toFa(Math.round(n))} B`;
  if (n < 1024 * 1024) return `${toFa((n / 1024).toFixed(1))} KB`;
  return `${toFa((n / (1024 * 1024)).toFixed(2))} MB`;
}

export function AdminBackupSettings() {
  const { data, loading, error, reload } = useAsync<any>(() => api("/api/admin/backup"), []);
  const [form, setForm] = React.useState<any>(null);
  const [secretKey, setSecretKey] = React.useState("");
  const [clearSecret, setClearSecret] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [testing, setTesting] = React.useState(false);
  const [running, setRunning] = React.useState(false);

  React.useEffect(() => {
    if (!data?.settings) return;
    const s = data.settings;
    setForm({
      enabled: !!s.enabled,
      endpoint: s.endpoint || "",
      region: s.region || "us-east-1",
      bucket: s.bucket || "",
      prefix: s.prefix || "botler-backups/",
      accessKeyId: s.accessKeyId || "",
      forcePathStyle: !!s.forcePathStyle,
      cron: s.cron || "0 3 * * *",
      retentionDays: Number(s.retentionDays) || 14,
      includeReceipts: s.includeReceipts !== false,
      hasSecretAccessKey: !!s.hasSecretAccessKey,
      configured: !!s.configured,
    });
    setSecretKey("");
    setClearSecret(false);
  }, [data]);

  const set = (k: string, v: any) => setForm((f: any) => ({ ...f, [k]: v }));

  const save = async () => {
    if (!form) return;
    setSaving(true);
    try {
      const body: any = {
        enabled: !!form.enabled,
        endpoint: form.endpoint,
        region: form.region,
        bucket: form.bucket,
        prefix: form.prefix,
        accessKeyId: form.accessKeyId,
        forcePathStyle: !!form.forcePathStyle,
        cron: form.cron,
        retentionDays: Number(form.retentionDays),
        includeReceipts: !!form.includeReceipts,
      };
      if (secretKey.trim()) body.secretAccessKey = secretKey.trim();
      if (clearSecret) body.clearSecretAccessKey = true;
      const r = await api<any>("/api/admin/backup", { method: "PATCH", body: JSON.stringify(body) });
      toast.success("تنظیمات پشتیبان‌گیری S3 ذخیره شد.");
      setSecretKey("");
      setClearSecret(false);
      if (r.settings) setForm((f: any) => ({ ...f, ...r.settings }));
      reload();
    } catch (e: any) {
      toast.error(e.message || "ذخیره تنظیمات پشتیبان‌گیری ناموفق بود");
    } finally {
      setSaving(false);
    }
  };

  const testConnection = async () => {
    setTesting(true);
    try {
      await api("/api/admin/backup/test", { method: "POST", body: JSON.stringify({}) });
      toast.success("اتصال به S3 برقرار است و نوشتن/حذف آزمایشی انجام شد.");
    } catch (e: any) {
      toast.error(e.message || "اتصال به S3 ناموفق بود");
    } finally {
      setTesting(false);
    }
  };

  const runManual = async () => {
    setRunning(true);
    try {
      const r = await api<any>("/api/admin/backup/run", { method: "POST", body: JSON.stringify({}) });
      toast.success(`پشتیبان‌گیری دستی انجام شد: ${r.run?.key || "موفق"}`);
      reload();
    } catch (e: any) {
      toast.error(e.message || "پشتیبان‌گیری دستی ناموفق بود");
      reload();
    } finally {
      setRunning(false);
    }
  };

  if (loading) return <Skeleton className="h-64 w-full" />;
  if (error || !data || !form) return <ErrorState message={error || "خطا در بارگذاری تنظیمات پشتیبان‌گیری"} onReload={reload} />;
  const runs: any[] = data.runs || [];

  return (
    <SectionCard
      title="پشتیبان‌گیری خودکار به S3"
      description="اتصال به S3 یا سرویس سازگار (آروان، لیارا، MinIO، AWS) + پشتیبان‌گیری زمان‌بندی‌شده با Cron و دکمه پشتیبان‌گیری دستی"
      action={
        <div className="flex items-center gap-2 flex-wrap">
          <Badge variant="outline" className={form.configured ? "text-emerald-700 border-emerald-500/30" : "text-amber-700 border-amber-500/30"}>
            {form.configured ? "S3 پیکربندی‌شده" : "پیکربندی ناقص"}
          </Badge>
          <Badge variant="outline" className={form.enabled ? "text-emerald-700 border-emerald-500/30" : "text-muted-foreground"}>
            {form.enabled ? "زمان‌بندی فعال" : "زمان‌بندی خاموش"}
          </Badge>
        </div>
      }
    >
      <div className="space-y-4">
        <div className="flex items-start justify-between gap-3 rounded-xl border p-3.5">
          <div className="flex items-start gap-3 min-w-0">
            <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary"><Cloud className="size-4" /></span>
            <div className="min-w-0">
              <div className="text-sm font-medium">پشتیبان‌گیری خودکار (Cron)</div>
              <div className="mt-0.5 text-[11px] leading-5 text-muted-foreground">
                وقتی فعال باشد، در زمان تعیین‌شده به وقت UTC یک آرشیو tar.gz شامل پایگاه‌داده (VACUUM INTO سالم) و رسیدهای پرداخت ساخته و در S3 آپلود می‌شود. پشتیبان دستی حتی با زمان‌بندی خاموش هم کار می‌کند.
              </div>
            </div>
          </div>
          <Switch checked={!!form.enabled} onCheckedChange={(v) => set("enabled", v)} aria-label="فعال‌سازی پشتیبان‌گیری خودکار S3" />
        </div>

        <div className="grid sm:grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <Label htmlFor="backup-endpoint">آدرس Endpoint (اختیاری — برای AWS خالی بگذارید)</Label>
            <Input id="backup-endpoint" dir="ltr" value={form.endpoint} onChange={(e) => set("endpoint", e.target.value)} placeholder="https://s3.ir-thr-at1.arvanstorage.ir" className="font-mono text-xs" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="backup-region">Region</Label>
            <Input id="backup-region" dir="ltr" value={form.region} onChange={(e) => set("region", e.target.value)} placeholder="us-east-1" className="font-mono text-xs" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="backup-bucket">نام باکت (Bucket)</Label>
            <Input id="backup-bucket" dir="ltr" value={form.bucket} onChange={(e) => set("bucket", e.target.value)} placeholder="botler-backups" className="font-mono text-xs" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="backup-prefix">پیشوند مسیر (Prefix)</Label>
            <Input id="backup-prefix" dir="ltr" value={form.prefix} onChange={(e) => set("prefix", e.target.value)} placeholder="botler-backups/" className="font-mono text-xs" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="backup-access-key">Access Key ID</Label>
            <Input id="backup-access-key" dir="ltr" value={form.accessKeyId} onChange={(e) => set("accessKeyId", e.target.value)} placeholder="AKIA..." className="font-mono text-xs" autoComplete="off" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="backup-secret-key">Secret Access Key</Label>
            <Input id="backup-secret-key" dir="ltr" type="password" autoComplete="new-password" value={secretKey} onChange={(e) => setSecretKey(e.target.value)} placeholder={form.hasSecretAccessKey ? "ذخیره‌شده — برای تغییر وارد کنید" : "Secret Access Key"} className="font-mono text-xs" />
            <div className="flex items-center justify-between gap-2 text-[10px] text-muted-foreground">
              <span>کلید به‌صورت رمزنگاری‌شده ذخیره می‌شود و به مرورگر برنمی‌گردد.</span>
              {form.hasSecretAccessKey && (
                <label className="flex items-center gap-1.5 shrink-0">
                  <input type="checkbox" checked={clearSecret} onChange={(e) => setClearSecret(e.target.checked)} /> حذف کلید ذخیره‌شده
                </label>
              )}
            </div>
          </div>
        </div>

        <div className="grid sm:grid-cols-3 gap-3 items-start">
          <div className="space-y-1.5">
            <Label htmlFor="backup-cron" className="flex items-center gap-1.5"><Clock className="size-3.5" /> زمان‌بندی Cron (UTC)</Label>
            <Input id="backup-cron" dir="ltr" value={form.cron} onChange={(e) => set("cron", e.target.value)} placeholder="0 3 * * *" className="font-mono text-xs" />
            <p className="text-[10px] leading-4 text-muted-foreground">۵ فیلد استاندارد: دقیقه ساعت روز ماه روزهفته. مثال: <code dir="ltr">0 3 * * *</code> هر روز ۳ بامداد UTC؛ <code dir="ltr">0 */6 * * *</code> هر ۶ ساعت.</p>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="backup-retention">مدت نگهداری پشتیبان‌ها (روز)</Label>
            <Input id="backup-retention" dir="ltr" type="number" min={1} max={3650} value={form.retentionDays} onChange={(e) => set("retentionDays", Number(e.target.value))} />
            <p className="text-[10px] leading-4 text-muted-foreground">پشتیبان‌های قدیمی‌تر از این مدت در S3 پاک می‌شوند (۱ تا ۳۶۵۰ روز).</p>
          </div>
          <div className="space-y-2 rounded-xl border p-3">
            <label className="flex items-center justify-between gap-2 text-xs">
              <span>افزودن تصاویر رسیدها</span>
              <Switch checked={!!form.includeReceipts} onCheckedChange={(v) => set("includeReceipts", v)} aria-label="افزودن رسیدها به پشتیبان" />
            </label>
            <label className="flex items-center justify-between gap-2 text-xs">
              <span>Path-style آدرس‌دهی (برای MinIO / برخی سرویس‌ها)</span>
              <Switch checked={!!form.forcePathStyle} onCheckedChange={(v) => set("forcePathStyle", v)} aria-label="Path-style S3" />
            </label>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button type="button" onClick={save} disabled={saving} className="gap-1.5">
            {saving ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />} ذخیره تنظیمات پشتیبان‌گیری
          </Button>
          <Button type="button" variant="outline" onClick={testConnection} disabled={testing || !form.configured} className="gap-1.5">
            {testing ? <Loader2 className="size-4 animate-spin" /> : <KeyRound className="size-4" />} تست اتصال S3
          </Button>
          <Button type="button" variant="outline" onClick={runManual} disabled={running || !form.configured} className="gap-1.5">
            {running ? <Loader2 className="size-4 animate-spin" /> : <Upload className="size-4" />} {running ? "در حال پشتیبان‌گیری…" : "پشتیبان‌گیری دستی الان"}
          </Button>
          <Button type="button" variant="ghost" onClick={reload} disabled={running} className="gap-1.5">
            <RefreshCw className="size-4" /> تازه‌سازی
          </Button>
        </div>

        <div className="flex items-start gap-2 rounded-lg border bg-muted/30 p-3 text-[11px] leading-5 text-muted-foreground">
          <Database className="size-4 shrink-0 mt-0.5" />
          <span>
            هر پشتیبان یک فایل <code dir="ltr">backup-YYYYMMDDTHHMMSSZ-manual|cron.tar.gz</code> است که شامل <code dir="ltr">custom.db</code> (اسنپ‌شات سالم SQLite)، <code dir="ltr">receipts/</code> و <code dir="ltr">manifest.json</code> است. برای بازیابی، فایل را دانلود و پس از توقف سرویس، <code dir="ltr">custom.db</code> و پوشه <code dir="ltr">receipts</code> را در مسیر داده قرار دهید. پشتیبان‌گیری خودکار فقط وقتی اجرا می‌شود که سرویس در حال اجرا باشد.
          </span>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="text-xs font-semibold flex items-center gap-1.5"><Clock className="size-3.5" /> تاریخچه پشتیبان‌گیری‌ها</div>
            <span className="text-[10px] text-muted-foreground">{toFa(runs.length)} مورد اخیر</span>
          </div>
          {runs.length === 0 ? (
            <div className="rounded-xl border border-dashed p-4 text-center text-xs text-muted-foreground">هنوز پشتیبان‌گیری‌ای انجام نشده است.</div>
          ) : (
            <div className="rounded-xl border overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-muted/40 text-[10px] text-muted-foreground">
                  <tr>
                    <th className="text-right p-2 font-medium">زمان</th>
                    <th className="text-right p-2 font-medium">نوع</th>
                    <th className="text-right p-2 font-medium">وضعیت</th>
                    <th className="text-right p-2 font-medium">حجم</th>
                    <th className="text-right p-2 font-medium">فایل / خطا</th>
                  </tr>
                </thead>
                <tbody>
                  {runs.map((r: any) => (
                    <tr key={r.id} className="border-t">
                      <td className="p-2 whitespace-nowrap" title={formatDate(r.createdAt)}>{timeAgo(r.createdAt)}</td>
                      <td className="p-2 whitespace-nowrap">{r.trigger === "cron" ? "خودکار (Cron)" : "دستی"}</td>
                      <td className="p-2 whitespace-nowrap">
                        {r.status === "success"
                          ? <Badge variant="outline" className="gap-1 text-emerald-700 border-emerald-500/30"><CheckCircle2 className="size-3" /> موفق</Badge>
                          : <Badge variant="outline" className="gap-1 text-destructive border-destructive/30"><XCircle className="size-3" /> ناموفق</Badge>}
                      </td>
                      <td className="p-2 whitespace-nowrap">{r.status === "success" ? formatBytes(r.sizeBytes) : "—"}</td>
                      <td className="p-2 max-w-[360px]">
                        {r.status === "success"
                          ? <span className="font-mono text-[10px] break-all" dir="ltr">{r.bucket}/{r.key}</span>
                          : <span className="text-destructive text-[11px] break-words">{r.error || "خطای نامشخص"}</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
        {!form.configured && (
          <div className="flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/5 p-2.5 text-[11px] leading-5 text-amber-800">
            <AlertTriangle className="size-3.5 shrink-0 mt-0.5" />
            <span>برای فعال بودن دکمه‌های تست و پشتیبان‌گیری دستی، ابتدا نام باکت، کلید دسترسی و Secret را وارد و ذخیره کنید.</span>
          </div>
        )}
      </div>
    </SectionCard>
  );
}
