import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { forbidden, isResponse, requireRole } from "@/lib/auth";
import { testProvider, PROVIDER_TYPES, defaultBaseUrl, validateBaseUrl, type AiProviderConfig } from "@/lib/llm-providers";
import { testDecisionProvider } from "@/lib/decision-provider";
import { isDecisionModelName } from "@/lib/decision-models";
import { decryptSecret } from "@/lib/crypto";
import { clientIp, rateLimit, tooManyRequests } from "@/lib/rate-limit";
import { parseJsonLimited, handleRouteError } from "@/lib/http";

export async function POST(req: Request) {
  try {
    const auth = await requireRole(req, ["super_admin", "business_owner"]);
    if (isResponse(auth)) return auth;
    const rl = await rateLimit(`ai-test:${clientIp(req)}:${auth.id}`, 20, 60_000);
    if (!rl.ok) return tooManyRequests(rl.retryAfterSec);
    const body = await parseJsonLimited<any>(req, 16 * 1024);
    const isOwner = auth.role === "business_owner";
    let config: AiProviderConfig;
    let savedProviderId: string | null = null;

    if (typeof body.providerId === "string" && body.providerId) {
      const provider = await db.aiProvider.findUnique({ where: { id: body.providerId } });
      if (!provider) return NextResponse.json({ ok: false, error: "ارائه‌دهنده یافت نشد" }, { status: 404 });
      if (isOwner && (provider.isGlobal || provider.tenantId !== auth.tenantId)) return forbidden("تست ارائه‌دهنده دیگران مجاز نیست");
      if (!isOwner && body.tenantId && !provider.isGlobal && provider.tenantId !== body.tenantId) {
        return NextResponse.json({ ok: false, error: "ارائه‌دهنده یافت نشد" }, { status: 404 });
      }
      // Allow testing edited (unsaved) values merged with the stored secret.
      const type = typeof body.type === "string" && PROVIDER_TYPES.some((p) => p.code === body.type) ? body.type : provider.type;
      let baseUrl = provider.baseUrl;
      if (typeof body.baseUrl === "string" && body.baseUrl.trim()) {
        const check = validateBaseUrl(body.baseUrl.trim());
        if (!check.ok) return NextResponse.json({ ok: false, error: check.error }, { status: 400 });
        baseUrl = check.url;
      }
      const apiKey = typeof body.apiKey === "string" && body.apiKey.trim() ? body.apiKey.trim() : decryptSecret(provider.apiKey);
      config = {
        id: provider.id,
        type: type as AiProviderConfig["type"],
        apiKey,
        baseUrl: baseUrl || defaultBaseUrl(type),
        model: typeof body.model === "string" && body.model.trim() ? body.model.trim() : provider.model,
      };
      const finalCheck = validateBaseUrl(config.baseUrl || defaultBaseUrl(type));
      if (!finalCheck.ok) return NextResponse.json({ ok: false, error: finalCheck.error }, { status: 400 });
      config.baseUrl = finalCheck.url;
      savedProviderId = provider.id;
    } else if (typeof body.type === "string" && (typeof body.apiKey === "string" || body.type === "ollama")) {
      const pt = PROVIDER_TYPES.find((p) => p.code === body.type);
      if (!pt) return NextResponse.json({ ok: false, error: "نوع ارائه‌دهنده نامعتبر است" }, { status: 400 });
      if (pt.needsKey && (!body.apiKey || typeof body.apiKey !== "string")) return NextResponse.json({ ok: false, error: "کلید API الزامی است" }, { status: 400 });
      const baseUrl = typeof body.baseUrl === "string" && body.baseUrl.trim() ? body.baseUrl.trim() : defaultBaseUrl(body.type);
      const check = validateBaseUrl(baseUrl);
      if (!check.ok) return NextResponse.json({ ok: false, error: check.error }, { status: 400 });
      config = {
        id: "test",
        type: body.type as AiProviderConfig["type"],
        apiKey: typeof body.apiKey === "string" ? body.apiKey.trim() : "",
        baseUrl: check.url,
        model: typeof body.model === "string" && body.model.trim() ? body.model.trim() : pt.defaultModel,
      };
    } else {
      return NextResponse.json({ ok: false, error: "لطفاً providerId یا type+apiKey را ارسال کنید" }, { status: 400 });
    }

    const result = isDecisionModelName(config.model)
      ? await testDecisionProvider({ ...config, id: savedProviderId || "test" })
      : await testProvider(config);
    if (savedProviderId) {
      await db.aiProvider.update({
        where: { id: savedProviderId },
        data: { lastTestedAt: new Date(), lastTestOk: result.ok, healthState: result.ok ? "healthy" : "degraded", lastError: result.ok ? "" : (result.error || "").slice(0, 500), ...(result.ok ? { failureCount: 0, circuitOpenUntil: null } : {}) },
      }).catch(() => {});
    }
    return NextResponse.json(result);
  } catch (e) {
    return handleRouteError(e, "ai-providers/test");
  }
}
