"use client";
import * as React from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  BookOpen, Plus, Trash2, FileText, FileQuestion, Globe, FileSpreadsheet, FileCode,
  Upload, Scissors, Brain, Database, Loader2, Pencil, RefreshCw, AlertTriangle, type LucideIcon,
} from "lucide-react";
import { api, csrfHeader, type KnowledgeItem } from "@/lib/api-client";
import { toFa, formatNumber, formatDate } from "@/lib/format";
import { toast } from "sonner";
import { SectionCard, LoadingBlock, ErrorBlock, EmptyState, useAsync, KpiCard } from "./shared";

type ExtItem = KnowledgeItem & { status: string; errorMessage?: string; progress?: number; version?: number; jobs?: any[] };
const TYPE_META: Record<string, { label: string; icon: LucideIcon; color: string }> = {
  faq: { label: "سوال متداول", icon: FileQuestion, color: "#10b981" },
  pdf: { label: "PDF", icon: FileText, color: "#ef4444" },
  docx: { label: "Word", icon: FileText, color: "#2563eb" },
  excel: { label: "Excel", icon: FileSpreadsheet, color: "#16a34a" },
  csv: { label: "CSV", icon: FileSpreadsheet, color: "#f59e0b" },
  website: { label: "وب‌سایت", icon: Globe, color: "#06b6d4" },
  page: { label: "بخش صفحه وب", icon: Globe, color: "#f97316" },
  text: { label: "متن", icon: FileCode, color: "#8b5cf6" },
};
const STATUS_LABEL: Record<string, { label: string; cls: string }> = {
  queued: { label: "در صف پردازش", cls: "border-sky-500/30 text-sky-700" },
  processing: { label: "در حال پردازش", cls: "border-amber-500/30 text-amber-700" },
  ready: { label: "آماده", cls: "border-emerald-500/30 text-emerald-700" },
  succeeded: { label: "آماده", cls: "border-emerald-500/30 text-emerald-700" },
  failed: { label: "ناموفق", cls: "border-rose-500/30 text-rose-700" },
};
function formatBytes(n: number) {
  if (n < 1024) return `${toFa(n)} بایت`;
  if (n < 1024 * 1024) return `${toFa((n / 1024).toFixed(1))} KB`;
  return `${toFa((n / (1024 * 1024)).toFixed(1))} MB`;
}

