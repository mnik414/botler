import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { isResponse, requireRole } from "@/lib/auth";
import { parseJsonLimited, handleRouteError } from "@/lib/http";
import { getPlatformSettings, savePlatformSettings } from "@/lib/config";
import { getSmsAuthSettingsView, saveSmsAuthSettings } from "@/lib/sms-auth";
import { writeAudit } from "@/lib/audit";

export async function GET(req: Request) {
  try {
    const auth = await requireRole(req, ["super_admin"]);
    if (isResponse(auth)) return auth;
    const [settings, plans, providers, smsAuth] = await Promise.all([
      getPlatformSettings(),
      db.plan.findMany({ orderBy: [{ sortOrder: "asc" }, { priceMonthly: "asc" }], select: { id: true, code: true, slug: true, name: true, priceMonthly: true } }),
      db.aiProvider.findMany({
        orderBy: [{ isGlobal: "desc" }, { createdAt: "desc" }],
        select: { id: true, name: true, type: true, model: true, isActive: true, isGlobal: true, tenant: { select: { name: true } } },
        take: 200,
      }),
      getSmsAuthSettingsView(),
    ]);
    return NextResponse.json({ settings, plans, providers, smsAuth });
  } catch (e) {
    return handleRouteError(e, "admin/settings GET");
  }
}

