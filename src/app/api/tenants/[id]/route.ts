import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getAuthUser, isResponse, requireTenantOwner } from "@/lib/auth";
import { clientIp, rateLimit, tooManyRequests } from "@/lib/rate-limit";
import { parseJsonLimited, handleRouteError } from "@/lib/http";
import { parseAllowedDomains, parseWidgetSettings, mergeWidgetSettings, normalizeDomainList, parseJsonObject } from "@/lib/tenant-settings";
import { getTenantIdentityConfig, saveTenantIdentityConfig } from "@/lib/widget-identity";
import { writeAudit } from "@/lib/audit";
import { addDays } from "@/lib/date";
import { effectiveTenantStatus } from "@/lib/tenant-status";
import { getRetrievalMode } from "@/lib/rag";
import { getTenantEntitlements, buildPlatformPlanSnapshot } from "@/lib/entitlements";
import { BOTLER_TENANT_SLUG } from "@/lib/botler";
import { parsePlanSnapshot, planToSnapshot } from "@/lib/plans";
import { getPlatformSettings } from "@/lib/config";

const PUBLIC_SELECT = {
  id: true,
  slug: true,
  name: true,
  description: true,
  businessType: true,
  category: true,
  accentColor: true,
  logoUrl: true,
  phone: true,
  address: true,
  instagram: true,
  hours: true,
  language: true,
  indexable: true,
  publicFaqEnabled: true,
} as const;

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const user = await getAuthUser(req);
    const isOwner = !!user && (user.role === "super_admin" || (user.role === "business_owner" && user.tenantId === id));

    if (isOwner) {
      const tenant = await db.tenant.findUnique({
        where: { id },
        select: {
          ...PUBLIC_SELECT,
          website: true,
          whatsapp: true,
          socialJson: true,
          allowedDomainsJson: true,
          widgetSettingsJson: true,
          status: true,
          deletedAt: true,
          requestedPlanCode: true,
          createdAt: true,
          plan: true,
          subscription: { include: { plan: true } },
          agent: { select: { id: true, name: true, greetingMessage: true, voiceEnabled: true, model: true, modelOverride: true, aiProviderId: true, humanHandoff: true } },
          widgetInstalls: { orderBy: { lastSeenAt: 'desc' }, take: 5 },
        },
      });
      if (!tenant) return NextResponse.json({ error: "not found" }, { status: 404 });
      const base = parseAllowedDomains(tenant.allowedDomainsJson);
      const isPlatform = tenant.slug === BOTLER_TENANT_SLUG;
      const retrievalMode = await getRetrievalMode(id).catch(() => "lexical" as const);
      const entitlements = await getTenantEntitlements(id).catch(() => null);
      const identity = await getTenantIdentityConfig(id);
      const { allowedDomainsJson, widgetSettingsJson, socialJson, ...rest } = tenant;
      return NextResponse.json({
        ...rest,
        isPlatform,
        allowedDomains: base,
        widgetSettings: parseWidgetSettings(widgetSettingsJson),
        social: parseJsonObject(socialJson),
        identity,
        effectiveStatus: effectiveTenantStatus(tenant, tenant.subscription),
        retrievalMode,
        planSnapshot: isPlatform
          ? buildPlatformPlanSnapshot()
          : parsePlanSnapshot(tenant.subscription?.planSnapshotJson) || (tenant.plan ? planToSnapshot(tenant.plan) : null),
        pendingPlanSnapshot: isPlatform ? null : parsePlanSnapshot((tenant.subscription as any)?.pendingPlanSnapshotJson),
        entitlements,
      });
    }

    const limit = await rateLimit(`tenant-public:${clientIp(req)}`, 120, 60_000);
    if (!limit.ok) return tooManyRequests(limit.retryAfterSec);
    const tenant = await db.tenant.findUnique({ where: { id }, select: { ...PUBLIC_SELECT, status: true, deletedAt: true } });
    if (!tenant || tenant.deletedAt || tenant.status === "deleted" || tenant.status === "suspended") {
      return NextResponse.json({ error: "کسب‌وکار یافت نشد" }, { status: 404 });
    }
    const { status: _s, deletedAt: _d, ...publicTenant } = tenant;
    return NextResponse.json(publicTenant);
  } catch (e) {
    return handleRouteError(e, "tenants/[id] GET");
  }
}

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const auth = await requireTenantOwner(req, id, { allowSuperAdmin: true });
    if (isResponse(auth)) return auth;
    const body = await parseJsonLimited<any>(req, 900_000);
    if (body.deleted !== undefined) {
      return NextResponse.json({ error: "حذف کسب‌وکار مجاز نیست؛ فقط تعلیق/فعال‌سازی انجام می‌شود" }, { status: 400 });
    }
    const existing = await db.tenant.findUnique({ where: { id } });
    if (!existing) return NextResponse.json({ error: "کسب‌وکار یافت نشد" }, { status: 404 });
    const isAdmin = auth.user.role === "super_admin";
    const isPlatformTenant = existing.slug === BOTLER_TENANT_SLUG;
    if (isAdmin && isPlatformTenant && (body.planId !== undefined || body.extendTrialDays !== undefined || (typeof body.status === "string" && body.status !== "active"))) {
      return NextResponse.json({ error: "پلتفرم باتلر به‌صورت داخلی و نامحدود مدیریت می‌شود و پلن یا وضعیت آن قابل تغییر نیست." }, { status: 400 });
    }
    const entitlements = await getTenantEntitlements(id).catch(() => null);
    const flags = entitlements?.featureFlags || {};
    const data: any = {};
    const stringFields = ["name", "description", "phone", "address", "instagram", "website", "whatsapp", "category", "hours", "language"];
    for (const k of stringFields) {
      if (typeof body[k] === "string") data[k] = body[k].trim().slice(0, k === "description" ? 3000 : 500);
    }
    if (typeof body.name === "string" && !data.name) return NextResponse.json({ error: "نام کسب‌وکار الزامی است" }, { status: 400 });
    if (typeof body.accentColor === "string" && /^#[0-9a-fA-F]{3,8}$/.test(body.accentColor)) {
      if (body.accentColor !== existing.accentColor && flags.customBranding === false) {
        return NextResponse.json({ error: "برندینگ اختصاصی (رنگ و لوگو) در پلن فعلی شما فعال نیست. برای ارتقای پلن اقدام کنید.", code: "PLAN_FEATURE_CUSTOM_BRANDING" }, { status: 403 });
      }
      data.accentColor = body.accentColor;
    }
    if (typeof body.logoUrl === "string") {
      const v = body.logoUrl.trim();
      if (v !== existing.logoUrl && flags.customBranding === false) {
        return NextResponse.json({ error: "برندینگ اختصاصی (رنگ و لوگو) در پلن فعلی شما فعال نیست. برای ارتقای پلن اقدام کنید.", code: "PLAN_FEATURE_CUSTOM_BRANDING" }, { status: 403 });
      }
      if (v && !/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(v) && !/^https:\/\/[^\s"'<>]+$/i.test(v)) {
        return NextResponse.json({ error: "آدرس لوگو نامعتبر است" }, { status: 400 });
      }
      if (v.length > 800_000) return NextResponse.json({ error: "حجم لوگو بیش از حد مجاز است" }, { status: 400 });
      data.logoUrl = v;
    }
    if (body.social && typeof body.social === "object" && !Array.isArray(body.social)) {
      const clean: Record<string, string> = {};
      for (const [k, v] of Object.entries(body.social).slice(0, 10)) {
        if (typeof v === "string" && /^[a-zA-Z0-9_]+$/.test(k)) clean[k] = v.slice(0, 300);
      }
      data.socialJson = JSON.stringify(clean);
    }
    if (body.allowedDomains !== undefined) {
      const domains = normalizeDomainList(body.allowedDomains);
      const rawCount = Array.isArray(body.allowedDomains) ? body.allowedDomains.length : String(body.allowedDomains || "").split(/[\n,]/).filter((s: string) => s.trim()).length;
      if (rawCount > domains.length) return NextResponse.json({ error: "برخی دامنه‌ها نامعتبر هستند. قالب: example.com یا *.example.com" }, { status: 400 });
      const domainLimit = entitlements?.domainsLimit ?? -1;
      if (domainLimit >= 0 && domains.length > domainLimit) {
        return NextResponse.json({ error: `پلن فعلی شما حداکثر ${domainLimit} دامنه مجاز دارد.`, code: "PLAN_LIMIT_DOMAINS" }, { status: 403 });
      }
      data.allowedDomainsJson = JSON.stringify(domains);
    }
    if (body.widgetSettings && typeof body.widgetSettings === "object") {
      if ((body.widgetSettings as any).logoUrl && flags.customBranding === false && (body.widgetSettings as any).logoUrl !== parseWidgetSettings(existing.widgetSettingsJson).logoUrl) {
        return NextResponse.json({ error: "برندینگ اختصاصی (لوگوی ویجت) در پلن فعلی فعال نیست.", code: "PLAN_FEATURE_CUSTOM_BRANDING" }, { status: 403 });
      }
      data.widgetSettingsJson = JSON.stringify(mergeWidgetSettings(existing.widgetSettingsJson, body.widgetSettings));
    }
    if (typeof body.indexable === "boolean") data.indexable = body.indexable;
    if (typeof body.publicFaqEnabled === "boolean") data.publicFaqEnabled = body.publicFaqEnabled;
    if (typeof body.agentId === "string") { /* ignored */ }

    if (body.identity && typeof body.identity === "object" && !Array.isArray(body.identity)) {
      const raw = body.identity as Record<string, unknown>;
      try {
        await saveTenantIdentityConfig(id, {
          enabled: typeof raw.enabled === "boolean" ? raw.enabled : undefined,
          endpointPath: raw.endpointPath !== undefined ? raw.endpointPath : undefined,
          secret: typeof raw.secret === "string" ? raw.secret : undefined,
          clearSecret: raw.clearSecret === true,
        });
      } catch (err) {
        return NextResponse.json(
          { error: err instanceof Error ? err.message : "تنظیمات احراز هویت نامعتبر است" },
          { status: 400 },
        );
      }
    }

    if (isAdmin) {
      if (typeof body.status === "string") {
        if (!["active", "suspended", "trial"].includes(body.status)) {
          return NextResponse.json({ error: "وضعیت نامعتبر است؛ فقط فعال/غیرفعال/آزمایشی مجاز است" }, { status: 400 });
        }
        data.status = body.status;
      }
      if (body.planId !== undefined) {
        if (!body.planId) return NextResponse.json({ error: "planId نامعتبر است" }, { status: 400 });
        const plan = await db.plan.findUnique({ where: { id: body.planId } });
        if (!plan) return NextResponse.json({ error: "پلن یافت نشد" }, { status: 400 });
        const settings = await getPlatformSettings();
        data.planId = plan.id;
        await db.subscription.upsert({
          where: { tenantId: id },
          create: { tenantId: id, planId: plan.id, status: "trial", renewsAt: addDays(new Date(), settings.trialDays), planSnapshotJson: JSON.stringify(planToSnapshot(plan)) },
          update: { planId: plan.id, planSnapshotJson: JSON.stringify(planToSnapshot(plan)) },
        });
      }
      if (typeof body.extendTrialDays === "number" && body.extendTrialDays > 0 && body.extendTrialDays <= 365) {
        const days = Math.round(body.extendTrialDays);
        const targetPlanId = data.planId || existing.planId;
        await db.subscription.upsert({
          where: { tenantId: id },
          create: { tenantId: id, planId: targetPlanId || "", status: "trial", renewsAt: addDays(new Date(), days) },
          update: { status: "trial", renewsAt: addDays(new Date(), days), ...(targetPlanId ? { planId: targetPlanId } : {}) },
        });
      }
    }

    const tenant = await db.tenant.update({
      where: { id },
      data,
      select: { ...PUBLIC_SELECT, website: true, whatsapp: true, socialJson: true, allowedDomainsJson: true, widgetSettingsJson: true, status: true, deletedAt: true, planId: true, plan: true, subscription: { include: { plan: true } } },
    });
    const auditAction = isAdmin
      ? tenant.status === "suspended" && existing.status !== "suspended"
        ? "admin.tenant_suspended"
        : existing.status === "suspended" && tenant.status === "active"
          ? "admin.tenant_reactivated"
          : "admin.tenant_updated"
      : "owner.tenant_updated";
    await writeAudit({
      req, actor: auth, tenantId: id,
      action: auditAction,
      targetType: "tenant", targetId: id,
      before: { name: existing.name, status: existing.status, allowedDomainsJson: existing.allowedDomainsJson, widgetSettingsJson: existing.widgetSettingsJson, planId: existing.planId },
      after: { name: tenant.name, status: tenant.status, allowedDomainsJson: tenant.allowedDomainsJson, widgetSettingsJson: tenant.widgetSettingsJson, planId: tenant.planId },
    });
    const { allowedDomainsJson, widgetSettingsJson, socialJson, ...rest } = tenant;
    return NextResponse.json({
      ...rest,
      isPlatform: tenant.slug === BOTLER_TENANT_SLUG,
      allowedDomains: parseAllowedDomains(allowedDomainsJson),
      widgetSettings: parseWidgetSettings(widgetSettingsJson),
      social: parseJsonObject(socialJson),
      effectiveStatus: effectiveTenantStatus(tenant, tenant.subscription),
    });
  } catch (e) {
    return handleRouteError(e, "tenants/[id] PATCH");
  }
}
