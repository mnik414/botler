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
import { AdminBackupSettings } from "./backup-settings";
import { AdminPushSettings } from "./push-settings";
import {
  Users, Search, RefreshCw, ShieldCheck, KeyRound, Ban, RotateCcw, Trash2, Activity, Settings,
  AlertTriangle, Play, CheckCircle2, XCircle, Clock, Database, Server, HardDrive, FileText,
  MessageSquare, LifeBuoy, Megaphone, Plus, Loader2, Eye, Smartphone,
} from "lucide-react";

/* ───────────── Admin Users ───────────── */
export function AdminUsers() {
  const [q, setQ] = React.useState("");
  const [role, setRole] = React.useState("all");
  const [includeDeleted, setIncludeDeleted] = React.useState(false);
  const [busy, setBusy] = React.useState<string | null>(null);
  const [createOpen, setCreateOpen] = React.useState(false);
  const [createForm, setCreateForm] = React.useState({ name: "", email: "", password: "", phone: "" });
  const [manageUser, setManageUser] = React.useState<any | null>(null);
  const [managePassword, setManagePassword] = React.useState("");
  const [managePhone, setManagePhone] = React.useState("");
  const [managing, setManaging] = React.useState(false);

  const qs = new URLSearchParams({ role, includeDeleted: includeDeleted ? "1" : "0" });
  if (q.trim()) qs.set("q", q.trim());
  const { data, loading, error, reload } = useAsync<{ users: any[]; total: number }>(() => api(`/api/admin/users?${qs}`), [q, role, includeDeleted]);

  const patch = async (id: string, body: any, msg: string) => {
    setBusy(id);
    try { await api(`/api/admin/users/${id}`, { method: "PATCH", body: JSON.stringify(body) }); toast.success(msg); reload(); }
    catch (e: any) { toast.error(e.message || "خطا"); } finally { setBusy(null); }
  };
  const createUser = async () => {
    try {
      await api("/api/admin/users", { method: "POST", body: JSON.stringify(createForm) });
      toast.success("مدیر سیستم ساخته شد."); setCreateOpen(false); setCreateForm({ name: "", email: "", password: "", phone: "" }); reload();
    } catch (e: any) { toast.error(e.message || "خطا"); }
  };
  const openManage = (u: any) => {
    setManageUser(u);
    setManagePassword("");
    setManagePhone("");
  };
  const saveManageLogin = async () => {
    if (!manageUser) return;
    const body: any = {};
    if (managePassword.trim()) {
      if (managePassword.length < 8) { toast.error("رمز عبور جدید باید حداقل ۸ کاراکتر باشد"); return; }
      body.newPassword = managePassword;
    }
    if (!manageUser.phone && managePhone.trim()) body.phone = managePhone.trim();
    if (!Object.keys(body).length) { toast.error("رمز عبور جدید یا شماره موبایل را وارد کنید"); return; }
    setManaging(true);
    try {
      await api(`/api/admin/users/${manageUser.id}`, { method: "PATCH", body: JSON.stringify(body) });
      toast.success(body.phone ? "شماره موبایل ثبت شد و رمز/اطلاعات ورود به‌روزرسانی شد." : "رمز عبور کاربر تغییر کرد و نشست‌های قبلی بسته شد.");
      setManageUser(null);
      reload();
    } catch (e: any) {
      toast.error(e.message || "ذخیره تغییرات ورود ناموفق بود");
    } finally { setManaging(false); }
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
        <label className="flex items-center gap-2 text-xs"><Switch checked={includeDeleted} onCheckedChange={setIncludeDeleted} /> نمایش تعلیق‌شده‌ها</label>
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
                  <TableCell>
                    <div className="font-medium text-sm">{u.name}</div>
                    <div className="text-[11px] text-muted-foreground font-mono" dir="ltr">{u.email}</div>
                    {u.phone ? (
                      <div className="text-[10px] text-muted-foreground font-mono flex items-center gap-1" dir="ltr">
                        {u.phone}
                        <span className={u.phoneVerifiedAt ? "text-emerald-700" : "text-amber-700"}>({u.phoneVerifiedAt ? "verified" : "unverified"})</span>
                      </div>
                    ) : (
                      <div className="text-[10px] text-amber-700">بدون شماره موبایل</div>
                    )}
                  </TableCell>
                  <TableCell>
                    <Badge variant="outline" className="text-[10px]">{u.role}</Badge>
                  </TableCell>
                  <TableCell className="hidden md:table-cell text-xs">{u.tenant?.name || "—"}</TableCell>
                  <TableCell className="hidden sm:table-cell">
                    <div className="flex flex-col gap-1 text-[10px]">
                      {u.deletedAt ? <Badge variant="destructive" className="w-fit">تعلیق‌شده</Badge> : <Badge className="w-fit bg-emerald-500/15 text-emerald-800">فعال</Badge>}
                      <span className={u.emailVerifiedAt ? "text-emerald-700" : "text-amber-700"}>{u.emailVerifiedAt ? "ایمیل تأییدشده" : "ایمیل تأییدنشده"}</span>
                      {u.twoFactorEnabled && <span className="text-sky-700">2FA فعال</span>}
                    </div>
                  </TableCell>
                  <TableCell className="hidden lg:table-cell text-[11px] text-muted-foreground">{u.lastLoginAt ? formatDate(u.lastLoginAt) : "—"}</TableCell>
                  <TableCell>
                    <div className="flex items-center gap-1 flex-wrap">
                      {!u.emailVerifiedAt && u.role === "super_admin" && <Button size="sm" variant="outline" className="h-7 text-[10px] px-2" disabled={busy === u.id} onClick={() => patch(u.id, { verifyEmail: true }, "ایمیل تأیید شد و دوره آزمایشی به‌روزرسانی شد.")}><ShieldCheck className="size-3" /> تأیید ایمیل</Button>}
                      {(u.role === "business_owner" || u.role === "operator") && (
                        <Button size="sm" variant="outline" className="h-7 text-[10px] px-2" disabled={busy === u.id} onClick={() => openManage(u)}>
                          <KeyRound className="size-3" /> {u.phone ? "تغییر رمز" : "رمز / شماره"}
                        </Button>
                      )}
                      {u.deletedAt ? (
                        <Button size="sm" variant="outline" className="h-7 text-[10px] px-2" onClick={() => patch(u.id, { deleted: false }, "کاربر بازیابی شد.")}><RotateCcw className="size-3" /> بازیابی</Button>
                      ) : (
                        <Button size="sm" variant="ghost" className="h-7 text-[10px] px-2 text-destructive" onClick={() => patch(u.id, { deleted: true }, "کاربر معلق شد.")}><Ban className="size-3" /> تعلیق</Button>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </SectionCard>
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>ایجاد مدیر سیستم جدید</DialogTitle><DialogDescription>حساب‌های کسب‌وکار (مالک/اپراتور) فقط از مسیر ثبت‌نام یا پنل خود کسب‌وکار ساخته می‌شوند.</DialogDescription></DialogHeader>
          <div className="space-y-3">
            <div><Label>نام</Label><Input value={createForm.name} onChange={(e) => setCreateForm({ ...createForm, name: e.target.value })} /></div>
            <div><Label>ایمیل</Label><Input dir="ltr" value={createForm.email} onChange={(e) => setCreateForm({ ...createForm, email: e.target.value })} /></div>
            <div><Label>رمز عبور (حداقل ۸)</Label><Input dir="ltr" type="password" value={createForm.password} onChange={(e) => setCreateForm({ ...createForm, password: e.target.value })} /></div>
            <div><Label>شماره موبایل (برای ورود پیامکی)</Label><Input dir="ltr" inputMode="tel" value={createForm.phone} onChange={(e) => setCreateForm({ ...createForm, phone: e.target.value })} placeholder="09121234567" /></div>
          </div>
          <DialogFooter><Button variant="outline" onClick={() => setCreateOpen(false)}>انصراف</Button><Button onClick={createUser}>ایجاد</Button></DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog open={!!manageUser} onOpenChange={(o) => { if (!o) setManageUser(null); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>مدیریت ورود کاربر کسب‌وکار</DialogTitle>
            <DialogDescription>
              {manageUser?.name} — <span dir="ltr" className="font-mono">{manageUser?.email}</span>
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="admin-manage-new-password">رمز عبور جدید (در صورت درخواست کاربر)</Label>
              <Input
                id="admin-manage-new-password"
                dir="ltr"
                type="password"
                autoComplete="new-password"
                value={managePassword}
                onChange={(e) => setManagePassword(e.target.value)}
                placeholder="خالی بگذارید تا رمز فعلی تغییر نکند"
              />
              <p className="text-[11px] leading-5 text-muted-foreground">حداقل ۸ کاراکتر. با تغییر رمز، همه نشست‌های فعال این کاربر بسته می‌شود و باید با رمز جدید وارد شود. رمز فعلی قابل مشاهده نیست.</p>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="admin-manage-phone" className="flex items-center gap-1.5"><Smartphone className="size-3.5" /> شماره موبایل</Label>
              {manageUser?.phone ? (
                <div className="flex flex-wrap items-center gap-2 rounded-md border bg-muted/40 px-3 py-2 text-sm">
                  <span dir="ltr" className="font-mono">{manageUser.phone}</span>
                  <Badge variant="outline" className={manageUser.phoneVerifiedAt ? "text-emerald-700 border-emerald-500/30" : "text-amber-700 border-amber-500/30"}>
                    {manageUser.phoneVerifiedAt ? "تأییدشده" : "تأییدنشده"}
                  </Badge>
                  <span className="text-[11px] text-muted-foreground">شماره ثبت‌شده قابل تغییر نیست.</span>
                </div>
              ) : (
                <>
                  <Input
                    id="admin-manage-phone"
                    dir="ltr"
                    inputMode="tel"
                    value={managePhone}
                    onChange={(e) => setManagePhone(e.target.value)}
                    placeholder="09121234567"
                    autoComplete="off"
                  />
                  <p className="text-[11px] leading-5 text-muted-foreground">این کاربر شماره موبایل ندارد؛ می‌توانید یک‌بار شماره را ثبت کنید. پس از ثبت، کاربر در اولین ورود با کد پیامکی آن را تأیید می‌کند و دیگر امکان ویرایش/تغییر شماره وجود ندارد.</p>
                </>
              )}
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setManageUser(null)}>انصراف</Button>
            <Button onClick={saveManageLogin} disabled={managing} className="gap-1.5">
              {managing ? <Loader2 className="size-4 animate-spin" /> : <KeyRound className="size-4" />} ذخیره تغییرات ورود
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

/* ───────────── Admin Settings ───────────── */
export function AdminSettings() {
  const { data, loading, error, reload } = useAsync<any>(() => api("/api/admin/settings"), []);
  const [form, setForm] = React.useState<any>(null);
  const [smsForm, setSmsForm] = React.useState<any>(null);
  const [smsToken, setSmsToken] = React.useState("");
  const [smsClear, setSmsClear] = React.useState(false);
  const [testPhone, setTestPhone] = React.useState("");
  const [testingSms, setTestingSms] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  React.useEffect(() => {
    if (!data) return;
    setForm(JSON.parse(JSON.stringify(data.settings)));
    const s = data.smsAuth || {};
    setSmsForm({
      enabled: !!s.enabled,
      sendMethod: s.sendMethod || "line",
      senderLine: s.senderLine || "",
      loginTemplate: s.loginTemplate || "",
      loginMode: s.loginMode || "password_sms",
      hasApiToken: !!s.hasApiToken,
      ready: !!s.ready,
    });
  }, [data]);
  if (loading) return <div className="space-y-3"><Skeleton className="h-10 w-full" /><Skeleton className="h-96 w-full" /></div>;
  if (error || !data || !form || !smsForm) return <ErrorState message={error || "خطا"} onReload={reload} />;
  const set = (k: string, v: any) => setForm((f: any) => ({ ...f, [k]: v }));
  const setSms = (k: string, v: any) => setSmsForm((f: any) => ({ ...f, [k]: v }));
  const setLimit = (k: string, v: any) => setForm((f: any) => ({ ...f, limits: { ...f.limits, [k]: Number(v) } }));
  const setFlag = (k: string, v: boolean) => setForm((f: any) => ({ ...f, featureFlags: { ...f.featureFlags, [k]: v } }));
  const save = async () => {
    setSaving(true);
    try {
      const payload = {
        ...form,
        smsAuth: {
          enabled: smsForm.enabled,
          sendMethod: smsForm.sendMethod,
          senderLine: smsForm.senderLine,
          loginTemplate: smsForm.loginTemplate,
          loginMode: smsForm.loginMode,
          ...(smsToken.trim() ? { apiToken: smsToken.trim() } : {}),
          ...(smsClear ? { clearApiToken: true } : {}),
        },
      };
      const r = await api<any>("/api/admin/settings", { method: "PATCH", body: JSON.stringify(payload) });
      toast.success("تنظیمات پلتفرم ذخیره شد.");
      setForm(JSON.parse(JSON.stringify(r.settings)));
      if (r.smsAuth) setSmsForm({ ...r.smsAuth });
      setSmsToken(""); setSmsClear(false);
    } catch (e: any) { toast.error(e.message || "خطا"); } finally { setSaving(false); }
  };
  const testSms = async () => {
    if (!testPhone.trim()) { toast.error("شماره موبایل تست را وارد کنید"); return; }
    setTestingSms(true);
    try {
      const r = await api<{ message?: string }>("/api/admin/sms/test", { method: "POST", body: JSON.stringify({ phone: testPhone.trim() }) });
      toast.success(r.message || "پیامک تست ارسال شد.");
    } catch (e: any) { toast.error(e.message || "ارسال پیامک تست ناموفق بود"); }
    finally { setTestingSms(false); }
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

      <SectionCard title="ورود با پیامک (کاوه‌نگار)" description="تأیید شماره موبایل با کد یک‌بارمصرف؛ پس از فعال‌سازی، پیش‌فرض ورود چندمرحله‌ای «رمز عبور سپس کد پیامکی» است">
        <div className="grid sm:grid-cols-2 gap-3">
          <label className="flex items-start justify-between gap-3 rounded-lg border p-3 text-xs">
            <span>
              <span className="font-medium block">فعال‌سازی ورود با پیامک</span>
              <span className="text-muted-foreground leading-5">
                {smsForm.enabled ? "فعال است" : "غیرفعال است"} — پس از فعال‌سازی، حالت پیش‌فرض «رمز عبور + کد پیامکی» است.
              </span>
            </span>
            <Switch checked={!!smsForm.enabled} onCheckedChange={(v) => setSms("enabled", v)} aria-label="فعال‌سازی ورود با پیامک" />
          </label>
          <div className="space-y-1.5">
            <Label htmlFor="sms-login-mode">حالت ورود با پیامک</Label>
            <Select value={smsForm.loginMode || "password_sms"} onValueChange={(v) => setSms("loginMode", v)}>
              <SelectTrigger id="sms-login-mode"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="password_sms">رمز عبور + کد پیامکی (چندمرحله‌ای — پیش‌فرض)</SelectItem>
                <SelectItem value="password_or_sms">رمز عبور یا کد پیامکی (هر دو روش فعال)</SelectItem>
                <SelectItem value="sms_only">فقط کد پیامکی (بدون رمز عبور)</SelectItem>
              </SelectContent>
            </Select>
            <p className="text-[10px] text-muted-foreground leading-4">
              {smsForm.loginMode === "sms_only"
                ? "در این حالت ورود با رمز عبور غیرفعال است؛ همه کاربران باید شماره موبایل ثبت‌شده داشته باشند."
                : smsForm.loginMode === "password_or_sms"
                  ? "کاربر می‌تواند با رمز عبور یا با کد پیامکی وارد شود."
                  : "ابتدا رمز عبور بررسی می‌شود، سپس کد پیامکی به شماره ثبت‌شده ارسال و تأیید می‌شود."}
            </p>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="sms-send-method">روش ارسال کاوه‌نگار</Label>
            <Select value={smsForm.sendMethod || "line"} onValueChange={(v) => setSms("sendMethod", v)}>
              <SelectTrigger id="sms-send-method"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="line">خط اختصاصی (SMS ساده)</SelectItem>
                <SelectItem value="template">قالب کاوه‌نگار (Verify Lookup)</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="sms-api-token">توکن API کاوه‌نگار</Label>
            <Input
              id="sms-api-token"
              dir="ltr"
              type="password"
              autoComplete="new-password"
              value={smsToken}
              onChange={(e) => setSmsToken(e.target.value)}
              placeholder={smsForm.hasApiToken ? "ذخیره شده — برای تغییر وارد کنید" : "توکن API کاوه‌نگار"}
            />
            {smsForm.hasApiToken && (
              <label className="flex items-center gap-2 text-[11px] text-muted-foreground">
                <input type="checkbox" checked={smsClear} onChange={(e) => setSmsClear(e.target.checked)} />
                حذف توکن ذخیره‌شده
              </label>
            )}
            <p className="text-[10px] text-muted-foreground">توکن به‌صورت رمزنگاری‌شده ذخیره می‌شود و به مرورگر برنمی‌گردد.</p>
          </div>
          {smsForm.sendMethod === "template" ? (
            <div className="space-y-1.5">
              <Label htmlFor="sms-login-template">نام قالب ورود (Template)</Label>
              <Input id="sms-login-template" dir="ltr" value={smsForm.loginTemplate || ""} onChange={(e) => setSms("loginTemplate", e.target.value)} placeholder="botler-login" />
              <p className="text-[10px] text-muted-foreground">قالب باید در کاوه‌نگار با متغیر <code dir="ltr">%token%</code> برای کد ورود تعریف شده باشد.</p>
            </div>
          ) : (
            <div className="space-y-1.5">
              <Label htmlFor="sms-sender-line">خط اختصاصی ارسال (Sender)</Label>
              <Input id="sms-sender-line" dir="ltr" value={smsForm.senderLine || ""} onChange={(e) => setSms("senderLine", e.target.value)} placeholder="مثلاً 10004346" />
              <p className="text-[10px] text-muted-foreground">شماره خط اختصاصی کاوه‌نگار که پیامک کد ورود از آن ارسال می‌شود.</p>
            </div>
          )}
        </div>
        <div className="mt-4 rounded-lg border p-3 space-y-2">
          <div className="text-xs font-medium flex items-center gap-2 flex-wrap">
            وضعیت تنظیمات:
            <Badge variant="outline" className={smsForm.ready ? "text-emerald-700 border-emerald-500/30" : "text-amber-700 border-amber-500/30"}>
              {smsForm.ready ? "آماده" : smsForm.enabled ? "ناقص" : "غیرفعال"}
            </Badge>
            {smsForm.hasApiToken && <Badge variant="outline">توکن ذخیره‌شده</Badge>}
          </div>
          <div className="flex flex-col sm:flex-row gap-2">
            <Input dir="ltr" inputMode="tel" value={testPhone} onChange={(e) => setTestPhone(e.target.value)} placeholder="شماره موبایل تست: 09121234567" />
            <Button type="button" size="sm" variant="outline" onClick={testSms} disabled={testingSms || !smsForm.ready} className="shrink-0">
              {testingSms ? <Loader2 className="size-3.5 animate-spin" /> : "ارسال پیامک تست"}
            </Button>
          </div>
          <p className="text-[10px] text-muted-foreground">برای ارسال تست، ابتدا تنظیمات را ذخیره کنید تا وضعیت «آماده» شود.</p>
        </div>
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

      <AdminPushSettings />

      <AdminBackupSettings />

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
