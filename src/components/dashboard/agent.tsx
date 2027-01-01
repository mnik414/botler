"use client";
import * as React from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Slider } from "@/components/ui/slider";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { Save, Loader2, Wand2, Globe, MessageSquare, Instagram, Phone, Mic, Headphones, TrendingUp, Sparkles, Plus, Trash2, PlugZap, KeyRound, AlertTriangle, Cpu } from "lucide-react";
import { api, type AgentConfig } from "@/lib/api-client";
import { useApp } from "@/store/app-store";
import { toFa } from "@/lib/format";
import { getBusinessType } from "@/lib/business-types";
import { toast } from "sonner";
import { FloatingWidget } from "@/components/widget/chat-widget";
import { SectionCard, LoadingBlock, ErrorBlock, useAsync } from "./shared";
import { isDecisionModelName, decisionModelPlaceholder } from "@/lib/decision-models";

const CHANNELS = [
  { value: "website", label: "وب‌سایت", icon: Globe },
  { value: "widget", label: "ویجت", icon: MessageSquare },
  { value: "instagram", label: "اینستاگرام", icon: Instagram },
  { value: "whatsapp", label: "واتساپ", icon: Phone },
  { value: "telegram", label: "تلگرام", icon: MessageSquare },
  { value: "bale", label: "بله", icon: MessageSquare },
  { value: "voice", label: "صوتی", icon: Mic },
];

interface ProviderRow {
  id: string; name: string; type: string; model: string; baseUrl: string; isActive: boolean; isGlobal: boolean;
  healthState?: string; lastError?: string; lastTestedAt?: string | null; lastTestOk?: boolean | null; createdAt?: string;
}

