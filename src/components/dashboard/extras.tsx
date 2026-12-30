"use client";
import * as React from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Save, Loader2, Upload, Globe, CalendarCheck, HelpCircle, Bell, CheckCheck, Download, MapPin, Phone, Instagram, Clock, MessageSquare, Send } from "lucide-react";
import { api, csrfHeader } from "@/lib/api-client";
import { toast } from "sonner";
import { toFa, formatDate, timeAgo, formatToman } from "@/lib/format";
import { SectionCard, LoadingBlock, ErrorBlock, EmptyState, useAsync } from "./shared";

/* ─────────────── Profile ─────────────── */
export function ProfileTab({ tenantId }: { tenantId: string }) {
  const { data, loading, error, reload } = useAsync<any>(() => api(`/api/tenants/${tenantId}`), [tenantId]);
  const [form, setForm] = React.useState<any>(null);
  const [social, setSocial] = React.useState<any>({});
  const [saving, setSaving] = React.useState(false);
  const [logoBusy, setLogoBusy] = React.useState(false);
  const fileRef = React.useRef<HTMLInputElement>(null);

  React.useEffect(() => {
    if (data) {
      setForm({
        name: data.name || "", description: data.description || "", phone: data.phone || "", address: data.address || "",
        website: data.website || "", instagram: data.instagram || "", whatsapp: data.whatsapp || "", hours: data.hours || "",
        language: data.language || "fa", accentColor: data.accentColor || "#10b981", logoUrl: data.logoUrl || "",
        indexable: data.indexable !== false, publicFaqEnabled: !!data.publicFaqEnabled,
      });
      setSocial(data.social || {});
    }
  }, [data]);

  if (loading) return <LoadingBlock lines={5} />;
  if (error || !data || !form) return <ErrorBlock message={error || undefined} onRetry={reload} />;
  const set = (k: string, v: any) => setForm((f: any) => ({ ...f, [k]: v }));

  const uploadLogo = async (file: File) => {
    if (file.size > 800 * 1024) { toast.error("حداکثر حجم لوگو ۸۰۰ کیلوبایت است"); return; }
    setLogoBusy(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch(`/api/tenants/${tenantId}/logo`, { method: "POST", body: fd, credentials: "include", headers: csrfHeader() });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d.error || "آپلود لوگو ناموفق بود");
      set("logoUrl", d.logoUrl);
      toast.success("لوگو آپلود شد.");
    } catch (e: any) { toast.error(e.message || "خطا"); } finally { setLogoBusy(false); }
  };

  const save = async () => {
    if (!form.name.trim()) { toast.error("نام کسب‌وکار الزامی است"); return; }
    setSaving(true);
    try {
      await api(`/api/tenants/${tenantId}`, {
        method: "PATCH",
        body: JSON.stringify({ name: form.name, description: form.description, phone: form.phone, address: form.address, website: form.website, instagram: form.instagram, whatsapp: form.whatsapp, hours: form.hours, language: form.language, accentColor: form.accentColor, logoUrl: form.logoUrl, social, indexable: !!form.indexable, publicFaqEnabled: !!form.publicFaqEnabled }),
      });
      toast.success("پروفایل کسب‌وکار ذخیره شد.");
      reload();
    } catch (e: any) { toast.error(e.message || "خطا"); } finally { setSaving(false); }
  };

  return (
    <div className="grid lg:grid-cols-[1fr_320px] gap-4">
      <div className="space-y-4">
        <SectionCard title="اطلاعات کسب‌وکار" description="این اطلاعات در صفحه عمومی، ویجت و پاسخ‌های منشی استفاده می‌شود">
          <div className="space-y-4">
            <div className="grid sm:grid-cols-2 gap-4">
              <div className="space-y-1.5"><Label htmlFor="profile-name">نام کسب‌وکار</Label><Input id="profile-name" value={form.name} onChange={(e) => set("name", e.target.value)} /></div>
              <div className="space-y-1.5"><Label htmlFor="profile-phone">شماره تماس</Label><Input id="profile-phone" dir="ltr" value={form.phone} onChange={(e) => set("phone", e.target.value)} placeholder="021..." /></div>
            </div>
            <div className="space-y-1.5"><Label htmlFor="profile-description">توضیحات</Label><Textarea id="profile-description" rows={3} value={form.description} onChange={(e) => set("description", e.target.value)} /></div>
            <div className="grid sm:grid-cols-2 gap-4">
              <div className="space-y-1.5"><Label htmlFor="profile-hours">ساعات کاری</Label><Input id="profile-hours" value={form.hours} onChange={(e) => set("hours", e.target.value)} placeholder="هر روز ۹ تا ۲۱" /></div>
              <div className="space-y-1.5"><Label htmlFor="profile-address">آدرس</Label><Input id="profile-address" value={form.address} onChange={(e) => set("address", e.target.value)} /></div>
            </div>
            <div className="grid sm:grid-cols-2 gap-4">
              <div className="space-y-1.5"><Label htmlFor="profile-website">وب‌سایت</Label><Input id="profile-website" dir="ltr" value={form.website} onChange={(e) => set("website", e.target.value)} placeholder="https://example.com" /></div>
              <div className="space-y-1.5"><Label htmlFor="profile-instagram">اینستاگرام</Label><Input id="profile-instagram" dir="ltr" value={form.instagram} onChange={(e) => set("instagram", e.target.value)} placeholder="@mybusiness" /></div>
            </div>
            <div className="grid sm:grid-cols-2 gap-4">
              <div className="space-y-1.5"><Label htmlFor="profile-whatsapp">واتساپ</Label><Input id="profile-whatsapp" dir="ltr" value={form.whatsapp} onChange={(e) => set("whatsapp", e.target.value)} placeholder="+98912..." /></div>
              <div className="space-y-1.5">
                <Label>زبان پیش‌فرض</Label>
                <Select value={form.language} onValueChange={(v) => set("language", v)}>
                  <SelectTrigger id="profile-language" aria-label="زبان پیش‌فرض"><SelectValue /></SelectTrigger>
                  <SelectContent><SelectItem value="fa">فارسی (RTL)</SelectItem><SelectItem value="en">English (LTR)</SelectItem></SelectContent>
                </Select>
              </div>
            </div>
            <div className="grid sm:grid-cols-2 gap-4">
              <div className="space-y-1.5"><Label htmlFor="profile-accent">رنگ برند</Label><div className="flex items-center gap-2"><Input id="profile-accent" type="color" value={form.accentColor} onChange={(e) => set("accentColor", e.target.value)} className="w-14 h-9 p-1" /><code dir="ltr" className="text-xs">{form.accentColor}</code></div></div>
            </div>
          </div>
        </SectionCard>

        <SectionCard title="نمایش عمومی و موتور جستجو" description="کنترل کنید صفحه عمومی کسب‌وکار چگونه در موتورهای جستجو و برای مشتریان نمایش داده شود">
          <div className="space-y-3">
            <div className="flex items-start justify-between gap-3 rounded-lg border p-3">
              <div className="min-w-0 flex-1">
                <Label htmlFor="profile-indexable" className="cursor-pointer">اجازه ثبت صفحه عمومی در موتورهای جستجو</Label>
                <p className="text-[11px] text-muted-foreground leading-5 mt-1">در صورت فعال بودن، صفحه عمومی «{data.name}» در sitemap قرار می‌گیرد و برای گوگل و سایر موتورهای جستجو قابل ایندکس است.</p>
              </div>
              <Switch id="profile-indexable" checked={!!form.indexable} onCheckedChange={(v) => set("indexable", v)} />
            </div>
            <div className="flex items-start justify-between gap-3 rounded-lg border p-3">
              <div className="min-w-0 flex-1">
                <Label htmlFor="profile-public-faq" className="cursor-pointer">نمایش سوالات متداول پایگاه دانش در صفحه عمومی</Label>
                <p className="text-[11px] text-muted-foreground leading-5 mt-1">سوالات متداول آماده (FAQ) به‌صورت بخش سوالات متداول در صفحه عمومی نمایش داده می‌شوند و در داده ساختاریافته صفحه قرار می‌گیرند.</p>
              </div>
              <Switch id="profile-public-faq" checked={!!form.publicFaqEnabled} onCheckedChange={(v) => set("publicFaqEnabled", v)} />
            </div>
          </div>
        </SectionCard>

        <SectionCard title="شبکه‌های اجتماعی و لینک‌ها" description="لینک‌های اضافی برای صفحه عمومی (اختیاری)">
          <div className="grid sm:grid-cols-3 gap-4">
            {[["telegram", "تلگرام"], ["linkedin", "لینکدین"], ["twitter", "X / توییتر"]].map(([k, label]) => (
              <div key={k} className="space-y-1.5"><Label>{label}</Label><Input dir="ltr" value={social[k] || ""} onChange={(e) => setSocial({ ...social, [k]: e.target.value })} placeholder="https://..." /></div>
            ))}
          </div>
        </SectionCard>

        <div className="flex justify-end"><Button onClick={save} disabled={saving} className="gap-1.5 w-full sm:w-auto">{saving ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />} ذخیره پروفایل</Button></div>
      </div>

      <div className="space-y-4">
        <SectionCard title="لوگوی کسب‌وکار" description="PNG / JPEG / WebP حداکثر ۸۰۰KB">
          <div className="space-y-3">
            <div className="size-28 mx-auto rounded-2xl border grid place-items-center overflow-hidden bg-muted/30">
              {form.logoUrl ? <img src={form.logoUrl} alt="لوگو" className="w-full h-full object-cover" /> : <Globe className="size-8 text-muted-foreground" />}
            </div>
            <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) uploadLogo(f); e.target.value = ""; }} />
            <div className="flex gap-2">
              <Button variant="outline" className="flex-1 gap-1.5" disabled={logoBusy} onClick={() => fileRef.current?.click()}>{logoBusy ? <Loader2 className="size-4 animate-spin" /> : <Upload className="size-4" />} آپلود لوگو</Button>
              {form.logoUrl && <Button variant="ghost" onClick={() => set("logoUrl", "")}>حذف</Button>}
            </div>
          </div>
        </SectionCard>
        <SectionCard title="صفحه عمومی اختصاصی" description="با متادیتای SEO و OpenGraph">
          <div className="space-y-2 text-xs text-muted-foreground">
            <code dir="ltr" className="block bg-muted rounded p-2 break-all">{typeof window !== "undefined" ? (process.env.NEXT_PUBLIC_SITE_URL || window.location.origin) : ""}/{data.slug}</code>
            <Button variant="outline" size="sm" className="gap-1.5" onClick={() => { window.open(`/${data.slug}`, "_blank"); }}><Globe className="size-3.5" /> مشاهده صفحه عمومی</Button>
          </div>
        </SectionCard>
      </div>
    </div>
  );
}

