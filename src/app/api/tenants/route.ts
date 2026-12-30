import { NextResponse } from "next/server";
import { parseJsonLimited } from "@/lib/http";
import { db } from "@/lib/db";
import { getBusinessType } from "@/lib/business-types";
import { buildChunks, normalizePhone } from "@/lib/ai-engine";
import { isResponse, requireRole } from "@/lib/auth";
import { getActiveSmsAuth, isPhoneAssignedToOtherUser } from "@/lib/sms-auth";
import { clientIp, rateLimit, rateLimitDurable, tooManyRequests } from "@/lib/rate-limit";
import { createOneTimeToken } from "@/lib/accounts";
import { sendMail, appBaseUrl } from "@/lib/mailer";
import { getPlatformSettings } from "@/lib/config";
import { addDays } from "@/lib/date";
import { effectiveTenantStatus } from "@/lib/tenant-status";
import { BOTLER_TENANT_SLUG } from "@/lib/botler";
import {
  REFERRAL_SIGNUP_CREDITS,
  REFERRAL_SIGNUP_COMMISSION,
  REFERRAL_WELCOME_CREDITS,
} from "@/lib/referral";
import bcrypt from "bcryptjs";
import { randomBytes } from "crypto";

import { planToSnapshot, requiresPaidCheckout } from "@/lib/plans";
import { createOrReuseCheckoutInvoice } from "@/lib/checkout";
import { resolveTrialPlan } from "@/lib/trial-plan";

function slugify(name: string): string {
  const base = name
    .trim()
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
  return base || `biz-${randomBytes(4).toString("hex")}`;
}

async function uniqueSlug(base: string): Promise<string> {
  let candidate = base;
  for (let i = 1; await db.tenant.findUnique({ where: { slug: candidate }, select: { id: true } }); i++) {
    candidate = i > 20 ? `${base.slice(0, 30)}-${randomBytes(3).toString("hex")}` : `${base.slice(0, 35)}-${i}`;
  }
  return candidate;
}

async function uniqueReferralCode(base: string): Promise<string> {
  const normalized = base.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8) || randomBytes(4).toString("hex").toUpperCase();
  let candidate = normalized;
  // Retry until a free code is confirmed; fall back to pure random after the
  // slug-derived candidates are exhausted so we never insert a collision.
  for (let i = 0; i < 25; i++) {
    const taken = await db.referral.findUnique({ where: { code: candidate }, select: { id: true } });
    if (!taken) return candidate;
    candidate = `${normalized.slice(0, 3)}${randomBytes(4).toString("hex").toUpperCase()}`;
  }
  return randomBytes(6).toString("hex").toUpperCase();
}

// List tenants (super admin only)
export async function GET(req: Request) {
  const auth = await requireRole(req, ["super_admin"]);
  if (isResponse(auth)) return auth;

  const tenants = await db.tenant.findMany({
    include: {
      plan: true,
      subscription: true,
      agent: true,
      _count: { select: { conversations: true, leads: true, knowledge: true, users: true } },
    },
    orderBy: { createdAt: "desc" },
    take: 500,
  });
  return NextResponse.json(tenants.map((t) => ({
    ...t,
    isPlatform: t.slug === BOTLER_TENANT_SLUG,
    effectiveStatus: effectiveTenantStatus(t, t.subscription),
  })));
}