function ProviderManager({ tenantId, providers, reload, onChanged }: { tenantId: string; providers: ProviderRow[]; reload: () => void; onChanged: () => void }) {
  const [dialogOpen, setDialogOpen] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [testingId, setTestingId] = React.useState<string | null>(null);
  const [form, setForm] = React.useState({ name: "", type: "openai", apiKey: "", baseUrl: "", model: "" });
  const [types, setTypes] = React.useState<any[]>([]);

  React.useEffect(() => {
    api<{ providerTypes: any[] }>(`/api/ai-providers?tenantId=${tenantId}`).then((d) => setTypes(d.providerTypes || [])).catch(() => {});
  }, [tenantId]);
  const typeMeta = types.find((t) => t.code === form.type);

  const create = async () => {
    if (!form.name.trim()) { toast.error("نام ارائه‌دهنده الزامی است"); return; }
    setSaving(true);
    try {
      await api("/api/ai-providers", { method: "POST", body: JSON.stringify({ tenantId, ...form, model: form.model || typeMeta?.defaultModel || "" }) });
      toast.success("ارائه‌دهنده اضافه شد. با دکمه «تست اتصال» آن را بررسی کنید.");
      setDialogOpen(false);
      setForm({ name: "", type: "openai", apiKey: "", baseUrl: "", model: "" });
      reload();
    } catch (e: any) { toast.error(e.message || "خطا در افزودن ارائه‌دهنده"); } finally { setSaving(false); }
  };

  const test = async (p: ProviderRow) => {
    setTestingId(p.id);
    try {
      const res = await api<{ ok: boolean; reply?: string; error?: string }>("/api/ai-providers/test", { method: "POST", body: JSON.stringify({ tenantId, providerId: p.id }) });
      if (res.ok) toast.success("اتصال موفق: " + (res.reply || "OK")); else toast.error(res.error || "تست ناموفق بود");
      reload();
    } catch (e: any) { toast.error(e.message || "تست ناموفق بود"); } finally { setTestingId(null); }
  };

  const remove = async (p: ProviderRow) => {
    if (!window.confirm(`ارائه‌دهنده «${p.name}» حذف شود؟`)) return;
    try {
      await api(`/api/ai-providers/${p.id}?tenantId=${tenantId}`, { method: "DELETE" });
      toast.success("حذف شد."); reload(); onChanged();
    } catch (e: any) { toast.error(e.message || "خطا"); }
  };

  return (
    <SectionCard
      title="ارائه‌دهنده هوش مصنوعی"
      description="ارائه‌دهنده‌های تأییدشده پلتفرم یا ارائه‌دهنده اختصاصی خودتان (کلید به‌صورت رمزنگاری‌شده ذخیره می‌شود)"
      action={<Button size="sm" variant="outline" className="gap-1.5" onClick={() => setDialogOpen(true)}><Plus className="size-4" /> افزودن ارائه‌دهنده</Button>}
    >
      <div className="space-y-2">
        {providers.length === 0 && (
          <div className="flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/5 p-3 text-xs text-amber-800">
            <AlertTriangle className="size-4 shrink-0 mt-0.5" />
            هنوز هیچ ارائه‌دهنده هوش مصنوعی برای پلتفرم یا کسب‌وکار شما پیکربندی نشده است؛ تا زمان پیکربندی، پاسخ‌گویی هوشمند با خطای «پیکربندی نشده» متوقف می‌شود و سهمیه مصرف نمی‌شود. یک ارائه‌دهنده اضافه و تست کنید.
          </div>
        )}
        {providers.map((p) => (
          <div key={p.id} className="flex flex-col gap-2.5 rounded-lg border p-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-sm font-medium flex-wrap">
                <span className="truncate">{p.name}</span>
                <Badge variant="outline" className="text-[10px]">{p.type}</Badge>
                <Badge variant="secondary" className="text-[10px] font-mono" dir="ltr">{p.model}</Badge>
                {p.isGlobal ? <Badge variant="outline" className="text-[10px]">عمومی پلتفرم</Badge> : <Badge variant="outline" className="text-[10px]">اختصاصی</Badge>}
                {isDecisionModelName(p.model) && <Badge variant="outline" className="text-[10px] border-violet-500/30 text-violet-700">مدل تصمیم‌گیری</Badge>}
                {p.healthState === "down" && <Badge variant="destructive" className="text-[10px]">قطع</Badge>}
                {p.healthState === "degraded" && <Badge className="text-[10px] bg-amber-500/15 text-amber-800">ناتراز</Badge>}
                {p.healthState === "healthy" && <Badge className="text-[10px] bg-emerald-500/15 text-emerald-800">سالم</Badge>}
              </div>
              {p.lastError && <div className="text-[11px] text-rose-700 mt-1 truncate">{p.lastError}</div>}
              <div className="text-[10px] text-muted-foreground mt-1" dir="ltr">{p.baseUrl}</div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
              <Button size="sm" variant="outline" className="gap-1" onClick={() => test(p)} disabled={testingId === p.id}>
                {testingId === p.id ? <Loader2 className="size-3.5 animate-spin" /> : <PlugZap className="size-3.5" />} تست اتصال
              </Button>
              {!p.isGlobal && (
                <Button size="icon" variant="ghost" className="size-8 text-destructive" aria-label={`حذف ارائه‌دهنده ${p.name}`} onClick={() => remove(p)}><Trash2 className="size-4" /></Button>
              )}
            </div>
          </div>
        ))}
      </div>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>افزودن ارائه‌دهنده اختصاصی</DialogTitle>
            <DialogDescription>کلید API فقط رمزنگاری‌شده ذخیره می‌شود و هرگز به مرورگر بازگردانده نمی‌شود. آدرس‌های داخلی/خصوصی مسدود هستند.</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5"><Label>نام نمایشی</Label><Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="مثلاً OpenAI شرکت" /></div>
              <div className="space-y-1.5">
                <Label>نوع ارائه‌دهنده</Label>
                <Select value={form.type} onValueChange={(v) => setForm({ ...form, type: v })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>{types.map((t) => <SelectItem key={t.code} value={t.code}>{t.label}</SelectItem>)}</SelectContent>
                </Select>
              </div>
            </div>
            <div className="space-y-1.5">
              <Label>کلید API {typeMeta?.needsKey === false ? "(اختیاری)" : ""}</Label>
              <Input dir="ltr" type="password" value={form.apiKey} onChange={(e) => setForm({ ...form, apiKey: e.target.value })} placeholder="sk-..." autoComplete="off" />
            </div>
            <div className="space-y-1.5">
              <Label>Base URL {typeMeta?.needsBaseUrl ? "(الزامی)" : "(اختیاری)"}</Label>
              <Input dir="ltr" value={form.baseUrl} onChange={(e) => setForm({ ...form, baseUrl: e.target.value })} placeholder={typeMeta?.needsBaseUrl ? "https://your-provider.example/v1" : "پیش‌فرض ارائه‌دهنده"} />
            </div>
            <div className="space-y-1.5">
              <Label>مدل</Label>
              <Input dir="ltr" value={form.model} onChange={(e) => setForm({ ...form, model: e.target.value })} placeholder={typeMeta?.defaultModel || "gpt-4o-mini"} />
              <p className="text-[10px] leading-5 text-muted-foreground">
                برای مدل‌های تصمیم‌گیری (مثل Gemini Decision 2) نوع ارائه‌دهنده را OpenCode/OpenRouter/Gemini انتخاب کنید و مدل را{" "}
                <code dir="ltr" className="font-mono">{decisionModelPlaceholder(form.type)}</code> بگذارید؛ سپس آن را در بخش «مدل تصمیم‌گیری» انتخاب کنید.
              </p>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDialogOpen(false)}>انصراف</Button>
            <Button onClick={create} disabled={saving} className="gap-1.5">{saving && <Loader2 className="size-4 animate-spin" />} افزودن</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </SectionCard>
  );
}

