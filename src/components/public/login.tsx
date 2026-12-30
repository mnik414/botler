"use client";
import { useEffect, useState } from "react";
import { useApp } from "@/store/app-store";
import { api, type Session } from "@/lib/api-client";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Mail, Lock, LogIn, KeyRound, Smartphone } from "lucide-react";
import { BotlerLogo, BotlerMark } from "@/components/brand/botler-logo";
import { homePathForRole } from "@/lib/auth-routes";

type SmsLoginMode = "password_sms" | "sms_only" | "password_or_sms";

export function LoginPage({ variant = "page" }: { variant?: "page" | "app" }) {
  const { setView, setSession } = useApp();
  const isApp = variant === "app";
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [totp, setTotp] = useState("");
  const [requires2fa, setRequires2fa] = useState(false);
  const [loading, setLoading] = useState(false);

  // SMS/phone verification state
  const [smsEnabled, setSmsEnabled] = useState(false);
  const [smsMode, setSmsMode] = useState<SmsLoginMode | null>(null);
  const [authMode, setAuthMode] = useState<"password" | "sms">("password");
  const [phoneSetup, setPhoneSetup] = useState(false);
  const [loginPhone, setLoginPhone] = useState("");
  const [smsPhone, setSmsPhone] = useState("");
  const [smsCode, setSmsCode] = useState("");
  const [smsChallengeId, setSmsChallengeId] = useState("");
  const [smsMasked, setSmsMasked] = useState("");
  const [smsStep, setSmsStep] = useState<"none" | "code">("none");
  const [smsFlow, setSmsFlow] = useState<"password" | "sms">("sms");
  const [smsSetup, setSmsSetup] = useState(false);

  const [recoveryMode, setRecoveryMode] = useState(false);

  // Forgot password
  const [forgotOpen, setForgotOpen] = useState(false);
  const [forgotEmail, setForgotEmail] = useState("");
  const [forgotLoading, setForgotLoading] = useState(false);

  useEffect(() => {
    api<{ smsLoginEnabled?: boolean; smsLoginMode?: string | null }>("/api/public/settings", { skipAuthEvent: true })
      .then((s) => {
        const enabled = s.smsLoginEnabled === true && !!s.smsLoginMode;
        const mode = enabled ? (s.smsLoginMode as SmsLoginMode) : null;
        setSmsEnabled(enabled);
        setSmsMode(mode);
        if (enabled && mode === "sms_only") setAuthMode("sms");
      })
      .catch(() => {});
  }, []);

  const passwordAllowed = !(smsEnabled && smsMode === "sms_only");
  const smsPhoneAllowed = smsEnabled && (smsMode === "sms_only" || smsMode === "password_or_sms");
  const usePasswordForm = passwordAllowed && !(smsEnabled && authMode === "sms");

  const completeLogin = (session: Session) => {
    toast.success("ورود موفقیت‌آمیز بود");
    setSession(session);
    if (isApp && typeof window !== "undefined") {
      // Full navigation guarantees the PWA lands on the exact role home URL
      // (talks list for business owners) instead of a stale client state.
      window.location.replace(homePathForRole(session.role));
    }
  };

  const sendPasswordChallenge = async (phoneForSetup?: string) => {
    const res = await api<any>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({
        email,
        password,
        ...(requires2fa ? { totp } : {}),
        ...(phoneForSetup ? { phone: phoneForSetup } : {}),
      }),
      skipAuthEvent: true,
    });
    if (res?.requiresSms && res.challengeId) {
      setSmsChallengeId(res.challengeId);
      setSmsMasked(res.phoneMasked || "");
      setSmsSetup(!!res.isSetup);
      setSmsFlow("password");
      setSmsStep("code");
      setSmsCode("");
      setPhoneSetup(false);
      toast.info(res.message || "کد پیامکی ارسال شد");
      return;
    }
    completeLogin(res as Session);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (usePasswordForm) {
      if (!email) { toast.error("ایمیل را وارد کنید"); return; }
      if (!password && !smsEnabled && !phoneSetup) { toast.error("ایمیل و رمز عبور را وارد کنید"); return; }
      if (requires2fa && !recoveryMode && totp.length !== 6) { toast.error("کد ۶ رقمی ورود دو مرحله‌ای را وارد کنید"); return; }
      if (requires2fa && recoveryMode && totp.trim().length < 8) { toast.error("کد بازیابی ۸ کاراکتری را وارد کنید"); return; }
      if (phoneSetup && !loginPhone.trim()) { toast.error("شماره موبایل خود را وارد کنید"); return; }
      setLoading(true);
      try {
        await sendPasswordChallenge(phoneSetup ? loginPhone.trim() : undefined);
      } catch (err: any) {
        const data = err.data || {};
        const code = err.code || data.code || "";
        if (code === "TOTP_REQUIRED") { setRequires2fa(true); toast.info("کد ورود دو مرحله‌ای را وارد کنید"); return; }
        if (code === "TOTP_INVALID") { setRequires2fa(true); toast.error("کد دو مرحله‌ای نامعتبر است"); return; }
        if (code === "PHONE_REQUIRED") {
          setPhoneSetup(true);
          toast.info("برای ورود، شماره موبایل خود را وارد کنید تا کد تأیید ارسال شود");
          return;
        }
        if (code === "SMS_REQUIRED") return;
        if (code === "SMS_LOGIN_REQUIRED") {
          if (smsMode === "sms_only" || !smsMode) {
            setSmsEnabled(true);
            setSmsMode("sms_only");
            setAuthMode("sms");
            toast.error(data.error || "لطفاً با کد پیامکی وارد شوید");
          } else toast.error(data.error || "ورود ناموفق بود");
          return;
        }
        toast.error(data?.error || err.message || "ورود ناموفق بود");
      } finally {
        setLoading(false);
      }
      return;
    }
    // Passwordless / alternate SMS login: request code
    if (!smsPhone.trim()) { toast.error("شماره موبایل را وارد کنید"); return; }
    setLoading(true);
    try {
      const r = await api<{ challengeId: string; phoneMasked?: string; message?: string }>("/api/auth/sms/request", {
        method: "POST",
        body: JSON.stringify({ phone: smsPhone.trim() }),
        skipAuthEvent: true,
      });
      setSmsChallengeId(r.challengeId);
      setSmsMasked(r.phoneMasked || "");
      setSmsSetup(false);
      setSmsFlow("sms");
      setSmsStep("code");
      setSmsCode("");
      toast.info(r.message || "کد ورود ارسال شد");
    } catch (err: any) {
      toast.error(err.data?.error || err.message || "ارسال کد پیامکی ناموفق بود");
    } finally {
      setLoading(false);
    }
  };

  const verifySms = async (e: React.FormEvent) => {
    e.preventDefault();
    if (smsCode.length !== 6) { toast.error("کد ۶ رقمی پیامکی را وارد کنید"); return; }
    setLoading(true);
    try {
      const res = await api<Session>("/api/auth/sms/verify", {
        method: "POST",
        body: JSON.stringify({ challengeId: smsChallengeId, code: smsCode }),
        skipAuthEvent: true,
      });
      completeLogin(res);
    } catch (err: any) {
      toast.error(err.data?.error || err.message || "کد پیامکی نامعتبر است");
    } finally {
      setLoading(false);
    }
  };

  const resendCode = async () => {
    setLoading(true);
    try {
      if (smsFlow === "password") {
        await sendPasswordChallenge(smsSetup ? loginPhone.trim() : undefined);
      } else {
        const r = await api<{ challengeId: string; phoneMasked?: string; message?: string }>("/api/auth/sms/request", {
          method: "POST",
          body: JSON.stringify({ phone: smsPhone.trim() }),
          skipAuthEvent: true,
        });
        setSmsChallengeId(r.challengeId);
        setSmsMasked(r.phoneMasked || "");
        setSmsCode("");
        toast.info(r.message || "کد ورود ارسال شد");
      }
    } catch (err: any) {
      const data = err.data || {};
      if (err.code === "PHONE_REQUIRED" || data.code === "PHONE_REQUIRED") {
        setSmsStep("none");
        setPhoneSetup(true);
        toast.info("شماره موبایل خود را وارد کنید");
      } else {
        toast.error(data?.error || err.message || "ارسال مجدد ناموفق بود");
      }
    } finally {
      setLoading(false);
    }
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

  const forgotDialog = (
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
  );

  const card = (
    <Card className={isApp ? "w-full max-w-sm border-white/10 shadow-2xl" : "w-full"}>
      <CardHeader className="gap-2">
        {!isApp && <div className="lg:hidden mb-2"><BotlerLogo /></div>}
        <CardTitle className="text-2xl">{smsStep === "code" ? "تأیید کد پیامکی" : "ورود به حساب"}</CardTitle>
        <CardDescription>
          {smsStep === "code"
            ? `کد ۶ رقمی ارسال‌شده به ${smsMasked || "شماره موبایل شما"} را وارد کنید.`
            : smsEnabled && smsMode === "password_sms"
              ? "برای ورود، ابتدا رمز عبور و سپس کد پیامکی را وارد کنید."
              : smsEnabled && smsMode === "sms_only"
                ? "ورود با شماره موبایل و کد پیامکی انجام می‌شود."
                : isApp
                  ? "برای ورود به پنل مدیریت کسب‌وکار خود وارد شوید."
                  : "برای دسترسی به پنل مدیریت وارد شوید."}
        </CardDescription>
      </CardHeader>
      <CardContent>
        {smsStep === "code" ? (
          <form onSubmit={verifySms} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="sms-code">کد ۶ رقمی پیامکی</Label>
              <div className="relative">
                <Smartphone className="absolute right-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
                <Input
                  id="sms-code"
                  dir="ltr"
                  inputMode="numeric"
                  maxLength={6}
                  value={smsCode}
                  onChange={(e) => setSmsCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                  placeholder="123456"
                  className="pr-9 text-left font-mono tracking-widest"
                  autoComplete="one-time-code"
                />
              </div>
              <p className="text-[11px] text-muted-foreground">کد تا ۵ دقیقه معتبر است. اگر کد را دریافت نکردید، دوباره درخواست دهید.</p>
            </div>
            <Button type="submit" size="lg" className="w-full gap-2" disabled={loading}>
              {loading ? <span className="size-4 border-2 border-primary-foreground/30 border-t-primary-foreground rounded-full animate-spin" /> : <LogIn className="size-4" />}
              {loading ? "در حال بررسی…" : "تأیید و ورود"}
            </Button>
            <div className="flex items-center justify-between text-xs">
              <Button type="button" variant="link" className="p-0 h-auto" onClick={() => { setSmsStep("none"); setSmsCode(""); }}>تغییر روش ورود</Button>
              <Button type="button" variant="link" className="p-0 h-auto" onClick={resendCode} disabled={loading}>ارسال مجدد کد</Button>
            </div>
          </form>
        ) : (
          <>
            {smsEnabled && smsMode === "password_or_sms" && (
              <div className="grid grid-cols-2 gap-2 mb-4 rounded-lg bg-muted p-1">
                <button type="button" onClick={() => setAuthMode("password")} className={`rounded-md py-1.5 text-xs font-medium transition ${authMode === "password" ? "bg-background shadow-sm" : "text-muted-foreground"}`}>ورود با رمز عبور</button>
                <button type="button" onClick={() => setAuthMode("sms")} className={`rounded-md py-1.5 text-xs font-medium transition ${authMode === "sms" ? "bg-background shadow-sm" : "text-muted-foreground"}`}>ورود با کد پیامکی</button>
              </div>
            )}
            <form onSubmit={submit} className="space-y-4">
              {usePasswordForm ? (
                <>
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
                    {smsEnabled && (smsMode === "password_sms" || smsMode === "password_or_sms") && (
                      <p className="text-[11px] text-muted-foreground">حساب قدیمی بدون رمز عبور دارید؟ رمز را خالی بگذارید تا با شماره موبایل و کد پیامکی وارد شوید.</p>
                    )}
                  </div>
                  {phoneSetup && (
                    <div className="space-y-2">
                      <Label htmlFor="login-phone">شماره موبایل برای تأیید و ورود</Label>
                      <div className="relative">
                        <Smartphone className="absolute right-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
                        <Input id="login-phone" dir="ltr" inputMode="tel" value={loginPhone} onChange={(e) => setLoginPhone(e.target.value)} placeholder="09121234567" className="pr-9 text-left" autoComplete="tel" />
                      </div>
                      <p className="text-[11px] text-muted-foreground">برای حساب شما شماره موبایلی ثبت نشده است؛ پس از تأیید کد پیامکی، این شماره به حساب شما متصل می‌شود.</p>
                    </div>
                  )}
                  {requires2fa && (
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <Label htmlFor="totp">{recoveryMode ? "کد بازیابی (Recovery Code)" : "کد ۶ رقمی ورود دو مرحله‌ای (Authenticator)"}</Label>
                        <button type="button" className="text-[11px] text-primary hover:underline" onClick={() => { setRecoveryMode((v) => !v); setTotp(""); }}>
                          {recoveryMode ? "استفاده از کد Authenticator" : "دسترسی به Authenticator ندارم"}
                        </button>
                      </div>
                      {recoveryMode ? (
                        <Input id="totp" dir="ltr" maxLength={9} value={totp} onChange={(e) => setTotp(e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, "").slice(0, 9))} placeholder="ABCD-EFGH" className="text-left font-mono tracking-widest" autoComplete="one-time-code" />
                      ) : (
                        <Input id="totp" dir="ltr" inputMode="numeric" maxLength={6} value={totp} onChange={(e) => setTotp(e.target.value.replace(/\D/g, "").slice(0, 6))} placeholder="123456" className="text-left font-mono tracking-widest" autoComplete="one-time-code" />
                      )}
                      <p className="text-[11px] text-muted-foreground">اگر به اپ Authenticator دسترسی ندارید، از کد بازیابی یک‌بارمصرف خود استفاده کنید. اگر آن را هم ندارید، مدیر سرور می‌تواند با اسکریپت <code dir="ltr">scripts/admin-recovery.mjs</code> قفل 2FA را بردارد.</p>
                    </div>
                  )}
                  <Button type="submit" size="lg" className="w-full gap-2" disabled={loading}>
                    {loading ? <span className="size-4 border-2 border-primary-foreground/30 border-t-primary-foreground rounded-full animate-spin" /> : <LogIn className="size-4" />}
                    {loading ? "در حال ورود…" : phoneSetup ? "ارسال کد تأیید" : smsEnabled && smsMode === "password_sms" ? "ادامه و ارسال کد پیامکی" : "ورود"}
                  </Button>
                </>
              ) : (
                <>
                  <div className="space-y-2">
                    <Label htmlFor="sms-phone">شماره موبایل</Label>
                    <div className="relative">
                      <Smartphone className="absolute right-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
                      <Input id="sms-phone" dir="ltr" inputMode="tel" value={smsPhone} onChange={(e) => setSmsPhone(e.target.value)} placeholder="09121234567" className="pr-9 text-left" autoComplete="tel" />
                    </div>
                  </div>
                  <Button type="submit" size="lg" className="w-full gap-2" disabled={loading}>
                    {loading ? <span className="size-4 border-2 border-primary-foreground/30 border-t-primary-foreground rounded-full animate-spin" /> : <LogIn className="size-4" />}
                    {loading ? "در حال ارسال…" : "ارسال کد ورود"}
                  </Button>
                </>
              )}
            </form>

            {(usePasswordForm || !isApp) && (
              <div className="mt-4 flex items-center justify-between text-sm">
                {usePasswordForm ? (
                  <Button variant="link" className="p-0 h-auto text-muted-foreground" onClick={() => setForgotOpen(true)}>رمز عبور را فراموش کردید؟</Button>
                ) : <span />}
                {!isApp && (
                  <span className="text-muted-foreground">حساب ندارید؟ <Button variant="link" className="p-0 h-auto font-medium" onClick={() => setView("signup")}>ثبت‌نام</Button></span>
                )}
              </div>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );

  if (isApp) {
    return (
      <div className="relative min-h-[100dvh] w-full overflow-hidden bg-gradient-to-br from-emerald-950 via-slate-950 to-slate-900" dir="rtl">
        <div aria-hidden className="pointer-events-none absolute -top-24 -right-24 size-72 rounded-full bg-emerald-500/20 blur-3xl" />
        <div aria-hidden className="pointer-events-none absolute -bottom-28 -left-24 size-80 rounded-full bg-teal-500/15 blur-3xl" />
        <main
          className="relative mx-auto flex min-h-[100dvh] w-full max-w-md flex-col items-center justify-center px-4 py-8"
          style={{ paddingTop: "max(2rem, env(safe-area-inset-top))", paddingBottom: "max(2rem, env(safe-area-inset-bottom))" }}
        >
          <div className="mb-5 flex flex-col items-center gap-2 text-center">
            <BotlerMark className="size-16 drop-shadow-2xl" decorative />
            <div>
              <p className="text-xl font-black text-white">باتلر</p>
              <p className="text-xs font-medium text-emerald-100/75">اپ مدیران کسب‌وکار</p>
            </div>
          </div>
          {card}
          <p className="mt-5 text-center text-[11px] leading-5 text-white/45">برای ادامه وارد حساب مدیر کسب‌وکار شوید</p>
        </main>
        {forgotDialog}
      </div>
    );
  }

  return (
    <div className="container mx-auto px-4 py-10 md:py-16 min-h-[80vh] flex items-center justify-center">
      <div className="grid lg:grid-cols-2 gap-8 w-full max-w-4xl items-center">
        <div className="hidden lg:block">
          <div className="mb-6"><BotlerLogo showTagline /></div>
          <h1 className="text-3xl font-black leading-tight mb-3">دوباره خوش آمدید 👋</h1>
          <p className="text-muted-foreground leading-7">وارد پنل مدیریت شوید تا منشی‌ها، گفتگوها، لیدها و تنظیمات کسب‌وکار خود را مدیریت کنید.</p>
        </div>
        {card}
      </div>
      {forgotDialog}
    </div>
  );
}
