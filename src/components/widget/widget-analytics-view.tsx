"use client";

import { useAsync, StatCard, CardSkeletons, ErrorState, SectionCard, CHART_COLORS } from "@/components/admin/shared";
import { api } from "@/lib/api-client";
import { formatNumber, formatDay, toFa } from "@/lib/format";
import type { WidgetAnalyticsData } from "@/lib/widget-analytics-types";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
import {
  AreaChart, Area, BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid,
} from "recharts";
import { Hand, Sparkles, Eye, Move, Activity, Info } from "lucide-react";

const EVENT_LABELS: Record<string, string> = {
  widget_open: "باز شدن ویجت",
  widget_close: "بسته شدن ویجت",
  launcher_click: "کلیک روی دکمه/ماسکوت",
  mascot_poke: "پوک کردن ماسکوت",
  mascot_drag_start: "شروع کشیدن ماسکوت",
  mascot_drop: "رها کردن ماسکوت",
  mascot_throw: "پرتاب کردن ماسکوت",
  mascot_action: "اجرای حرکت ماسکوت",
  voice_hold: "نگه‌داشتن برای صحبت",
};

const ACTION_LABELS: Record<string, string> = {
  dance: "رقص", jump: "پرش", spin: "چرخش", wave: "دست‌تکان‌دادن", sing: "آواز",
  walk: "قدم‌زدن", hide: "قایم‌شدن", cookie: "کلوچه", nap: "چرت",
};

