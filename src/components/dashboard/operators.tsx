"use client";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger,
} from "@/components/ui/dialog";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
import {
  Users, UserCog, Crown, Plus, Trash2, Loader2, Mail, ShieldCheck, KeyRound,
} from "lucide-react";
import { api } from "@/lib/api-client";
import { toFa, formatDate, ROLE_LABELS } from "@/lib/format";
import { toast } from "sonner";
import { SectionCard, LoadingBlock, ErrorBlock, EmptyState, useAsync, KpiCard } from "./shared";

interface OperatorUser {
  id: string;
  email: string;
  name: string;
  role: string;
  phone?: string;
  createdAt: string;
  avatarUrl?: string | null;
}

const ROLE_BADGE: Record<string, { color: string }> = {
  business_owner: { color: "bg-primary/15 text-primary border-primary/30" },
  operator: { color: "bg-amber-500/15 text-amber-800 border-amber-500/30" },
  super_admin: { color: "bg-rose-500/15 text-rose-800 border-rose-500/30" },
};

export function OperatorsTab({ tenantId }: { tenantId: string }) {
  const { data, loading, error, reload } = useAsync<OperatorUser[]>(
    () => api(`/api/tenants/${tenantId}/operators`),
    [tenantId],
  );

  const [dialogOpen, setDialogOpen] = React.useState(false);
  const [submitting, setSubmitting] = React.useState(false);
  const [deletingId, setDeletingId] = React.useState<string | null>(null);
  const [resetUser, setResetUser] = React.useState<OperatorUser | null>(null);
  const [resetPass, setResetPass] = React.useState("");
  const [resetPhone, setResetPhone] = React.useState("");
  const [resetBusy, setResetBusy] = React.useState(false);

  // Add-operator form
  const [name, setName] = React.useState("");
  const [email, setEmail] = React.useState("");
  const [phone, setPhone] = React.useState("");
  const [password, setPassword] = React.useState("");

  const resetForm = () => {
    setName("");
    setEmail("");
    setPhone("");
    setPassword("");
  };

  const submit = async () => {
    if (!name.trim() || !email.trim() || !password.trim()) {
      toast.error("نام، ایمیل و گذرواژه الزامی است");
      return;
    }
    if (password.length < 8) {
      toast.error("گذرواژه باید حداقل ۸ کاراکتر باشد");
      return;
    }
    setSubmitting(true);
    try {
      await api(`/api/tenants/${tenantId}/operators`, {
        method: "POST",
        body: JSON.stringify({
          name: name.trim(),
          email: email.trim(),
          phone: phone.trim(),
          password,
          role: "operator",
        }),
      });
      toast.success("اپراتور جدید اضافه شد.");
      resetForm();
      setDialogOpen(false);
      reload();
    } catch (e: any) {
      toast.error(e.message || "خطا در افزودن اپراتور");
    } finally {
      setSubmitting(false);
    }
  };

  const resetPassword = async () => {
    if (!resetUser) return;
    if (resetPass && resetPass.length < 8) { toast.error("رمز عبور باید حداقل ۸ کاراکتر باشد"); return; }
    if (!resetPass && !resetPhone.trim()) { toast.error("رمز عبور یا شماره موبایل را وارد کنید"); return; }
    setResetBusy(true);
    try {
      await api(`/api/tenants/${tenantId}/operators`, {
        method: "PATCH",
        body: JSON.stringify({
          userId: resetUser.id,
          ...(resetPass ? { password: resetPass } : {}),
          phone: resetPhone.trim(),
        }),
      });
      toast.success("اطلاعات کاربر به‌روزرسانی شد.");
      setResetUser(null); setResetPass(""); setResetPhone("");
      reload();
    } catch (e: any) { toast.error(e.message || "خطا"); } finally { setResetBusy(false); }
  };

  const removeUser = async (u: OperatorUser) => {
    if (!window.confirm(`کاربر «${u.name}» حذف شود؟`)) return;
    setDeletingId(u.id);
    try {
      await api(`/api/tenants/${tenantId}/operators?userId=${u.id}`, { method: "DELETE" });
      toast.success("کاربر حذف شد.");
      reload();
    } catch (e: any) {
      toast.error(e.message || "خطا در حذف کاربر");
    } finally {
      setDeletingId(null);
    }
  };

  if (loading) return <LoadingBlock lines={4} />;
  if (error || !data) return <ErrorBlock message={error || undefined} onRetry={reload} />;

  const users = data;
  const operatorsCount = users.filter((u) => u.role === "operator").length;
  const ownersCount = users.filter((u) => u.role === "business_owner").length;
  const canDeleteOwner = ownersCount >= 2;

  return (
    <div className="space-y-5">
      {/* Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <KpiCard icon={Users} label="کل کاربران" value={toFa(users.length)} />
        <KpiCard icon={UserCog} label="اپراتورها" value={toFa(operatorsCount)} accent="#f59e0b" />
        <KpiCard icon={Crown} label="صاحبان کسب‌وکار" value={toFa(ownersCount)} accent="#10b981" />
        <KpiCard
          icon={ShieldCheck}
          label="آخرین عضو"
          value={users.length > 0 ? formatDate(users[users.length - 1].createdAt).split(/[،]| ساعت /)[0] : "—"}
          hint={users.length > 0 ? users[users.length - 1].name : undefined}
        />
      </div>

      {/* List */}
      <SectionCard
        title="مدیریت اپراتورها"
        description="کاربران دسترسی‌دار به پنل این کسب‌وکار"
        action={
          <Dialog open={dialogOpen} onOpenChange={(o) => { setDialogOpen(o); if (!o) resetForm(); }}>
            <DialogTrigger asChild>
              <Button size="sm" className="gap-1.5">
                <Plus className="size-4" /> افزودن اپراتور
              </Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>افزودن اپراتور جدید</DialogTitle>
                <DialogDescription>
                  اپراتور جدید می‌تواند گفتگوهای منتقل‌شده را پاسخ دهد و لیدها را مدیریت کند.
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-3">
                <div className="space-y-1.5">
                  <Label>نام کامل *</Label>
                  <Input
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="نام اپراتور"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>ایمیل *</Label>
                  <Input
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="operator@example.com"
                    dir="ltr"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>شماره موبایل (برای ورود پیامکی)</Label>
                  <Input
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="09121234567"
                    dir="ltr"
                    inputMode="tel"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>گذرواژه *</Label>
                  <Input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="حداقل ۸ کاراکتر"
                    dir="ltr"
                    autoComplete="new-password"
                  />
                </div>
                <p className="text-xs text-muted-foreground">
                  اپراتور با ایمیل و گذرواژه بالا می‌تواند وارد پنل اپراتور شود. اگر ورود پیامکی فعال باشد، برای ورود به شماره موبایل تأییدشده نیاز دارد.
                </p>
              </div>
              <DialogFooter>
                <Button variant="outline" onClick={() => setDialogOpen(false)}>انصراف</Button>
                <Button onClick={submit} disabled={submitting} className="gap-1.5">
                  {submitting && <Loader2 className="size-4 animate-spin" />} افزودن اپراتور
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        }
      >
        {users.length === 0 ? (
          <EmptyState
            icon={Users}
            title="هنوز کاربری ثبت نشده"
            description="با افزودن اپراتور، کمک‌گرفتن از تیم خود در پاسخ‌گویی به مشتریان را آغاز کنید."
          />
        ) : (
          <>
            {/* Mobile card list */}
            <div className="space-y-2 md:hidden">
              {users.map((u) => {
                const isOwner = u.role === "business_owner";
                const disabled = isOwner && !canDeleteOwner;
                return (
                  <div key={u.id} className="rounded-xl border p-3 space-y-2.5">
                    <div className="flex items-start gap-3 min-w-0">
                      <Avatar className="size-9 border shrink-0">
                        <AvatarFallback className="bg-primary/15 text-primary text-xs font-bold">
                          {u.name?.charAt(0) || "U"}
                        </AvatarFallback>
                      </Avatar>
                      <div className="min-w-0 flex-1">
                        <div className="font-medium text-sm flex items-center gap-1.5">
                          <span className="truncate">{u.name}</span>
                          {isOwner && <Crown className="size-3 text-primary shrink-0" />}
                        </div>
                        <div className="text-[11px] text-muted-foreground flex items-center gap-1 mt-0.5">
                          <Mail className="size-2.5 shrink-0" /> <span className="break-all" dir="ltr">{u.email}</span>
                        </div>
                      </div>
                      <Badge variant="outline" className={`text-[10px] shrink-0 ${ROLE_BADGE[u.role]?.color || ""}`}>
                        {ROLE_LABELS[u.role] || u.role}
                      </Badge>
                    </div>
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <span className="text-[10px] text-muted-foreground">عضویت: {formatDate(u.createdAt)}</span>
                      <div className="flex items-center gap-1">
                        {!isOwner && (
                          <Button variant="outline" size="sm" className="h-8 gap-1 text-xs" onClick={() => { setResetUser(u); setResetPass(""); setResetPhone(u.phone || ""); }}>
                            <KeyRound className="size-3.5" /> ویرایش
                          </Button>
                        )}
                        <Button
                          variant="outline"
                          size="sm"
                          className="h-8 gap-1 text-xs text-destructive hover:text-destructive"
                          disabled={disabled || deletingId === u.id}
                          onClick={() => removeUser(u)}
                          title={disabled ? "نمی‌توان آخرین صاحب کسب‌وکار را حذف کرد" : "حذف کاربر"}
                        >
                          {deletingId === u.id ? <Loader2 className="size-3.5 animate-spin" /> : <Trash2 className="size-3.5" />} حذف
                        </Button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
            <div className="hidden md:block max-h-[60vh] overflow-y-auto scroll-area -mx-2">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>کاربر</TableHead>
                    <TableHead className="hidden lg:table-cell">ایمیل</TableHead>
                    <TableHead>نقش</TableHead>
                    <TableHead className="hidden lg:table-cell">تاریخ عضویت</TableHead>
                    <TableHead className="w-16"></TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {users.map((u) => {
                    const isOwner = u.role === "business_owner";
                    const disabled = isOwner && !canDeleteOwner;
                    return (
                      <TableRow key={u.id}>
                        <TableCell>
                          <div className="flex items-center gap-3">
                            <Avatar className="size-9 border">
                              <AvatarFallback className="bg-primary/15 text-primary text-xs font-bold">
                                {u.name?.charAt(0) || "U"}
                              </AvatarFallback>
                            </Avatar>
                            <div className="min-w-0">
                              <div className="font-medium text-sm truncate flex items-center gap-1.5">
                                {u.name}
                                {isOwner && <Crown className="size-3 text-primary" />}
                              </div>
                              <div className="text-[11px] text-muted-foreground lg:hidden flex items-center gap-1 truncate">
                                <Mail className="size-2.5" /> {u.email}
                              </div>
                            </div>
                          </div>
                        </TableCell>
                        <TableCell className="hidden lg:table-cell">
                          <div className="text-xs text-muted-foreground flex items-center gap-1.5 tabular-nums" dir="ltr">
                            <Mail className="size-3 shrink-0" /> {u.email}
                          </div>
                        </TableCell>
                        <TableCell>
                          <Badge variant="outline" className={`text-[10px] ${ROLE_BADGE[u.role]?.color || ""}`}>
                            {ROLE_LABELS[u.role] || u.role}
                          </Badge>
                        </TableCell>
                        <TableCell className="hidden lg:table-cell text-xs text-muted-foreground">
                          {formatDate(u.createdAt)}
                        </TableCell>
                        <TableCell>
                          {!isOwner && (
                            <Button variant="ghost" size="icon" className="size-8 text-muted-foreground" title="ویرایش کاربر / تغییر رمز عبور" onClick={() => { setResetUser(u); setResetPass(""); setResetPhone(u.phone || ""); }}>
                              <KeyRound className="size-3.5" />
                            </Button>
                          )}
                          <Button
                            variant="ghost"
                            size="icon"
                            className="size-8 text-muted-foreground hover:text-destructive"
                            disabled={disabled || deletingId === u.id}
                            onClick={() => removeUser(u)}
                            title={disabled ? "نمی‌توان آخرین صاحب کسب‌وکار را حذف کرد" : "حذف کاربر"}
                          >
                            {deletingId === u.id ? (
                              <Loader2 className="size-3.5 animate-spin" />
                            ) : (
                              <Trash2 className="size-3.5" />
                            )}
                          </Button>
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
      <Dialog open={!!resetUser} onOpenChange={(o) => { if (!o) setResetUser(null); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>ویرایش کاربر {resetUser?.name}</DialogTitle>
            <DialogDescription>شماره موبایل و/یا رمز عبور جدید را وارد کنید. تغییر رمز همه نشست‌های این کاربر را باطل می‌کند.</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label>شماره موبایل</Label>
              <Input dir="ltr" inputMode="tel" value={resetPhone} onChange={(e) => setResetPhone(e.target.value)} placeholder="09121234567" />
              <p className="text-[11px] text-muted-foreground">خالی بگذارید تا شماره فعلی حذف شود.</p>
            </div>
            <div className="space-y-1.5">
              <Label>رمز عبور جدید (اختیاری)</Label>
              <Input dir="ltr" type="password" value={resetPass} onChange={(e) => setResetPass(e.target.value)} placeholder="برای عدم تغییر خالی بگذارید" />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setResetUser(null)}>انصراف</Button>
            <Button onClick={resetPassword} disabled={resetBusy}>{resetBusy ? "در حال ذخیره…" : "ذخیره"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
