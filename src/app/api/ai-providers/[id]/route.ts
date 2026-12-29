import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { forbidden, isResponse, requireRole } from "@/lib/auth";
import { PROVIDER_TYPES, validateBaseUrl } from "@/lib/llm-providers";
import { encryptSecret } from "@/lib/crypto";
import { parseJsonLimited, handleRouteError } from "@/lib/http";
import { writeAudit } from "@/lib/audit";
import { isDecisionModelName } from "@/lib/decision-models";

async function loadAccessible(req: Request, id: string) {
  const auth = await requireRole(req, ["super_admin", "business_owner"]);
  if (isResponse(auth)) return { response: auth };
  const { searchParams } = new URL(req.url);
  const queryTenantId = searchParams.get("tenantId");
  const provider = await db.aiProvider.findUnique({ where: { id } });
  if (!provider) return { response: NextResponse.json({ error: "not found" }, { status: 404 }) };
  if (auth.role === "business_owner") {
    if (provider.isGlobal || provider.tenantId !== auth.tenantId) return { response: forbidden("دسترسی به ارائه‌دهنده دیگران مجاز نیست") };
    if (queryTenantId && queryTenantId !== auth.tenantId) return { response: forbidden() };
  } else if (!provider.isGlobal && queryTenantId && provider.tenantId !== queryTenantId) {
    return { response: NextResponse.json({ error: "not found" }, { status: 404 }) };
  }
  return { auth, provider, queryTenantId };
}

export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const access = await loadAccessible(req, id);
    if (access.response) return access.response;
    const { auth, provider } = access as any;
    await db.agent.updateMany({ where: { aiProviderId: id }, data: { aiProviderId: null } });
    await db.agent.updateMany({ where: { decisionProviderId: id }, data: { decisionProviderId: null } });
    await db.aiProvider.delete({ where: { id } });
    await writeAudit({ req, actor: auth, tenantId: provider.tenantId, action: "provider_deleted", targetType: "ai_provider", targetId: id, before: { name: provider.name, type: provider.type, isGlobal: provider.isGlobal } });
    return NextResponse.json({ ok: true });
  } catch (e) {
    return handleRouteError(e, "ai-providers/[id] DELETE");
  }
}

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const access = await loadAccessible(req, id);
    if (access.response) return access.response;
    const { auth, provider, queryTenantId } = access as any;
    const body = await parseJsonLimited<any>(req, 16 * 1024);
    const isOwner = auth.role === "business_owner";
    const data: any = {};
    if (typeof body.name === "string" && body.name.trim()) data.name = body.name.trim().slice(0, 200);
    if (typeof body.apiKey === "string" && body.apiKey.trim()) data.apiKey = encryptSecret(body.apiKey.trim());
    if (typeof body.model === "string" && body.model.trim()) data.model = body.model.trim().slice(0, 200);
    if (typeof body.isActive === "boolean") data.isActive = body.isActive;
    if (typeof body.priority === "number" && Number.isFinite(body.priority) && !isOwner) data.priority = Math.round(body.priority);
    if (typeof body.isGlobal === "boolean") {
      if (isOwner && body.isGlobal) return forbidden("فقط مدیر پلتفرم می‌تواند ارائه‌دهنده سراسری بسازد");
      if (!isOwner) data.isGlobal = body.isGlobal;
    }
    if (typeof body.type === "string") {
      if (!PROVIDER_TYPES.some((p) => p.code === body.type)) return NextResponse.json({ error: "نوع ارائه‌دهنده نامعتبر است" }, { status: 400 });
      data.type = body.type;
    }
    if (typeof body.baseUrl === "string" && body.baseUrl.trim()) {
      const check = validateBaseUrl(body.baseUrl.trim());
      if (!check.ok) return NextResponse.json({ error: check.error }, { status: 400 });
      data.baseUrl = check.url;
    }

    if (body.activate === true) {
      const targetTenantId = queryTenantId || auth.tenantId;
      if (isOwner && targetTenantId !== auth.tenantId) return forbidden();
      if (!targetTenantId) return NextResponse.json({ error: "tenantId required" }, { status: 400 });
      const fresh = await db.aiProvider.findUnique({ where: { id } });
      if (!fresh?.isActive) return NextResponse.json({ error: "ارائه‌دهنده غیرفعال است؛ ابتدا آن را فعال کنید" }, { status: 400 });
      if (fresh && isDecisionModelName(fresh.model)) {
        return NextResponse.json({ error: "مدل تصمیم‌گیری برای پاسخ‌گویی متنی قابل استفاده نیست؛ آن را به‌عنوان «مدل تصمیم‌گیری» انتخاب کنید." }, { status: 400 });
      }
      await db.agent.updateMany({ where: { tenantId: targetTenantId }, data: { aiProviderId: id } });
      await writeAudit({ req, actor: auth, tenantId: targetTenantId, action: "provider_activated", targetType: "ai_provider", targetId: id });
      return NextResponse.json({ ok: true, active: true });
    }
    if (body.deactivate === true) {
      const targetTenantId = queryTenantId || auth.tenantId;
      if (isOwner && targetTenantId !== auth.tenantId) return forbidden();
      if (targetTenantId) {
        await db.agent.updateMany({ where: { tenantId: targetTenantId, aiProviderId: id }, data: { aiProviderId: null } });
        await writeAudit({ req, actor: auth, tenantId: targetTenantId, action: "provider_deactivated", targetType: "ai_provider", targetId: id });
      }
      return NextResponse.json({ ok: true, active: false });
    }

    if (Object.keys(data).length === 0) return NextResponse.json({ error: "تغییری ارسال نشد" }, { status: 400 });
    const updated = await db.aiProvider.update({ where: { id }, data });
    await writeAudit({
      req, actor: auth, tenantId: updated.tenantId,
      action: isOwner ? "owner.provider_updated" : "admin.provider_updated",
      targetType: "ai_provider", targetId: id,
      before: { name: provider.name, type: provider.type, model: provider.model, baseUrl: provider.baseUrl, isActive: provider.isActive },
      after: { name: updated.name, type: updated.type, model: updated.model, baseUrl: updated.baseUrl, isActive: updated.isActive },
    });
    return NextResponse.json({ id: updated.id, name: updated.name, type: updated.type, model: updated.model, baseUrl: updated.baseUrl, isGlobal: updated.isGlobal, isActive: updated.isActive });
  } catch (e) {
    return handleRouteError(e, "ai-providers/[id] PATCH");
  }
}