/* ─────────────── Bookings ─────────────── */
const B_TYPE: Record<string, string> = { order: "سفارش", reservation: "رزرو", appointment: "نوبت", callback: "درخواست تماس" };
const B_STATUS: Record<string, { label: string; cls: string }> = {
  pending: { label: "در انتظار", cls: "bg-amber-500/15 text-amber-800 border-amber-500/30" },
  confirmed: { label: "تأیید شده", cls: "bg-emerald-500/15 text-emerald-800 border-emerald-500/30" },
  cancelled: { label: "لغو شده", cls: "bg-rose-500/15 text-rose-800 border-rose-500/30" },
};

export function BookingsTab({ tenantId }: { tenantId: string }) {
  const [status, setStatus] = React.useState("all");
  const [type, setType] = React.useState("all");
  const { data, loading, error, reload } = useAsync<any[]>(() => api(`/api/bookings?tenantId=${tenantId}&status=${status}&type=${type}`), [tenantId, status, type]);
  const [busyId, setBusyId] = React.useState<string | null>(null);

  const updateStatus = async (id: string, next: string) => {
    setBusyId(id);
    try { await api(`/api/bookings/${id}`, { method: "PATCH", body: JSON.stringify({ tenantId, status: next }) }); toast.success("وضعیت رزرو به‌روزرسانی شد."); reload(); }
    catch (e: any) { toast.error(e.message || "خطا"); } finally { setBusyId(null); }
  };

  return (
    <SectionCard title="رزروها و سفارش‌ها" description="درخواست‌های ثبت‌شده از سوی منشی با امکان تغییر وضعیت"
      action={<a href={`/api/export?tenantId=${tenantId}&type=bookings`} className="inline-flex items-center gap-1 text-xs text-primary hover:underline"><Download className="size-3.5" /> خروجی CSV</a>}
    >
      <div className="grid grid-cols-2 gap-2 mb-4 sm:flex sm:flex-wrap">
        <Select value={status} onValueChange={setStatus}><SelectTrigger className="w-full sm:w-36 h-9 text-sm"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">همه وضعیت‌ها</SelectItem><SelectItem value="pending">در انتظار</SelectItem><SelectItem value="confirmed">تأیید شده</SelectItem><SelectItem value="cancelled">لغو شده</SelectItem></SelectContent></Select>
        <Select value={type} onValueChange={setType}><SelectTrigger className="w-full sm:w-36 h-9 text-sm"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">همه انواع</SelectItem>{Object.entries(B_TYPE).map(([k, v]) => <SelectItem key={k} value={k}>{v}</SelectItem>)}</SelectContent></Select>
      </div>
      {loading ? <LoadingBlock lines={4} /> : error ? <ErrorBlock message={error} onRetry={reload} /> : !data || data.length === 0 ? (
        <EmptyState icon={CalendarCheck} title="هنوز رزروی ثبت نشده" description="درخواست‌های رزرو، سفارش و نوبت مشتریان اینجا نمایش داده می‌شود." illustration="/illustrations/empty-leads.svg" />
      ) : (
        <>
          <div className="space-y-2 md:hidden">
            {data.map((b) => {
              const p = b.payload || {};
              const st = B_STATUS[b.status] || B_STATUS.pending;
              return (
                <div key={b.id} className="rounded-xl border p-3 space-y-2.5">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <Badge variant="outline" className="text-[10px]">{B_TYPE[b.type] || b.type}</Badge>
                      <Badge variant="outline" className={`text-[10px] ${st.cls}`}>{st.label}</Badge>
                    </div>
                    <Select value={b.status} onValueChange={(v) => updateStatus(b.id, v)} disabled={busyId === b.id}>
                      <SelectTrigger className="w-28 h-8 text-[11px]"><SelectValue /></SelectTrigger>
                      <SelectContent><SelectItem value="pending">در انتظار</SelectItem><SelectItem value="confirmed">تأیید</SelectItem><SelectItem value="cancelled">لغو</SelectItem></SelectContent>
                    </Select>
                  </div>
                  <div className="text-xs">
                    <div className="font-medium text-sm">{p.endUserName || b.lead?.name || "مهمان"}</div>
                    {(p.endUserPhone || b.lead?.phone) && <div className="text-muted-foreground mt-0.5" dir="ltr">{p.endUserPhone || b.lead?.phone}</div>}
                  </div>
                  <div className="text-xs text-muted-foreground whitespace-pre-wrap break-words">{p.details || "—"}</div>
                  <div className="text-[10px] text-muted-foreground">{formatDate(b.createdAt)}</div>
                </div>
              );
            })}
          </div>
          <div className="hidden md:block">
            <Table>
              <TableHeader><TableRow><TableHead>نوع</TableHead><TableHead>مشتری</TableHead><TableHead>جزئیات</TableHead><TableHead>وضعیت</TableHead><TableHead className="hidden sm:table-cell">تاریخ</TableHead><TableHead></TableHead></TableRow></TableHeader>
              <TableBody>
                {data.map((b) => {
                  const p = b.payload || {};
                  const st = B_STATUS[b.status] || B_STATUS.pending;
                  return (
                    <TableRow key={b.id}>
                      <TableCell><Badge variant="outline" className="text-[10px]">{B_TYPE[b.type] || b.type}</Badge></TableCell>
                      <TableCell className="text-xs"><div className="font-medium">{p.endUserName || b.lead?.name || "مهمان"}</div><div className="text-muted-foreground" dir="ltr">{p.endUserPhone || b.lead?.phone || ""}</div></TableCell>
                      <TableCell className="text-xs text-muted-foreground max-w-[260px]"><div className="line-clamp-2">{p.details || "—"}</div></TableCell>
                      <TableCell><Badge variant="outline" className={`text-[10px] ${st.cls}`}>{st.label}</Badge></TableCell>
                      <TableCell className="hidden sm:table-cell text-[11px] text-muted-foreground">{formatDate(b.createdAt)}</TableCell>
                      <TableCell>
                        <Select value={b.status} onValueChange={(v) => updateStatus(b.id, v)} disabled={busyId === b.id}>
                          <SelectTrigger className="w-24 h-8 text-[11px]"><SelectValue /></SelectTrigger>
                          <SelectContent><SelectItem value="pending">در انتظار</SelectItem><SelectItem value="confirmed">تأیید</SelectItem><SelectItem value="cancelled">لغو</SelectItem></SelectContent>
                        </Select>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        </>
      )}
    </SectionCard>
  );
}

/* ─────────────── Unanswered ─────────────── */
export function UnansweredTab({ tenantId }: { tenantId: string }) {
  const { data, loading, error, reload } = useAsync<any[]>(() => api(`/api/unanswered?tenantId=${tenantId}`), [tenantId]);
  const [answerFor, setAnswerFor] = React.useState<any | null>(null);
  const [answer, setAnswer] = React.useState("");
  const [saving, setSaving] = React.useState(false);

  const submitAnswer = async () => {
    if (!answerFor || answer.trim().length < 2) { toast.error("پاسخ الزامی است"); return; }
    setSaving(true);
    try {
      await api("/api/unanswered", { method: "PATCH", body: JSON.stringify({ tenantId, id: answerFor.id, answer: answer.trim() }) });
      toast.success("سوال به پایگاه دانش اضافه و به‌عنوان FAQ ثبت شد.");
      setAnswerFor(null); setAnswer(""); reload();
    } catch (e: any) { toast.error(e.message || "خطا"); } finally { setSaving(false); }
  };
  const resolve = async (id: string) => {
    try { await api("/api/unanswered", { method: "PATCH", body: JSON.stringify({ tenantId, id, resolved: true }) }); reload(); }
    catch (e: any) { toast.error(e.message || "خطا"); }
  };

  return (
    <SectionCard title="سوالات بی‌پاسخ" description="سوالاتی که منشی نتوانست به آن‌ها پاسخ دهد؛ با افزودن پاسخ، دانش کسب‌وکار را کامل کنید">
      {loading ? <LoadingBlock lines={4} /> : error ? <ErrorBlock message={error} onRetry={reload} /> : !data || data.length === 0 ? (
        <EmptyState icon={HelpCircle} title="سوال بی‌پاسخی وجود ندارد" description="عالی! منشی همه سوالات را پاسخ داده است." />
      ) : (
        <div className="space-y-2">
          {data.map((q) => (
            <div key={q.id} className="rounded-lg border p-3 flex flex-col gap-3">
              <div className="min-w-0">
                <div className="text-sm font-medium leading-6 break-words">{q.question}</div>
                <div className="text-[11px] text-muted-foreground mt-1 flex items-center gap-2 flex-wrap">
                  <span>دلیل: {q.reason === "no_source" ? "منبع دانش مرتبط یافت نشد" : q.reason === "low_confidence" ? "اطمینان پایین (ارجاع به اپراتور)" : q.reason}</span>
                  <span>·</span><span>{timeAgo(q.createdAt)}</span>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button size="sm" className="flex-1 sm:flex-none" onClick={() => { setAnswerFor(q); setAnswer(""); }}>افزودن به دانش</Button>
                <Button size="sm" variant="outline" className="flex-1 sm:flex-none" onClick={() => resolve(q.id)}>پاسخ داده شد</Button>
              </div>
            </div>
          ))}
        </div>
      )}
      <Dialog open={!!answerFor} onOpenChange={(o) => { if (!o) setAnswerFor(null); }}>
        <DialogContent>
          <DialogHeader><DialogTitle>افزودن پاسخ به پایگاه دانش</DialogTitle><DialogDescription>سوال: «{answerFor?.question}» — پاسخ شما به‌صورت FAQ ذخیره و در پاسخ‌های بعدی استفاده می‌شود.</DialogDescription></DialogHeader>
          <Textarea rows={5} value={answer} onChange={(e) => setAnswer(e.target.value)} placeholder="پاسخ کامل و دقیق…" />
          <DialogFooter><Button variant="outline" onClick={() => setAnswerFor(null)}>انصراف</Button><Button onClick={submitAnswer} disabled={saving} className="gap-1.5">{saving && <Loader2 className="size-4 animate-spin" />} ذخیره FAQ</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </SectionCard>
  );
}

/* ─────────────── Notifications ─────────────── */
export function NotificationsTab({ tenantId }: { tenantId: string }) {
  const { data, loading, error, reload } = useAsync<{ notifications: any[]; unread: number }>(() => api(`/api/notifications?tenantId=${tenantId}`), [tenantId]);
  React.useEffect(() => { const t = setInterval(reload, 10000); return () => clearInterval(t); }, [reload]);
  const markAll = async () => { try { await api("/api/notifications", { method: "PATCH", body: JSON.stringify({ tenantId, all: true }) }); reload(); } catch (e: any) { toast.error(e.message); } };
  return (
    <SectionCard title="اعلان‌ها" description="لیدها، رزروها و ارجاع‌های جدید" action={<Button size="sm" variant="outline" className="gap-1.5" onClick={markAll}><CheckCheck className="size-3.5" /> خواندن همه</Button>}>
      {loading ? <LoadingBlock lines={3} /> : error ? <ErrorBlock message={error} onRetry={reload} /> : !data || data.notifications.length === 0 ? (
        <EmptyState icon={Bell} title="اعلانی وجود ندارد" />
      ) : (
        <div className="space-y-2">
          {data.notifications.map((n: any) => (
            <div key={n.id} className={`rounded-lg border p-3 flex items-start gap-2.5 sm:gap-3 ${n.readAt ? "opacity-70" : "bg-primary/5 border-primary/20"}`}>
              <Send className="size-4 text-primary mt-0.5 shrink-0" />
              <div className="flex-1 min-w-0">
                <div className="text-sm font-medium break-words">{n.title}</div>
                {n.body && <div className="text-xs text-muted-foreground mt-0.5 leading-5 break-words">{n.body}</div>}
                <div className="text-[10px] text-muted-foreground mt-1">{timeAgo(n.createdAt)}</div>
              </div>
              {!n.readAt && <Button size="sm" variant="ghost" className="shrink-0 h-8 px-2.5 text-xs" onClick={async () => { try { await api("/api/notifications", { method: "PATCH", body: JSON.stringify({ tenantId, id: n.id }) }); reload(); } catch {} }}>خواندم</Button>}
            </div>
          ))}
        </div>
      )}
    </SectionCard>
  );
}

/* ─────────────── Security (2FA + sessions) ─────────────── */
export function SecurityTab() {
  const [status, setStatus] = React.useState<{ enabled: boolean; recoveryCodesRemaining?: number } | null>(null);
  const [sessions, setSessions] = React.useState<any[]>([]);
  const [setup, setSetup] = React.useState<{ secret: string; otpauthUrl: string } | null>(null);
  const [recoveryCodes, setRecoveryCodes] = React.useState<string[]>([]);
  const [code, setCode] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [myPhone, setMyPhone] = React.useState("");
  const [myPhoneVerified, setMyPhoneVerified] = React.useState(false);
  const [newPhone, setNewPhone] = React.useState("");
  const [phoneChallenge, setPhoneChallenge] = React.useState("");
  const [phoneMasked, setPhoneMasked] = React.useState("");
  const [phoneCode, setPhoneCode] = React.useState("");
  const [phoneBusy, setPhoneBusy] = React.useState(false);
  const load = React.useCallback(async () => {
    try {
      const [s, list, me] = await Promise.all([
        api<{ enabled: boolean; recoveryCodesRemaining?: number }>("/api/auth/2fa"),
        api<any[]>("/api/auth/sessions"),
        api<{ phone?: string | null; phoneVerified?: boolean }>("/api/auth/me"),
      ]);
      setStatus(s); setSessions(list);
      setMyPhone(me.phone || "");
      setMyPhoneVerified(me.phoneVerified === true);
    } catch {}
  }, []);
  const requestPhoneChange = async () => {
    if (!newPhone.trim()) { toast.error("شماره موبایل جدید را وارد کنید"); return; }
    setPhoneBusy(true);
    try {
      const r = await api<{ challengeId: string; phoneMasked?: string; message?: string }>("/api/auth/phone", {
        method: "POST",
        body: JSON.stringify({ action: "request", phone: newPhone.trim() }),
      });
      setPhoneChallenge(r.challengeId);
      setPhoneMasked(r.phoneMasked || "");
      setPhoneCode("");
      toast.info(r.message || "کد تأیید ارسال شد.");
    } catch (e: any) { toast.error(e.data?.error || e.message || "ارسال کد ناموفق بود"); }
    finally { setPhoneBusy(false); }
  };
  const verifyPhoneChange = async () => {
    if (phoneCode.length !== 6) { toast.error("کد ۶ رقمی را وارد کنید"); return; }
    setPhoneBusy(true);
    try {
      await api("/api/auth/phone", {
        method: "POST",
        body: JSON.stringify({ action: "verify", challengeId: phoneChallenge, code: phoneCode }),
      });
      toast.success("شماره موبایل تأیید و ذخیره شد.");
      setPhoneChallenge(""); setPhoneCode(""); setNewPhone("");
      load();
    } catch (e: any) { toast.error(e.data?.error || e.message || "کد نامعتبر است"); }
    finally { setPhoneBusy(false); }
  };
  React.useEffect(() => { load(); }, [load]);
  const begin = async () => { setBusy(true); try { const r = await api<any>("/api/auth/2fa", { method: "POST", body: JSON.stringify({ action: "begin" }) }); setSetup(r); } catch (e: any) { toast.error(e.message); } finally { setBusy(false); } };
  const enable = async () => { if (code.length !== 6) { toast.error("کد ۶ رقمی را وارد کنید"); return; } setBusy(true); try { const r = await api<any>("/api/auth/2fa", { method: "POST", body: JSON.stringify({ action: "enable", code }) }); toast.success("ورود دو مرحله‌ای فعال شد."); setSetup(null); setCode(""); if (r.recoveryCodes?.length) setRecoveryCodes(r.recoveryCodes); load(); } catch (e: any) { toast.error(e.message); } finally { setBusy(false); } };
  const disable = async () => { setBusy(true); try { await api("/api/auth/2fa", { method: "POST", body: JSON.stringify({ action: "disable", code, password }) }); toast.success("غیرفعال شد."); setCode(""); setPassword(""); setRecoveryCodes([]); load(); } catch (e: any) { toast.error(e.message); } finally { setBusy(false); } };
  const revoke = async (id: string) => { try { await api(`/api/auth/sessions?id=${id}`, { method: "DELETE" }); load(); toast.success("نشست باطل شد."); } catch (e: any) { toast.error(e.message); } };
  const revokeOthers = async () => { try { await api("/api/auth/sessions", { method: "DELETE" }); load(); toast.success("سایر نشست‌ها باطل شدند."); } catch (e: any) { toast.error(e.message); } };
  return (
    <div className="space-y-4">
      <SectionCard title="شماره موبایل" description="برای ورود پیامکی و تأیید هویت دو مرحله‌ای">
        <div className="space-y-3 max-w-lg">
          <div className="flex items-center gap-2 text-xs">
            <span className="text-muted-foreground">شماره ثبت‌شده:</span>
            {myPhone ? (
              <>
                <span dir="ltr" className="font-medium">{toFa(myPhone)}</span>
                <Badge variant="outline" className={myPhoneVerified ? "text-emerald-700 border-emerald-500/30" : "text-amber-700 border-amber-500/30"}>
                  {myPhoneVerified ? "تأییدشده" : "تأییدنشده"}
                </Badge>
              </>
            ) : <Badge variant="outline">ثبت نشده</Badge>}
          </div>
          {!phoneChallenge ? (
            <div className="flex flex-col sm:flex-row gap-2">
              <Input dir="ltr" inputMode="tel" value={newPhone} onChange={(e) => setNewPhone(e.target.value)} placeholder="09121234567" />
              <Button onClick={requestPhoneChange} disabled={phoneBusy} className="shrink-0">{phoneBusy ? "در حال ارسال…" : myPhone ? "تغییر شماره موبایل" : "ثبت شماره موبایل"}</Button>
            </div>
          ) : (
            <div className="space-y-2 rounded-lg border p-3">
              <p className="text-xs text-muted-foreground">کد ۶ رقمی ارسال‌شده به <span dir="ltr">{phoneMasked}</span> را وارد کنید.</p>
              <div className="flex flex-col sm:flex-row gap-2">
                <Input dir="ltr" inputMode="numeric" maxLength={6} value={phoneCode} onChange={(e) => setPhoneCode(e.target.value.replace(/\D/g, "").slice(0, 6))} placeholder="123456" className="text-left font-mono tracking-widest" />
                <div className="flex gap-2">
                  <Button onClick={verifyPhoneChange} disabled={phoneBusy} className="flex-1 sm:flex-none">تأیید شماره</Button>
                  <Button variant="outline" onClick={() => { setPhoneChallenge(""); setPhoneCode(""); }} className="flex-1 sm:flex-none">لغو</Button>
                </div>
              </div>
            </div>
          )}
          <p className="text-[11px] text-muted-foreground">این شماره برای ورود پیامکی (کد یک‌بارمصرف) استفاده می‌شود و فقط پس از تأیید کد ذخیره می‌گردد.</p>
        </div>
      </SectionCard>
      <SectionCard title="ورود دو مرحله‌ای (2FA)" description="با اپ Authenticator (Google Authenticator / Authy) کد ۶ رقمی تولید کنید">
        {recoveryCodes.length > 0 && (
          <div className="mb-3 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 space-y-2">
            <p className="text-xs font-medium">کدهای بازیابی یک‌بارمصرف — فقط همین یک‌بار نمایش داده می‌شوند. آن‌ها را در جای امن نگه دارید:</p>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5" dir="ltr">
              {recoveryCodes.map((c) => <code key={c} className="text-xs font-mono text-center rounded border bg-background py-1">{c}</code>)}
            </div>
            <Button size="sm" variant="outline" onClick={() => setRecoveryCodes([])}>ذخیره کردم</Button>
          </div>
        )}
        {status?.enabled ? (
          <div className="space-y-3">
            <div className="flex items-center gap-2 flex-wrap">
              <Badge className="bg-emerald-500/15 text-emerald-800 border-emerald-500/30">2FA فعال است</Badge>
              <span className="text-[11px] text-muted-foreground">کدهای بازیابی باقی‌مانده: {toFa(status.recoveryCodesRemaining ?? 0)}</span>
            </div>
            <div className="grid sm:grid-cols-2 gap-3 max-w-md">
              <div className="space-y-1.5"><Label>کد ۶ رقمی فعلی</Label><Input dir="ltr" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))} /></div>
              <div className="space-y-1.5"><Label>رمز عبور</Label><Input dir="ltr" type="password" value={password} onChange={(e) => setPassword(e.target.value)} /></div>
            </div>
            <Button variant="outline" onClick={disable} disabled={busy}>غیرفعال‌سازی 2FA</Button>
          </div>
        ) : setup ? (
          <div className="space-y-3 max-w-lg">
            <p className="text-xs text-muted-foreground">کلید زیر را در اپ Authenticator اضافه کنید:</p>
            <code dir="ltr" className="block bg-muted p-2 rounded text-xs font-mono break-all">{setup.secret}</code>
            <a href={setup.otpauthUrl} dir="ltr" className="block text-[10px] text-primary break-all">{setup.otpauthUrl}</a>
            <div className="space-y-1.5 max-w-xs"><Label>کد ۶ رقمی</Label><Input dir="ltr" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))} /></div>
            <div className="flex gap-2"><Button onClick={enable} disabled={busy}>فعال‌سازی</Button><Button variant="outline" onClick={() => setSetup(null)}>انصراف</Button></div>
          </div>
        ) : (
          <Button onClick={begin} disabled={busy || !status} className="gap-1.5">{busy && <Loader2 className="size-4 animate-spin" />} فعال‌سازی 2FA</Button>
        )}
      </SectionCard>
      <SectionCard title="نشست‌های فعال" description="دستگاه‌ها و مرورگرهای واردشده به حساب" action={<Button size="sm" variant="outline" onClick={revokeOthers}>باطل‌کردن سایر نشست‌ها</Button>}>
        <div className="space-y-2">
          {sessions.map((s) => (
            <div key={s.id} className="flex flex-col gap-2 rounded-lg border p-2.5 text-xs sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <div className="font-medium break-all" dir="ltr">{s.userAgent || "نامشخص"}</div>
                <div className="text-muted-foreground leading-5 break-words">{s.ip || "—"} · آخرین فعالیت {timeAgo(s.lastSeenAt)} {s.current && <Badge variant="outline" className="text-[9px] mr-1">نشست فعلی</Badge>}</div>
              </div>
              {!s.current && <Button size="sm" variant="ghost" className="text-destructive shrink-0 self-start sm:self-center" onClick={() => revoke(s.id)}>ابطال</Button>}
            </div>
          ))}
          {sessions.length === 0 && <p className="text-xs text-muted-foreground">نشستی یافت نشد.</p>}
        </div>
      </SectionCard>
    </div>
  );
}
