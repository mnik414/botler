"use client";
import * as React from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  Copy, Check, Globe, Palette, Loader2, ExternalLink, Smartphone, AlertCircle,
  ShieldCheck, Code2, LayoutGrid, Clock, Save, Info, Sparkles, SlidersHorizontal,
  Plus, Trash2, MapPin, Headphones,
} from "lucide-react";
import { api } from "@/lib/api-client";
import { useApp } from "@/store/app-store";
import { toast } from "sonner";
import { FloatingWidget } from "@/components/widget/chat-widget";
import { buildWidgetSnippet, WIDGET_INTEGRATION_GUIDE, WIDGET_VERSION } from "@/lib/widget-snippet";
import { toFa, timeAgo } from "@/lib/format";
import { SectionCard, LoadingBlock, ErrorBlock, useAsync } from "./shared";
import { AvatarSettingsPanel, LauncherStylePicker } from "./avatar-settings";
import {
  cloneAvatarSettings,
  defaultAvatarSettings,
  getCharacterDef,
  sanitizeAvatarName,
  LAUNCHER_SIZE_MAX,
  LAUNCHER_SIZE_MIN,
  normalizeLauncherSize,
  type AvatarSettings,
  type LauncherStyle,
} from "@/lib/avatar/config";
import {
  WIDGET_ROUTE_MARGIN_X_MAX,
  WIDGET_ROUTE_MARGIN_Y_MAX,
  WIDGET_ROUTE_RULES_MAX,
  WIDGET_ROUTE_WIDTH_MAX,
  cleanWidgetRoutePath,
  cleanWidgetRouteQuery,
  normalizeWidgetRouteRules,
  type WidgetRouteRule,
} from "@/lib/widget-route-rules";

const ACCENT_PRESETS = ["#10b981", "#06b6d4", "#8b5cf6", "#f59e0b", "#ef4444", "#ec4899", "#0ea5e9", "#84cc16"];