// Register a new business — public signup endpoint
export async function POST(req: Request) {
  try {
    const ip = clientIp(req);
    const limit = await rateLimit(`signup:${ip}`, 5, 60 * 60_000);
    if (!limit.ok) return tooManyRequests(limit.retryAfterSec, "تعداد ثبت‌نام‌ها از این IP بیش از حد مجاز است.");
    const durable = await rateLimitDurable(`signup:${ip}`, 5, 60 * 60_000);
    if (!durable.ok) return tooManyRequests(durable.retryAfterSec, "تعداد ثبت‌نام‌ها از این IP بیش از حد مجاز است.");

    const body = await parseJsonLimited<any>(req, 64 * 1024).catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "بدنه درخواست نامعتبر است" }, { status: 400 });
    }

    const {
      businessType,
      name,
      description = "",
      website = "",
      instagram = "",
      whatsapp = "",
      phone = "",
      address = "",
      planCode = "",
      ownerEmail,
      ownerName,
      ownerPassword,
      ownerPhone = "",
      referralCode,
    } = body;

    if (typeof businessType !== "string" || typeof name !== "string" || typeof ownerEmail !== "string" || typeof ownerPassword !== "string") {
      return NextResponse.json({ error: "اطلاعات ثبت‌نام کامل نیست" }, { status: 400 });
    }
    if (!businessType || !name.trim() || !ownerEmail.trim()) {
      return NextResponse.json({ error: "businessType, name, ownerEmail are required" }, { status: 400 });
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(ownerEmail)) {
      return NextResponse.json({ error: "ایمیل معتبر وارد کنید" }, { status: 400 });
    }
    if (ownerPassword.length < 8) {
      return NextResponse.json({ error: "رمز عبور باید حداقل ۸ کاراکتر باشد" }, { status: 400 });
    }
    const existingUser = await db.user.findUnique({ where: { email: ownerEmail.toLowerCase().trim() }, select: { id: true } });
    if (existingUser) return NextResponse.json({ error: "این ایمیل قبلاً ثبت شده است" }, { status: 409 });
    let ownerPhoneNormalized = "";
    if (typeof ownerPhone === "string" && ownerPhone.trim()) {
      ownerPhoneNormalized = normalizePhone(ownerPhone);
      if (!ownerPhoneNormalized) return NextResponse.json({ error: "شماره موبایل معتبر ایران وارد کنید" }, { status: 400 });
      if (await isPhoneAssignedToOtherUser(ownerPhoneNormalized)) {
        return NextResponse.json({ error: "این شماره موبایل قبلاً ثبت شده است" }, { status: 409 });
      }
    }
    const smsAuth = await getActiveSmsAuth().catch(() => null);
    if (smsAuth && !ownerPhoneNormalized) {
      return NextResponse.json({ error: "با فعال بودن ورود پیامکی، وارد کردن شماره موبایل مالک الزامی است" }, { status: 400 });
    }

    const bt = getBusinessType(businessType);
    const settingsForSignup = await getPlatformSettings();
    // Plan selection is DB-driven and optional: empty means trial-only signup.
    // Only active public self-serve (paid) plans can be chosen for purchase; the
    // internal trial plan is never selectable as a requested plan.
    const planKey = typeof planCode === "string" ? planCode.trim() : "";
    const requestedPlan = planKey
      ? await db.plan.findFirst({ where: { OR: [{ code: planKey }, { slug: planKey }], archivedAt: null } })
      : null;
    if (planKey && !requestedPlan) return NextResponse.json({ error: "پلن انتخاب‌شده یافت نشد" }, { status: 400 });
    if (requestedPlan && (!requestedPlan.isActive || requestedPlan.archivedAt || !requestedPlan.isPublic || !requestedPlan.selfServe)) {
      return NextResponse.json({ error: "این پلن از طریق ثبت‌نام آنلاین قابل انتخاب نیست" }, { status: 400 });
    }
    // Every new signup starts on the dedicated hidden trial plan until payment.
    const starterTrialPlan = await resolveTrialPlan({ settings: settingsForSignup });
    if (!starterTrialPlan) {
      return NextResponse.json({ error: "پلن دوره آزمایشی پیکربندی نشده است. لطفاً با پشتیبانی تماس بگیرید." }, { status: 500 });
    }
    const requestedPlanCodeSaved = requestedPlan?.code || "";

    const slug = await uniqueSlug(slugify(name));
    const referralCodeToUse = await uniqueReferralCode(slug);

    let referrer: { id: string; tenantId: string } | null = null;
    if (typeof referralCode === "string" && referralCode.trim()) {
      const candidate = await db.referral.findUnique({
        where: { code: referralCode.trim().toUpperCase().slice(0, 32) },
        select: { id: true, tenantId: true },
      });
      // Self-referral guard: ignore a code owned by the same owner email.
      if (candidate) {
        const sameOwner = await db.user.findFirst({
          where: { tenantId: candidate.tenantId, email: ownerEmail.toLowerCase().trim() },
          select: { id: true },
        });
        if (!sameOwner) referrer = candidate;
      }
    }

    const passwordHash = await bcrypt.hash(ownerPassword, 12);
    const now = new Date();

    const { tenant, agent, owner } = await db.$transaction(async (tx) => {
      const tenant = await tx.tenant.create({
        data: {
          slug,
          name: name.trim().slice(0, 200),
          businessType,
          description: typeof description === "string" ? description.slice(0, 2000) : "",
          website: typeof website === "string" ? website.slice(0, 500) : "",
          instagram: typeof instagram === "string" ? instagram.slice(0, 200) : "",
          whatsapp: typeof whatsapp === "string" ? whatsapp.slice(0, 50) : "",
          phone: typeof phone === "string" ? phone.slice(0, 50) : "",
          address: typeof address === "string" ? address.slice(0, 500) : "",
          accentColor:
            bt.code === "store" ? "#8b5cf6" :
            bt.code === "restaurant" ? "#f59e0b" :
            bt.code === "doctor" || bt.code === "clinic" ? "#0ea5e9" :
            bt.code === "travel" || bt.code === "hotel" ? "#ec4899" :
            bt.code === "academy" ? "#14b8a6" : "#10b981",
          category: bt.category,
          planId: starterTrialPlan.id,
          requestedPlanCode: requestedPlanCodeSaved,
          status: "active",
          // New widgets start with the clean round FAB; the animated mascot is
          // an explicit opt-in for playful brands, while legacy tenants keep
          // whatever style was saved before launcherStyle existed.
          widgetSettingsJson: JSON.stringify({ launcherStyle: "round" }),
        },
      });

      const owner = await tx.user.create({
        data: {
          email: ownerEmail.toLowerCase().trim(),
          name: typeof ownerName === "string" && ownerName.trim() ? ownerName.trim().slice(0, 200) : `مدیر ${tenant.name}`,
          role: "business_owner",
          tenantId: tenant.id,
          passwordHash,
          phone: ownerPhoneNormalized,
        },
      });

      const agent = await tx.agent.create({
        data: {
          tenantId: tenant.id,
          name: `منشی ${tenant.name}`,
          systemPrompt: bt.prompt,
          greetingMessage: `سلام! من منشی هوشمند ${tenant.name} هستم. چطور می‌توانم کمکتان کنم؟`,
          channelsJson: JSON.stringify(["website", "widget"]),
          voiceEnabled: false,
        },
      });

      for (const faq of bt.sampleFaqs) {
        const chunks = buildChunks(faq.a, faq.q);
        await tx.knowledgeItem.create({
          data: {
            tenantId: tenant.id,
            type: "faq",
            title: faq.q,
            question: faq.q,
            content: faq.a,
            chunksJson: JSON.stringify(chunks),
            status: "ready",
            size: faq.a.length,
          },
        });
      }

      await tx.subscription.create({
        data: {
          tenantId: tenant.id,
          planId: starterTrialPlan.id,
          status: "trial",
          renewsAt: addDays(now, settingsForSignup.trialDays),
          planSnapshotJson: JSON.stringify(planToSnapshot(starterTrialPlan)),
        },
      });

      await tx.referral.create({
        data: {
          tenantId: tenant.id,
          code: referralCodeToUse,
          // Welcome credit promised to the invited business by the public page.
          credits: REFERRAL_WELCOME_CREDITS,
        },
      });

      if (referrer) {
        await tx.referral.update({
          where: { id: referrer.id },
          data: {
            signups: { increment: 1 },
            credits: { increment: REFERRAL_SIGNUP_CREDITS },
            commission: { increment: REFERRAL_SIGNUP_COMMISSION },
          },
        });
      }

      return { tenant, agent, owner };
    });

    // Paid (non-trial) plan chosen at signup: issue the checkout invoice right
    // away so the client can take the user straight to the payment page (and
    // the dashboard can still show it as pending if they drop off).
    let checkoutInvoiceId: string | null = null;
    if (requestedPlan && requiresPaidCheckout(requestedPlan)) {
      try {
        const { invoice } = await createOrReuseCheckoutInvoice({
          tenantId: tenant.id,
          plan: requestedPlan,
          actor: { role: "owner", id: owner.id },
        });
        checkoutInvoiceId = invoice.id;
      } catch (invoiceErr) {
        console.error("[tenants/POST] signup checkout invoice failed", invoiceErr);
      }
    }

    // Email verification token + mail (dev outbox fallback).
    try {
      if (owner) {
        const token = await createOneTimeToken(owner.id, "verify_email", 24 * 3600_000);
        const settings = await getPlatformSettings();
        const link = `${appBaseUrl(req)}/?view=verify-email&token=${encodeURIComponent(token)}`;
        await sendMail(
          owner.email,
          `تأیید ایمیل ${settings.platformName || "باتلر"}`,
          `به ${settings.platformName || "باتلر"} خوش آمدید!\nبرای فعال‌سازی دوره آزمایشی کامل، ایمیل خود را تأیید کنید (اعتبار ۲۴ ساعت):\n${link}`
        );
      }
    } catch (mailErr) {
      console.error("[tenants/POST] verification mail failed", mailErr);
    }
    return NextResponse.json(
      { tenant, agent, requiresVerification: true, checkoutInvoiceId, message: "ثبت‌نام انجام شد. برای فعال‌سازی کامل دوره آزمایشی، ایمیل خود را تأیید کنید." },
      { status: 201 }
    );
  } catch (e: any) {
    if (e?.code === "P2002") {
      return NextResponse.json({ error: "این نام یا ایمیل قبلاً ثبت شده است. لطفاً نام دیگری انتخاب کنید." }, { status: 409 });
    }
    console.error("[tenants/POST]", e);
    return NextResponse.json({ error: "ثبت‌نام انجام نشد. لطفاً دوباره تلاش کنید." }, { status: 500 });
  }
}
