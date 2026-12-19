"use client";
import { useEffect, useState } from "react";
import { useApp } from "@/store/app-store";
import { api } from "@/lib/api-client";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { MailCheck, KeyRound, Loader2, ArrowRight } from "lucide-react";

export function VerifyEmailPage() {
  const { setView } = useApp();
  const [token, setToken] = useState("");
  const [status, setStatus] = useState<"idle" | "loading" | "done" | "error">("idle");
  const [message, setMessage] = useState("");

  useEffect(() => {
    const t = new URLSearchParams(window.location.search).get("token") || "";
    if (!t) { setStatus("error"); setMessage("توکن تأیید در آدرس وجود ندارد."); return; }
    setToken(t);
    (async () => {
      setStatus("loading");
      try {
        const res = await api<{ message?: string }>("/api/auth/verify-email", { method: "POST", body: JSON.stringify({ token: t }), skipAuthEvent: true });
        setStatus("done");
        setMessage(res.message || "ایمیل شما با موفقیت تأیید شد.");
      } catch (e: any) {
        setStatus("error");
        setMessage(e.message || "لینک تأیید نامعتبر یا منقضی شده است.");
      }
    })();
  }, []);

  return (
    <div className="container mx-auto px-4 py-16 max-w-md">
      <Card>
        <CardHeader className="text-center">
          <div className="mx-auto size-12 rounded-2xl bg-primary/10 text-primary grid place-items-center mb-2"><MailCheck className="size-6" /></div>
          <CardTitle>تأیید ایمیل</CardTitle>
          <CardDescription>{status === "loading" ? "در حال بررسی لینک تأیید…" : status === "done" ? "ایمیل تأیید شد" : "نتیجه تأیید"}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4 text-center">
          {status === "loading" ? (
            <Loader2 className="size-6 mx-auto animate-spin text-primary" />
          ) : (
            <p className={status === "error" ? "text-sm text-destructive" : "text-sm text-emerald-700"}>{message}</p>
          )}
          <div className="flex gap-2 justify-center">
            <Button onClick={() => setView("login")} className="gap-1.5">ورود به حساب <ArrowRight className="size-4" /></Button>
            <Button variant="outline" onClick={() => setView("dashboard")}>پنل کسب‌وکار</Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

export function ResetPasswordPage() {
  const { setView } = useApp();
  const [token, setToken] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState(false);

  useEffect(() => {
    const t = new URLSearchParams(window.location.search).get("token") || "";
    setToken(t);
  }, []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) { toast.error("توکن بازیابی در آدرس نیست"); return; }
    if (password.length < 8) { toast.error("رمز عبور باید حداقل ۸ کاراکتر باشد"); return; }
    if (password !== confirm) { toast.error("تکرار رمز عبور مطابقت ندارد"); return; }
    setLoading(true);
    try {
      await api("/api/auth/reset-password", { method: "POST", body: JSON.stringify({ token, newPassword: password }), skipAuthEvent: true });
      setDone(true);
      toast.success("رمز عبور با موفقیت تغییر کرد");
    } catch (e: any) {
      toast.error(e.message || "بازنشانی رمز عبور ناموفق بود");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="container mx-auto px-4 py-16 max-w-md">
      <Card>
        <CardHeader className="text-center">
          <div className="mx-auto size-12 rounded-2xl bg-primary/10 text-primary grid place-items-center mb-2"><KeyRound className="size-6" /></div>
          <CardTitle>تعیین رمز عبور جدید</CardTitle>
          <CardDescription>رمز عبور جدید خود را (حداقل ۸ کاراکتر) وارد کنید.</CardDescription>
        </CardHeader>
        <CardContent>
          {done ? (
            <div className="text-center space-y-4">
              <p className="text-sm text-emerald-700">رمز عبور تغییر کرد. اکنون می‌توانید وارد شوید.</p>
              <Button onClick={() => setView("login")}>ورود به حساب</Button>
            </div>
          ) : (
            <form onSubmit={submit} className="space-y-4">
              <input type="hidden" value={token} />
              <div className="space-y-2"><Label htmlFor="rp-pass">رمز عبور جدید</Label><Input id="rp-pass" type="password" dir="ltr" value={password} onChange={(e) => setPassword(e.target.value)} minLength={8} required /></div>
              <div className="space-y-2"><Label htmlFor="rp-confirm">تکرار رمز عبور</Label><Input id="rp-confirm" type="password" dir="ltr" value={confirm} onChange={(e) => setConfirm(e.target.value)} minLength={8} required /></div>
              <Button type="submit" className="w-full" disabled={loading}>{loading ? <Loader2 className="size-4 animate-spin" /> : null} تغییر رمز عبور</Button>
            </form>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
