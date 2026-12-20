"use client";
import { useAsync, StatCard, CardSkeletons, ErrorState, SectionCard, CHART_COLORS } from "./shared";
import { api, type AdminStats } from "@/lib/api-client";
import { formatToman, formatNumber, toFa } from "@/lib/format";
import { TOKEN_COST_TOMAN, estimateTokenCost } from "@/lib/pricing";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
import { Cpu, Zap, TrendingUp, Bot, Coins, Info } from "lucide-react";
import { cn } from "@/lib/utils";

const RANK_TONES = [
  "bg-amber-500/15 text-amber-800 border-amber-500/30",
  "bg-slate-400/15 text-slate-700 border-slate-400/30",
  "bg-orange-500/15 text-orange-800 border-orange-500/30",
];

export function AdminTokens() {
  const { data, loading, error, reload } = useAsync<AdminStats>(() => api("/api/admin/stats"), []);

  if (loading) {
    return (
      <div className="space-y-4">
        <CardSkeletons count={4} />
        <Card className="p-5"><div className="bg-accent animate-pulse rounded-md h-72 w-full" /></Card>
        <Card className="p-5"><div className="bg-accent animate-pulse rounded-md h-44 w-full" /></Card>
      </div>
    );
  }
  if (error || !data) {
    return <ErrorState message={error || "اطلاعات یافت نشد"} onReload={reload} />;
  }

  const k = data.kpis;
  const totalTokens = k.totalTokens || 0;
  const tokenTenants = data.tokenUsageByTenant.filter((t) => t.tokens > 0);
  const maxTokens = tokenTenants[0]?.tokens || 0;
  const topConsumer = tokenTenants[0] || null;
  const consumersCount = tokenTenants.length;
  const zeroConsumers = Math.max(0, data.tokenUsageByTenant.length - consumersCount);
  const avgTokens = consumersCount > 0 ? Math.round(totalTokens / consumersCount) : 0;
  const models = (data.tokenUsageByModel || []).filter((m) => m.tokens > 0);

  return (
    <div className="space-y-4">
      {/* Token KPIs */}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="مجموع توکن مصرف‌شده"
          value={formatNumber(totalTokens)}
          hint="در همه مدل‌ها و کسب‌وکارها"
          icon={<Cpu className="size-4" />}
          accent="primary"
        />
        <StatCard
          label="پرمصرف‌ترین کسب‌وکار"
          value={topConsumer ? formatNumber(topConsumer.tokens) : "—"}
          hint={topConsumer ? topConsumer.name : "هنوز مصرفی ثبت نشده"}
          icon={<Zap className="size-4" />}
          accent="amber"
        />
        <StatCard
          label="میانگین مصرف هر کسب‌وکار"
          value={formatNumber(avgTokens)}
          hint={consumersCount > 0 ? `بر اساس ${toFa(consumersCount)} کسب‌وکار دارای مصرف` : "بدون مصرف ثبت‌شده"}
          icon={<TrendingUp className="size-4" />}
          accent="teal"
        />
        <StatCard
          label="هزینه تقریبی توکن"
          value={formatToman(estimateTokenCost(totalTokens))}
          hint={`بر اساس ${toFa(TOKEN_COST_TOMAN)} تومان به ازای هر توکن`}
          icon={<Coins className="size-4" />}
          accent="pink"
        />
      </div>

      {/* Token usage by tenant — custom RTL-safe bars */}
      <SectionCard
        title="مصرف توکن به تفکیک کسب‌وکار"
        description={consumersCount > 0 ? `${toFa(consumersCount)} کسب‌وکار دارای مصرف · مجموع ${formatNumber(totalTokens)} توکن` : "نمودار مصرف توکن کسب‌وکارها"}
      >
        {tokenTenants.length > 0 ? (
          <div className="space-y-4">
            <div className="space-y-4">
              {tokenTenants.map((t, i) => {
                const share = totalTokens > 0 ? (t.tokens / totalTokens) * 100 : 0;
                const barPct = maxTokens > 0 ? Math.max(4, (t.tokens / maxTokens) * 100) : 0;
                return (
                  <div key={t.id} className="flex items-center gap-3">
                    <span className={cn(
                      "grid size-7 shrink-0 place-items-center rounded-lg border text-[11px] font-bold",
                      RANK_TONES[i] || "bg-muted text-muted-foreground border-border"
                    )}>
                      {toFa(i + 1)}
                    </span>
                    <div className="w-36 sm:w-52 shrink-0 min-w-0">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="text-sm font-medium truncate">{t.name}</span>
                        {t.isPlatform && <Badge variant="secondary" className="text-[9px] shrink-0 px-1.5 py-0">پلتفرم</Badge>}
                      </div>
                      <div className="text-[11px] text-muted-foreground truncate mt-0.5">
                        {t.slug && <span className="font-mono" dir="ltr">{t.slug}</span>}
                        {t.plan && <span>{t.slug ? " · " : ""}{t.plan}</span>}
                      </div>
                    </div>
                    <div className="flex-1 min-w-0" dir="rtl">
                      <div className="h-2.5 w-full rounded-full bg-muted overflow-hidden">
                        <div
                          className="h-full rounded-full transition-all"
                          style={{ width: `${barPct}%`, background: CHART_COLORS[i % CHART_COLORS.length] }}
                        />
                      </div>
                    </div>
                    <div className="w-24 sm:w-28 shrink-0 text-left">
                      <div className="text-xs font-bold tabular-nums">{formatNumber(t.tokens)}</div>
                      <div className="text-[10px] text-muted-foreground tabular-nums">{toFa(share.toFixed(1))}٪ از کل</div>
                    </div>
                  </div>
                );
              })}
            </div>
            {zeroConsumers > 0 && (
              <p className="border-t pt-3 text-[11px] text-muted-foreground leading-5">
                {toFa(zeroConsumers)} کسب‌وکار دیگر نیز در این فهرست هستند اما هنوز مصرف توکنی نداشته‌اند.
              </p>
            )}
          </div>
        ) : (
          <div className="rounded-2xl border border-dashed bg-muted/20 p-10 text-center">
            <span className="mx-auto mb-3 grid size-12 place-items-center rounded-xl bg-muted text-muted-foreground"><Cpu className="size-6" /></span>
            <div className="text-sm font-semibold">هنوز مصرف توکنی ثبت نشده است</div>
            <p className="text-xs text-muted-foreground mt-1.5 leading-6">با ارسال پیام در منشی‌های هوشمند، مصرف توکن مدل‌ها و کسب‌وکارها در این صفحه نمایش داده می‌شود.</p>
          </div>
        )}
      </SectionCard>

      {/* Token usage by model */}
      <SectionCard
        title="مصرف مدل‌های هوش مصنوعی"
        description="سهم هر مدل از کل توکن‌های مصرف‌شده در گفتگوها"
      >
        {models.length > 0 ? (
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {models.map((m) => {
              const share = totalTokens > 0 ? (m.tokens / totalTokens) * 100 : 0;
              return (
                <div key={m.model} className="rounded-2xl border bg-muted/20 p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="grid size-9 place-items-center rounded-lg bg-primary/10 text-primary"><Bot className="size-4" /></span>
                    <Badge variant="secondary" className="text-[10px] tabular-nums">{formatNumber(m.tokens)} توکن</Badge>
                  </div>
                  <div className="min-w-0">
                    <div className="font-mono text-sm font-semibold truncate" dir="ltr">{m.model}</div>
                    <div className="text-[11px] text-muted-foreground mt-1">
                      {formatNumber(m.requests)} درخواست · {toFa(share.toFixed(1))}٪ از کل
                    </div>
                  </div>
                  <Progress value={Math.min(100, share)} className="h-1.5" />
                </div>
              );
            })}
          </div>
        ) : (
          <div className="rounded-2xl border border-dashed bg-muted/20 p-8 text-center text-xs text-muted-foreground">
            هنوز مصرفی برای مدل‌های هوش مصنوعی ثبت نشده است.
          </div>
        )}

        <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-sky-500/25 bg-sky-500/5 p-3 text-[11px] text-sky-900 leading-6">
          <Info className="size-4 shrink-0 mt-0.5 text-sky-700" />
          <div>
            <strong>نکته مدیریت توکن:</strong> مدل و ارائه‌دهنده هر کسب‌وکار در بخش «تنظیم منشی» و از میان ارائه‌دهنده‌های تأییدشده یا اختصاصی خود کسب‌وکار انتخاب می‌شود و
            هر توکن مصرف‌شده با نام مدل واقعی پاسخ‌دهنده ثبت می‌گردد. قیمت‌گذاری توکنی جداگانه‌ای در صورتحساب فعلی وجود ندارد؛
            سقف توکن ماهانه هر پلن به‌صورت سخت اعمال می‌شود.
          </div>
        </div>
      </SectionCard>

      {/* Top tenants by tokens table */}
      <SectionCard
        title="برترین کسب‌وکارها بر اساس مصرف توکن"
        description="رتبه‌بندی بر اساس کل توکن مصرفی و سهم از مجموع پلتفرم"
      >
        {tokenTenants.length > 0 ? (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-14">رتبه</TableHead>
                <TableHead>کسب‌وکار</TableHead>
                <TableHead>پلن</TableHead>
                <TableHead className="text-left">توکن مصرفی</TableHead>
                <TableHead className="text-left">سهم از کل</TableHead>
                <TableHead className="text-left">هزینه تقریبی</TableHead>
                <TableHead className="text-left w-36">نسبت</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {tokenTenants.map((t, i) => {
                const share = totalTokens > 0 ? (t.tokens / totalTokens) * 100 : 0;
                return (
                  <TableRow key={t.id}>
                    <TableCell>
                      <span className={cn(
                        "grid size-7 place-items-center rounded-lg border text-[11px] font-bold",
                        RANK_TONES[i] || "bg-muted text-muted-foreground border-border"
                      )}>
                        {toFa(i + 1)}
                      </span>
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="font-medium text-sm truncate">{t.name}</span>
                        {t.isPlatform && <Badge variant="secondary" className="text-[9px] shrink-0 px-1.5 py-0">پلتفرم</Badge>}
                      </div>
                      <div className="text-[11px] text-muted-foreground font-mono" dir="ltr">{t.slug || "—"}</div>
                    </TableCell>
                    <TableCell>
                      <Badge variant="secondary" className="text-[10px]">{t.plan || "—"}</Badge>
                    </TableCell>
                    <TableCell className="text-left font-mono text-xs font-semibold whitespace-nowrap">
                      {formatNumber(t.tokens)}
                    </TableCell>
                    <TableCell className="text-left text-xs text-muted-foreground font-mono">
                      {toFa(share.toFixed(1))}٪
                    </TableCell>
                    <TableCell className="text-left text-xs text-muted-foreground whitespace-nowrap">
                      {formatToman(estimateTokenCost(t.tokens))}
                    </TableCell>
                    <TableCell>
                      <Progress value={Math.min(100, share)} className="h-1.5" />
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        ) : (
          <div className="py-8 text-center text-sm text-muted-foreground">هنوز مصرفی برای نمایش وجود ندارد.</div>
        )}
      </SectionCard>
    </div>
  );
}
