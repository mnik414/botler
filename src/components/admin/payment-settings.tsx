"use client";
import * as React from "react";
import { useAsync, ErrorState, SectionCard } from "./shared";
import { api } from "@/lib/api-client";
import { formatCardNumberFa, luhnValid, ibanValid, normalizeCardNumber } from "@/lib/payment-cards";
import { formatDate, toFa } from "@/lib/format";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Skeleton } from "@/components/ui/skeleton";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { CreditCard, Plus, Pencil, Trash2, Star, Loader2, ShieldAlert, Save, Landmark, Clock, HardDrive, Percent } from "lucide-react";
import { toast } from "sonner";

interface BankCard {
  id: string; cardNumber: string; holderName: string; bankName: string; iban: string;
  active: boolean; isPrimary: boolean; sortOrder: number; note: string; createdAt: string;
}
interface Settings {
  paymentInstructions: string; currency: string; invoiceExpiryHours: number; receiptMaxSizeMb: number; taxRate: number;
}

const EMPTY_FORM = { cardNumber: "", holderName: "", bankName: "", iban: "", active: true, isPrimary: false, sortOrder: "", note: "" };

export function AdminPaymentSettings() {
  const req = useAsync<{ cards: BankCard[]; settings: Settings }>(() => api("/api/admin/payment-cards"), []);
  const [form, setForm] = React.useState<Settings | null>(null);
  const [savingSettings, setSavingSettings] = React.useState(false);
  const [editing, setEditing] = React.useState<BankCard | "new" | null>(null);
  const [cardForm, setCardForm] = React.useState({ ...EMPTY_FORM });
  const [savingCard, setSavingCard] = React.useState(false);
  const [cardError, setCardError] = React.useState("");
  const [busyId, setBusyId] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (req.data?.settings) setForm({ ...req.data.settings });
  }, [req.data]);

  if (req.loading) return <div className="space-y-3"><Skeleton className="h-40 w-full" /><Skeleton className="h-72 w-full" /></div>;
  if (req.error || !req.data || !form) return <ErrorState message={req.error || "خطا در دریافت تنظیمات پرداخت"} onReload={req.reload} />;

  const cards = req.data.cards;
  const setF = <K extends keyof Settings>(k: K, v: Settings[K]) => setForm((p) => (p ? { ...p, [k]: v } : p));

  const saveSettings = async () => {
    setSavingSettings(true);
    try {
      const r = await api<any>("/api/admin/settings", {
        method: "PATCH",
        body: JSON.stringify({
          paymentInstructions: form.paymentInstructions,
          currency: form.currency,
          invoiceExpiryHours: Number(form.invoiceExpiryHours),
          receiptMaxSizeMb: Number(form.receiptMaxSizeMb),
          taxRate: Number(form.taxRate),
        }),
      });
      toast.success("تنظیمات پرداخت ذخیره شد.");
      if (r.settings) setForm((p: any) => p ? { ...p, paymentInstructions: r.settings.paymentInstructions, currency: r.settings.currency, invoiceExpiryHours: r.settings.invoiceExpiryHours, receiptMaxSizeMb: r.settings.receiptMaxSizeMb, taxRate: r.settings.taxRate } : p);
      req.reload();
    } catch (e: any) { toast.error(e.message || "خطا در ذخیره تنظیمات"); } finally { setSavingSettings(false); }
  };

  const openNew = () => {
    setEditing("new");
    setCardForm({ ...EMPTY_FORM, isPrimary: cards.filter((c) => c.active).length === 0, sortOrder: String(cards.length + 1) });
    setCardError("");
  };
  const openEdit = (c: BankCard) => {
    setEditing(c);
    setCardForm({
      cardNumber: c.cardNumber, holderName: c.holderName, bankName: c.bankName, iban: c.iban,
      active: c.active, isPrimary: c.isPrimary, sortOrder: String(c.sortOrder), note: c.note,
    });
    setCardError("");
  };

  const submitCard = async () => {
    const num = normalizeCardNumber(cardForm.cardNumber);
    if (!luhnValid(num)) { setCardError("شماره کارت باید ۱۶ رقم و از نظر الگوریتم Luhn معتبر باشد."); return; }
    if (cardForm.holderName.trim().length < 2) { setCardError("نام و نام خانوادگی دارنده کارت را وارد کنید."); return; }
    if (cardForm.iban.trim() && !ibanValid(cardForm.iban)) { setCardError("شماره شبا باید با IR شروع شده و ۲۴ رقم معتبر (MOD-97) داشته باشد."); return; }
    setCardError("");
    setSavingCard(true);
    try {
      const payload: any = {
        cardNumber: num,
        holderName: cardForm.holderName.trim(),
        bankName: cardForm.bankName.trim(),
        iban: cardForm.iban.trim(),
        active: cardForm.active,
        isPrimary: cardForm.isPrimary,
        note: cardForm.note.trim(),
        ...(cardForm.sortOrder.trim() !== "" ? { sortOrder: Number(cardForm.sortOrder) } : {}),
      };
      if (editing === "new") await api("/api/admin/payment-cards", { method: "POST", body: JSON.stringify(payload) });
      else if (editing) await api(`/api/admin/payment-cards/${editing.id}`, { method: "PATCH", body: JSON.stringify(payload) });
      toast.success(editing === "new" ? "کارت بانکی اضافه شد." : "کارت بانکی به‌روزرسانی شد.");
      setEditing(null);
      req.reload();
    } catch (e: any) { setCardError(e.message || "خطا در ذخیره کارت"); } finally { setSavingCard(false); }
  };

  const quickPatch = async (c: BankCard, body: any, msg: string) => {
    setBusyId(c.id);
    try {
      await api(`/api/admin/payment-cards/${c.id}`, { method: "PATCH", body: JSON.stringify(body) });
      toast.success(msg);
      req.reload();
    } catch (e: any) { toast.error(e.message || "خطا"); } finally { setBusyId(null); }
  };

  const remove = async (c: BankCard) => {
    if (!window.confirm(`کارت ${formatCardNumberFa(c.cardNumber)} حذف شود؟`)) return;
    setBusyId(c.id);
    try {
      await api(`/api/admin/payment-cards/${c.id}`, { method: "DELETE" });
      toast.success("کارت حذف شد.");
      req.reload();
    } catch (e: any) { toast.error(e.message || "خطا"); } finally { setBusyId(null); }
  };

  const masked = (num: string) => `${num.slice(0, 4)}-${num.slice(4, 6)}**-****-${num.slice(-4)}`;

  return (
    <div className="space-y-4">
      <SectionCard
        title="اطلاعات کارت و پرداخت کارت‌به‌کارت"
        description="کارت‌های بانکی مقصد و متن راهنمای پرداخت را مدیریت کنید؛ کارت اصلی در صفحه پرداخت به خریدار نمایش داده می‌شود."
        action={<Button size="sm" className="gap-1.5" onClick={openNew}><Plus className="size-4" /> کارت جدید</Button>}
      >
        <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs leading-6 flex items-start gap-2">
          <ShieldAlert className="size-4 text-amber-700 shrink-0 mt-0.5" />
          <span>
            <strong>نکته امنیتی:</strong> هرگز CVV2/CVC، تاریخ انقضا، رمز کارت، PIN یا کد یک‌بارمصرف (OTP) را درخواست یا ذخیره نکنید. این فرم فقط شماره ۱۶ رقمی کارت، نام دارنده، نام بانک (اختیاری)، شبا (اختیاری)، وضعیت و ترتیب را می‌پذیرد و هیچ فیلدی برای اطلاعات حساس کارت وجود ندارد. تغییرات با شماره کارت ماسک‌شده در گزارش حسابرسی ثبت می‌شود.
          </span>
        </div>

        {cards.length === 0 ? (
          <div className="rounded-xl border border-dashed p-8 text-center">
            <div className="mx-auto grid place-items-center size-12 rounded-xl bg-primary/10 text-primary mb-3"><CreditCard className="size-6" /></div>
            <p className="font-semibold text-sm">هنوز کارت بانکی ثبت نشده است</p>
            <p className="text-xs text-muted-foreground mt-1">برای نمایش شماره کارت در صفحه پرداخت خریداران، حداقل یک کارت فعال اضافه کنید.</p>
            <Button size="sm" className="mt-4 gap-1.5" onClick={openNew}><Plus className="size-4" /> افزودن کارت</Button>
          </div>
        ) : (
          <div className="grid gap-3 md:grid-cols-2">
            {cards.map((c) => (
              <Card key={c.id} className={`p-4 gap-2 ${c.isPrimary && c.active ? "border-primary ring-1 ring-primary/30" : ""} ${!c.active ? "opacity-60" : ""}`}>
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <div className="grid place-items-center size-9 rounded-lg bg-primary/10 text-primary shrink-0"><Landmark className="size-4" /></div>
                    <div className="min-w-0">
                      <div className="font-bold text-sm truncate">{c.holderName}</div>
                      <div className="text-[11px] text-muted-foreground">{c.bankName || "بانک نامشخص"}</div>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1 justify-end">
                    {c.isPrimary && c.active && <Badge className="text-[10px] gap-1"><Star className="size-2.5" /> کارت اصلی</Badge>}
                    {!c.active && <Badge variant="secondary" className="text-[10px]">غیرفعال</Badge>}
                  </div>
                </div>
                <div dir="ltr" className="font-mono text-base font-bold tracking-wider text-center rounded-lg bg-muted/60 py-2 mt-1">{formatCardNumberFa(c.cardNumber)}</div>
                {c.iban && <div dir="ltr" className="text-[10px] text-muted-foreground font-mono text-center break-all">شبا: {c.iban}</div>}
                {c.note && <p className="text-[11px] text-muted-foreground">{c.note}</p>}
                <div className="text-[10px] text-muted-foreground">ترتیب نمایش: {toFa(c.sortOrder)} · ثبت {formatDate(c.createdAt)}</div>
                <div className="flex flex-wrap gap-1.5 border-t pt-3 mt-1">
                  {c.active && !c.isPrimary && (
                    <Button size="sm" variant="outline" className="h-7 text-[11px] gap-1" disabled={busyId === c.id} onClick={() => quickPatch(c, { isPrimary: true, active: true }, "کارت اصلی تغییر کرد.")}><Star className="size-3" /> کارت اصلی</Button>
                  )}
                  <Button size="sm" variant="outline" className="h-7 text-[11px] gap-1" disabled={busyId === c.id} onClick={() => quickPatch(c, { active: !c.active }, c.active ? "کارت غیرفعال شد." : "کارت فعال شد.")}>{c.active ? "غیرفعال‌سازی" : "فعال‌سازی"}</Button>
                  <Button size="sm" variant="outline" className="h-7 text-[11px] gap-1" onClick={() => openEdit(c)}><Pencil className="size-3" /> ویرایش</Button>
                  <Button size="sm" variant="ghost" className="h-7 text-[11px] gap-1 text-destructive" disabled={busyId === c.id} onClick={() => remove(c)}><Trash2 className="size-3" /> حذف</Button>
                </div>
              </Card>
            ))}
          </div>
        )}
      </SectionCard>

      <SectionCard title="تنظیمات پرداخت و رسید" description="متن راهنمای پرداخت، واحد پول نمایشی، درصد مالیات، مهلت فاکتور و حداکثر حجم تصویر رسید">
        <div className="grid sm:grid-cols-2 gap-4">
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="payment-instructions">متن دستورالعمل پرداخت (نمایش در صفحه پرداخت و فاکتور)</Label>
            <Textarea id="payment-instructions" rows={4} value={form.paymentInstructions} onChange={(e) => setF("paymentInstructions", e.target.value)} placeholder="مبلغ دقیق فاکتور را به شماره کارت اعلام‌شده واریز کنید و سپس تصویر رسید را بارگذاری نمایید…" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="payment-currency">واحد پول نمایشی</Label>
            <select id="payment-currency" value={form.currency} onChange={(e) => setF("currency", e.target.value)} className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring">
              <option value="toman">تومان (قیمت‌ها به تومان وارد می‌شوند)</option>
              <option value="rial">ریال (نمایش ×۱۰ مبلغ ذخیره‌شده)</option>
            </select>
            <p className="text-[10px] text-muted-foreground">قیمت‌های پلن همیشه به تومان ذخیره می‌شوند؛ این تنظیم فقط برچسب/مقیاس نمایش را تعیین می‌کند.</p>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="tax-rate" className="flex items-center gap-1"><Percent className="size-3.5" /> درصد مالیات بر ارزش افزوده (٪)</Label>
            <Input id="tax-rate" dir="ltr" type="number" min={0} max={100} step={0.1} value={form.taxRate} onChange={(e) => setF("taxRate", Number(e.target.value))} className="text-left font-mono" />
            <p className="text-[10px] text-muted-foreground">روی فاکتورهای جدید اعمال می‌شود؛ فاکتورهای صادرشده قبلی مبلغ مالیات خود را حفظ می‌کنند. پیش‌فرض: ۹٪.</p>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="invoice-expiry" className="flex items-center gap-1"><Clock className="size-3.5" /> اعتبار فاکتور (ساعت)</Label>
            <Input id="invoice-expiry" dir="ltr" type="number" min={1} max={168} value={form.invoiceExpiryHours} onChange={(e) => setF("invoiceExpiryHours", Number(e.target.value))} className="text-left font-mono" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="receipt-max" className="flex items-center gap-1"><HardDrive className="size-3.5" /> حداکثر حجم رسید (مگابایت)</Label>
            <Input id="receipt-max" dir="ltr" type="number" min={1} max={20} value={form.receiptMaxSizeMb} onChange={(e) => setF("receiptMaxSizeMb", Number(e.target.value))} className="text-left font-mono" />
          </div>
        </div>
        <div className="flex justify-end mt-4">
          <Button onClick={saveSettings} disabled={savingSettings} className="gap-1.5">
            {savingSettings ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />} ذخیره تنظیمات پرداخت
          </Button>
        </div>
      </SectionCard>

      <Dialog open={!!editing} onOpenChange={(o) => { if (!o) setEditing(null); }}>
        <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto scroll-area">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2"><CreditCard className="size-4" /> {editing === "new" ? "افزودن کارت بانکی" : "ویرایش کارت بانکی"}</DialogTitle>
            <DialogDescription>
              فقط اطلاعات لازم برای واریز کارت‌به‌کارت را وارد کنید. فیلدهای حساس کارت (CVV2، تاریخ انقضا، PIN، OTP) در این فرم وجود ندارند و ذخیره نمی‌شوند.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            {cardError && <div role="alert" className="rounded-lg border border-destructive/40 bg-destructive/10 p-2.5 text-xs text-destructive">{cardError}</div>}
            <div className="space-y-1.5">
              <Label htmlFor="card-number">شماره کارت (۱۶ رقم) *</Label>
              <Input id="card-number" dir="ltr" inputMode="numeric" value={cardForm.cardNumber} onChange={(e) => setCardForm({ ...cardForm, cardNumber: e.target.value })} placeholder="6037-9977-1234-5678" className="text-left font-mono tracking-wider" maxLength={24} />
              {cardForm.cardNumber.trim().length > 0 && (
                <p className={`text-[11px] ${luhnValid(cardForm.cardNumber) ? "text-emerald-700" : "text-destructive"}`}>
                  {luhnValid(cardForm.cardNumber) ? `معتبر ✓ ${formatCardNumberFa(cardForm.cardNumber)}` : "شماره کارت باید ۱۶ رقم و معتبر (Luhn) باشد."}
                </p>
              )}
            </div>
            <div className="grid sm:grid-cols-2 gap-3">
              <div className="space-y-1.5"><Label htmlFor="card-holder">نام و نام خانوادگی دارنده کارت *</Label><Input id="card-holder" value={cardForm.holderName} onChange={(e) => setCardForm({ ...cardForm, holderName: e.target.value })} placeholder="مثلاً علی رضایی" /></div>
              <div className="space-y-1.5"><Label htmlFor="card-bank">نام بانک (اختیاری)</Label><Input id="card-bank" value={cardForm.bankName} onChange={(e) => setCardForm({ ...cardForm, bankName: e.target.value })} placeholder="بانک ملی" /></div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="card-iban">شبا / IBAN (اختیاری)</Label>
              <Input id="card-iban" dir="ltr" value={cardForm.iban} onChange={(e) => setCardForm({ ...cardForm, iban: e.target.value })} placeholder="IR000000000000000000000000" className="text-left font-mono" maxLength={34} />
              {cardForm.iban.trim() && !ibanValid(cardForm.iban) && <p className="text-[11px] text-destructive">شماره شبا باید IR + ۲۴ رقم معتبر باشد.</p>}
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5"><Label htmlFor="card-sort">ترتیب نمایش</Label><Input id="card-sort" dir="ltr" type="number" value={cardForm.sortOrder} onChange={(e) => setCardForm({ ...cardForm, sortOrder: e.target.value })} className="text-left font-mono" /></div>
              <div className="flex flex-col justify-end gap-2 pb-1">
                <label className="flex items-center gap-2 text-xs"><Switch checked={cardForm.active} onCheckedChange={(v) => setCardForm({ ...cardForm, active: v, ...(v ? {} : { isPrimary: false }) })} /> کارت فعال باشد</label>
                <label className="flex items-center gap-2 text-xs"><Switch checked={cardForm.isPrimary} disabled={!cardForm.active} onCheckedChange={(v) => setCardForm({ ...cardForm, isPrimary: v })} /> کارت اصلی (نمایش در پرداخت)</label>
              </div>
            </div>
            <div className="space-y-1.5"><Label htmlFor="card-note">یادداشت کوتاه (اختیاری)</Label><Input id="card-note" value={cardForm.note} onChange={(e) => setCardForm({ ...cardForm, note: e.target.value })} placeholder="مثلاً: به نام شخص حقیقی" maxLength={300} /></div>
            <div className="rounded-lg bg-muted/50 p-2.5 text-[11px] text-muted-foreground" dir="ltr">
              نمایش: {cardForm.cardNumber ? (luhnValid(cardForm.cardNumber) ? formatCardNumberFa(cardForm.cardNumber) : "—") : "—"}
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditing(null)}>انصراف</Button>
            <Button onClick={submitCard} disabled={savingCard} className="gap-1.5">{savingCard ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />} ذخیره کارت</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