export function WidgetAnalyticsPanel({
  endpoint,
  showTenantTable = false,
}: {
  endpoint: string;
  showTenantTable?: boolean;
}) {
  const { data, loading, error, reload } = useAsync<WidgetAnalyticsData>(
    () => api(endpoint),
    [endpoint],
  );

  if (loading) {
    return (
      <div className="space-y-4">
        <CardSkeletons count={6} />
        <Card className="p-5"><Skeleton className="h-64 w-full" /></Card>
      </div>
    );
  }
  if (error || !data) {
    return <ErrorState message={error || "اطلاعات تعامل ویجت یافت نشد"} onReload={reload} />;
  }

  const t = data.totals;
  const retentionDays = data.retentionDays || 30;
  const retentionLabel = toFa(retentionDays);
  const daily = data.daily.map((p) => ({ ...p, label: formatDay(p.date) }));
  const eventData = data.byEvent.slice(0, 8).map((e) => ({
    name: EVENT_LABELS[e.event] || e.event,
    count: e.count,
  }));
  const actionData = data.actions.map((a) => ({
    name: ACTION_LABELS[a.action] || a.action,
    count: a.count,
  }));

  return (
    <div className="space-y-4">
      <div className="flex items-start gap-2 rounded-lg border bg-muted/40 px-3 py-2 text-[11px] text-muted-foreground">
        <Info className="size-3.5 mt-0.5 shrink-0" />
        <span>
          داده‌های تعامل ویجت فقط برای {retentionLabel} روز اخیر نگهداری می‌شوند و رویدادهای قدیمی‌تر به‌صورت خودکار حذف می‌شوند.
        </span>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        <StatCard label={`رویدادهای ${retentionLabel} روز اخیر`} value={formatNumber(t.total)} hint="با حذف خودکار رویدادهای قدیمی‌تر" icon={<Activity className="size-4" />} accent="primary" />
        <StatCard label={`نشست‌های ${retentionLabel} روز اخیر`} value={formatNumber(t.sessions)} hint="بر اساس شناسه نشست مرورگر" icon={<Eye className="size-4" />} accent="sky" />
        <StatCard label="باز شدن ویجت" value={formatNumber(t.opens)} hint={`${formatNumber(t.closes)} بار بسته شده`} icon={<Sparkles className="size-4" />} accent="teal" />
        <StatCard label="کلیک روی دکمه/ماسکوت" value={formatNumber(t.clicks)} icon={<Hand className="size-4" />} accent="violet" />
        <StatCard label="پوک کردن ماسکوت" value={formatNumber(t.pokes)} icon={<Hand className="size-4" />} accent="pink" />
        <StatCard label="کشیدن / پرتاب" value={`${formatNumber(t.drags)} / ${formatNumber(t.throws)}`} hint={`${formatNumber(t.drops)} رها کردن عادی`} icon={<Move className="size-4" />} accent="amber" />
        <StatCard label="حرکت‌های ماسکوت" value={formatNumber(t.actions)} hint="رقص، پرش، چرخش و..." icon={<Sparkles className="size-4" />} accent="primary" />
        <StatCard label="نگه‌داشتن برای صحبت" value={formatNumber(t.voiceHolds)} icon={<Activity className="size-4" />} accent="sky" />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <SectionCard title={`روند تعامل ${retentionLabel} روز اخیر`} description="کل رویدادها، باز شدن ویجت و بازی با ماسکوت" className="lg:col-span-2">
          <div dir="ltr" className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={daily} margin={{ top: 6, right: 6, left: 6, bottom: 0 }}>
                <defs>
                  <linearGradient id="waTotal" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#10b981" stopOpacity={0.35} />
                    <stop offset="100%" stopColor="#10b981" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="waInter" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#8b5cf6" stopOpacity={0.3} />
                    <stop offset="100%" stopColor="#8b5cf6" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" strokeOpacity={0.6} vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 10 }} tickLine={false} axisLine={false} interval={4} />
                <YAxis tick={{ fontSize: 10 }} tickLine={false} axisLine={false} width={36} allowDecimals={false} />
                <Tooltip contentStyle={{ fontSize: 12, borderRadius: 8, border: "1px solid var(--border)", direction: "rtl" }} />
                <Area type="monotone" dataKey="total" name="کل رویدادها" stroke="#10b981" strokeWidth={2} fill="url(#waTotal)" />
                <Area type="monotone" dataKey="interactions" name="بازی با ماسکوت" stroke="#8b5cf6" strokeWidth={2} fill="url(#waInter)" />
                <Area type="monotone" dataKey="opens" name="باز شدن ویجت" stroke="#0ea5e9" strokeWidth={1.5} fill="transparent" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </SectionCard>

        <SectionCard title="پرکاربردترین رویدادها" description={`${retentionLabel} روز اخیر`}>
          <div dir="ltr" className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={eventData} layout="vertical" margin={{ top: 0, right: 12, left: 6, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" strokeOpacity={0.6} horizontal={false} />
                <XAxis type="number" tick={{ fontSize: 10 }} tickLine={false} axisLine={false} allowDecimals={false} />
                <YAxis type="category" dataKey="name" tick={{ fontSize: 10 }} tickLine={false} axisLine={false} width={110} />
                <Tooltip contentStyle={{ fontSize: 12, borderRadius: 8, direction: "rtl" }} formatter={(v: any) => [formatNumber(v), "تعداد"]} />
                <Bar dataKey="count" radius={[0, 6, 6, 0]} fill="#14b8a6" barSize={16} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </SectionCard>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <SectionCard
          title="حرکت‌های محبوب ماسکوت"
          description={`${retentionLabel} روز اخیر`}
          className={showTenantTable ? "" : "lg:col-span-3"}
        >
          {actionData.length === 0 ? (
            <p className="text-xs text-muted-foreground py-8 text-center">هنوز حرکت ماسکوتی ثبت نشده است.</p>
          ) : (
            <div className="space-y-2">
              {actionData.map((a, i) => (
                <div key={a.name} className="flex items-center justify-between gap-2 text-xs">
                  <span className="flex items-center gap-2">
                    <span className="size-2.5 rounded-sm" style={{ background: CHART_COLORS[i % CHART_COLORS.length] }} />
                    {a.name}
                  </span>
                  <span className="font-medium tabular-nums">{formatNumber(a.count)}</span>
                </div>
              ))}
            </div>
          )}
        </SectionCard>

        {showTenantTable && (
          <SectionCard title="تعامل به تفکیک کسب‌وکار" description="برای فهمیدن اینکه کدام سایت‌ها بیشتر با ویجت بازی می‌کنند" className="lg:col-span-2">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>کسب‌وکار</TableHead>
                  <TableHead className="text-left">کل</TableHead>
                  <TableHead className="text-left">باز شدن</TableHead>
                  <TableHead className="text-left">پوک</TableHead>
                  <TableHead className="text-left">کشیدن</TableHead>
                  <TableHead className="text-left">پرتاب</TableHead>
                  <TableHead className="text-left">حرکت‌ها</TableHead>
                  <TableHead className="text-left">صدا</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.byTenant.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={8} className="text-center text-xs text-muted-foreground py-6">هنوز تعاملی ثبت نشده است.</TableCell>
                  </TableRow>
                ) : data.byTenant.map((row) => (
                  <TableRow key={row.id}>
                    <TableCell>
                      <div className="font-medium">{row.name}</div>
                      <div className="text-[11px] text-muted-foreground" dir="ltr">{row.slug}</div>
                    </TableCell>
                    <TableCell className="text-left tabular-nums">{formatNumber(row.total)}</TableCell>
                    <TableCell className="text-left tabular-nums">{formatNumber(row.opens)}</TableCell>
                    <TableCell className="text-left tabular-nums">{formatNumber(row.pokes)}</TableCell>
                    <TableCell className="text-left tabular-nums">{formatNumber(row.drags)}</TableCell>
                    <TableCell className="text-left tabular-nums">{formatNumber(row.throws)}</TableCell>
                    <TableCell className="text-left tabular-nums">{formatNumber(row.actions)}</TableCell>
                    <TableCell className="text-left tabular-nums">{formatNumber(row.voiceHolds)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </SectionCard>
        )}
      </div>
    </div>
  );
}
