import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { forbidden, isResponse, requireRole } from "@/lib/auth";
import { PROVIDER_TYPES, defaultBaseUrl, validateBaseUrl } from "@/lib/llm-providers";
import { encryptSecret } from "@/lib/crypto";
import { parseJsonLimited, handleRouteError } from "@/lib/http";
import { writeAudit } from "@/lib/audit";
import { guardFeature } from "@/lib/plan-guards";

export async function GET(req: Request) {
  try {
    const auth = await requireRole(req, ["super_admin", "business_owner"]);
    if (isResponse(auth)) return auth;
    const { searchParams } = new URL(req.url);
    let tenantId = searchParams.get("tenantId");
    if (auth.role !== "super_admin") {
      if (tenantId && tenantId !== auth.tenantId) return forbidden();
      tenantId = auth.tenantId;
    }
    if (!tenantId) return NextResponse.json({ error: "tenantId required" }, { status: 400 });
    const providers = await db.aiProvider.findMany({
      where: { OR: [{ tenantId }, { isGlobal: true }] },
      orderBy: [{ isGlobal: "asc" }, { priority: "desc" }, { createdAt: "desc" }],
      select: {
        id: true, tenantId: true, name: true, type: true, baseUrl: true, model: true,
        isActive: true, isGlobal: true, lastTestedAt: true, lastTestOk: true,
        healthState: true, lastError: true, failureCount: true, circuitOpenUntil: true,
        priority: true, createdAt: true, updatedAt: true,
      },
    });
    const agent = await db.agent.findUnique({ where: { tenantId }, select: { aiProviderId: true, decisionProviderId: true, model: true, modelOverride: true } });
    return NextResponse.json({
      providers,
      activeProviderId: agent?.aiProviderId || null,
      decisionProviderId: agent?.decisionProviderId || null,
      modelOverride: agent?.modelOverride || "",
      providerTypes: PROVIDER_TYPES,
    });
  } catch (e) {
    return handleRouteError(e, "ai-providers GET");
  }
}

export async function POST(req: Request) {
  try {
    const auth = await requireRole(req, ["super_admin", "business_owner"]);
    if (isResponse(auth)) return auth;
    const body = await parseJsonLimited<any>(req, 16 * 1024);
    const { name, type, apiKey, baseUrl, model } = body;
    let { tenantId, isGlobal } = body;
    const isSuperAdmin = auth.role === "super_admin";
    if (!isSuperAdmin) {
      // Owners can only add providers for their own tenant (never global).
      if (tenantId && tenantId !== auth.tenantId) return forbidden();
      if (auth.tenantId) {
        const apiGuard = await guardFeature(auth.tenantId, "apiAccess", "دسترسی API و ارائه‌دهنده اختصاصی");
        if (!apiGuard.ok) return NextResponse.json({ error: apiGuard.error, code: apiGuard.code }, { status: 403 });
      }
      tenantId = auth.tenantId;
      isGlobal = false;
      const count = await db.aiProvider.count({ where: { tenantId, isGlobal: false } });
      if (count >= 10) return NextResponse.json({ error: "حداکثر ۱۰ ارائه‌دهنده اختصاصی مجاز است" }, { status: 400 });
    } else {
      isGlobal = !!isGlobal;
    }
    if (typeof name !== "string" || !name.trim() || typeof type !== "string" || !type) {
      return NextResponse.json({ error: "name و type الزامی هستند" }, { status: 400 });
    }
    if (!isGlobal && !tenantId) return NextResponse.json({ error: "tenantId required for non-global providers" }, { status: 400 });
    const pt = PROVIDER_TYPES.find((p) => p.code === type);
    if (!pt) return NextResponse.json({ error: "نوع ارائه‌دهنده نامعتبر است" }, { status: 400 });
    if (pt.needsKey && (typeof apiKey !== "string" || !apiKey.trim())) {
      return NextResponse.json({ error: "کلید API الزامی است برای این نوع ارائه‌دهنده" }, { status: 400 });
    }
    if (pt.needsBaseUrl && (typeof baseUrl !== "string" || !baseUrl.trim())) {
      return NextResponse.json({ error: "آدرس Base URL الزامی است برای این ارائه‌دهنده" }, { status: 400 });
    }
    let normalizedBaseUrl = defaultBaseUrl(type);
    if (baseUrl && typeof baseUrl === "string" && baseUrl.trim()) {
      const check = validateBaseUrl(baseUrl.trim());
      if (!check.ok) return NextResponse.json({ error: check.error }, { status: 400 });
      normalizedBaseUrl = check.url;
    }
    if (isGlobal) {
      const check = validateBaseUrl(normalizedBaseUrl || baseUrl || "");
      if (!check.ok) return NextResponse.json({ error: check.error || "Base URL ارائه‌دهنده معتبر نیست" }, { status: 400 });
      normalizedBaseUrl = check.url;
    } else if (normalizedBaseUrl) {
      const check = validateBaseUrl(normalizedBaseUrl);
      if (!check.ok) return NextResponse.json({ error: check.error }, { status: 400 });
      normalizedBaseUrl = check.url;
    }
    if (!isGlobal && tenantId) {
      const tenant = await db.tenant.findUnique({ where: { id: tenantId }, select: { id: true } });
      if (!tenant) return NextResponse.json({ error: "کسب‌وکار یافت نشد" }, { status: 404 });
    }
    const provider = await db.aiProvider.create({
      data: {
        tenantId: isGlobal ? null : tenantId,
        name: name.trim().slice(0, 200),
        type,
        apiKey: encryptSecret(typeof apiKey === "string" ? apiKey.trim() : ""),
        baseUrl: normalizedBaseUrl,
        model: typeof model === "string" && model.trim() ? model.trim().slice(0, 200) : pt.defaultModel,
        isActive: true,
        isGlobal: isGlobal || false,
      },
    });
    await writeAudit({
      req, actor: auth, tenantId: isGlobal ? null : tenantId,
      action: isSuperAdmin ? "admin.provider_created" : "owner.provider_created",
      targetType: "ai_provider", targetId: provider.id,
      after: { name: provider.name, type: provider.type, model: provider.model, baseUrl: provider.baseUrl, isGlobal: provider.isGlobal },
    });
    return NextResponse.json({ id: provider.id, name: provider.name, type: provider.type, model: provider.model, baseUrl: provider.baseUrl, isGlobal: provider.isGlobal }, { status: 201 });
  } catch (e) {
    return handleRouteError(e, "ai-providers POST");
  }
}