export function WidgetTab({ tenantId }: { tenantId: string }) {
  const { session } = useApp();
  const { data: tenant, loading, error, reload } = useAsync<any>(() => api(`/api/tenants/${tenantId}`), [tenantId]);
  const [accent, setAccent] = React.useState("#10b981");
  const [domainsText, setDomainsText] = React.useState("");
  const [position, setPosition] = React.useState<"left" | "right">("left");
  const [launcherStyle, setLauncherStyle] = React.useState<LauncherStyle>("classic");
  const [launcherSize, setLauncherSize] = React.useState(100);
  const [smartPlacementEnabled, setSmartPlacementEnabled] = React.useState(false);
  const [smartPlacementMode, setSmartPlacementMode] = React.useState<"smooth" | "hide">("smooth");
  const [routeRules, setRouteRules] = React.useState<WidgetRouteRule[]>([]);
  const [avatar, setAvatar] = React.useState<AvatarSettings>(() => defaultAvatarSettings());
  const [bubbleText, setBubbleText] = React.useState("گفتگو با منشی");
  const [logoUrl, setLogoUrl] = React.useState("");
  const [fontFamily, setFontFamily] = React.useState("");
  const [fontUrl, setFontUrl] = React.useState("");
  const [identityEnabled, setIdentityEnabled] = React.useState(false);
  const [identityEndpoint, setIdentityEndpoint] = React.useState("/api/botler/identity");
  const [identitySecret, setIdentitySecret] = React.useState("");
  const [identityHasSecret, setIdentityHasSecret] = React.useState(false);
  const [quickText, setQuickText] = React.useState("");
  const [showSources, setShowSources] = React.useState(false);
  const [showConfidence, setShowConfidence] = React.useState(false);
  const [operatorHandoffEnabled, setOperatorHandoffEnabled] = React.useState(true);
  const [pageContextEnabled, setPageContextEnabled] = React.useState(false);
  const [assistantActionsEnabled, setAssistantActionsEnabled] = React.useState(false);
  const [assistantAllowHtmlEdits, setAssistantAllowHtmlEdits] = React.useState(false);
  const [assistantVisibleOnly, setAssistantVisibleOnly] = React.useState(true);
  const [assistantVoiceEnabled, setAssistantVoiceEnabled] = React.useState(false);
  const [assistantReadAloudEnabled, setAssistantReadAloudEnabled] = React.useState(true);
  const [assistantVoiceLang, setAssistantVoiceLang] = React.useState("");
  const [aiChatterEnabled, setAiChatterEnabled] = React.useState(false);
  const [aiChatterFunny, setAiChatterFunny] = React.useState(true);
  const [aiChatterInformative, setAiChatterInformative] = React.useState(true);
  const [aiChatterCustomEnabled, setAiChatterCustomEnabled] = React.useState(false);
  const [aiChatterCustomPrompt, setAiChatterCustomPrompt] = React.useState("");
  const [aiChatterPersonalize, setAiChatterPersonalize] = React.useState(false);
  const [aiChatterCooldownSec, setAiChatterCooldownSec] = React.useState(90);
  const [bubbleBaseTimeoutMs, setBubbleBaseTimeoutMs] = React.useState(3000);
  const [bubbleSmartTimeout, setBubbleSmartTimeout] = React.useState(true);
  const [saving, setSaving] = React.useState(false);
  const [copied, setCopied] = React.useState(false);

  React.useEffect(() => {
    if (!tenant) return;
    setAccent(tenant.accentColor || tenant.widgetSettings?.accentColor || "#10b981");
    setDomainsText((tenant.allowedDomains || []).join("\n"));
    setPosition(tenant.widgetSettings?.position === "right" ? "right" : "left");
    setLauncherStyle((tenant.widgetSettings?.launcherStyle as LauncherStyle) || "classic");
    setLauncherSize(normalizeLauncherSize(tenant.widgetSettings?.launcherSize));
    setSmartPlacementEnabled(!!tenant.widgetSettings?.smartPlacementEnabled);
    setSmartPlacementMode(tenant.widgetSettings?.smartPlacementMode === "hide" ? "hide" : "smooth");
    setRouteRules(normalizeWidgetRouteRules(tenant.widgetSettings?.routeRules || []));
    setAvatar(tenant.widgetSettings?.avatar ? cloneAvatarSettings(tenant.widgetSettings.avatar) : defaultAvatarSettings());
    setBubbleText(tenant.widgetSettings?.bubbleText || "گفتگو با منشی");
    setLogoUrl(tenant.widgetSettings?.logoUrl || "");
    setFontFamily(tenant.widgetSettings?.fontFamily || "");
    setFontUrl(tenant.widgetSettings?.fontUrl || "");
    setIdentityEnabled(tenant.identity?.enabled === true);
    setIdentityEndpoint(tenant.identity?.endpointPath || "/api/botler/identity");
    setIdentityHasSecret(tenant.identity?.hasSecret === true);
    setIdentitySecret("");
    setQuickText((tenant.widgetSettings?.quickQuestions || []).join("\n"));
    setShowSources(!!tenant.widgetSettings?.showSources);
    setShowConfidence(!!tenant.widgetSettings?.showConfidence);
    setOperatorHandoffEnabled(tenant.agent?.humanHandoff !== false);
    setPageContextEnabled(!!tenant.widgetSettings?.pageContextEnabled);
    setAssistantActionsEnabled(!!tenant.widgetSettings?.assistantActionsEnabled);
    setAssistantAllowHtmlEdits(!!tenant.widgetSettings?.assistantAllowHtmlEdits);
    setAssistantVisibleOnly(tenant.widgetSettings?.assistantVisibleOnly !== false);
    setAssistantVoiceEnabled(!!tenant.widgetSettings?.assistantVoiceEnabled);
    setAssistantReadAloudEnabled(tenant.widgetSettings?.assistantReadAloudEnabled !== false);
    setAssistantVoiceLang(tenant.widgetSettings?.assistantVoiceLang || "");
    setAiChatterEnabled(tenant.widgetSettings?.aiChatterEnabled === true);
    setAiChatterFunny(tenant.widgetSettings?.aiChatterFunny !== false);
    setAiChatterInformative(tenant.widgetSettings?.aiChatterInformative !== false);
    setAiChatterCustomEnabled(tenant.widgetSettings?.aiChatterCustomEnabled === true);
    setAiChatterCustomPrompt(typeof tenant.widgetSettings?.aiChatterCustomPrompt === "string" ? tenant.widgetSettings.aiChatterCustomPrompt : "");
    setAiChatterPersonalize(tenant.widgetSettings?.aiChatterPersonalize === true);
    const cooldown = Number(tenant.widgetSettings?.aiChatterCooldownSec);
    setAiChatterCooldownSec(Number.isFinite(cooldown) ? Math.max(15, Math.min(600, Math.round(cooldown))) : 90);
    const bubbleMs = Number(tenant.widgetSettings?.bubbleBaseTimeoutMs);
    setBubbleBaseTimeoutMs(Number.isFinite(bubbleMs) ? Math.max(1000, Math.min(30000, Math.round(bubbleMs))) : 3000);
    setBubbleSmartTimeout(tenant.widgetSettings?.bubbleSmartTimeout !== false);
  }, [tenant]);

  if (loading) return <LoadingBlock lines={4} />;
  if (error || !tenant) return <ErrorBlock message={error || undefined} onRetry={reload} />;

  const origin = (typeof window !== "undefined" ? (process.env.NEXT_PUBLIC_SITE_URL || window.location.origin) : "").replace(/\/$/, "");
  const isLocalOrigin = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(origin);
  const safeAccent = /^#[0-9a-fA-F]{3,8}$/.test(accent) ? accent : "#10b981";
  const embedCode = buildWidgetSnippet({
    origin,
    tenantId,
    accentColor: safeAccent,
    position,
    launcherStyle,
    smartPlacementEnabled,
    smartPlacementMode,
    bubbleText,
    logoUrl,
    name: tenant.name,
    fontFamily,
    fontUrl,
  });
  const domains = String(domainsText || "").split(/[\n,]/).map((s) => s.trim()).filter(Boolean);
  const unrestricted = domains.length === 0;

  const copyEmbed = () => {
    navigator.clipboard.writeText(embedCode).then(() => {
      setCopied(true);
      toast.success("کد نصب کپی شد.");
      setTimeout(() => setCopied(false), 2000);
    });
  };

  const save = async () => {
    const nextRouteRules: WidgetRouteRule[] = [];
    const seenRules = new Set<string>();
    for (let i = 0; i < routeRules.length; i++) {
      const rule = routeRules[i];
      const path = cleanWidgetRoutePath(rule.path);
      if (!path) {
        toast.error(`مسیر قانون ${toFa(i + 1)} نامعتبر است. مسیر باید با / شروع شود و فاصله یا # نداشته باشد.`);
        return;
      }
      const rawQuery = typeof rule.query === "string" ? rule.query.trim() : "";
      if (rawQuery && !cleanWidgetRouteQuery(rawQuery)) {
        toast.error(`شرط Query قانون ${toFa(i + 1)} نامعتبر است. نمونه درست: tab=progress یا tab=*`);
        return;
      }
      const minW = rule.minWidth ?? null;
      const maxW = rule.maxWidth ?? null;
      if (minW !== null && maxW !== null && minW > maxW) {
        toast.error(`حداقل عرض قانون ${toFa(i + 1)} نباید بیشتر از حداکثر عرض باشد.`);
        return;
      }
      const normalized = normalizeWidgetRouteRules([{ ...rule, query: rawQuery }])[0];
      if (!normalized) {
        toast.error(`قانون مسیر ${toFa(i + 1)} نامعتبر است.`);
        return;
      }
      const key = `${normalized.path}|${normalized.query}|${normalized.minWidth ?? ""}|${normalized.maxWidth ?? ""}`;
      if (seenRules.has(key)) {
        toast.error(`قانون مسیر ${normalized.path}${normalized.query ? `?${normalized.query}` : ""} با همین محدوده عرض تکراری است.`);
        return;
      }
      seenRules.add(key);
      nextRouteRules.push(normalized);
    }
    if (aiChatterEnabled) {
      const customActive = aiChatterCustomEnabled && !!aiChatterCustomPrompt.trim();
      if (!aiChatterFunny && !aiChatterInformative && !customActive) {
        toast.error("حداقل یکی از انواع گفتار هوشمند (بامزه، نکته دانش یا سفارشی) را فعال کنید.");
        return;
      }
      if (aiChatterCustomEnabled && !aiChatterCustomPrompt.trim()) {
        toast.error("متن گفتار سفارشی را وارد کنید یا گزینه آن را خاموش کنید.");
        return;
      }
    }
    setSaving(true);
    try {
      const quickQuestions = quickText.split("\n").map((s) => s.trim()).filter(Boolean).slice(0, 8);
      const avatarToSave = {
        ...avatar,
        // Persist the mascot's built-in name when the owner leaves the field
        // blank, so the AI knows who it is without inheriting an old name.
        name: sanitizeAvatarName(avatar.name) || getCharacterDef(avatar.character).name,
      };
      if (operatorHandoffEnabled !== (tenant.agent?.humanHandoff !== false)) {
        await api(`/api/agent/${tenantId}`, {
          method: "PATCH",
          body: JSON.stringify({ humanHandoff: operatorHandoffEnabled }),
        });
      }
      await api(`/api/tenants/${tenantId}`, {
        method: "PATCH",
        body: JSON.stringify({
          accentColor: safeAccent,
          allowedDomains: domainsText,
          widgetSettings: {
            position, launcherStyle, launcherSize, smartPlacementEnabled, smartPlacementMode, routeRules: nextRouteRules, avatar: avatarToSave, bubbleText, logoUrl, fontFamily, fontUrl, quickQuestions, showSources, showConfidence, pageContextEnabled, accentColor: safeAccent,
            assistantActionsEnabled, assistantAllowHtmlEdits, assistantVisibleOnly, assistantVoiceEnabled, assistantReadAloudEnabled, assistantVoiceLang,
            aiChatterEnabled, aiChatterFunny, aiChatterInformative, aiChatterCustomEnabled, aiChatterCustomPrompt, aiChatterPersonalize, aiChatterCooldownSec,
            bubbleBaseTimeoutMs, bubbleSmartTimeout,
          },
          identity: {
            enabled: identityEnabled,
            endpointPath: identityEndpoint,
            ...(identitySecret.trim() ? { secret: identitySecret.trim() } : {}),
          },
        }),
      });
      toast.success("تنظیمات ویجت ذخیره شد.");
      reload();
    } catch (e: any) {
      toast.error(e.message || "خطا در ذخیره");
    } finally {
      setSaving(false);
    }
  };

  const installs: any[] = tenant.widgetInstalls || [];

  return (
    <div className="space-y-5">
      {unrestricted && (
        <div className="flex items-start gap-2.5 rounded-xl border border-amber-500/30 bg-amber-500/5 p-3 text-xs text-amber-800">
          <AlertCircle className="size-4 shrink-0 mt-0.5" />
          <div>
            <strong>حالت بدون محدودیت دامنه:</strong> در حال حاضر ویجت از هر دامنه‌ای قابل بارگذاری است. برای جلوگیری از سوءاستفاده، دامنه‌های سایت خود را در بخش «دامنه‌های مجاز» وارد کنید (مثلاً <code dir="ltr">example.com</code> یا <code dir="ltr">*.example.com</code>).
          </div>
        </div>
      )}
      {isLocalOrigin && (
        <div className="flex items-start gap-2.5 rounded-xl border border-amber-500/30 bg-amber-500/5 p-3 text-xs text-amber-800">
          <AlertCircle className="size-4 shrink-0 mt-0.5" />
          <div>
            <strong>آدرس محلی (localhost):</strong> کد نصب زیر فقط روی همین سیستم کار می‌کند و در سایت‌های واقعی (به‌خصوص HTTPS) بارگذاری نمی‌شود، چون مرورگر اسکریپت HTTP را در صفحه HTTPS مسدود می‌کند و localhost روی دستگاه بازدیدکننده به سیستم شما اشاره نمی‌کند. برای نصب روی سایت واقعی، <code dir="ltr">NEXT_PUBLIC_SITE_URL</code> را روی دامنه عمومی HTTPS تنظیم کنید، برنامه را مستقر کنید و کد را مجدداً از داشبورد کپی کنید.
          </div>
        </div>
      )}

      <div className="grid lg:grid-cols-2 gap-4">
        <SectionCard title="کد نصب ویجت" description={`نسخه ${WIDGET_VERSION} — اسنیپت واحد و امن برای بارگذاری async/defer`}
          action={
            <Button size="sm" variant="outline" onClick={copyEmbed} className="gap-1.5">
              {copied ? <Check className="size-4" /> : <Copy className="size-4" />} {copied ? "کپی شد" : "کپی کد نصب"}
            </Button>
          }
        >
          <div className="space-y-3">
            <div className="flex items-start gap-2 p-3 rounded-lg bg-emerald-500/5 border border-emerald-500/20">
              <ShieldCheck className="size-4 text-emerald-700 shrink-0 mt-0.5" />
              <div className="text-xs leading-5 text-muted-foreground">
                <strong>اسنیپت واحد:</strong> این کد در همه بخش‌ها یکسان است، در حالت async هم بدون خطا کار می‌کند، لودر با Shadow DOM از استایل سایت شما ایزوله است و iframe فقط پس از کلیک باز می‌شود (سبک و سریع).
              </div>
            </div>
            <pre tabIndex={0} aria-label="کد امبد ویجت" dir="ltr" className="bg-muted/40 border rounded-lg p-3 text-[11px] leading-5 overflow-y-auto max-h-64 font-mono whitespace-pre-wrap break-all">
{embedCode}
            </pre>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="outline" className="gap-1.5" onClick={() => window.open(`/?embed=1&tenantId=${encodeURIComponent(tenantId)}&accent=${encodeURIComponent(safeAccent)}`, "_blank")}>
                <ExternalLink className="size-3.5" /> تست ویجت
              </Button>
              <Button size="sm" variant="outline" className="gap-1.5" onClick={() => window.open(`/${tenant.slug}`, "_blank")}>
                <Globe className="size-3.5" /> صفحه عمومی کسب‌وکار
              </Button>
            </div>
            <div className="text-[11px] text-muted-foreground bg-muted/30 rounded-lg p-2.5">
              آدرس صفحه عمومی شما: <code dir="ltr" className="font-mono">{origin}/{tenant.slug}</code>
            </div>
          </div>
        </SectionCard>

        <SectionCard title="دامنه‌های مجاز و سلامت نصب" description="فقط دامنه‌های تأییدشده می‌توانند نشست ویجت بگیرند">
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="widget-domains">دامنه‌های مجاز (هر خط یک دامنه)</Label>
              <Textarea id="widget-domains" dir="ltr" value={domainsText} onChange={(e) => setDomainsText(e.target.value)} rows={4} placeholder={"example.com\nwww.example.com\n*.myshop.com"} className="font-mono text-xs text-left" />
              <p className="text-[11px] text-muted-foreground">بدون <code>https://</code>؛ برای زیردامنه‌ها از <code>*.example.com</code> استفاده کنید. دامنه خود پلتفرم همیشه برای پیش‌نمایش مجاز است.</p>
            </div>
            <div className="rounded-lg border p-3 space-y-2">
              <div className="text-xs font-semibold flex items-center gap-1.5"><LayoutGrid className="size-3.5 text-primary" /> وضعیت نصب (آخرین بازدیدها)</div>
              {installs.length === 0 ? (
                <p className="text-[11px] text-muted-foreground">هنوز بازدیدی از ویجت ثبت نشده است. پس از قرار دادن کد در سایت و باز کردن صفحه، دامنه و زمان اینجا نمایش داده می‌شود.</p>
              ) : (
                <div className="space-y-1">
                  {installs.map((w) => (
                    <div key={w.id} className="flex items-center justify-between gap-2 text-[11px]">
                      <span dir="ltr" className="font-mono truncate">{w.origin}</span>
                      <span className="text-muted-foreground flex items-center gap-1 shrink-0"><Clock className="size-3" /> {timeAgo(w.lastSeenAt)} · {toFa(w.count)} بار</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </SectionCard>
      </div>

      <SectionCard
        title="احراز هویت کاربران سایت (اتصال به سایت مشتری)"
        description="با فعال‌سازی این گزینه، ویجت از یک endpoint در سایت مشتری برای تشخیص کاربر واردشده استفاده می‌کند"
      >
        <div className="space-y-4">
          <div className="flex items-start justify-between gap-3 rounded-lg border p-3">
            <div>
              <div className="text-sm font-medium">فعال‌سازی شناسایی کاربر واردشده سایت</div>
              <div className="mt-1 text-[11px] leading-5 text-muted-foreground">
                سایت شما باید یک endpoint هم‌دامنه (مثلاً <code dir="ltr">/api/botler/identity</code>) داشته باشد که فقط برای کاربران واردشده یک توکن امضاشده کوتاه‌عمر برگرداند. مسیر و توکن امضا را از تنظیمات سوپرادمین سایت کپی و اینجا وارد کنید. توکن به‌صورت رمزنگاری‌شده ذخیره می‌شود و به مرورگر برنمی‌گردد.
              </div>
            </div>
            <Switch checked={identityEnabled} onCheckedChange={setIdentityEnabled} aria-label="فعال‌سازی شناسایی کاربر واردشده" />
          </div>
          <div className="grid sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="identity-endpoint">مسیر endpoint در سایت</Label>
              <Input
                id="identity-endpoint"
                dir="ltr"
                value={identityEndpoint}
                onChange={(e) => setIdentityEndpoint(e.target.value)}
                placeholder="/api/botler/identity"
                maxLength={200}
              />
              <p className="text-[10px] text-muted-foreground">باید با <code dir="ltr">/api/botler/</code> شروع شود.</p>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="identity-secret">توکن امضای مشترک (Secret)</Label>
              <Input
                id="identity-secret"
                dir="ltr"
                type="password"
                autoComplete="new-password"
                value={identitySecret}
                onChange={(e) => setIdentitySecret(e.target.value)}
                placeholder={identityHasSecret ? "•••••••• (ذخیره‌شده — برای تغییر وارد کنید)" : "توکن ۱۶+ کاراکتری از سایت"}
                maxLength={200}
              />
              <p className="text-[10px] text-muted-foreground">
                {identityHasSecret ? "توکن ذخیره شده است؛ برای حفظ آن خالی بگذارید." : "همان توکنی که در تنظیمات سایت ساخته شده را اینجا وارد کنید."}
              </p>
            </div>
          </div>
        </div>
      </SectionCard>

      <SectionCard
        title="دکمه شناور و کاراکتر"
        description="استایل دکمه را انتخاب کنید: ساده و حرفه‌ای، یا یک کاراکتر زنده و بازیگوش برای کسب‌وکارهای شادتر"
        action={<Badge variant="secondary" className="gap-1"><Sparkles className="size-3" /> جدید</Badge>}
      >
        <div className="space-y-5">
          <LauncherStylePicker value={launcherStyle} onChange={setLauncherStyle} />
          <div className="rounded-2xl border p-4 space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="text-sm font-medium flex items-center gap-1.5"><SlidersHorizontal className="size-4 text-primary" /> اندازه دکمه شناور</div>
                <div className="text-[11px] leading-5 text-muted-foreground mt-1">
                  روی همه استایل‌ها (قرص کلاسیک، دکمه گرد، لوگوی ثابت و کاراکتر) اعمال می‌شود. ۱۰۰٪ اندازه پیش‌فرض و ۵۰٪ نصف اندازه است.
                </div>
              </div>
              <Badge variant="secondary" className="shrink-0 tabular-nums" dir="ltr">{toFa(launcherSize)}٪</Badge>
            </div>
            <input
              type="range"
              min={LAUNCHER_SIZE_MIN}
              max={LAUNCHER_SIZE_MAX}
              step={5}
              value={launcherSize}
              onChange={(e) => setLauncherSize(normalizeLauncherSize(e.target.value))}
              aria-label="اندازه دکمه شناور"
              data-launcher-size={launcherSize}
              className="w-full accent-primary cursor-pointer"
            />
            <div className="flex flex-wrap items-center gap-1.5">
              {[50, 75, 100, 125, 150].map((size) => (
                <button
                  key={size}
                  type="button"
                  onClick={() => setLauncherSize(size)}
                  className={`rounded-lg border px-2.5 py-1 text-xs font-medium tabular-nums ${launcherSize === size ? "border-primary bg-primary text-primary-foreground" : "hover:bg-muted/50"}`}
                >
                  {toFa(size)}٪{size === 50 ? " (نصف)" : ""}
                </button>
              ))}
            </div>
          </div>
          <div className="rounded-2xl border p-4 space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="text-sm font-medium flex items-center gap-1.5"><Sparkles className="size-4 text-primary" /> جای هوشمند دکمه با هوش مصنوعی</div>
                <div className="text-[11px] leading-5 text-muted-foreground mt-1">
                  پیش از نمایش دکمه در شروع هر صفحه و هر تغییر مسیر، فقط عناصر ثابت و غیرمتحرک صفحه (نوارهای چسبان، شیت پایین، بنرها، دیالوگ‌ها و دکمه‌های شناور — بدون مقدار ورودی‌ها) برای هوش مصنوعی فرستاده می‌شود تا از بین چهار گوشه صفحه (بالا/پایین چپ و راست) بهترین گوشه را انتخاب کند. محتوای اسکرول‌شونده مانعی محسوب نمی‌شود؛ دکمه هرگز روی عناصر ثابت نمی‌افتد و در حالت برابر سمت راست را برای دست راست ترجیح می‌دهد. نتیجه بر اساس ساختار HTML ذخیره می‌شود و برای همان صفحه دوباره هزینه هوش مصنوعی نمی‌شود. اگر ارائه‌دهنده هوش مصنوعی در دسترس نباشد، یک انتخاب هوشمند جایگزین بدون توقف ویجت انجام می‌شود.
                </div>
              </div>
              <Switch checked={smartPlacementEnabled} onCheckedChange={setSmartPlacementEnabled} aria-label="فعال‌سازی جای هوشمند دکمه" />
            </div>
            {smartPlacementEnabled && (
              <div className="space-y-2 pt-2 border-t">
                <div className="text-xs font-medium">وقتی صفحه عوض می‌شود و دکمه باید جابه‌جا شود:</div>
                <div className="grid sm:grid-cols-2 gap-2.5" role="radiogroup" aria-label="نحوه جابه‌جایی دکمه">
                  <button
                    type="button"
                    role="radio"
                    aria-checked={smartPlacementMode === "smooth"}
                    data-smart-placement-mode="smooth"
                    onClick={() => setSmartPlacementMode("smooth")}
                    className={`text-right rounded-xl border p-3 transition ${smartPlacementMode === "smooth" ? "border-primary bg-primary/5 ring-2 ring-primary/20" : "hover:border-primary/40 hover:bg-muted/30"}`}
                  >
                    <span className="block text-xs font-semibold">انتقال نرم</span>
                    <span className="mt-1 block text-[11px] leading-5 text-muted-foreground">دکمه در گوشه قبلی می‌ماند تا جای جدید مشخص شود، سپس نرم به گوشه تازه می‌رود.</span>
                  </button>
                  <button
                    type="button"
                    role="radio"
                    aria-checked={smartPlacementMode === "hide"}
                    data-smart-placement-mode="hide"
                    onClick={() => setSmartPlacementMode("hide")}
                    className={`text-right rounded-xl border p-3 transition ${smartPlacementMode === "hide" ? "border-primary bg-primary/5 ring-2 ring-primary/20" : "hover:border-primary/40 hover:bg-muted/30"}`}
                  >
                    <span className="block text-xs font-semibold">پنهان شدن و نمایش دوباره</span>
                    <span className="mt-1 block text-[11px] leading-5 text-muted-foreground">دکمه در شروع تغییر مسیر فوراً پنهان می‌شود و بعد از تعیین جای جدید، در گوشه تازه ظاهر می‌شود.</span>
                  </button>
                </div>
              </div>
            )}
          </div>
          {launcherStyle === "mascot" ? (
            <div className="space-y-4">
              <div className="rounded-2xl border bg-muted/20 p-4 sm:p-5">
                <AvatarSettingsPanel avatar={avatar} onChange={setAvatar} launcherSize={launcherSize} />
              </div>
              <div className="rounded-2xl border bg-muted/20 p-4 sm:p-5 space-y-3" data-bubble-timing-panel>
                <div className="flex items-start gap-3">
                  <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                    <Clock className="size-4" />
                  </span>
                  <div className="min-w-0">
                    <div className="text-sm font-semibold">مدت نمایش حباب گفتگوی کاراکتر</div>
                    <div className="mt-0.5 text-[11px] leading-5 text-muted-foreground">
                      زمان پایه‌ای که هر حباب گفتگو روی صفحه می‌ماند را تعیین کنید. با روشن بودن «زمان هوشمند»، به ازای هر کاراکتر ۶۰ میلی‌ثانیه به زمان پایه اضافه می‌شود تا متن‌های طولانی‌تر زودتر محو نشوند. کلیک روی خود حباب هم آن را فوراً می‌بندد.
                    </div>
                  </div>
                </div>
                <div className="grid gap-3 sm:grid-cols-2 sm:items-start">
                  <div className="space-y-1.5">
                    <Label htmlFor="bubble-base-timeout" className="text-xs">زمان پایه نمایش حباب (ثانیه)</Label>
                    <Input
                      id="bubble-base-timeout"
                      dir="ltr"
                      type="number"
                      min={1}
                      max={30}
                      step={0.5}
                      value={bubbleBaseTimeoutMs / 1000}
                      onChange={(e) => {
                        const sec = Number(e.target.value);
                        setBubbleBaseTimeoutMs(Number.isFinite(sec) ? Math.max(1000, Math.min(30000, Math.round(sec * 1000))) : 3000);
                      }}
                    />
                    <p className="text-[10px] leading-4 text-muted-foreground">بین ۱ تا ۳۰ ثانیه. با زمان هوشمند خاموش، همه حباب‌ها دقیقاً همین مدت می‌مانند.</p>
                  </div>
                  <div className="flex items-start justify-between gap-3 rounded-xl border bg-background/60 p-3">
                    <div className="min-w-0">
                      <div className="text-xs font-semibold">زمان هوشمند بر اساس طول متن</div>
                      <div className="mt-0.5 text-[11px] leading-5 text-muted-foreground">
                        به زمان پایه، به ازای هر کاراکتر ۶۰ میلی‌ثانیه اضافه می‌شود (سقف ۶۰ ثانیه). خاموش = فقط زمان پایه.
                      </div>
                    </div>
                    <Switch checked={bubbleSmartTimeout} onCheckedChange={setBubbleSmartTimeout} aria-label="زمان هوشمند حباب بر اساس طول متن" />
                  </div>
                </div>
                <p className="text-[11px] text-muted-foreground">
                  نمونه: یک جمله ۶۰ کاراکتری حدود {toFa(((bubbleBaseTimeoutMs + (bubbleSmartTimeout ? 60 * 60 : 0)) / 1000).toFixed(1))} ثانیه نمایش داده می‌شود.
                </p>
              </div>
              <div className="rounded-2xl border bg-muted/20 p-4 sm:p-5 space-y-4" data-ai-chatter-panel>
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0">
                    <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                      <Sparkles className="size-4" />
                    </span>
                    <div className="min-w-0">
                      <div className="text-sm font-semibold">گفتارهای هوشمند کاراکتر</div>
                      <div className="mt-0.5 text-[11px] leading-5 text-muted-foreground">
                        وقتی فعال باشد، کاراکتر به‌جای جمله‌های ثابت، گاهی شوخی‌های کوتاهِ مرتبط با کسب‌وکار شما، نکته‌های مفید از پایگاه دانش یا گفتارهای سفارشی که خودتان تعریف می‌کنید را می‌گوید. محتوا با هوش مصنوعی ساخته و برای شما ذخیره می‌شود تا هزینه اضافه نداشته باشد.
                      </div>
                    </div>
                  </div>
                  <Switch
                    checked={aiChatterEnabled}
                    onCheckedChange={setAiChatterEnabled}
                    aria-label="فعال‌سازی گفتارهای هوشمند کاراکتر"
                    data-ai-chatter-enabled={aiChatterEnabled ? "on" : "off"}
                  />
                </div>
                {aiChatterEnabled && (
                  <div className="space-y-3 border-t pt-4">
                    <div className="grid sm:grid-cols-3 gap-2.5">
                      <button
                        type="button"
                        onClick={() => setAiChatterFunny((v) => !v)}
                        aria-pressed={aiChatterFunny}
                        className={`text-right rounded-xl border p-3 transition ${aiChatterFunny ? "border-primary bg-primary/5 ring-2 ring-primary/20" : "hover:border-primary/40 hover:bg-muted/30"}`}
                      >
                        <span className="block text-xs font-semibold">جوک و سلام‌های بامزه</span>
                        <span className="mt-1 block text-[11px] leading-5 text-muted-foreground">شوخی‌ها و احوالپرسی‌های کوتاه و هم‌حوزه با کسب‌وکار شما (مثلاً درباره رژیم، سفر یا فروشگاه)</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setAiChatterInformative((v) => !v)}
                        aria-pressed={aiChatterInformative}
                        className={`text-right rounded-xl border p-3 transition ${aiChatterInformative ? "border-primary bg-primary/5 ring-2 ring-primary/20" : "hover:border-primary/40 hover:bg-muted/30"}`}
                      >
                        <span className="block text-xs font-semibold">نکته‌های مفید از پایگاه دانش</span>
                        <span className="mt-1 block text-[11px] leading-5 text-muted-foreground">اطلاعات واقعی و کوتاه از دانش ثبت‌شده شما (ساعت کاری، خدمات، نکات کاربردی)</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setAiChatterCustomEnabled((v) => !v)}
                        aria-pressed={aiChatterCustomEnabled}
                        className={`text-right rounded-xl border p-3 transition ${aiChatterCustomEnabled ? "border-primary bg-primary/5 ring-2 ring-primary/20" : "hover:border-primary/40 hover:bg-muted/30"}`}
                      >
                        <span className="block text-xs font-semibold">گفتار سفارشی (دستور خودتان)</span>
                        <span className="mt-1 block text-[11px] leading-5 text-muted-foreground">هر موضوع یا لحنی که شما تعیین کنید؛ مثلاً جمله‌های تشویقی و انگیزشی. با گزینه‌های دیگر ترکیب می‌شود.</span>
                      </button>
                    </div>
                    {aiChatterCustomEnabled && (
                      <div className="space-y-1.5 rounded-xl border p-3">
                        <div className="flex items-center justify-between gap-2">
                          <Label htmlFor="ai-chatter-custom-prompt" className="text-xs">ماسکوت درباره چه چیزهایی حرف بزند؟</Label>
                          <span className="text-[10px] text-muted-foreground">{toFa(aiChatterCustomPrompt.length)} / ۷۰۰</span>
                        </div>
                        <Textarea
                          id="ai-chatter-custom-prompt"
                          rows={3}
                          maxLength={700}
                          value={aiChatterCustomPrompt}
                          onChange={(e) => setAiChatterCustomPrompt(e.target.value)}
                          placeholder="مثلاً: جمله‌های تشویقی و انگیزشی کوتاه برای ادامه دادن رژیم و عادت‌های سالم؛ یا شوخی‌های مهربان درباره ورزش صبحگاهی..."
                        />
                        <p className="text-[11px] leading-5 text-muted-foreground">
                          این خواسته با گفتارهای بامزه و نکته‌های دانش ترکیب می‌شود. هوش مصنوعی آن را به جمله‌های کوتاه و امن تبدیل می‌کند و قوانین ایمنی و حریم خصوصی همیشه بر آن اولویت دارند. برای استفاده از نام کاربر تأییدشده، گزینه شخصی‌سازی پایین را روشن کنید.
                        </p>
                      </div>
                    )}
                    <div className="grid gap-3 sm:grid-cols-2 sm:items-end">
                      <div className="space-y-1.5">
                        <Label htmlFor="ai-chatter-cooldown" className="text-xs">فاصله بین حرف‌های هوشمند</Label>
                        <select
                          id="ai-chatter-cooldown"
                          value={aiChatterCooldownSec}
                          onChange={(e) => setAiChatterCooldownSec(Math.max(15, Math.min(600, Number(e.target.value) || 90)))}
                          className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                        >
                          <option value={30}>پرانرژی — هر ۳۰ ثانیه</option>
                          <option value={90}>متعادل — هر ۹۰ ثانیه (پیشنهادی)</option>
                          <option value={180}>آرام — هر ۳ دقیقه</option>
                          <option value={300}>خیلی آرام — هر ۵ دقیقه</option>
                        </select>
                      </div>
                      <div className="flex items-start justify-between gap-3 rounded-xl border bg-background/60 p-3">
                        <div className="min-w-0">
                          <div className="text-xs font-semibold">شخصی‌سازی با اطلاعات کاربر سایت</div>
                          <div className="mt-0.5 text-[11px] leading-5 text-muted-foreground">
                            اگر سایت شما از طریق API احراز هویت، نام کاربر (و برنامه فعالش) را به ویجت بدهد، بعضی سلام‌ها با نام او ساخته می‌شوند. فقط برای کاربر تأییدشده.
                          </div>
                        </div>
                        <Switch
                          checked={aiChatterPersonalize}
                          onCheckedChange={setAiChatterPersonalize}
                          aria-label="شخصی‌سازی گفتارها با اطلاعات کاربر"
                        />
                      </div>
                    </div>
                    {!avatar.interactions.idleChatter && (
                      <div className="flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/5 p-2.5 text-[11px] leading-5 text-amber-800">
                        <Info className="size-3.5 shrink-0 mt-0.5" />
                        <span>برای شنیدن این جمله‌ها، گزینه «وراجی گاه‌به‌گاه» را در تنظیمات رفتار کاراکتر بالا هم روشن کنید.</span>
                      </div>
                    )}
                    {aiChatterEnabled && !aiChatterFunny && !aiChatterInformative && !(aiChatterCustomEnabled && aiChatterCustomPrompt.trim()) && (
                      <div className="text-[11px] text-destructive">حداقل یکی از انواع گفتار (بامزه، نکته دانش یا سفارشی با متن) را انتخاب کنید.</div>
                    )}
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="flex items-start gap-2.5 rounded-xl border bg-muted/30 p-3 text-xs leading-6 text-muted-foreground">
              <Info className="size-4 shrink-0 mt-0.5" />
              <span>
                {launcherStyle === "classic"
                  ? "قرص کلاسیک همان ظاهر فعلی ویجت است؛ مناسب کسب‌وکارهایی که نمی‌خواهند ظاهر سایتشان تغییر کند."
                  : launcherStyle === "round"
                    ? "دکمه گرد، جمع‌وجور و رسمی است: نشان باتلر یا لوگوی شما داخل یک دایره هم‌رنگ برند. نگه‌داشتن روی آن در صورت فعال‌بودن گفتار صوتی، ضبط را شروع می‌کند."
                    : "لوگوی ثابت بدون زمینه و بدون شلوغی نمایش داده می‌شود؛ مناسب برندهای رسمی. اگر لوگویی تنظیم نشده باشد، نشان باتلر با رنگ تیره نمایش داده می‌شود."}
                {" "}برای شخصیت‌های زنده و شیطون، گزینه «کاراکتر بازیگوش» را انتخاب کنید.
              </span>
            </div>
          )}
        </div>
      </SectionCard>

      <SectionCard
        title="موقعیت ویجت بر اساس مسیر صفحه"
        description="برای هر مسیر می‌توانید گوشه و فاصله دقیق دکمه/کاراکتر را تعیین کنید یا ویجت را در آن مسیر پنهان کنید"
        action={<Badge variant="secondary" className="gap-1"><MapPin className="size-3" /> جدید</Badge>}
      >
        <div className="space-y-4">
          <div className="flex items-start gap-2.5 rounded-xl border bg-muted/30 p-3 text-xs leading-6 text-muted-foreground">
            <Info className="size-4 shrink-0 mt-0.5" />
            <span>
              مسیر از <code dir="ltr">*</code> به‌عنوان وایلدکارد پشتیبانی می‌کند (مثلاً <code dir="ltr">/plan/*</code>). برای تفکیک صفحه‌هایی با مسیر یکسان، شرط Query جداگانه وارد کنید؛ مثلاً <code dir="ltr">tab=progress</code> یا <code dir="ltr">tab=*&amp;mode=full</code> (خالی یعنی هر Query). می‌توانید برای هر مسیر چند قانون با محدوده عرض صفحه متفاوت بسازید؛ مثلاً موبایل با «حداکثر عرض ۸۰۰» و دسکتاپ با «حداقل عرض ۸۰۱» تا دکمه در دسکتاپ جای دیگری برود. قانون دقیق‌تر (مسیر دقیق‌تر، Query دار، و محدوده عرض محدودتر) اولویت دارد. فاصله‌ها نسبت به لبه امن صفحه (safe area) محاسبه می‌شوند.
            </span>
          </div>

          {routeRules.length === 0 ? (
            <div className="rounded-xl border border-dashed p-4 text-center text-xs text-muted-foreground">
              هنوز قانونی برای مسیرها تعریف نشده است؛ ویجت در همه صفحات از تنظیمات پیش‌فرض و جای هوشمند استفاده می‌کند.
            </div>
          ) : (
            <div className="space-y-3">
              {routeRules.map((rule, index) => {
                const widthSummary = rule.minWidth !== null || rule.maxWidth !== null
                  ? `عرض صفحه ${rule.minWidth !== null ? `حداقل ${toFa(rule.minWidth)}` : ""}${rule.minWidth !== null && rule.maxWidth !== null ? " و " : ""}${rule.maxWidth !== null ? `حداکثر ${toFa(rule.maxWidth)}` : ""} پیکسل`
                  : "همه عرض‌های صفحه";
                return (
                <div key={index} className="rounded-xl border p-3 space-y-3" data-route-rule={index}>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label htmlFor={`route-rule-path-${index}`}>مسیر صفحه (پشتیبانی از * )</Label>
                      <Input
                        id={`route-rule-path-${index}`}
                        dir="ltr"
                        value={rule.path}
                        onChange={(e) => setRouteRules((prev) => prev.map((r, i) => i === index ? { ...r, path: e.target.value } : r))}
                        placeholder="/plan/*"
                        maxLength={200}
                        className="font-mono text-xs text-left"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor={`route-rule-query-${index}`}>شرط Query / پارامترها (اختیاری)</Label>
                      <Input
                        id={`route-rule-query-${index}`}
                        dir="ltr"
                        value={rule.query || ""}
                        onChange={(e) => setRouteRules((prev) => prev.map((r, i) => i === index ? { ...r, query: e.target.value } : r))}
                        placeholder="tab=progress&mode=full"
                        maxLength={200}
                        className="font-mono text-xs text-left"
                      />
                    </div>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.8fr)_minmax(0,0.8fr)_minmax(0,0.7fr)_minmax(0,0.7fr)_auto] lg:items-end">
                    <div className="space-y-1.5">
                      <Label htmlFor={`route-rule-mode-${index}`}>موقعیت در این مسیر</Label>
                      <select
                        id={`route-rule-mode-${index}`}
                        value={rule.hidden ? "hidden" : rule.corner}
                        onChange={(e) => {
                          const value = e.target.value;
                          setRouteRules((prev) => prev.map((r, i) => i === index ? (
                            value === "hidden"
                              ? { ...r, hidden: true }
                              : { ...r, hidden: false, corner: value === "bottom-left" ? "bottom-left" : "bottom-right" }
                          ) : r));
                        }}
                        className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                      >
                        <option value="bottom-right">پایین راست</option>
                        <option value="bottom-left">پایین چپ</option>
                        <option value="hidden">پنهان شود</option>
                      </select>
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor={`route-rule-minw-${index}`}>حداقل عرض صفحه (px)</Label>
                      <Input
                        id={`route-rule-minw-${index}`}
                        type="number"
                        dir="ltr"
                        min={1}
                        max={WIDGET_ROUTE_WIDTH_MAX}
                        step={1}
                        value={rule.minWidth ?? ""}
                        placeholder="بدون محدودیت"
                        onChange={(e) => {
                          const raw = e.target.value.trim();
                          const n = raw === "" ? null : Math.max(1, Math.min(WIDGET_ROUTE_WIDTH_MAX, Math.round(Number(raw))));
                          setRouteRules((prev) => prev.map((r, i) => i === index ? { ...r, minWidth: raw === "" || !Number.isFinite(Number(n)) ? null : n } : r));
                        }}
                        className="text-left tabular-nums"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor={`route-rule-maxw-${index}`}>حداکثر عرض صفحه (px)</Label>
                      <Input
                        id={`route-rule-maxw-${index}`}
                        type="number"
                        dir="ltr"
                        min={1}
                        max={WIDGET_ROUTE_WIDTH_MAX}
                        step={1}
                        value={rule.maxWidth ?? ""}
                        placeholder="بدون محدودیت"
                        onChange={(e) => {
                          const raw = e.target.value.trim();
                          const n = raw === "" ? null : Math.max(1, Math.min(WIDGET_ROUTE_WIDTH_MAX, Math.round(Number(raw))));
                          setRouteRules((prev) => prev.map((r, i) => i === index ? { ...r, maxWidth: raw === "" || !Number.isFinite(Number(n)) ? null : n } : r));
                        }}
                        className="text-left tabular-nums"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor={`route-rule-x-${index}`}>فاصله افقی (px)</Label>
                      <Input
                        id={`route-rule-x-${index}`}
                        type="number"
                        dir="ltr"
                        min={0}
                        max={WIDGET_ROUTE_MARGIN_X_MAX}
                        step={1}
                        disabled={rule.hidden}
                        value={rule.hidden ? 0 : rule.marginX}
                        onChange={(e) => {
                          const n = Number(e.target.value);
                          setRouteRules((prev) => prev.map((r, i) => i === index ? { ...r, marginX: Number.isFinite(n) ? Math.max(0, Math.min(WIDGET_ROUTE_MARGIN_X_MAX, Math.round(n))) : 0 } : r));
                        }}
                        className="text-left tabular-nums"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor={`route-rule-y-${index}`}>فاصله از پایین (px)</Label>
                      <Input
                        id={`route-rule-y-${index}`}
                        type="number"
                        dir="ltr"
                        min={0}
                        max={WIDGET_ROUTE_MARGIN_Y_MAX}
                        step={1}
                        disabled={rule.hidden}
                        value={rule.hidden ? 0 : rule.marginY}
                        onChange={(e) => {
                          const n = Number(e.target.value);
                          setRouteRules((prev) => prev.map((r, i) => i === index ? { ...r, marginY: Number.isFinite(n) ? Math.max(0, Math.min(WIDGET_ROUTE_MARGIN_Y_MAX, Math.round(n))) : 0 } : r));
                        }}
                        className="text-left tabular-nums"
                      />
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      onClick={() => setRouteRules((prev) => prev.filter((_, i) => i !== index))}
                      aria-label="حذف قانون مسیر"
                      className="text-muted-foreground hover:text-destructive"
                    >
                      <Trash2 className="size-4" />
                    </Button>
                  </div>
                  {rule.hidden ? (
                    <p className="text-[11px] text-muted-foreground">در این مسیر ویجت و کاراکتر کاملاً پنهان می‌شوند؛ در مسیرهای دیگر مثل قبل نمایش داده می‌شود. ({widthSummary}{rule.query ? `، Query: ${rule.query}` : ""})</p>
                  ) : (
                    <p className="text-[11px] text-muted-foreground">
                      دکمه/کاراکتر {rule.corner === "bottom-left" ? "در گوشه پایین چپ" : "در گوشه پایین راست"}، با فاصله افقی {toFa(rule.marginX)} و فاصله از پایین {toFa(rule.marginY)} پیکسل قرار می‌گیرد؛ {widthSummary}{rule.query ? `؛ Query: ${rule.query}` : ""}.
                    </p>
                  )}
                </div>
                );
              })}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="gap-1.5 w-full sm:w-auto"
              disabled={routeRules.length >= WIDGET_ROUTE_RULES_MAX}
              onClick={() => setRouteRules((prev) => [
                ...prev,
                {
                  path: "",
                  query: "",
                  minWidth: null,
                  maxWidth: null,
                  hidden: false,
                  corner: position === "left" ? "bottom-left" : "bottom-right",
                  marginX: 16,
                  marginY: 16,
                },
              ])}
            >
              <Plus className="size-3.5" /> افزودن قانون مسیر
            </Button>
            <span className="text-[11px] text-muted-foreground">حداکثر {toFa(WIDGET_ROUTE_RULES_MAX)} قانون؛ برای یک مسیر می‌توانید چند قانون با Query یا محدوده عرض متفاوت بسازید؛ دقیق‌ترین قانون منطبق انتخاب می‌شود.</span>
          </div>
        </div>
      </SectionCard>

      <div className="grid lg:grid-cols-[1fr_360px] gap-4">
        <SectionCard title="شخصی‌سازی ویجت" description="رنگ، موقعیت، متن حباب، سوالات سریع و نمایش منابع">
          <div className="space-y-5">
            <div className="space-y-2">
              <Label htmlFor="widget-accent">رنگ برند (Accent Color)</Label>
              <div className="flex items-center gap-2 flex-wrap">
                {ACCENT_PRESETS.map((c) => (
                  <button key={c} onClick={() => setAccent(c)} className={`size-9 rounded-lg border-2 transition ${accent === c ? "border-foreground scale-110" : "border-transparent hover:scale-105"}`} style={{ background: c }} aria-label={c} />
                ))}
                <div className="flex items-center gap-2 mr-2">
                  <Palette className="size-4 text-muted-foreground" />
                  <Input id="widget-accent" type="color" aria-label="رنگ برند ویجت" value={safeAccent} onChange={(e) => setAccent(e.target.value)} className="w-12 h-9 p-1 cursor-pointer" />
                  <code className="text-xs font-mono" dir="ltr">{safeAccent}</code>
                </div>
              </div>
            </div>
            <div className="grid sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label>موقعیت ویجت</Label>
                <div className="flex gap-2">
                  <Button type="button" variant={position === "left" ? "default" : "outline"} size="sm" onClick={() => setPosition("left")}>پایین چپ</Button>
                  <Button type="button" variant={position === "right" ? "default" : "outline"} size="sm" onClick={() => setPosition("right")}>پایین راست</Button>
                </div>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="widget-bubble">متن دکمه حباب</Label>
                <Input id="widget-bubble" value={bubbleText} onChange={(e) => setBubbleText(e.target.value)} maxLength={80} />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="widget-logo">آدرس لوگوی داخل ویجت (اختیاری، https)</Label>
              <Input id="widget-logo" dir="ltr" value={logoUrl} onChange={(e) => setLogoUrl(e.target.value)} placeholder="https://example.com/logo.png" />
            </div>
            <div className="grid sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label htmlFor="widget-font-family">فونت ویجت (اختیاری)</Label>
                <Input id="widget-font-family" dir="ltr" value={fontFamily} onChange={(e) => setFontFamily(e.target.value)} placeholder="Estedad" maxLength={80} />
                <p className="text-[10px] text-muted-foreground">نام دقیق فونت؛ برای مثال نامی که در <code dir="ltr">@font-face</code> سایت شما تعریف شده است.</p>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="widget-font-url">آدرس فایل فونت woff2 (اختیاری، https)</Label>
                <Input id="widget-font-url" dir="ltr" value={fontUrl} onChange={(e) => setFontUrl(e.target.value)} placeholder="https://example.com/font.woff2" maxLength={500} />
                <p className="text-[10px] text-muted-foreground">فایل فونت باید CORS داشته باشد تا داخل پنجره گفتگو بارگذاری شود.</p>
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="widget-quick">سوالات سریع (هر خط یک مورد)</Label>
              <Textarea id="widget-quick" value={quickText} onChange={(e) => setQuickText(e.target.value)} rows={4} placeholder={"ساعات کاری؟\nقیمت‌ها چطوره؟\nرزرو میز"} />
            </div>
            <div className="space-y-3 pt-2 border-t">
              <div className="flex items-start justify-between gap-3 rounded-lg border p-3">
                <div>
                  <div className="text-sm font-medium flex items-center gap-1.5"><Headphones className="size-3.5" /> اتصال به اپراتور (پشتیبانی انسانی)</div>
                  <div className="text-[11px] text-muted-foreground leading-5 mt-1">
                    وقتی روشن است، دکمه «اتصال به اپراتور» در ویجت نمایش داده می‌شود و در صورت درخواست مشتری یا اطمینان پایین، گفتگو به اپراتور ارجاع می‌شود. اگر اپراتور ندارید یا مدتی پاسخ نمی‌دهید، خاموش کنید تا دکمه مخفی شود و هیچ گفتگویی به اپراتور وصل نشود.
                  </div>
                  {tenant.entitlements?.featureFlags?.humanHandoff === false && (
                    <div className="text-[11px] text-amber-800 mt-1">قابلیت انتقال به اپراتور در پلن فعلی شما فعال نیست.</div>
                  )}
                </div>
                <Switch
                  checked={operatorHandoffEnabled}
                  onCheckedChange={setOperatorHandoffEnabled}
                  disabled={tenant.entitlements?.featureFlags?.humanHandoff === false}
                  aria-label="اتصال به اپراتور"
                />
              </div>
              <div className="flex items-center justify-between gap-3">
                <div>
                  <div className="text-sm font-medium">نمایش عنوان منابع به مشتری</div>
                  <div className="text-[11px] text-muted-foreground">به‌صورت پیش‌فرض مخفی است (توصیه امنیتی)</div>
                </div>
                <Switch checked={showSources} onCheckedChange={setShowSources} />
              </div>
              <div className="flex items-center justify-between gap-3">
                <div>
                  <div className="text-sm font-medium">نمایش درصد اطمینان به مشتری</div>
                  <div className="text-[11px] text-muted-foreground">به‌صورت پیش‌فرض مخفی است</div>
                </div>
                <Switch checked={showConfidence} onCheckedChange={setShowConfidence} />
              </div>
              <div className="flex items-start justify-between gap-3 rounded-lg border border-primary/25 bg-primary/5 p-3">
                <div>
                  <div className="text-sm font-medium">خواندن بخش قابل مشاهده صفحه (فقط برای همان گفتگو)</div>
                  <div className="text-[11px] text-muted-foreground leading-5 mt-1">
                    با فعال‌کردن این گزینه (اجازه صاحب کسب‌وکار)، ویجت هنگام پرسیدن سوال، متن بخشی از صفحه سایت را که کاربر در همان لحظه می‌بیند می‌خواند و فقط برای همان درخواست و همان کاربر در اختیار منشی قرار می‌دهد تا به سوالات مربوط به همان بخش (مثل «قیمت این محصول چنده؟» یا «این بخش چیه؟») پاسخ مرتبط بدهد. این محتوا در پایگاه دانش ذخیره یا با کاربران دیگر به اشتراک گذاشته نمی‌شود و فقط روی دامنه‌های مجاز و به‌صورت پیش‌فرض خاموش است.
                  </div>
                </div>
                <Switch checked={pageContextEnabled} onCheckedChange={setPageContextEnabled} aria-label="اجازه خواندن بخش قابل مشاهده صفحه" />
              </div>
            </div>
          </div>
        </SectionCard>

        <SectionCard title="دستیار صفحه و گفتگوی صوتی" description="اجرای اقدام روی صفحه سایت، ویرایش HTML و مکالمه صوتی — پیش‌فرض خاموش و وابسته به پلن">
          <div className="space-y-3">
            {!(tenant.entitlements?.featureFlags?.pageActions) && (
              <div className="flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/5 p-2.5 text-[11px] leading-5 text-amber-800">
                <AlertCircle className="size-3.5 shrink-0 mt-0.5" />
                <span>قابلیت «دستیار صفحه» در پلن فعلی شما فعال نیست؛ این گزینه‌ها پس از ارتقای پلن یا فعال‌سازی توسط مدیر پلتفرم اثر می‌کنند.</span>
              </div>
            )}
            {tenant.entitlements?.voiceMinutes === 0 && (
              <div className="flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/5 p-2.5 text-[11px] leading-5 text-amber-800">
                <AlertCircle className="size-3.5 shrink-0 mt-0.5" />
                <span>سهمیه دقیقه صوتی پلن فعلی شما صفر است؛ گفتار صوتی در این پلن غیرفعال است.</span>
              </div>
            )}
            <div className="flex items-start justify-between gap-3 rounded-lg border p-3">
              <div>
                <div className="text-sm font-medium">اقدام روی صفحه سایت (کلیک، اسکرول، پر کردن فرم)</div>
                <div className="text-[11px] text-muted-foreground leading-5 mt-1">
                  وقتی بازدیدکننده صریحاً درخواست کند، دستیار صفحه را می‌خواند و گام‌های ساختاریافته (بدون اجرای کد) را در صفحه سایت شما اجرا می‌کند؛ اقدامات حساس نیاز به تأیید کاربر دارند و قابل بازگردانی هستند. دسترسی فقط روی دامنه‌های مجاز.
                </div>
              </div>
              <Switch checked={assistantActionsEnabled} onCheckedChange={setAssistantActionsEnabled} aria-label="فعال‌سازی اقدامات صفحه" />
            </div>
            <div className="flex items-start justify-between gap-3 rounded-lg border p-3">
              <div>
                <div className="text-sm font-medium">فقط بخش قابل مشاهده صفحه (Viewport Only)</div>
                <div className="text-[11px] text-muted-foreground leading-5 mt-1">
                  وقتی فعال باشد، فقط المان‌ها و متن‌های داخل محدوده دید کاربر به دستیار فرستاده می‌شود؛ المان‌های خارج از دید، کنترل‌ها و اسکرول‌های آفلاین حذف می‌شوند. اگر مدیر پلتفرم این محدودیت را سراسری فعال کرده باشد، همیشه اعمال می‌شود.
                </div>
              </div>
              <Switch checked={assistantVisibleOnly} onCheckedChange={setAssistantVisibleOnly} aria-label="فقط بخش قابل مشاهده صفحه" />
            </div>
            <div className="flex items-start justify-between gap-3 rounded-lg border p-3">
              <div>
                <div className="text-sm font-medium">اجازه ویرایش HTML / استایل / متن صفحه</div>
                <div className="text-[11px] text-muted-foreground leading-5 mt-1">
                  درج یا تغییر متن، استایل، ویژگی‌ها و المان‌های ساده صفحه (اسکریپت، iframe، فرم و لینک خطرناک همیشه مسدود است). نیازمند فعال بودن اقدامات صفحه و اجازه مدیر پلتفرم.
                </div>
              </div>
              <Switch checked={assistantAllowHtmlEdits} onCheckedChange={setAssistantAllowHtmlEdits} aria-label="اجازه ویرایش HTML" />
            </div>
            <div className="flex items-start justify-between gap-3 rounded-lg border p-3">
              <div>
                <div className="text-sm font-medium">گفتگوی صوتی (نگه داشتن دکمه و صحبت کردن)</div>
                <div className="text-[11px] text-muted-foreground leading-5 mt-1">
                  بازدیدکننده با نگه داشتن دکمه شناور صحبت می‌کند و پیام پس از رها کردن ارسال می‌شود. اگر ارائه‌دهنده تبدیل گفتار به متن توسط مدیر پلتفرم تنظیم نشده باشد، از دیکته مرورگر با نمایش اطلاع‌رسانی استفاده می‌شود. مصرف دقیقه صوتی از سهمیه پلن کسر می‌شود.
                </div>
              </div>
              <Switch checked={assistantVoiceEnabled} onCheckedChange={setAssistantVoiceEnabled} aria-label="فعال‌سازی گفتگوی صوتی" />
            </div>
            <div className="flex items-start justify-between gap-3 rounded-lg border p-3">
              <div>
                <div className="text-sm font-medium">خواندن پاسخ‌ها با صدای بلند در حالت صوتی</div>
                <div className="text-[11px] text-muted-foreground leading-5 mt-1">پاسخ‌های اطلاعاتی با موتور گفتار مرورگر خوانده می‌شوند؛ پاسخ‌های فقط‌اقدام بی‌صدا اجرا می‌شوند.</div>
              </div>
              <Switch checked={assistantReadAloudEnabled} onCheckedChange={setAssistantReadAloudEnabled} aria-label="خواندن پاسخ با صدای بلند" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="widget-voice-lang">زبان تشخیص گفتار (اختیاری؛ BCP-47 مثل fa-IR یا en-US)</Label>
              <Input id="widget-voice-lang" dir="ltr" value={assistantVoiceLang} onChange={(e) => setAssistantVoiceLang(e.target.value)} placeholder={tenant.language === "fa" ? "fa-IR" : tenant.language} maxLength={16} />
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <Button onClick={save} disabled={saving} className="gap-1.5 w-full sm:w-auto">
                {saving ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />} ذخیره تنظیمات ویجت
              </Button>
              {accent !== (tenant.accentColor || "") && <span className="text-xs text-amber-700">تغییرات ذخیره نشده</span>}
            </div>
          </div>
        </SectionCard>

        <Card className="gap-0 py-0">
          <CardContent className="p-4 sm:p-6">
            <div className="text-sm font-semibold mb-3 flex items-center gap-1.5"><Smartphone className="size-4 text-primary" /> پیش‌نمایش زنده</div>
            <div className="mx-auto w-full max-w-[280px]">
              <div className="rounded-[2rem] border-4 border-foreground/80 p-2 bg-foreground/80 shadow-2xl">
                <div className="rounded-[1.6rem] overflow-hidden bg-background relative" style={{ height: 500 }}>
                  <FloatingWidget tenantId={tenantId} variant="panel" initialOpen accentColor={safeAccent} businessName={session?.tenant?.name} disablePageContext />
                </div>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      <SectionCard title="راهنمای نصب در وردپرس، شاپیفای، ویکس و GTM" description="کد نصب را در بخش مناسب قرار دهید">
        <div className="grid sm:grid-cols-2 gap-3 text-xs leading-6">
          {[
            ["وردپرس", WIDGET_INTEGRATION_GUIDE.wordpress],
            ["Shopify", WIDGET_INTEGRATION_GUIDE.shopify],
            ["Wix", WIDGET_INTEGRATION_GUIDE.wix],
            ["Google Tag Manager", WIDGET_INTEGRATION_GUIDE.gtm],
            ["SPA (React/Vue)", WIDGET_INTEGRATION_GUIDE.spa],
          ].map(([title, text]) => (
            <div key={title} className="rounded-lg border p-3">
              <div className="font-semibold mb-1 flex items-center gap-1.5"><Code2 className="size-3.5 text-primary" /> {title}</div>
              <p className="text-muted-foreground">{text}</p>
            </div>
          ))}
        </div>
        <div className="mt-3 flex items-start gap-2 rounded-lg bg-muted/40 p-3 text-[11px] text-muted-foreground">
          <Info className="size-3.5 shrink-0 mt-0.5" />
          اگر سایت شما CSP سخت‌گیرانه دارد، دامنه پلتفرم را در <code className="font-mono">script-src</code> و <code className="font-mono">frame-src</code> مجاز کنید. وضعیت نصب واقعی (دامنه و زمان آخرین بازدید) در بالا نمایش داده می‌شود.
        </div>
      </SectionCard>
    </div>
  );
}