export function KnowledgeTab({ tenantId }: { tenantId: string }) {
  const { data, loading, error, reload } = useAsync<ExtItem[]>(() => api(`/api/knowledge?tenantId=${tenantId}`), [tenantId]);
  const tenantReq = useAsync<any>(() => api(`/api/tenants/${tenantId}`), [tenantId]);
  const [dialogOpen, setDialogOpen] = React.useState(false);
  const [submitting, setSubmitting] = React.useState(false);
  const [busyId, setBusyId] = React.useState<string | null>(null);
  const [editItem, setEditItem] = React.useState<ExtItem | null>(null);
  const [editForm, setEditForm] = React.useState({ title: "", question: "", content: "", url: "" });

  const [type, setType] = React.useState("faq");
  const [title, setTitle] = React.useState("");
  const [question, setQuestion] = React.useState("");
  const [content, setContent] = React.useState("");
  const [url, setUrl] = React.useState("");
  const [file, setFile] = React.useState<File | null>(null);
  const fileInputRef = React.useRef<HTMLInputElement>(null);

  // Poll while jobs are in flight.
  React.useEffect(() => {
    if (!data) return;
    const pending = data.some((i) => ["queued", "processing"].includes(i.status));
    if (!pending) return;
    const t = setInterval(reload, 2500);
    return () => clearInterval(t);
  }, [data, reload]);

  const resetForm = () => { setType("faq"); setTitle(""); setQuestion(""); setContent(""); setUrl(""); setFile(null); if (fileInputRef.current) fileInputRef.current.value = ""; };
  const isFileType = ["pdf", "docx", "excel", "csv"].includes(type);

  const submit = async () => {
    if (!title.trim()) { toast.error("عنوان الزامی است"); return; }
    if (isFileType && !file) { toast.error("فایل مورد نظر را انتخاب کنید"); return; }
    if (type === "website" && !url.trim()) { toast.error("آدرس سایت الزامی است"); return; }
    if (type === "faq" && (!question.trim() || !content.trim())) { toast.error("سوال و پاسخ الزامی است"); return; }
    if (type === "text" && !content.trim()) { toast.error("محتوا الزامی است"); return; }
    setSubmitting(true);
    try {
      if (isFileType && file) {
        const formData = new FormData();
        formData.append("tenantId", tenantId);
        formData.append("file", file);
        formData.append("title", title.trim());
        formData.append("type", type);
        const res = await fetch("/api/knowledge/upload", { method: "POST", body: formData, credentials: "include", headers: csrfHeader() });
        const d = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(d.error || "خطا در آپلود");
        toast.success("فایل در صف پردازش قرار گرفت؛ وضعیت به‌صورت خودکار به‌روزرسانی می‌شود.");
      } else {
        const res = await api<any>("/api/knowledge", {
          method: "POST",
          body: JSON.stringify({ tenantId, type, title: title.trim(), content: content.trim(), question: type === "faq" ? question.trim() : undefined, url: type === "website" ? url.trim() : undefined }),
        });
        if (type === "website") toast.success("وب‌سایت در صف خزش امن قرار گرفت؛ وضعیت به‌صورت خودکار به‌روزرسانی می‌شود.");
        else toast.success("منبع دانش اضافه شد.");
      }
      resetForm(); setDialogOpen(false); reload();
    } catch (e: any) { toast.error(e.message || "خطا در افزودن دانش"); } finally { setSubmitting(false); }
  };

  const remove = async (id: string) => {
    if (!window.confirm("این منبع دانش حذف شود؟ این عملیات قابل بازگشت نیست.")) return;
    setBusyId(id);
    try { await api(`/api/knowledge/${id}?tenantId=${tenantId}`, { method: "DELETE" }); toast.success("حذف شد."); reload(); }
    catch (e: any) { toast.error(e.message || "خطا در حذف"); } finally { setBusyId(null); }
  };

  const reindex = async (id: string) => {
    setBusyId(id);
    try { await api(`/api/knowledge/${id}/reindex`, { method: "POST", body: JSON.stringify({ tenantId }) }); toast.success("در صف بازایندکس قرار گرفت."); reload(); }
    catch (e: any) { toast.error(e.message || "خطا"); } finally { setBusyId(null); }
  };

  const reopenJob = async (jobId: string) => {
    try { await api(`/api/knowledge/jobs/${jobId}/retry`, { method: "POST", body: JSON.stringify({ tenantId }) }); toast.success("تلاش مجدد آغاز شد."); reload(); }
    catch (e: any) { toast.error(e.message || "خطا"); }
  };

  const openEdit = (it: ExtItem) => {
    setEditItem(it);
    setEditForm({ title: it.title, question: it.question || "", content: it.content || "", url: it.url || "" });
  };
  const saveEdit = async () => {
    if (!editItem) return;
    setSubmitting(true);
    try {
      await api(`/api/knowledge/${editItem.id}`, { method: "PATCH", body: JSON.stringify({ tenantId, ...editForm }) });
      toast.success("تغییرات ذخیره و بازایندکس شد.");
      setEditItem(null); reload();
    } catch (e: any) { toast.error(e.message || "خطا"); } finally { setSubmitting(false); }
  };

  if (loading) return <LoadingBlock lines={4} />;
  if (error || !data) return <ErrorBlock message={error || undefined} onRetry={reload} />;

  const items = data;
  const totalSize = items.reduce((s, i) => s + (i.size || 0), 0);
  const pendingCount = items.filter((i) => ["queued", "processing"].includes(i.status)).length;
  const failedCount = items.filter((i) => i.status === "failed").length;

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <KpiCard icon={BookOpen} label="کل منابع دانش" value={formatNumber(items.length)} />
        <KpiCard icon={Database} label="حجم کل" value={formatBytes(totalSize)} accent="#06b6d4" />
        <KpiCard icon={Brain} label="در صف پردازش" value={formatNumber(pendingCount)} accent="#f59e0b" />
        <KpiCard icon={AlertTriangle} label="ناموفق" value={formatNumber(failedCount)} accent="#ef4444" />
      </div>

      <Card className="gap-0 py-0 bg-gradient-to-l from-primary/5 to-transparent border-primary/20">
        <CardContent className="p-4 sm:p-6">
          <div className="flex flex-col gap-2 mb-2 sm:flex-row sm:items-center sm:justify-between">
            <div className="text-sm font-semibold">پایپ‌لاین پردازش دانش (صف پس‌زمینه)</div>
            <Badge variant="outline" className={`w-fit whitespace-normal text-right leading-5 ${tenantReq.data?.retrievalMode === "hybrid" ? "border-emerald-500/30 text-emerald-700 text-[10px]" : "border-amber-500/30 text-amber-700 text-[10px]"}`}>
              حالت بازیابی: {tenantReq.data?.retrievalMode === "hybrid" ? "ترکیبی (Embedding + BM25)" : "واژگانی-improved (BM25 فارسی)"}
            </Badge>
          </div>
          <p className="text-xs text-muted-foreground mb-3 leading-5 break-words">
            بارگذاری → اعتبارسنجی نوع/امنیت فایل → تقطیع با هم‌پوشانی و نرمال‌سازی فارسی → Embedding (در صورت پیکربندی ارائه‌دهنده Embedding توسط مدیر) → ذخیره در پایگاه‌داده با ایزolation هر کسب‌وکار. در نبود Embedding، جستجوی واژگانی-improved (BM25 فارسی) فعال است.
          </p>
          <div className="flex items-center gap-2 text-[11px] text-muted-foreground flex-wrap">
            <Upload className="size-3.5" /> صف پایدار دیتابیس
            <Scissors className="ml-2 size-3.5" /> Chunking با overlap
            <Brain className="ml-2 size-3.5" /> Hybrid BM25 + Cosine
            <Database className="ml-2 size-3.5" /> Embeddings per-tenant در DB
          </div>
        </CardContent>
      </Card>

      <SectionCard
        title="منابع دانش"
        description="مدیریت، ویرایش، بازایندکس و حذف منابع؛ خطاهای پردازش قابل مشاهده و تلاش مجدد هستند"
        action={
          <Dialog open={dialogOpen} onOpenChange={(o) => { setDialogOpen(o); if (!o) resetForm(); }}>
            <DialogTrigger asChild><Button size="sm" className="gap-1.5"><Plus className="size-4" /> افزودن دانش</Button></DialogTrigger>
            <DialogContent className="max-w-lg">
              <DialogHeader>
                <DialogTitle>افزودن دانش جدید</DialogTitle>
                <DialogDescription>فایل‌ها و وب‌سایت‌ها در پس‌زمینه پردازش می‌شوند و وضعیت آن‌ها در همین جدول نمایش داده می‌شود.</DialogDescription>
              </DialogHeader>
              <div className="space-y-3 max-h-[60vh] overflow-y-auto scroll-area pl-1">
                <div className="space-y-1.5">
                  <Label>نوع دانش</Label>
                  <Select value={type} onValueChange={setType}>
                    <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {Object.entries(TYPE_META).filter(([k]) => k !== "page").map(([k, v]) => <SelectItem key={k} value={k}>{v.label}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5"><Label>عنوان</Label><Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="مثلاً: سوالات متداول درباره ارسال" /></div>
                {type === "faq" && <div className="space-y-1.5"><Label>سوال</Label><Input value={question} onChange={(e) => setQuestion(e.target.value)} placeholder="سوال مشتری…" /></div>}
                {type === "website" ? (
                  <div className="space-y-1.5">
                    <Label>آدرس وب‌سایت</Label>
                    <Input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://example.com" dir="ltr" />
                    <p className="text-[11px] text-muted-foreground">خزنده امن: فقط همان دامنه، حداکثر ۸ صفحه، رعایت robots.txt، مسدودسازی IPهای داخلی (SSRF) و زمان‌بندی خزش مجدد.</p>
                  </div>
                ) : isFileType ? (
                  <div className="space-y-1.5">
                    <Label>فایل {TYPE_META[type]?.label} (حداکثر ۱۰ مگابایت)</Label>
                    <div onClick={() => fileInputRef.current?.click()} className="border-2 border-dashed rounded-xl p-6 text-center cursor-pointer hover:bg-accent/50 transition">
                      <Upload className="size-8 mx-auto text-muted-foreground mb-2" />
                      {file ? (
                        <div className="text-sm"><div className="font-medium text-emerald-700">{file.name}</div><div className="text-xs text-muted-foreground">{formatBytes(file.size)} — برای تغییر کلیک کنید</div></div>
                      ) : (
                        <div className="text-sm text-muted-foreground">کلیک کنید و فایل را انتخاب کنید
                          <div className="text-xs mt-1">{type === "pdf" ? ".pdf (متنی؛ PDF اسکن‌شده بدون OCR پشتیبانی نمی‌شود)" : type === "docx" ? ".docx" : type === "excel" ? ".xlsx (فرمت قدیمی .xls پشتیبانی نمی‌شود)" : ".csv"}</div>
                        </div>
                      )}
                      <input ref={fileInputRef} type="file" className="hidden" accept={type === "pdf" ? ".pdf" : type === "docx" ? ".docx" : type === "excel" ? ".xlsx" : type === "csv" ? ".csv" : "*"} onChange={(e) => { const f = e.target.files?.[0]; if (f) { setFile(f); if (!title) setTitle(f.name.replace(/\.[^.]+$/, "")); } }} />
                    </div>
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    <Label>{type === "faq" ? "پاسخ" : "محتوا"}</Label>
                    <Textarea value={content} onChange={(e) => setContent(e.target.value)} rows={6} placeholder="متن کامل محتوا یا پاسخ به سوال…" />
                  </div>
                )}
              </div>
              <DialogFooter>
                <Button variant="outline" onClick={() => setDialogOpen(false)}>انصراف</Button>
                <Button onClick={submit} disabled={submitting} className="gap-1.5">{submitting && <Loader2 className="size-4 animate-spin" />} افزودن</Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        }
      >
        {items.length === 0 ? (
          <EmptyState icon={BookOpen} title="هنوز دانشی ثبت نشده" description="برای پاسخ‌گویی دقیق منشی، دانش کسب‌وکار خود را اضافه کنید." illustration="/illustrations/empty-knowledge.svg" />
        ) : (
          <>
            {/* Mobile card list */}
            <div className="space-y-2 md:hidden">
              {items.map((it) => {
                const meta = TYPE_META[it.type] || TYPE_META.text;
                const st = STATUS_LABEL[it.status] || { label: it.status, cls: "" };
                const failedJob = it.jobs?.find((j) => j.status === "failed" || j.status === "queued");
                return (
                  <div key={it.id} className="rounded-xl border p-3 space-y-2.5">
                    <div className="flex items-start gap-2.5 min-w-0">
                      <div className="grid place-items-center size-8 rounded-lg text-white shrink-0" style={{ background: meta.color }}><meta.icon className="size-4" /></div>
                      <div className="min-w-0 flex-1">
                        <div className="font-medium text-sm break-words">{it.title}</div>
                        {(it.question || it.url) && <div className="text-[11px] text-muted-foreground mt-0.5 break-all" dir={it.url ? "ltr" : undefined}>{it.question || it.url}</div>}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <Badge variant="outline" className="text-[10px]">{meta.label}</Badge>
                      <Badge variant="outline" className={`text-[10px] ${st.cls}`}>
                        {["queued", "processing"].includes(it.status) && <Loader2 className="size-3 ml-1 animate-spin" />}
                        {st.label}{["queued", "processing"].includes(it.status) && typeof it.progress === "number" ? ` ${toFa(it.progress)}٪` : ""}
                      </Badge>
                      <span className="text-[10px] text-muted-foreground tabular-nums">{formatBytes(it.size)}</span>
                      <span className="text-[10px] text-muted-foreground">{formatDate(it.createdAt)}</span>
                    </div>
                    {it.status === "failed" && it.errorMessage && (
                      <div className="text-[11px] text-rose-700 whitespace-pre-wrap break-words">{it.errorMessage}</div>
                    )}
                    {failedJob?.errorMessage && failedJob.status === "failed" && (
                      <Button size="sm" variant="ghost" className="h-7 text-[10px] gap-1 px-2" onClick={() => reopenJob(failedJob.id)}><RefreshCw className="size-3" /> تلاش مجدد</Button>
                    )}
                    <div className="flex items-center gap-1 border-t pt-2 -mx-1">
                      <Button variant="ghost" size="sm" className="h-8 gap-1 text-xs" onClick={() => openEdit(it)} disabled={busyId === it.id}><Pencil className="size-3.5" /> ویرایش</Button>
                      {it.type !== "website" && <Button variant="ghost" size="sm" className="h-8 gap-1 text-xs" onClick={() => reindex(it.id)} disabled={busyId === it.id}><RefreshCw className="size-3.5" /> بازایندکس</Button>}
                      <Button variant="ghost" size="sm" className="h-8 gap-1 text-xs text-destructive hover:text-destructive mr-auto" disabled={busyId === it.id} onClick={() => remove(it.id)}>
                        {busyId === it.id ? <Loader2 className="size-4 animate-spin" /> : <Trash2 className="size-3.5" />} حذف
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
            <div className="hidden md:block">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>عنوان</TableHead>
                    <TableHead className="w-28">نوع</TableHead>
                    <TableHead className="w-28 hidden lg:table-cell">حجم</TableHead>
                    <TableHead className="w-36 hidden lg:table-cell">تاریخ</TableHead>
                    <TableHead className="w-40">وضعیت</TableHead>
                    <TableHead className="w-28"></TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {items.map((it) => {
                    const meta = TYPE_META[it.type] || TYPE_META.text;
                    const st = STATUS_LABEL[it.status] || { label: it.status, cls: "" };
                    const failedJob = it.jobs?.find((j) => j.status === "failed" || j.status === "queued");
                    return (
                      <TableRow key={it.id}>
                        <TableCell>
                          <div className="flex items-center gap-2.5 min-w-0">
                            <div className="grid place-items-center size-8 rounded-lg text-white shrink-0" style={{ background: meta.color }}><meta.icon className="size-4" /></div>
                            <div className="min-w-0">
                              <div className="font-medium text-sm truncate max-w-[240px]">{it.title}</div>
                              {(it.question || it.url) && <div className="text-[11px] text-muted-foreground truncate max-w-[240px]" dir={it.url ? "ltr" : undefined}>{it.question || it.url}</div>}
                              {it.status === "failed" && it.errorMessage && <div className="text-[11px] text-rose-700 mt-0.5 max-w-[260px] whitespace-normal">{it.errorMessage}</div>}
                            </div>
                          </div>
                        </TableCell>
                        <TableCell><Badge variant="outline" className="text-[10px]">{meta.label}</Badge></TableCell>
                        <TableCell className="hidden lg:table-cell tabular-nums text-xs text-muted-foreground">{formatBytes(it.size)}</TableCell>
                        <TableCell className="hidden lg:table-cell text-xs text-muted-foreground">{formatDate(it.createdAt)}</TableCell>
                        <TableCell>
                          <Badge variant="outline" className={`text-[10px] ${st.cls}`}>
                            {["queued", "processing"].includes(it.status) && <Loader2 className="size-3 ml-1 animate-spin" />}
                            {st.label}{["queued", "processing"].includes(it.status) && typeof it.progress === "number" ? ` ${toFa(it.progress)}٪` : ""}
                          </Badge>
                          {failedJob?.errorMessage && failedJob.status === "failed" && (
                            <Button size="sm" variant="ghost" className="h-6 text-[10px] mt-1 gap-1" onClick={() => reopenJob(failedJob.id)}><RefreshCw className="size-3" /> تلاش مجدد</Button>
                          )}
                        </TableCell>
                        <TableCell>
                          <div className="flex items-center">
                            <Button variant="ghost" size="icon" className="size-8" title="ویرایش" onClick={() => openEdit(it)} disabled={busyId === it.id}><Pencil className="size-3.5" /></Button>
                            {it.type !== "website" && <Button variant="ghost" size="icon" className="size-8" title="بازایندکس" onClick={() => reindex(it.id)} disabled={busyId === it.id}><RefreshCw className="size-3.5" /></Button>}
                            <Button variant="ghost" size="icon" className="size-8 text-destructive hover:text-destructive" title="حذف" disabled={busyId === it.id} onClick={() => remove(it.id)}>
                              {busyId === it.id ? <Loader2 className="size-4 animate-spin" /> : <Trash2 className="size-4" />}
                            </Button>
                          </div>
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

      <Dialog open={!!editItem} onOpenChange={(o) => { if (!o) setEditItem(null); }}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>ویرایش منبع دانش</DialogTitle>
            <DialogDescription>پس از ذخیره، تکه‌بندی و در صورت پیکربندی Embeddingها به‌روزرسانی می‌شوند.</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5"><Label>عنوان</Label><Input value={editForm.title} onChange={(e) => setEditForm({ ...editForm, title: e.target.value })} /></div>
            {editItem?.type === "faq" && <div className="space-y-1.5"><Label>سوال</Label><Input value={editForm.question} onChange={(e) => setEditForm({ ...editForm, question: e.target.value })} /></div>}
            {(editItem?.type === "website" || editItem?.type === "page") && <div className="space-y-1.5"><Label>{editItem?.type === "page" ? "آدرس صفحه" : "آدرس"}</Label><Input dir="ltr" value={editForm.url} onChange={(e) => setEditForm({ ...editForm, url: e.target.value })} /></div>}
            <div className="space-y-1.5"><Label>محتوا</Label><Textarea rows={7} value={editForm.content} onChange={(e) => setEditForm({ ...editForm, content: e.target.value })} /></div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditItem(null)}>انصراف</Button>
            <Button onClick={saveEdit} disabled={submitting} className="gap-1.5">{submitting && <Loader2 className="size-4 animate-spin" />} ذخیره</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
