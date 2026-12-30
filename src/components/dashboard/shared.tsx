"use client";
import * as React from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { AlertCircle, RefreshCw, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

/* ───────────────────────────── KpiCard ───────────────────────────── */
export function KpiCard({
  icon: Icon,
  label,
  value,
  hint,
  accent,
  className,
}: {
  icon: LucideIcon;
  label: string;
  value: React.ReactNode;
  hint?: React.ReactNode;
  accent?: string;
  className?: string;
}) {
  return (
    <Card className={cn("relative overflow-hidden gap-0 py-0", className)}>
      <CardContent className="p-4 sm:p-6">
        <div className="flex items-start justify-between gap-2 sm:gap-3">
          <div className="space-y-1 min-w-0 flex-1">
            <div className="text-[11px] sm:text-xs text-muted-foreground leading-5 sm:leading-normal">{label}</div>
            <div className="text-lg sm:text-2xl font-bold tracking-tight tabular-nums leading-tight break-words">{value}</div>
            {hint && <div className="text-[10px] sm:text-[11px] text-muted-foreground leading-4 sm:leading-normal break-words">{hint}</div>}
          </div>
          <div
            className="grid place-items-center size-8 sm:size-10 rounded-lg sm:rounded-xl shrink-0"
            style={{ background: (accent || "var(--primary)") + "22", color: accent || "var(--primary)" }}
          >
            <Icon className="size-4 sm:size-5" />
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

/* ───────────────────────────── SectionCard ───────────────────────────── */
export function SectionCard({
  title,
  description,
  action,
  children,
  className,
  bodyClassName,
}: {
  title?: React.ReactNode;
  description?: React.ReactNode;
  action?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  bodyClassName?: string;
}) {
  const hasHeader = !!(title || action);
  return (
    <Card className={cn("gap-0 py-0", className)}>
      {hasHeader && (
        <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3 space-y-0 px-4 pt-4 sm:flex-nowrap sm:items-center sm:px-6 sm:pt-6">
          <div className="min-w-0 flex-1 space-y-1">
            {title && <CardTitle className="text-[15px] leading-6 sm:text-base">{title}</CardTitle>}
            {description && <p className="text-[11px] leading-5 text-muted-foreground sm:text-xs sm:leading-normal">{description}</p>}
          </div>
          {action && <div className="flex max-w-full shrink-0 flex-wrap items-center gap-2">{action}</div>}
        </CardHeader>
      )}
      <CardContent className={bodyClassName || (hasHeader ? "px-4 pb-4 pt-3 sm:px-6 sm:pb-6 sm:pt-4" : "p-4 sm:p-6")}>{children}</CardContent>
    </Card>
  );
}

/* ───────────────────────────── Loading ───────────────────────────── */
export function LoadingBlock({ lines = 3 }: { lines?: number }) {
  return (
    <div className="space-y-3 p-1">
      {Array.from({ length: lines }).map((_, i) => (
        <Skeleton key={i} className="h-12 w-full" />
      ))}
    </div>
  );
}

export function KpiSkeleton() {
  return (
    <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-3 sm:gap-4">
      {Array.from({ length: 4 }).map((_, i) => (
        <Card key={i} className="gap-0 py-0">
          <CardContent className="p-4 sm:p-6">
            <div className="flex justify-between gap-2">
              <div className="space-y-2 flex-1">
                <Skeleton className="h-3 w-16 sm:w-20" />
                <Skeleton className="h-6 w-20 sm:h-7 sm:w-24" />
                <Skeleton className="h-3 w-16" />
              </div>
              <Skeleton className="size-8 sm:size-10 rounded-lg sm:rounded-xl" />
            </div>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}

/* ───────────────────────────── Error ───────────────────────────── */
export function ErrorBlock({ message, onRetry }: { message?: string; onRetry?: () => void }) {
  return (
    <Alert variant="destructive">
      <AlertCircle className="size-4" />
      <AlertTitle>خطا</AlertTitle>
      <AlertDescription className="flex items-center justify-between gap-3 flex-wrap">
        <span>{message || "بارگذاری اطلاعات ناموفق بود."}</span>
        {onRetry && (
          <Button size="sm" variant="outline" onClick={onRetry} className="gap-1.5">
            <RefreshCw className="size-3.5" /> تلاش مجدد
          </Button>
        )}
      </AlertDescription>
    </Alert>
  );
}

/* ───────────────────────────── Empty ───────────────────────────── */
export function EmptyState({ icon: Icon, title, description, action, illustration }: { icon?: LucideIcon; title: string; description?: string; action?: React.ReactNode; illustration?: string }) {
  return (
    <div className="flex flex-col items-center justify-center text-center py-6 px-3 sm:py-10 sm:px-4">
      {illustration ? (
        <img src={illustration} alt="" width={210} height={158} loading="lazy" className="w-[140px] sm:w-[210px] h-auto mb-2 select-none" />
      ) : Icon ? (
        <div className="grid place-items-center size-12 rounded-2xl bg-muted text-muted-foreground mb-3">
          <Icon className="size-6" />
        </div>
      ) : null}
      <div className="font-medium">{title}</div>
      {description && <p className="text-sm text-muted-foreground mt-1 max-w-sm">{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

/* ───────────────────────────── useAsync ───────────────────────────── */
export function useAsync<T>(fn: () => Promise<T>, deps: any[] = []): { data: T | null; loading: boolean; error: string | null; reload: () => void } {
  const [data, setData] = React.useState<T | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [tick, setTick] = React.useState(0);
  const fnRef = React.useRef(fn);
  React.useEffect(() => { fnRef.current = fn; });
  const depsKey = JSON.stringify(deps);
  const lastDepsKey = React.useRef<string | null>(null);
  const hasDataRef = React.useRef(false);

  React.useEffect(() => {
    let mounted = true;
    const depsChanged = lastDepsKey.current !== depsKey;
    lastDepsKey.current = depsKey;
    if (depsChanged) {
      setLoading(true);
      setError(null);
    }
    fnRef.current()
      .then((r) => {
        if (!mounted) return;
        hasDataRef.current = true;
        setData(r);
        setError(null);
        setLoading(false);
      })
      .catch((e) => {
        if (!mounted) return;
        // Background refreshes (polling) keep the last good data instead of
        // replacing the whole tab with an error/skeleton.
        if (depsChanged || !hasDataRef.current) {
          setError(e?.message || "خطا");
          setLoading(false);
        }
      });
    return () => {
      mounted = false;
    };
  }, [depsKey, tick]);

  const reload = React.useCallback(() => setTick((t) => t + 1), []);
  return { data, loading, error, reload };
}

/* ───────────────────────────── Percent ───────────────────────────── */
export function pct(used: number, limit: number) {
  if (!limit) return 0;
  return Math.min(100, Math.round((used / limit) * 100));
}
