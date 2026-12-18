"use client";
import { useState } from "react";
import { useApp } from "@/store/app-store";
import { api, type Session } from "@/lib/api-client";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Sparkles, Mail, Lock, LogIn, ShieldCheck, KeyRound } from "lucide-react";

export function LoginPage() {
  const { setView, setSession } = useApp();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [totp, setTotp] = useState("");
  const [requires2fa, setRequires2fa] = useState(false);
  const [loading, setLoading] = useState(false);

  // Super-admin mandatory 2FA enrollment
  const [setup, setSetup] = useState<{ token: string; secret: string; otpauthUrl: string } | null>(null);
  const [setupCode, setSetupCode] = useState("");

  // Forgot password
  const [forgotOpen, setForgotOpen] = useState(false);
  const [forgotEmail, setForgotEmail] = useState("");
  const [forgotLoading, setForgotLoading] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email || !password) { toast.error("ایمیل و رمز عبور را وارد کنید"); return; }
    if (requires2fa && totp.length !== 6) { toast.error("کد ۶ رقمی ورود دو مرحله‌ای را وارد کنید"); return; }
    setLoading(true);
    try {
      const res = await api<Session>("/api/auth/login", {
        method: "POST",
        body: JSON.stringify({ email, password, ...(requires2fa ? { totp } : {}) }),
        skipAuthEvent: true,
      });
      toast.success("ورود موفقیت‌آمیز بود");
      setSession(res);
    } catch (err: any) {
      // Handle 2FA flows: api() throws Error with message only; parse code via direct fetch fallback.
      // Re-call with raw fetch to inspect code when needed.
      let code = "";
      try {
        const r = await fetch("/api/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, password, ...(requires2fa ? { totp } : {}) }) });
        const d = await r.json();
        code = d.code || "";
        if (code === "2FA_SETUP_REQUIRED") {
          setSetup({ token: d.setupToken, secret: d.secret, otpauthUrl: d.otpauthUrl });
          toast.info("برای حساب مدیر، فعال‌سازی ورود دو مرحله‌ای الزامی است.");
          return;
        }
        if (code === "TOTP_REQUIRED") { setRequires2fa(true); toast.info("کد ورود دو مرحله‌ای را وارد کنید"); return; }
        if (code === "TOTP_INVALID") { setRequires2fa(true); toast.error("کد دو مرحله‌ای نامعتبر است"); return; }
      } catch {}
      toast.error(err.message || "ورود ناموفق بود");
    } finally {
      setLoading(false);
    }
  };

  const completeSetup = async () => {
    if (!setup || setupCode.length !== 6) { toast.error("کد ۶ رقمی را وارد کنید"); return; }
    setLoading(true);
    try {
      const res = await api<Session>("/api/auth/2fa/setup", { method: "POST", body: JSON.stringify({ setupToken: setup.token, code: setupCode }), skipAuthEvent: true });
      toast.success("ورود دو مرحله‌ای فعال شد");
      setSetup(null);
      setSession(res);
    } catch (e: any) {
      toast.error(e.message || "کد نامعتبر است");
    } finally { setLoading(false); }
  };

  const sendForgot = async () => {
    if (!forgotEmail.trim()) { toast.error("ایمیل خود را وارد کنید"); return; }
    setForgotLoading(true);
    try {
      await api("/api/auth/forgot-password", { method: "POST", body: JSON.stringify({ email: forgotEmail }), skipAuthEvent: true });
      toast.success("اگر این ایمیل ثبت شده باشد، لینک بازیابی ارسال می‌شود.");
      setForgotOpen(false);
      setForgotEmail("");
    } catch (e: any) {
      toast.error(e.message || "ارسال لینک بازیابی ناموفق بود");
    } finally { setForgotLoading(false); }
  };

  return (
    <div className="container mx-auto px-4 py-10 md:py-16 min-h-[80vh] flex items-center justify-center">
      <div className="grid lg:grid-cols-2 gap-8 w-full max-w-4xl items-center">
        <div className="hidden lg:block">
          <button onClick={() => setView("landing")} className="flex items-center gap-2 mb-6">
            <div className="grid place-items-center size-10 rounded-xl bg-primary text-primary-foreground shadow"><Sparkles className="size-5" /></div>
            <div className="text-right"><div className="font-bold">باتلر</div><div className="text-[10px] text-muted-foreground">منشی هوشمند کسب‌وکارها</div></div>
          </button>
          <h1 className="text-3xl font-black leading-tight mb-3">دوباره خوش آمدید 👋</h1>
          <p className="text-muted-foreground leading-7">وارد پنل مدیریت شوید تا منشی‌ها، گفتگوها، لیدها و تنظیمات کسب‌وکار خود را مدیریت کنید.</p>
        </div>

        <Card className="w-full">
          <CardHeader className="gap-2">
            <button onClick={() => setView("landing")} className="lg:hidden flex items-center gap-2 mb-2">
              <div className="grid place-items-center size-9 rounded-xl bg-primary text-primary-foreground"><Sparkles className="size-4" /></div>
              <span className="font-bold">باتلر</span>
            </button>
            <CardTitle className="text-2xl">ورود به حساب</CardTitle>
            <CardDescription>برای دسترسی به پنل مدیریت وارد شوید.</CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={submit} className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="email">ایمیل</Label>
                <div className="relative">
                  <Mail className="absolute right-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
                  <Input id="email" type="email" dir="ltr" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" className="pr-9 text-left" autoComplete="email" />
                </div>
              </div>
              <div className="space-y-2">
                <Label htmlFor="password">رمز عبور</Label>
                <div className="relative">
                  <Lock className="absolute right-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
                  <Input id="password" type="password" dir="ltr" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="••••••••" className="pr-9 text-left" autoComplete="current-password" />
                </div>
              </div>
              {requires2fa && (
                <div className="space-y-2">
                  <Label htmlFor="totp">کد ۶ رقمی ورود دو مرحله‌ای (Authenticator)</Label>
                  <Input id="totp" dir="ltr" inputMode="numeric" maxLength={6} value={totp} onChange={(e) => setTotp(e.target.value.replace(/\D/g, "").slice(0, 6))} placeholder="123456" className="text-left font-mono tracking-widest" autoComplete="one-time-code" />
                </div>
              )}
              <Button type="submit" size="lg" className="w-full gap-2" disabled={loading}>
                {loading ? <span className="size-4 border-2 border-primary-foreground/30 border-t-primary-foreground rounded-full animate-spin" /> : <LogIn className="size-4" />}
                {loading ? "در حال ورود…" : "ورود"}
              </Button>
            </form>

            <div className="mt-4 flex items-center justify-between text-sm">
              <Button variant="link" className="p-0 h-auto text-muted-foreground" onClick={() => setForgotOpen(true)}>رمز عبور را فراموش کردید؟</Button>
              <span className="text-muted-foreground">حساب ندارید؟ <Button variant="link" className="p-0 h-auto font-medium" onClick={() => setView("signup")}>ثبت‌نام</Button></span>
            </div>
          </CardContent>
        </Card>
      </div>

      <Dialog open={forgotOpen} onOpenChange={setForgotOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>بازیابی رمز عبور</DialogTitle>
            <DialogDescription>ایمیل حساب خود را وارد کنید تا لینک بازیابی (اعتبار ۳۰ دقیقه) ارسال شود.</DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="forgot-email">ایمیل</Label>
            <Input id="forgot-email" type="email" dir="ltr" value={forgotEmail} onChange={(e) => setForgotEmail(e.target.value)} placeholder="you@example.com" />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setForgotOpen(false)}>انصراف</Button>
            <Button onClick={sendForgot} disabled={forgotLoading} className="gap-1.5"><KeyRound className="size-4" /> ارسال لینک</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!setup} onOpenChange={(o) => { if (!o) setSetup(null); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>فعال‌سازی ورود دو مرحله‌ای (2FA) — الزامی برای مدیر پلتفرم</DialogTitle>
            <DialogDescription>این کلید را در اپ Authenticator (Google Authenticator، Authy یا …) اضافه کنید و سپس کد ۶ رقمی را وارد نمایید.</DialogDescription>
          </DialogHeader>
          {setup && (
            <div className="space-y-3">
              <div className="p-3 rounded-lg bg-muted text-center space-y-1">
                <div className="text-xs text-muted-foreground">کلید پشتیبان (Base32)</div>
                <code className="text-sm font-mono break-all" dir="ltr">{setup.secret}</code>
              </div>
              <a href={setup.otpauthUrl} className="text-xs text-primary underline break-all" dir="ltr">{setup.otpauthUrl}</a>
              <div className="space-y-2">
                <Label htmlFor="setup-code">کد ۶ رقمی</Label>
                <Input id="setup-code" dir="ltr" inputMode="numeric" maxLength={6} value={setupCode} onChange={(e) => setSetupCode(e.target.value.replace(/\D/g, "").slice(0, 6))} placeholder="123456" className="text-left font-mono tracking-widest" />
              </div>
            </div>
          )}
          <DialogFooter>
            <Button onClick={completeSetup} disabled={loading} className="gap-1.5"><ShieldCheck className="size-4" /> فعال‌سازی و ورود</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
