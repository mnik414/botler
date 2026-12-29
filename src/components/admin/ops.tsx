"use client";
import * as React from "react";
import { useAsync, ErrorState, SectionCard, StatCard } from "./shared";
import { api } from "@/lib/api-client";
import { formatDate, formatNumber, formatToman, timeAgo, toFa } from "@/lib/format";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { toast } from "sonner";
import {
  Users, Search, RefreshCw, ShieldCheck, KeyRound, Ban, RotateCcw, Trash2, Activity, Settings,
  AlertTriangle, Play, CheckCircle2, XCircle, Clock, Database, Server, HardDrive, FileText,
  MessageSquare, LifeBuoy, Megaphone, Plus, Loader2, Eye,
} from "lucide-react";

/* ───────────── Admin Users ───────────── */
export function AdminUsers() {
  const [q, setQ] = React.useState("");
  const [role, setRole] = React.useState("all");
  const [includeDeleted, setIncludeDeleted] = React.useState(false);
  const [tenants, setTenants] = React.useState<any[]>([]);
  const [busy, setBusy] = React.useState<string | null>(null);
  const [resetResult, setResetResult] = React.useState<{ email: string; password: string } | null>(null);
  const [createOpen, setCreateOpen] = React.useState(false);
  const [createForm, setCreateForm] = React.useState({ name: "", email: "", password: "", role: "business_owner", tenantId: "" });

  const qs = new URLSearchParams({ role, includeDeleted: includeDeleted ? "1" : "0" });
  if (q.trim()) qs.set("q", q.trim());
  const { data, loading, error, reload } = useAsync<{ users: any[]; total: number }>(() => api(`/api/admin/users?${qs}`), [q, role, includeDeleted]);
  React.useEffect(() => { api<any[]>("/api/tenants").then(setTenants).catch(() => {}); }, []);

  const patch = async (id: string, body: any, msg: string) => {
    setBusy(id);
    try { await api(`/api/admin/users/${id}`, { method: "PATCH", body: JSON.stringify(body) }); toast.success(msg); reload(); }
    catch (e: any) { toast.error(e.message || "خطا"); } finally { setBusy(null); }
  };
  const resetPassword = async (u: any) => {
    setBusy(u.id);
    try {
      const r = await api<{ temporaryPassword: string }>(`/api/admin/users/${u.id}/reset-password`, { method: "POST", body: JSON.stringify({}) });
      setResetResult({ email: u.email, password: r.temporaryPassword });
      reload();
    } catch (e: any) { toast.error(e.message || "خطا"); } finally { setBusy(null); }
  };
  const createUser = async () => {
    try {
      await api("/api/admin/users", { method: "POST", body: JSON.stringify({ ...createForm, tenantId: createForm.tenantId || null }) });
      toast.success("کاربر ساخته شد."); setCreateOpen(false); setCreateForm({ name: "", email: "", password: "", role: "business_owner", tenantId: "" }); reload();
    } catch (e: any) { toast.error(e.message || "خطا"); }
  };

  if (loading) return <div className="space-y-3"><Skeleton className="h-12 w-full" /><Skeleton className="h-96 w-full" /></div>;
  if (error || !data) return <ErrorState message={error || "خطا"} onReload={reload} />;

  return (
    <div className="space-y-4">
      <Card className="p-3 flex flex-wrap gap-2 items-center">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="size-4 absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="جستجوی نام یا ایمیل…" className="pr-8 h-9 text-sm" />
        </div>
        <Select value={role} onValueChange={setRole}>
          <SelectTrigger className="w-40 h-9"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">همه نقش‌ها</SelectItem>
            <SelectItem value="super_admin">مدیر سیستم</SelectItem>
            <SelectItem value="business_owner">مالک کسب‌وکار</SelectItem>
            <SelectItem value="operator">اپراتور</SelectItem>
          </SelectContent>
        </Select>
        <label className="flex items-center gap-2 text-xs"><Switch checked={includeDeleted} onCheckedChange={setIncludeDeleted} /> نمایش حذف‌شده‌ها</label>
        <Button size="sm" variant="outline" onClick={reload} className="gap-1.5"><RefreshCw className="size-3.5" /> تازه‌سازی</Button>
        <Button size="sm" onClick={() => setCreateOpen(true)} className="gap-1.5"><Plus className="size-4" /> کاربر جدید</Button>
      </Card>
      <SectionCard title="مدیریت کاربران" description={`${formatNumber(data.total)} کاربر`}>
        <div className="max-h-[65vh] overflow-y-auto scroll-area">
          <Table>
            <TableHeader><TableRow><TableHead>کاربر</TableHead><TableHead>نقش</TableHead><TableHead className="hidden md:table-cell">کسب‌وکار</TableHead><TableHead className="hidden sm:table-cell">وضعیت</TableHead><TableHead className="hidden lg:table-cell">آخرین ورود</TableHead><TableHead>عملیات</TableHead></TableRow></TableHeader>
            <TableBody>
              {data.users.map((u) => (
                <TableRow key={u.id} className={u.deletedAt ? "opacity-50" : ""}>
                  <TableCell><div className="font-medium text-sm">{u.name}</div><div className="text-[11px] text-muted-foreground font-mono" dir="ltr">{u.email}</div></TableCell>
                  <TableCell>
                    <Select value={u.role} onValueChange={(v) => patch(u.id, { role: v }, "نقش تغییر کرد و نشست‌ها باطل شدند.")} disabled={busy === u.id}>
                      <SelectTrigger className="w-32 h-8 text-[11px]"><SelectValue /></SelectTrigger>
                      <SelectContent><SelectItem value="super_admin">مدیر سیستم</SelectItem><SelectItem value="business_owner">مالک</SelectItem><SelectItem value="operator">اپراتور</SelectItem></SelectContent>
                    </Select>
                  </TableCell>
                  <TableCell className="hidden md:table-cell text-xs">{u.tenant?.name || "—"}</TableCell>
                  <TableCell className="hidden sm:table-cell">
                    <div className="flex flex-col gap-1 text-[10px]">
                      {u.deletedAt ? <Badge variant="destructive" className="w-fit">حذف/تعلیق</Badge> : <Badge className="w-fit bg-emerald-500/15 text-emerald-800">فعال</Badge>}
                      <span className={u.emailVerifiedAt ? "text-emerald-700" : "text-amber-700"}>{u.emailVerifiedAt ? "ایمیل تأییدشده" : "ایمیل تأییدنشده"}</span>
                      {u.twoFactorEnabled && <span className="text-sky-700">2FA فعال</span>}
                    </div>
                  </TableCell>
                  <TableCell className="hidden lg:table-cell text-[11px] text-muted-foreground">{u.lastLoginAt ? formatDate(u.lastLoginAt) : "—"}</TableCell>
                  <TableCell>
                    <div className="flex items-center gap-1 flex-wrap">
                      {!u.emailVerifiedAt && <Button size="sm" variant="outline" className="h-7 text-[10px] px-2" disabled={busy === u.id} onClick={() => patch(u.id, { verifyEmail: true }, "ایمیل تأیید شد و دوره آزمایشی به‌روزرسانی شد.")}><ShieldCheck className="size-3" /> تأیید ایمیل</Button>}
                      <Button size="sm" variant="outline" className="h-7 text-[10px] px-2 gap-1" disabled={busy === u.id} onClick={() => resetPassword(u)}><KeyRound className="size-3" /> بازنشانی رمز</Button>
                      {u.deletedAt ? (
                        <Button size="sm" variant="outline" className="h-7 text-[10px] px-2" onClick={() => patch(u.id, { deleted: false }, "کاربر بازیابی شد.")}><RotateCcw className="size-3" /> بازیابی</Button>
                      ) : (
                        <Button size="sm" variant="ghost" className="h-7 text-[10px] px-2 text-destructive" onClick={() => patch(u.id, { deleted: true }, "کاربر تعلیق/حذف نرم شد.")}><Ban className="size-3" /> تعلیق</Button>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </SectionCard>
      <Dialog open={!!resetResult} onOpenChange={(o) => !o && setResetResult(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>رمز عبور موقت</DialogTitle><DialogDescription>این رمز فقط یک‌بار نمایش داده می‌شود؛ آن را به‌صورت امن به کاربر ({resetResult?.email}) برسانید. تمام نشست‌های کاربر باطل شدند.</DialogDescription></DialogHeader>
          <code dir="ltr" className="block bg-muted p-3 rounded text-center font-mono text-lg">{resetResult?.password}</code>
          <DialogFooter><Button onClick={() => setResetResult(null)}>متوجه شدم</Button></DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>ایجاد کاربر جدید</DialogTitle><DialogDescription>مدیر سیستم می‌تواند کاربر با هر نقشی بسازد.</DialogDescription></DialogHeader>
          <div className="space-y-3">
            <div><Label>نام</Label><Input value={createForm.name} onChange={(e) => setCreateForm({ ...createForm, name: e.target.value })} /></div>
            <div><Label>ایمیل</Label><Input dir="ltr" value={createForm.email} onChange={(e) => setCreateForm({ ...createForm, email: e.target.value })} /></div>
            <div><Label>رمز عبور (حداقل ۸)</Label><Input dir="ltr" type="password" value={createForm.password} onChange={(e) => setCreateForm({ ...createForm, password: e.target.value })} /></div>
            <div className="grid grid-cols-2 gap-2">
              <div><Label>نقش</Label><Select value={createForm.role} onValueChange={(v) => setCreateForm({ ...createForm, role: v })}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="business_owner">مالک</SelectItem><SelectItem value="operator">اپراتور</SelectItem><SelectItem value="super_admin">مدیر سیستم</SelectItem></SelectContent></Select></div>
              <div><Label>کسب‌وکار</Label><Select value={createForm.tenantId || "__none__"} onValueChange={(v) => setCreateForm({ ...createForm, tenantId: v === "__none__" ? "" : v })}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="__none__">بدون کسب‌وکار</SelectItem>{tenants.map((t) => <SelectItem key={t.id} value={t.id}>{t.name}</SelectItem>)}</SelectContent></Select></div>
            </div>
          </div>
          <DialogFooter><Button variant="outline" onClick={() => setCreateOpen(false)}>انصراف</Button><Button onClick={createUser}>ایجاد</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

/* ───────────── Admin Settings ───────────── */
export function AdminSettings() {
  const { data, loading, error, reload } = useAsync<any>(() => api("/api/admin/settings"), []);
  const [form, setForm] = React.useState<any>(null);
  const [saving, setSaving] = React.useState(false);
  React.useEffect(() => { if (data) setForm(JSON.parse(JSON.stringify(data.settings))); }, [data]);
  if (loading) return <div className="space-y-3"><Skeleton className="h-10 w-full" /><Skeleton className="h-96 w-full" /></div>;
  if (error || !data || !form) return <ErrorState message={error || "خطا"} onReload={reload} />;
  const set = (k: string, v: any) => setForm((f: any) => ({ ...f, [k]: v }));
  const setLimit = (k: string, v: any) => setForm((f: any) => ({ ...f, limits: { ...f.limits, [k]: Number(v) } }));
  const setFlag = (k: string, v: boolean) => setForm((f: any) => ({ ...f, featureFlags: { ...f.featureFlags, [k]: v } }));
  const save = async () => {
    setSaving(true);
    try {
      const r = await api("/api/admin/settings", { method: "PATCH", body: JSON.stringify(form) });
      toast.success("تنظیمات پلتفرم ذخیره شد."); setForm(JSON.parse(JSON.stringify(r.settings)));
    } catch (e: any) { toast.error(e.message || "خطا"); } finally { setSaving(false); }
  };
  const providers = data.providers || [];
  return (
    <div className="space-y-4">
      <SectionCard title="هوش مصنوعی پیش‌فرض پلتفرم" description="ارائه‌دهنده پیش‌فرض برای کسب‌وکارهای جدید و زنجیره جایگزین">
        <div className="grid sm:grid-cols-2 gap-4">
          <div className="space-y-1.5"><Label htmlFor="settings-default-provider">ارائه‌دهنده پیش‌فرض (Global)</Label>
            <Select value={form.defaultAiProviderId || "__none__"} onValueChange={(v) => set("defaultAiProviderId", v === "__none__" ? "" : v)}>
              <SelectTrigger id="settings-default-provider" aria-label="ارائه‌دهنده پیش‌فرض"><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="__none__">بدون پیش‌فرض (نیاز به پیکربندی)</SelectItem>{providers.map((p: any) => <SelectItem key={p.id} value={p.id}>{p.name} — {p.model}{p.isGlobal ? " (عمومی)" : p.tenant ? ` (${p.tenant.name})` : ""}{!p.isActive ? " [غیرفعال]" : ""}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5"><Label htmlFor="settings-embedding-provider">ارائه‌دهنده Embedding (برای RAG معنایی)</Label>
            <Select value={form.embeddingProviderId || "__none__"} onValueChange={(v) => set("embeddingProviderId", v === "__none__" ? "" : v)}>
              <SelectTrigger id="settings-embedding-provider" aria-label="ارائه‌دهنده Embedding"><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="__none__">بدون Embedding (جستجوی واژگانی-improved)</SelectItem>{providers.map((p: any) => <SelectItem key={p.id} value={p.id}>{p.name} — {p.model}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5"><Label htmlFor="settings-trial-plan">پلن دوره آزمایشی پس از تأیید ایمیل</Label>
            <Select value={form.trialPlan || "__auto__"} onValueChange={(v) => set("trialPlan", v === "__auto__" ? "" : v)}>
              <SelectTrigger id="settings-trial-plan" aria-label="پلن دوره آزمایشی"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="__auto__">خودکار (پلن داخلی دوره آزمایشی)</SelectItem>
                {data.plans.map((p: any) => <SelectItem key={p.code} value={p.code}>{p.name} ({p.code})</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5"><Label htmlFor="settings-trial-days">مدت دوره آزمایشی پیش از تأیید ایمیل (روز)</Label><Input id="settings-trial-days" dir="ltr" type="number" min={1} max={365} value={form.trialDays} onChange={(e) => set("trialDays", Number(e.target.value))} /></div>
          <div className="space-y-1.5"><Label htmlFor="settings-verified-trial-days">مدت دوره آزمایشی پس از تأیید ایمیل (روز)</Label><Input id="settings-verified-trial-days" dir="ltr" type="number" min={1} max={365} value={form.verifiedTrialDays} onChange={(e) => set("verifiedTrialDays", Number(e.target.value))} /></div>
          <div className="space-y-1.5"><Label htmlFor="settings-timeout">مهلت پاسخ مدل (میلی‌ثانیه)</Label><Input id="settings-timeout" dir="ltr" type="number" value={form.chatTimeoutMs} onChange={(e) => set("chatTimeoutMs", Number(e.target.value))} /></div>
          <div className="space-y-1.5"><Label htmlFor="settings-threshold">آستانه بازیابی RAG (۰.۰۵ تا ۰.۹)</Label><Input id="settings-threshold" dir="ltr" type="number" step="0.01" value={form.retrievalThreshold} onChange={(e) => set("retrievalThreshold", Number(e.target.value))} /></div>
          <div className="space-y-1.5"><Label htmlFor="settings-widget-ttl">اعتبار نشست ویجت (ثانیه)</Label><Input id="settings-widget-ttl" dir="ltr" type="number" value={form.widgetSessionTtlSec} onChange={(e) => set("widgetSessionTtlSec", Number(e.target.value))} /></div>
        </div>
        <div className="space-y-1.5 mt-4"><Label htmlFor="settings-prompt-addendum">افزوده به پرامپت سیستم همه منشی‌ها (اختیاری)</Label><Textarea id="settings-prompt-addendum" rows={2} value={form.basePromptAddendum || ""} onChange={(e) => set("basePromptAddendum", e.target.value)} /></div>
      </SectionCard>

      <SectionCard title="دستیار صفحه و گفتار صوتی" description="کلید اصلی اقدامات روی صفحه سایت مشتریان، سقف‌ها و ارائه‌دهنده تبدیل گفتار به متن">
        <div className="grid sm:grid-cols-2 gap-3 mb-4">
          <label className="flex items-start justify-between gap-3 rounded-lg border p-3 text-xs">
            <span>
              <span className="font-medium block">فعال‌سازی سراسری اقدامات صفحه</span>
              <span className="text-muted-foreground leading-5">ویجت می‌تواند با اجازه مالک کسب‌وکار و پلن، روی صفحه سایت مشتری اقدام کند. پیش‌فرض خاموش است.</span>
            </span>
            <Switch checked={!!form.assistant?.actionsEnabled} onCheckedChange={(v) => set("assistant", { ...(form.assistant || {}), actionsEnabled: v })} aria-label="فعال‌سازی سراسری اقدامات صفحه" />
          </label>
          <label className="flex items-start justify-between gap-3 rounded-lg border p-3 text-xs">
            <span>
              <span className="font-medium block">اجازه ویرایش HTML/CSS/DOM</span>
              <span className="text-muted-foreground leading-5">علاوه بر اجازه مالک، این سقف هم باید فعال باشد؛ تغییر متن، استایل، ویژگی و درج HTML.</span>
            </span>
            <Switch checked={!!form.assistant?.allowHtmlEdits} onCheckedChange={(v) => set("assistant", { ...(form.assistant || {}), allowHtmlEdits: v })} aria-label="اجازه ویرایش HTML" />
          </label>
          <label className="flex items-start justify-between gap-3 rounded-lg border p-3 text-xs">
            <span>
              <span className="font-medium block">فقط بخش قابل مشاهده صفحه (Viewport Only)</span>
              <span className="text-muted-foreground leading-5">سقف سراسری: فقط المان‌ها و متن‌های داخل محدوده دید کاربر ارسال می‌شوند؛ المان‌های خارج از دید حذف می‌شوند.</span>
            </span>
            <Switch checked={form.assistant?.visibleOnly !== false} onCheckedChange={(v) => set("assistant", { ...(form.assistant || {}), visibleOnly: v })} aria-label="فقط بخش قابل مشاهده صفحه" />
          </label>
        </div>
        <div className="grid sm:grid-cols-3 gap-3">
          <div className="space-y-1.5"><Label htmlFor="assistant-max-actions">حداکثر اقدام در هر پیام (۱ تا ۱۰)</Label><Input id="assistant-max-actions" dir="ltr" type="number" min={1} max={10} value={form.assistant?.maxActionsPerTurn ?? 4} onChange={(e) => set("assistant", { ...(form.assistant || {}), maxActionsPerTurn: Number(e.target.value) })} /></div>
          <div className="space-y-1.5"><Label htmlFor="assistant-max-steps">حداکثر گام هر اقدام (۱ تا ۳۰)</Label><Input id="assistant-max-steps" dir="ltr" type="number" min={1} max={30} value={form.assistant?.maxStepsPerAction ?? 12} onChange={(e) => set("assistant", { ...(form.assistant || {}), maxStepsPerAction: Number(e.target.value) })} /></div>
          <div className="space-y-1.5"><Label htmlFor="assistant-timeout">مهلت اجرای اقدام (میلی‌ثانیه)</Label><Input id="assistant-timeout" dir="ltr" type="number" min={1000} max={30000} value={form.assistant?.timeoutMs ?? 6000} onChange={(e) => set("assistant", { ...(form.assistant || {}), timeoutMs: Number(e.target.value) })} /></div>
          <div className="space-y-1.5"><Label htmlFor="assistant-max-snapshot">حداکثر کاراکتر HTML صفحه</Label><Input id="assistant-max-snapshot" dir="ltr" type="number" min={4000} max={30000} value={form.assistant?.maxSnapshotChars ?? 8000} onChange={(e) => set("assistant", { ...(form.assistant || {}), maxSnapshotChars: Number(e.target.value) })} /></div>
          <div className="space-y-1.5"><Label htmlFor="assistant-max-text">حداکثر کاراکتر متن صفحه</Label><Input id="assistant-max-text" dir="ltr" type="number" min={1000} max={12000} value={form.assistant?.maxTextChars ?? 3000} onChange={(e) => set("assistant", { ...(form.assistant || {}), maxTextChars: Number(e.target.value) })} /></div>
          <div className="space-y-1.5"><Label htmlFor="assistant-stt-provider">ارائه‌دهنده تبدیل گفتار به متن (اختیاری، OpenAI-compatible)</Label>
            <Select value={form.assistant?.sttProviderId || "__none__"} onValueChange={(v) => set("assistant", { ...(form.assistant || {}), sttProviderId: v === "__none__" ? "" : v })}>
              <SelectTrigger id="assistant-stt-provider" aria-label="ارائه‌دهنده تبدیل گفتار به متن"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="__none__">غیرفعال (دیکته مرورگر به‌عنوان جایگزین)</SelectItem>
                {providers.filter((p: any) => ["openai", "custom", "openrouter", "opencode"].includes(p.type) && p.isActive).map((p: any) => (
                  <SelectItem key={p.id} value={p.id}>{p.name} — {p.model}{p.isGlobal ? " (عمومی)" : p.tenant ? ` (${p.tenant.name})` : ""}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5 sm:col-span-2"><Label htmlFor="assistant-stt-model">مدل تبدیل گفتار به متن (اختیاری؛ خالی = مدل همان ارائه‌دهنده)</Label><Input id="assistant-stt-model" dir="ltr" value={form.assistant?.sttModel || ""} onChange={(e) => set("assistant", { ...(form.assistant || {}), sttModel: e.target.value })} placeholder="whisper-1" /></div>
        </div>
        <p className="mt-3 text-[11px] leading-5 text-muted-foreground">
          اقدامات صفحه فقط وقتی اجرا می‌شوند که علاوه بر این کلیدهای سراسری، پلن کسب‌وکار قابلیت «دستیار صفحه» را داشته باشد و مالک کسب‌وکار هم آن را در تنظیمات ویجت فعال کرده باشد. دستیار صفحه هرگز از eval یا اسکریپت اجرایی استفاده نمی‌کند و فقط گام‌های ساختاریافته و اعتبارسنجی‌شده را در صفحه اجرا می‌کند.
        </p>
      </SectionCard>

      <SectionCard title="پرداخت کارت‌به‌کارت" description="مدیریت کارت‌های بانکی، متن راهنمای پرداخت، واحد پول و مهلت فاکتور">
        <p className="text-xs text-muted-foreground leading-6">
          قیمت‌گذاری به‌صورت دستی توسط مدیر انجام می‌شود و وابستگی به نرخ تتر/USDT حذف شده است. برای ثبت شماره کارت، شبا، متن دستورالعمل پرداخت، واحد پول (تومان/ریال)، درصد مالیات، مهلت فاکتور و حداکثر حجم رسید به تب «اطلاعات کارت و پرداخت» بروید.
        </p>
      </SectionCard>

      <SectionCard title="محدودیت‌ها و ضدسوءاستفاده" description="سقف‌های پیام، آپلود و نرخ‌ها">
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {[
            ["maxUploadBytes", "حداکثر حجم آپلود (بایت)", 1],
            ["maxMessageLen", "حداکثر طول پیام", 1],
            ["chatPerIpPerMin", "چت/دقیقه هر IP", 1],
            ["chatPerTenantPerMin", "چت/دقیقه هر کسب‌وکار", 1],
            ["dailyTenantMessages", "سقف پیام روزانه کسب‌وکار", 1],
            ["dailySessionMessages", "سقف پیام روزانه گفتگو", 1],
            ["dailyMessagesPerIp", "سقف پیام روزانه IP", 1],
            ["newConversationsPerIpPerHour", "گفتگوی جدید/ساعت IP", 1],
          ].map(([k, label]) => (
            <div key={k as string} className="space-y-1.5"><Label htmlFor={`limit-input-${k}`} className="text-xs">{label}</Label><Input id={`limit-input-${k}`} dir="ltr" type="number" value={form.limits?.[k as string] ?? ""} onChange={(e) => setLimit(k as string, e.target.value)} /></div>
          ))}
        </div>
      </SectionCard>

      <SectionCard title="ویژگی‌ها (Feature Flags)" description="قابلیت‌های اختیاری پلتفرم">
        <div className="grid sm:grid-cols-3 gap-3">
          {Object.entries(form.featureFlags || {}).map(([k, v]) => (
            <label key={k} className="flex items-center justify-between gap-2 rounded-lg border p-3 text-xs">
              <span dir="ltr" className="font-mono">{k}</span>
              <Switch checked={!!v} onCheckedChange={(val) => setFlag(k, val)} />
            </label>
          ))}
        </div>
      </SectionCard>
      <div className="flex justify-end"><Button onClick={save} disabled={saving} className="gap-1.5">{saving ? <Loader2 className="size-4 animate-spin" /> : <Settings className="size-4" />} ذخیره تنظیمات پلتفرم</Button></div>
    </div>
  );
}

/* ───────────── Admin Health ───────────── */
export function AdminHealth() {
  const { data, loading, error, reload } = useAsync<any>(() => api("/api/admin/health"), []);
  const [checking, setChecking] = React.useState(false);
  React.useEffect(() => { const t = setInterval(reload, 15000); return () => clearInterval(t); }, [reload]);
  const runCheck = async () => { setChecking(true); try { const r = await api<any>("/api/admin/health/check", { method: "POST", body: JSON.stringify({}) }); toast.success(`بررسی انجام شد: ${toFa(r.channels.checked)} کانال بررسی شد، ${toFa(r.jobsProcessed)} صف پردازش شد.`); reload(); } catch (e: any) { toast.error(e.message || "خطا"); } finally { setChecking(false); } };
  const resolveAlert = async (id: string) => { try { await api("/api/admin/alerts", { method: "PATCH", body: JSON.stringify({ id }) }); reload(); } catch (e: any) { toast.error(e.message); } };
  if (loading) return <div className="space-y-3"><Skeleton className="h-24 w-full" /><Skeleton className="h-96 w-full" /></div>;
  if (error || !data) return <ErrorState message={error || "خطا"} onReload={reload} />;
  const statusColor = data.status === "ok" ? "bg-emerald-500/15 text-emerald-800 border-emerald-500/30" : data.status === "degraded" ? "bg-amber-500/15 text-amber-800 border-amber-500/30" : "bg-rose-500/15 text-rose-800 border-rose-500/30";
  const statusLabel = data.status === "ok" ? "سالم" : data.status === "degraded" ? "ناتراز (Degraded)" : "قطع";
  return (
    <div className="space-y-4">
      <Card className="p-4 flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-3">
          <div className={`grid place-items-center size-11 rounded-xl border ${statusColor}`}><Activity className="size-5" /></div>
          <div>
            <div className="flex items-center gap-2 font-bold">وضعیت سیستم <Badge variant="outline" className={statusColor}>{statusLabel}</Badge></div>
            <div className="text-xs text-muted-foreground">نسخه {data.version} · آپ‌تایم {toFa(Math.round(data.uptimeSec / 60))} دقیقه · به‌روزرسانی خودکار هر ۱۵ ثانیه</div>
          </div>
        </div>
        <Button onClick={runCheck} disabled={checking} className="gap-1.5">{checking ? <Loader2 className="size-4 animate-spin" /> : <Play className="size-4" />} اجرای بررسی سلامت (کانال‌ها + صف)</Button>
      </Card>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="پایگاه‌داده" value={data.db.up ? "متصل" : "قطع"} hint={`${toFa(data.db.latencyMs)}ms · ${toFa(data.db.migrations)} مهاجرت`} icon={<Database className="size-4" />} accent={data.db.up ? "primary" : "pink"} />
        <StatCard label="صف پردازش دانش" value={`${toFa(data.queues.ingestion.queued || 0)} در صف`} hint={`${toFa(data.queues.ingestion.processing || 0)} پردازش · ${toFa(data.queues.ingestion.failed || 0)} ناموفق`} icon={<Server className="size-4" />} accent={data.queues.ingestion.failed > 0 ? "amber" : "teal"} />
        <StatCard label="رویدادهای وب‌هوک ناموفق" value={toFa(data.queues.failedWebhookEvents || 0)} hint="dead-letter / retry" icon={<MessageSquare className="size-4" />} accent={data.queues.failedWebhookEvents > 0 ? "pink" : "primary"} />
        <StatCard label="دیسک" value={data.disk ? `${toFa(Math.round((data.disk.freeBytes / (1024 ** 3)) * 10) / 10)}GB آزاد` : "—"} hint={data.disk ? `از ${toFa(Math.round((data.disk.totalBytes / (1024 ** 3)) * 10) / 10)}GB` : ""} icon={<HardDrive className="size-4" />} accent="sky" />
      </div>

      <SectionCard title="سلامت ارائه‌دهنده‌های هوش مصنوعی" description="Circuit breaker، خطای آخر و وضعیت هر ارائه‌دهنده">
        {data.providers.length === 0 ? <p className="text-sm text-muted-foreground">ارائه‌دهنده‌ای ثبت نشده است. در تنظیمات یا بخش موتور هوش مصنوعی یک ارائه‌دهنده اضافه کنید.</p> : (
          <Table>
            <TableHeader><TableRow><TableHead>ارائه‌دهنده</TableHead><TableHead>نوع/مدل</TableHead><TableHead>وضعیت</TableHead><TableHead>خطاها</TableHead><TableHead className="hidden md:table-cell">آخرین خطا</TableHead></TableRow></TableHeader>
            <TableBody>{data.providers.map((p: any) => (
              <TableRow key={p.id}>
                <TableCell><div className="font-medium text-sm">{p.name}</div><div className="text-[10px] text-muted-foreground">{p.isGlobal ? "عمومی" : p.tenant?.name || "—"}{!p.isActive ? " (غیرفعال)" : ""}</div></TableCell>
                <TableCell className="text-xs font-mono">{p.type} / {p.model}</TableCell>
                <TableCell><Badge variant="outline" className={p.healthState === "healthy" ? "text-emerald-700 border-emerald-500/30" : p.healthState === "down" ? "text-rose-700 border-rose-500/30" : "text-amber-700 border-amber-500/30"}>{p.circuitOpen ? "مدار باز (Circuit Open)" : p.healthState}</Badge></TableCell>
                <TableCell className="text-xs">{toFa(p.failureCount || 0)}</TableCell>
                <TableCell className="hidden md:table-cell text-[11px] text-rose-700 max-w-[280px] truncate">{p.lastError || "—"}</TableCell>
              </TableRow>
            ))}</TableBody>
          </Table>
        )}
      </SectionCard>

      <div className="grid lg:grid-cols-2 gap-4">
        <SectionCard title="هشدارهای باز" description={`${toFa(data.alerts.length)} هشدار`}>
          {data.alerts.length === 0 ? <div className="text-sm text-muted-foreground flex items-center gap-2"><CheckCircle2 className="size-4 text-emerald-700" /> هشداری وجود ندارد.</div> : (
            <div className="space-y-2 max-h-72 overflow-y-auto scroll-area">
              {data.alerts.map((a: any) => (
                <div key={a.id} className={`rounded-lg border p-3 text-xs ${a.severity === "critical" ? "border-rose-500/30 bg-rose-500/5" : "border-amber-500/30 bg-amber-500/5"}`}>
                  <div className="flex items-start justify-between gap-2">
                    <div><div className="font-semibold flex items-center gap-1.5"><AlertTriangle className="size-3.5" /> {a.title}</div><div className="text-muted-foreground mt-1">{a.message}</div><div className="text-[10px] text-muted-foreground mt-1">{a.type} · {timeAgo(a.createdAt)}</div></div>
                    <Button size="sm" variant="outline" className="h-6 text-[10px]" onClick={() => resolveAlert(a.id)}>حل شد</Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </SectionCard>
        <SectionCard title="صف‌های ناموفق" description="آخرین خطاهای پردازش دانش">
          {data.recentFailedJobs.length === 0 ? <p className="text-sm text-muted-foreground">صف ناموفقی ندارد.</p> : (
            <div className="space-y-2 max-h-72 overflow-y-auto scroll-area">
              {data.recentFailedJobs.map((j: any) => (
                <div key={j.id} className="rounded-lg border p-2.5 text-xs">
                  <div className="flex justify-between gap-2"><span className="font-medium">{j.sourceName || j.type}</span><span className="text-muted-foreground">{j.finishedAt ? timeAgo(j.finishedAt) : "—"}</span></div>
                  <div className="text-rose-700 mt-1">{j.errorMessage}</div>
                  <div className="text-[10px] text-muted-foreground mt-1">تلاش {toFa(j.attempts)} · tenant {j.tenantId}</div>
                </div>
              ))}
            </div>
          )}
        </SectionCard>
      </div>
    </div>
  );
}

/* ───────────── Admin Audit ───────────── */
export function AdminAudit() {
  const [action, setAction] = React.useState("");
  const { data, loading, error, reload } = useAsync<{ logs: any[]; total: number }>(() => api(`/api/admin/audit?action=${encodeURIComponent(action)}`), [action]);
  if (loading) return <Skeleton className="h-96 w-full" />;
  if (error || !data) return <ErrorState message={error || "خطا"} onReload={reload} />;
  return (
    <SectionCard title="Audit Log (تغییرات حساس)" description={`${formatNumber(data.total)} رکورد — غیرقابل ویرایش`} action={<Input value={action} onChange={(e) => setAction(e.target.value)} placeholder="فیلتر action مثل admin. / owner." className="w-56 h-8 text-xs" dir="ltr" />}>
      <div className="max-h-[65vh] overflow-y-auto scroll-area">
        <Table>
          <TableHeader><TableRow><TableHead>زمان</TableHead><TableHead>فاعل</TableHead><TableHead>عملیات</TableHead><TableHead>هدف</TableHead><TableHead className="hidden lg:table-cell">IP</TableHead></TableRow></TableHeader>
          <TableBody>
            {data.logs.map((l) => (
              <TableRow key={l.id}>
                <TableCell className="text-[11px] whitespace-nowrap">{formatDate(l.createdAt)}</TableCell>
                <TableCell className="text-[11px]"><div>{l.actorEmail || l.actorId || "system"}</div><div className="text-muted-foreground">{l.actorRole}</div></TableCell>
                <TableCell><Badge variant="outline" className="text-[10px] font-mono" dir="ltr">{l.action}</Badge></TableCell>
                <TableCell className="text-[11px]"><div>{l.targetType}</div><div className="text-muted-foreground font-mono" dir="ltr">{l.targetId}</div></TableCell>
                <TableCell className="hidden lg:table-cell text-[11px] font-mono text-muted-foreground" dir="ltr">{l.ip}</TableCell>
              </TableRow>
            ))}
            {data.logs.length === 0 && <TableRow><TableCell colSpan={5} className="text-center text-sm text-muted-foreground py-10">رکوردی یافت نشد</TableCell></TableRow>}
          </TableBody>
        </Table>
      </div>
    </SectionCard>
  );
}

/* ───────────── Admin Moderation ───────────── */
export function AdminConversations() {
  const [q, setQ] = React.useState("");
  const [status, setStatus] = React.useState("all");
  const [selected, setSelected] = React.useState<any | null>(null);
  const { data, loading, error, reload } = useAsync<{ conversations: any[]; total: number }>(() => api(`/api/admin/conversations?q=${encodeURIComponent(q)}&status=${status}`), [q, status]);
  const open = async (id: string) => { try { setSelected(await api(`/api/admin/conversations/${id}`)); } catch (e: any) { toast.error(e.message); } };
  const moderate = async (st: string) => {
    if (!selected) return;
    try { await api(`/api/admin/conversations/${selected.id}`, { method: "PATCH", body: JSON.stringify({ status: st }) }); toast.success("وضعیت تغییر کرد."); setSelected({ ...selected, status: st }); reload(); }
    catch (e: any) { toast.error(e.message); }
  };
  if (loading) return <Skeleton className="h-96 w-full" />;
  if (error || !data) return <ErrorState message={error || "خطا"} onReload={reload} />;
  return (
    <div className="space-y-3">
      <Card className="p-3 flex gap-2 flex-wrap">
        <div className="relative flex-1 min-w-[200px]"><Search className="size-4 absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" /><Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="جستجو نام/تلفن/کسب‌وکار…" className="pr-8 h-9 text-sm" /></div>
        <Select value={status} onValueChange={setStatus}><SelectTrigger className="w-40 h-9"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">همه</SelectItem><SelectItem value="handoff">ارجاع‌شده</SelectItem><SelectItem value="ai">AI</SelectItem><SelectItem value="closed">بسته</SelectItem></SelectContent></Select>
        <a href="/api/admin/export?type=conversations" className="inline-flex items-center gap-1 h-9 px-3 rounded-md border text-xs hover:bg-accent">خروجی CSV</a>
      </Card>
      <SectionCard title="گفتگوهای پلتفرم (Moderation)" description={`${formatNumber(data.total)} گفتگو`}>
        <div className="max-h-[65vh] overflow-y-auto scroll-area">
          <Table>
            <TableHeader><TableRow><TableHead>کسب‌وکار</TableHead><TableHead>کاربر</TableHead><TableHead>کانال</TableHead><TableHead>وضعیت</TableHead><TableHead>پیام‌ها</TableHead><TableHead className="hidden md:table-cell">رضایت</TableHead><TableHead>عملیات</TableHead></TableRow></TableHeader>
            <TableBody>
              {data.conversations.map((c) => (
                <TableRow key={c.id}>
                  <TableCell className="text-xs">{c.tenant?.name}</TableCell>
                  <TableCell className="text-xs">{c.endUserName}<div className="text-[10px] text-muted-foreground" dir="ltr">{c.endUserPhone}</div></TableCell>
                  <TableCell className="text-xs">{c.channel}</TableCell>
                  <TableCell><Badge variant="outline" className="text-[10px]">{c.status}</Badge></TableCell>
                  <TableCell className="text-xs">{toFa(c._count?.messages || 0)}</TableCell>
                  <TableCell className="hidden md:table-cell text-xs">{c.satisfaction ? `${toFa(c.satisfaction)}/۵` : "—"}</TableCell>
                  <TableCell><Button size="sm" variant="outline" className="h-7 text-[10px] gap-1" onClick={() => open(c.id)}><Eye className="size-3" /> مشاهده</Button></TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </SectionCard>
      <Dialog open={!!selected} onOpenChange={(o) => !o && setSelected(null)}>
        <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto scroll-area">
          <DialogHeader><DialogTitle>گفتگو — {selected?.tenant?.name}</DialogTitle><DialogDescription>{selected?.endUserName} ({selected?.endUserPhone || selected?.channel})</DialogDescription></DialogHeader>
          {selected && (
            <div className="space-y-3">
              <div className="flex gap-2 items-center flex-wrap">
                <span className="text-xs text-muted-foreground">وضعیت:</span>
                <Select value={selected.status} onValueChange={moderate}><SelectTrigger className="w-36 h-8 text-xs"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="ai">AI</SelectItem><SelectItem value="handoff">ارجاع‌شده</SelectItem><SelectItem value="closed">بسته</SelectItem></SelectContent></Select>
              </div>
              <div className="space-y-2 max-h-96 overflow-y-auto scroll-area border rounded-lg p-3 bg-muted/20">
                {(selected.messages || []).map((m: any) => (
                  <div key={m.id} className={`text-xs rounded-lg p-2 max-w-[85%] ${m.role === "user" ? "bg-background border" : m.role === "operator" ? "bg-amber-500/10 border border-amber-500/30" : "bg-primary/10"}`}>
                    <div className="text-[10px] text-muted-foreground mb-0.5">{m.role} · {formatDate(m.createdAt)} {m.deliveryStatus ? `· ${m.deliveryStatus}` : ""}</div>
                    <div className="whitespace-pre-wrap break-words">{m.content}</div>
                  </div>
                ))}
              </div>
              {selected.leads?.length > 0 && <div className="text-xs"><strong>لیدها:</strong> {selected.leads.map((l: any) => `${l.name} (${l.phone})`).join("، ")}</div>}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

/* ───────────── Admin Support & Announcements ───────────── */
export function AdminSupport() {
  const ticketsReq = useAsync<any[]>(() => api("/api/admin/support-tickets"), []);
  const annReq = useAsync<any[]>(() => api("/api/admin/announcements"), []);
  const [annForm, setAnnForm] = React.useState({ title: "", body: "", audience: "all" });
  const [replies, setReplies] = React.useState<Record<string, string>>({});
  const saveTicket = async (t: any, status: string) => {
    try { await api("/api/admin/support-tickets", { method: "PATCH", body: JSON.stringify({ id: t.id, status, reply: replies[t.id] ?? t.reply }) }); toast.success("تیکت به‌روزرسانی شد."); ticketsReq.reload(); }
    catch (e: any) { toast.error(e.message); }
  };
  const createAnn = async () => {
    if (!annForm.title.trim() || !annForm.body.trim()) { toast.error("عنوان و متن الزامی است"); return; }
    try { await api("/api/admin/announcements", { method: "POST", body: JSON.stringify(annForm) }); toast.success("اطلاعیه ایجاد شد."); setAnnForm({ title: "", body: "", audience: "all" }); annReq.reload(); }
    catch (e: any) { toast.error(e.message); }
  };
  const toggleAnn = async (a: any) => { try { await api("/api/admin/announcements", { method: "PATCH", body: JSON.stringify({ id: a.id, active: !a.active }) }); annReq.reload(); } catch (e: any) { toast.error(e.message); } };
  return (
    <div className="space-y-4">
      <SectionCard title="اعلان‌های سایت" description="نمایش بنر به کاربران (همه / مالکان / مدیران)">
        <div className="grid sm:grid-cols-[1fr_1fr_140px_auto] gap-2 items-end mb-4">
          <div className="space-y-1.5"><Label className="text-xs">عنوان</Label><Input value={annForm.title} onChange={(e) => setAnnForm({ ...annForm, title: e.target.value })} /></div>
          <div className="space-y-1.5"><Label className="text-xs">متن</Label><Input value={annForm.body} onChange={(e) => setAnnForm({ ...annForm, body: e.target.value })} /></div>
          <div className="space-y-1.5"><Label className="text-xs">مخاطب</Label><Select value={annForm.audience} onValueChange={(v) => setAnnForm({ ...annForm, audience: v })}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">همه</SelectItem><SelectItem value="owners">مالکان</SelectItem><SelectItem value="admins">مدیران</SelectItem></SelectContent></Select></div>
          <Button onClick={createAnn} className="gap-1.5"><Plus className="size-4" /> ایجاد</Button>
        </div>
        <div className="space-y-2">
          {(annReq.data || []).map((a) => (
            <div key={a.id} className="flex items-center justify-between gap-2 rounded-lg border p-3 text-xs">
              <div><div className="font-medium">{a.title} <Badge variant="outline" className="text-[9px] mr-1">{a.audience}</Badge></div><div className="text-muted-foreground mt-0.5">{a.body}</div></div>
              <Button size="sm" variant="outline" className="h-7 text-[10px]" onClick={() => toggleAnn(a)}>{a.active ? "غیرفعال‌سازی" : "فعال‌سازی"}</Button>
            </div>
          ))}
        </div>
      </SectionCard>
      <SectionCard title="تیکت‌های پشتیبانی" description="پیام‌های کسب‌وکارها به پشتیبانی پلتفرم">
        {ticketsReq.loading ? <Skeleton className="h-40 w-full" /> : (ticketsReq.data || []).length === 0 ? <p className="text-sm text-muted-foreground flex items-center gap-2"><LifeBuoy className="size-4" /> تیکتی ثبت نشده است.</p> : (
          <div className="space-y-3">
            {(ticketsReq.data || []).map((t) => (
              <div key={t.id} className="rounded-lg border p-3 space-y-2 text-xs">
                <div className="flex justify-between gap-2 flex-wrap"><div><strong>{t.subject}</strong> <span className="text-muted-foreground">— {t.tenant?.name || "عمومی"}</span></div><Badge variant="outline" className="text-[10px]">{t.status}</Badge></div>
                <div className="text-muted-foreground">{t.message}</div>
                <Textarea rows={2} value={replies[t.id] ?? t.reply ?? ""} onChange={(e) => setReplies({ ...replies, [t.id]: e.target.value })} placeholder="پاسخ پشتیبانی…" />
                <div className="flex gap-1.5">
                  <Button size="sm" variant="outline" className="h-7 text-[10px]" onClick={() => saveTicket(t, "in_progress")}>در حال بررسی</Button>
                  <Button size="sm" className="h-7 text-[10px]" onClick={() => saveTicket(t, "closed")}>پاسخ و بستن</Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </SectionCard>
    </div>
  );
}