export async function PATCH(req: Request) {
  try {
    const auth = await requireRole(req, ["super_admin"]);
    if (isResponse(auth)) return auth;
    const body = await parseJsonLimited<any>(req, 32 * 1024);
    const before = await getPlatformSettings();
    const beforeSmsAuth = await getSmsAuthSettingsView();
    let smsAuthAfter: Awaited<ReturnType<typeof getSmsAuthSettingsView>> | null = null;
    if (body.smsAuth && typeof body.smsAuth === "object" && !Array.isArray(body.smsAuth)) {
      try {
        smsAuthAfter = await saveSmsAuthSettings(body.smsAuth as Record<string, unknown>);
      } catch (e: any) {
        return NextResponse.json({ error: e instanceof Error ? e.message : "تنظیمات پیامک نامعتبر است" }, { status: 400 });
      }
    }
    const patch: any = {};
    if (typeof body.platformName === "string" && body.platformName.trim()) patch.platformName = body.platformName.trim().slice(0, 100);
    if (typeof body.supportEmail === "string") patch.supportEmail = body.supportEmail.trim().slice(0, 200);
    if (typeof body.defaultAiProviderId === "string") {
      if (body.defaultAiProviderId) {
        const p = await db.aiProvider.findUnique({ where: { id: body.defaultAiProviderId }, select: { id: true, isGlobal: true, isActive: true } });
        if (!p) return NextResponse.json({ error: "ارائه‌دهنده پیش‌فرض یافت نشد" }, { status: 400 });
        if (!p.isActive) return NextResponse.json({ error: "ارائه‌دهنده پیش‌فرض غیرفعال است" }, { status: 400 });
      }
      patch.defaultAiProviderId = body.defaultAiProviderId;
    }
    if (typeof body.embeddingProviderId === "string") {
      if (body.embeddingProviderId) {
        const p = await db.aiProvider.findUnique({ where: { id: body.embeddingProviderId }, select: { id: true, isActive: true } });
        if (!p || !p.isActive) return NextResponse.json({ error: "ارائه‌دهنده embedding یافت نشد یا غیرفعال است" }, { status: 400 });
      }
      patch.embeddingProviderId = body.embeddingProviderId;
    }
    if (typeof body.trialPlan === "string") {
      if (body.trialPlan !== "") {
        const plan = await db.plan.findFirst({ where: { OR: [{ code: body.trialPlan }, { slug: body.trialPlan }], archivedAt: null } });
        if (!plan) return NextResponse.json({ error: "پلن دوره آزمایشی نامعتبر است" }, { status: 400 });
      }
      patch.trialPlan = body.trialPlan;
    }
    if (body.trialDays !== undefined) {
      const n = Number(body.trialDays);
      if (!Number.isInteger(n) || n < 1 || n > 365) return NextResponse.json({ error: "مدت دوره آزمایشی پیش از تأیید ایمیل باید بین ۱ تا ۳۶۵ روز باشد" }, { status: 400 });
      patch.trialDays = n;
    }
    if (body.verifiedTrialDays !== undefined) {
      const n = Number(body.verifiedTrialDays);
      if (!Number.isInteger(n) || n < 1 || n > 365) return NextResponse.json({ error: "مدت دوره آزمایشی پس از تأیید ایمیل باید بین ۱ تا ۳۶۵ روز باشد" }, { status: 400 });
      patch.verifiedTrialDays = n;
    }
    if (typeof body.paymentInstructions === "string") patch.paymentInstructions = body.paymentInstructions.slice(0, 4000);
    if (typeof body.basePromptAddendum === "string") patch.basePromptAddendum = body.basePromptAddendum.slice(0, 2000);
    if (body.chatTimeoutMs !== undefined) {
      const n = Number(body.chatTimeoutMs);
      if (!Number.isFinite(n) || n < 3000 || n > 60000) return NextResponse.json({ error: "مهلت پاسخ بین ۳ تا ۶۰ ثانیه باشد" }, { status: 400 });
      patch.chatTimeoutMs = Math.round(n);
    }
    if (body.retrievalThreshold !== undefined) {
      const n = Number(body.retrievalThreshold);
      if (!Number.isFinite(n) || n < 0.05 || n > 0.9) return NextResponse.json({ error: "آستانه بازیابی باید بین ۰.۰۵ تا ۰.۹ باشد" }, { status: 400 });
      patch.retrievalThreshold = n;
    }
    if (body.widgetSessionTtlSec !== undefined) {
      const n = Number(body.widgetSessionTtlSec);
      if (!Number.isFinite(n) || n < 300 || n > 7200) return NextResponse.json({ error: "اعتبار نشست ویجت بین ۳۰۰ تا ۷۲۰۰ ثانیه است" }, { status: 400 });
      patch.widgetSessionTtlSec = Math.round(n);
    }
    if (body.usdtRateOverride !== undefined) {
      return NextResponse.json({ error: "قیمت‌گذاری و نرخ تتر حذف شده است؛ پلن‌ها به‌صورت دستی به تومان/ریال قیمت‌گذاری می‌شوند.", code: "USDT_DEPRECATED" }, { status: 400 });
    }
    if (body.currency !== undefined) {
      if (body.currency !== "toman" && body.currency !== "rial") return NextResponse.json({ error: "واحد پول باید تومان یا ریال باشد" }, { status: 400 });
      patch.currency = body.currency;
    }
    if (body.invoiceExpiryHours !== undefined) {
      const n = Number(body.invoiceExpiryHours);
      if (!Number.isFinite(n) || n < 1 || n > 168) return NextResponse.json({ error: "اعتبار فاکتور باید بین ۱ تا ۱۶۸ ساعت باشد" }, { status: 400 });
      patch.invoiceExpiryHours = Math.round(n);
    }
    if (body.receiptMaxSizeMb !== undefined) {
      const n = Number(body.receiptMaxSizeMb);
      if (!Number.isFinite(n) || n < 1 || n > 20) return NextResponse.json({ error: "حداکثر حجم رسید باید بین ۱ تا ۲۰ مگابایت باشد" }, { status: 400 });
      patch.receiptMaxSizeMb = Math.round(n);
    }
    if (body.taxRate !== undefined) {
      const n = Number(body.taxRate);
      if (!Number.isFinite(n) || n < 0 || n > 100) return NextResponse.json({ error: "درصد مالیات باید عددی بین ۰ تا ۱۰۰ باشد" }, { status: 400 });
      patch.taxRate = Math.round(n * 100) / 100;
    }
    if (body.assistant && typeof body.assistant === "object" && !Array.isArray(body.assistant)) {
      const a = body.assistant as Record<string, unknown>;
      const cur = { ...before.assistant };
      if (typeof a.actionsEnabled === "boolean") cur.actionsEnabled = a.actionsEnabled;
      if (typeof a.allowHtmlEdits === "boolean") cur.allowHtmlEdits = a.allowHtmlEdits;
      if (typeof a.visibleOnly === "boolean") cur.visibleOnly = a.visibleOnly;
      const bounds: Record<string, [number, number]> = {
        maxActionsPerTurn: [1, 10],
        maxStepsPerAction: [1, 30],
        timeoutMs: [1000, 30000],
        maxSnapshotChars: [4000, 30000],
        maxTextChars: [1000, 12000],
      };
      for (const [k, [lo, hi]] of Object.entries(bounds)) {
        if (a[k] !== undefined) {
          const n = Number(a[k]);
          if (!Number.isFinite(n) || n < lo || n > hi) return NextResponse.json({ error: `مقدار ${k} نامعتبر است` }, { status: 400 });
          (cur as any)[k] = Math.round(n);
        }
      }
      if (typeof a.sttProviderId === "string") {
        const id = a.sttProviderId.trim().slice(0, 80);
        if (id) {
          const p = await db.aiProvider.findUnique({ where: { id }, select: { id: true, isActive: true } });
          if (!p || !p.isActive) return NextResponse.json({ error: "ارائه‌دهنده تبدیل گفتار به متن یافت نشد یا غیرفعال است" }, { status: 400 });
        }
        cur.sttProviderId = id;
      }
      if (typeof a.sttModel === "string") cur.sttModel = a.sttModel.trim().slice(0, 120);
      patch.assistant = cur;
    }
    if (body.featureFlags && typeof body.featureFlags === "object") {
      const flags: Record<string, boolean> = { ...before.featureFlags };
      for (const k of Object.keys(flags)) if (typeof body.featureFlags[k] === "boolean") flags[k] = body.featureFlags[k];
      for (const k of Object.keys(body.featureFlags)) if (typeof body.featureFlags[k] === "boolean" && !(k in flags)) flags[k] = body.featureFlags[k];
      patch.featureFlags = flags;
    }
    if (body.limits && typeof body.limits === "object") {
      const cur = { ...before.limits };
      const bounds: Record<string, [number, number]> = {
        maxUploadBytes: [1024 * 100, 50 * 1024 * 1024],
        maxMessageLen: [200, 10000],
        chatPerIpPerMin: [5, 600],
        chatPerTenantPerMin: [20, 5000],
        dailyTenantMessages: [50, 100000],
        dailySessionMessages: [5, 2000],
        dailyMessagesPerIp: [10, 5000],
        newConversationsPerIpPerHour: [1, 200],
      };
      for (const k of Object.keys(bounds)) {
        if (body.limits[k] !== undefined) {
          const n = Number(body.limits[k]);
          const [lo, hi] = bounds[k];
          if (!Number.isFinite(n) || n < lo || n > hi) return NextResponse.json({ error: `مقدار ${k} نامعتبر است` }, { status: 400 });
          cur[k] = Math.round(n);
        }
      }
      patch.limits = cur;
    }
    await savePlatformSettings(patch);
    const after = await getPlatformSettings();
    const afterSmsAuth = smsAuthAfter || await getSmsAuthSettingsView();
    await writeAudit({
      req, actor: auth, action: "admin.settings_updated", targetType: "platform_settings", targetId: "global",
      before: { ...before, smsAuth: beforeSmsAuth },
      after: { ...after, smsAuth: afterSmsAuth },
    });
    return NextResponse.json({ ok: true, settings: after, smsAuth: afterSmsAuth });
  } catch (e) {
    return handleRouteError(e, "admin/settings PATCH");
  }
}