export function AgentTab({ tenantId }: { tenantId: string }) {
  const { session } = useApp();
  const { data, loading, error, reload } = useAsync<AgentConfig & { modelOverride?: string; aiProviderId?: string | null; decisionProviderId?: string | null; captureLeads?: boolean }>(() => api(`/api/agent/${tenantId}`), [tenantId]);
  const providersReq = useAsync<{ providers: ProviderRow[]; activeProviderId: string | null; decisionProviderId?: string | null; modelOverride: string }>(() => api(`/api/ai-providers?tenantId=${tenantId}`), [tenantId]);

  const [form, setForm] = React.useState<(AgentConfig & { modelOverride?: string; aiProviderId?: string | null; decisionProviderId?: string | null; captureLeads?: boolean }) | null>(null);
  const [saving, setSaving] = React.useState(false);
  const [generating, setGenerating] = React.useState(false);

  React.useEffect(() => { if (data) setForm({ ...data, modelOverride: data.modelOverride || "", aiProviderId: data.aiProviderId || "", decisionProviderId: data.decisionProviderId || "", captureLeads: data.captureLeads !== false }); }, [data]);

  if (loading) return <LoadingBlock lines={4} />;
  if (error || !data || !form) return <ErrorBlock message={error || undefined} onRetry={reload} />;

  const set = <K extends keyof typeof form>(k: K, v: any) => setForm((f) => (f ? { ...f, [k]: v } : f));
  const providers = providersReq.data?.providers || [];
  const activeProviders = providers.filter((p) => p.isActive);
  const selectedProvider = activeProviders.find((p) => p.id === form.aiProviderId);
  const selectedDecisionProvider = activeProviders.find((p) => p.id === form.decisionProviderId);

  const save = async () => {
    setSaving(true);
    try {
      await api(`/api/agent/${tenantId}`, {
        method: "PATCH",
        body: JSON.stringify({
          name: form.name,
          systemPrompt: form.systemPrompt,
          modelOverride: form.modelOverride || "",
          aiProviderId: form.aiProviderId || null,
          decisionProviderId: form.decisionProviderId || null,
          temperature: form.temperature,
          confidenceThreshold: form.confidenceThreshold,
          greetingMessage: form.greetingMessage,
          handoffNote: form.handoffNote || "",
          channels: form.channels,
          voiceEnabled: form.voiceEnabled,
          humanHandoff: form.humanHandoff,
          growthLoop: form.growthLoop,
          captureLeads: form.captureLeads !== false,
        }),
      });
      toast.success("تنظیمات منشی ذخیره شد.");
      reload(); providersReq.reload();
    } catch (e: any) { toast.error(e.message || "خطا"); } finally { setSaving(false); }
  };

  const generatePrompt = async () => {
    setGenerating(true);
    await new Promise((r) => setTimeout(r, 300));
    const bt = getBusinessType(session?.tenant?.businessType || "other");
    set("systemPrompt", bt.prompt);
    setGenerating(false);
    toast.success("پرامپت به قالب پیش‌فرض نوع کسب‌وکار بازنشانی شد. برای اعمال، ذخیره کنید.");
  };

  const toggleChannel = (ch: string, checked: boolean) => set("channels", checked ? [...form.channels, ch] : form.channels.filter((c) => c !== ch));

  return (
    <div className="grid lg:grid-cols-[1fr_360px] gap-4">
      <div className="space-y-4">
        <SectionCard title="هویت منشی" description="نام و پیام خوش‌آمدگویی">
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label>نام منشی</Label>
              <Input value={form.name} onChange={(e) => set("name", e.target.value)} placeholder="منشی هوشمند" />
              <p className="text-[10px] leading-5 text-muted-foreground">اگر در تب «نصب ویجت» ماسکوت شغلی را فعال کرده و برایش نامی گذاشته باشید، همان نام در معرفی ماسکوت و پاسخ‌های هوشمند ویجت استفاده می‌شود.</p>
            </div>
            <div className="space-y-1.5"><Label>پیام خوش‌آمدگویی</Label><Textarea value={form.greetingMessage} onChange={(e) => set("greetingMessage", e.target.value)} rows={2} /></div>
          </div>
        </SectionCard>

        <SectionCard title="پرامپت سیستم (System Prompt)" description="دستورالعمل رفتار منشی — قوانین امنیتی سرور همیشه بالاتر از این متن اعمال می‌شوند"
          action={
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button variant="outline" size="sm" className="gap-1.5" disabled={generating}>{generating ? <Loader2 className="size-4 animate-spin" /> : <Wand2 className="size-4" />} بازنشانی به قالب پیش‌فرض</Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader><AlertDialogTitle>بازنشانی پرامپت؟</AlertDialogTitle><AlertDialogDescription>پرامپت فعلی در فرم با قالب آماده نوع کسب‌وکار جایگزین می‌شود (تا ذخیره نکنید اعمال نمی‌شود).</AlertDialogDescription></AlertDialogHeader>
                <AlertDialogFooter><AlertDialogCancel>انصراف</AlertDialogCancel><AlertDialogAction onClick={generatePrompt}>بله، بازنویسی کن</AlertDialogAction></AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          }
        >
          <Textarea value={form.systemPrompt} onChange={(e) => set("systemPrompt", e.target.value)} rows={9} className="font-mono text-xs leading-6 resize-y" />
        </SectionCard>

        <SectionCard title="مدل و ارائه‌دهنده" description="انتخاب ارائه‌دهنده تأییدشده یا اختصاصی و مدل مؤثر">
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label>ارائه‌دهنده فعال</Label>
              <Select value={form.aiProviderId || "__auto__"} onValueChange={(v) => set("aiProviderId", v === "__auto__" ? "" : v)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="__auto__">خودکار (اولویت ارائه‌دهنده‌های پلتفرم)</SelectItem>
                  {activeProviders.map((p) => (
                    <SelectItem key={p.id} value={p.id}>{p.name} — {p.model}{p.isGlobal ? " (عمومی)" : ""}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-[11px] text-muted-foreground">
                در صورت خطای ارائه‌دهنده، سیستم به‌صورت خودکار به ارائه‌دهنده‌های بعدی (زنجیره جایگزین) با circuit breaker و backoff تلاش می‌کند.
              </p>
            </div>
            <div className="space-y-1.5">
              <Label>بازنویسی مدل (اختیاری)</Label>
              <Input dir="ltr" value={form.modelOverride || ""} onChange={(e) => set("modelOverride", e.target.value)} placeholder={selectedProvider?.model || "مدل پیش‌فرض ارائه‌دهنده"} />
              <p className="text-[11px] text-muted-foreground">خالی بگذارید تا مدل تعریف‌شده روی ارائه‌دهنده استفاده شود.</p>
            </div>
            <div className="space-y-1.5 rounded-lg border border-primary/20 bg-primary/5 p-3">
              <Label className="flex items-center gap-1.5"><Cpu className="size-3.5 text-primary" /> مدل تصمیم‌گیری (اختیاری — کاهش هزینه)</Label>
              <Select value={form.decisionProviderId || "__none__"} onValueChange={(v) => set("decisionProviderId", v === "__none__" ? "" : v)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="__none__">بدون مدل تصمیم‌گیری (تصمیم با مدل اصلی)</SelectItem>
                  {activeProviders.map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.name} — {p.model}{isDecisionModelName(p.model) ? " (مدل تصمیم‌گیری)" : ""}{p.isGlobal ? " (عمومی)" : ""}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-[11px] leading-5 text-muted-foreground">
                اگر انتخاب شود، تصمیم‌های سریع مثل «آیا پیام درخواست اقدام روی صفحه است؟» و «بهترین جای دکمه کجاست؟» با همین مدل تصمیم‌گیری (مثل Gemini Decision 2 با خروجی احتمال) انجام می‌شود تا مصرف مدل اصلی کمتر شود.
                برای افزودن مدل تصمیم‌گیری، در بخش ارائه‌دهنده‌های زیر یک ارائه‌دهنده با مدل <code dir="ltr" className="font-mono">gemini-decision-2</code> یا <code dir="ltr" className="font-mono">google/gemini-decision-2</code> اضافه کنید و اینجا انتخابش کنید.
              </p>
              {form.decisionProviderId && !selectedDecisionProvider && !providersReq.loading && (
                <p className="text-[11px] text-amber-700">ارائه‌دهنده مدل تصمیم‌گیری انتخاب‌شده غیرفعال یا حذف شده است.</p>
              )}
            </div>
            {activeProviders.length === 0 && !providersReq.loading && (
              <div className="flex items-start gap-2 rounded-lg border border-rose-500/30 bg-rose-500/5 p-3 text-xs text-rose-800">
                <AlertTriangle className="size-4 shrink-0 mt-0.5" /> هیچ ارائه‌دهنده فعالی وجود ندارد؛ پاسخ‌گویی هوشمند تا پیکربندی، با پیام «پیکربندی نشده» متوقف می‌ماند.
              </div>
            )}
          </div>
        </SectionCard>

        <ProviderManager tenantId={tenantId} providers={providers} reload={providersReq.reload} onChanged={reload} />

        <SectionCard title="پارامترهای پاسخگویی" description="دما، آستانه اطمینان و جریان‌ها">
          <div className="space-y-5">
            <div className="space-y-2">
              <div className="flex items-center justify-between"><Label>دمای پاسخگویی (Temperature)</Label><span className="text-xs tabular-nums text-muted-foreground">{toFa(form.temperature.toFixed(2))}</span></div>
              <Slider value={[form.temperature]} min={0} max={1} step={0.05} onValueChange={(v) => set("temperature", v[0])} />
            </div>
            <div className="space-y-2">
              <div className="flex items-center justify-between"><Label>آستانه اطمینان (Confidence Threshold)</Label><span className="text-xs tabular-nums text-muted-foreground">{toFa(Math.round(form.confidenceThreshold * 100))}٪</span></div>
              <Slider value={[form.confidenceThreshold]} min={0} max={1} step={0.05} onValueChange={(v) => set("confidenceThreshold", v[0])} />
              <p className="text-[11px] text-muted-foreground">اگر اطمینان پاسخ کمتر از این مقدار باشد، سوال در گزارش «سوالات بی‌پاسخ» ثبت می‌شود{form.humanHandoff ? " و گفتگو به اپراتور ارجاع داده می‌شود" : ""}.</p>
            </div>
          </div>
        </SectionCard>

        <SectionCard title="کانال‌ها و امکانات" description="کانال‌های پاسخگویی و رفتار منشی">
          <div className="space-y-5">
            <div className="space-y-2">
              <Label>کانال‌های فعال</Label>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {CHANNELS.map((c) => {
                  const active = form.channels.includes(c.value);
                  return (
                    <label key={c.value} className={`flex items-center gap-2 p-3 rounded-lg border cursor-pointer transition ${active ? "border-primary bg-primary/5" : "hover:bg-accent"}`}>
                      <Checkbox checked={active} onCheckedChange={(v) => toggleChannel(c.value, !!v)} />
                      <c.icon className="size-4 text-muted-foreground" />
                      <span className="text-sm">{c.label}</span>
                    </label>
                  );
                })}
              </div>
            </div>
            <div className="space-y-3">
              <ToggleRow icon={Sparkles} title="ثبت خودکار لید" description="وقت تشخیص شماره/ایمیل/نام در گفتگو، لید در CRM ثبت شود" checked={form.captureLeads !== false} onChange={(v) => set("captureLeads", v)} />
              <ToggleRow icon={Mic} title="پاسخگویی صوتی" description="گفتگوی صوتی ویجت (نگه داشتن دکمه و صحبت کردن) از تب «نصب ویجت» → بخش دستیار صفحه و گفتگوی صوتی فعال می‌شود" checked={form.voiceEnabled} onChange={(v) => set("voiceEnabled", v)} />
              <ToggleRow icon={Headphones} title="اتصال به اپراتور (پشتیبانی انسانی)" description="با روشن بودن، دکمه «اتصال به اپراتور» در ویجت نمایش داده می‌شود و در صورت درخواست مشتری یا اطمینان پایین، گفتگو به اپراتور ارجاع می‌شود. برای غیرفعال کردن کامل اتصال به اپراتور، خاموش کنید." checked={form.humanHandoff} onChange={(v) => set("humanHandoff", v)} />
              {form.humanHandoff && (
                <div className="space-y-1.5 rounded-lg border bg-muted/20 p-3">
                  <Label htmlFor="handoff-note">پیام تکمیلی اتصال به اپراتور (اختیاری)</Label>
                  <Textarea
                    id="handoff-note"
                    value={form.handoffNote || ""}
                    onChange={(e) => set("handoffNote", e.target.value)}
                    rows={3}
                    maxLength={1000}
                    placeholder="مثلاً: برای مشاوره درباره رژیم غذایی، لطفاً در واتساپ یا بله به شماره … پیام دهید."
                  />
                  <p className="text-[11px] leading-5 text-muted-foreground">
                    پس از پیام پیش‌فرض «درخواست شما ثبت شد…» در پاراگراف جدید نمایش داده می‌شود؛ برای اتصال خودکار به اپراتور هم همین متن به پاسخ منشی اضافه می‌شود. خالی بگذارید تا فقط پیام پیش‌فرض نمایش داده شود.
                  </p>
                </div>
              )}
              <ToggleRow icon={TrendingUp} title="حلقه رشد (Growth Loop)" description="تشخیص صاحبان کسب‌وکار در میان مشتریان" checked={form.growthLoop} onChange={(v) => set("growthLoop", v)} />
            </div>
          </div>
        </SectionCard>

        <div className="flex justify-end">
          <Button onClick={save} disabled={saving} size="lg" className="gap-1.5 w-full sm:w-auto">{saving ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />} ذخیره تنظیمات</Button>
        </div>
      </div>

      <div className="space-y-4 lg:sticky lg:top-20 h-fit">
        <Card className="gap-0 py-0 bg-primary/5 border-primary/20">
          <CardContent className="p-4 sm:p-6">
            <div className="flex items-center gap-2 mb-3"><Sparkles className="size-4 text-primary" /><div className="font-semibold text-sm">تست زنده منشی</div></div>
            <p className="text-xs text-muted-foreground mb-3">پس از ذخیره تغییرات، منشی را همین‌جا امتحان کنید.</p>
            <div className="h-[460px]"><FloatingWidget tenantId={tenantId} variant="panel" initialOpen /></div>
          </CardContent>
        </Card>
        <SectionCard title="خلاصه پیکربندی">
          <div className="space-y-2 text-sm">
            <SumRow label="نام منشی" value={form.name} />
            <SumRow label="ارائه‌دهنده" value={selectedProvider ? selectedProvider.name : "خودکار"} />
            <SumRow label="مدل مؤثر" value={form.modelOverride || selectedProvider?.model || "—"} />
            <SumRow label="دمای پاسخگویی" value={toFa(form.temperature.toFixed(2))} />
            <SumRow label="ثبت لید" value={<Badge variant="outline" className="text-[10px]">{form.captureLeads !== false ? "روشن" : "خاموش"}</Badge>} />
            <SumRow label="اتصال به اپراتور" value={<Badge variant="outline" className="text-[10px]">{form.humanHandoff ? "روشن" : "خاموش"}</Badge>} />
            <SumRow label="حلقه رشد" value={<Badge variant="outline" className="text-[10px]">{form.growthLoop ? "روشن" : "خاموش"}</Badge>} />
          </div>
        </SectionCard>
      </div>
    </div>
  );
}

function ToggleRow({ icon: Icon, title, description, checked, onChange }: { icon: any; title: string; description: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="flex items-start gap-3 p-3 rounded-lg border">
      <div className="grid place-items-center size-8 rounded-lg bg-muted text-muted-foreground shrink-0"><Icon className="size-4" /></div>
      <div className="flex-1 min-w-0"><div className="text-sm font-medium">{title}</div><div className="text-[11px] text-muted-foreground">{description}</div></div>
      <Switch checked={checked} onCheckedChange={onChange} />
    </div>
  );
}

function SumRow({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-2 py-1 border-b last:border-0">
      <span className="text-muted-foreground text-xs">{label}</span>
      <span className="font-medium text-xs text-left">{value}</span>
    </div>
  );
}
