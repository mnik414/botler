import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { isResponse, requireRole } from "@/lib/auth";
import { parseJsonLimited, handleRouteError } from "@/lib/http";
import { normalizePlanInput, serializePlan } from "@/lib/plan-admin";
import { getPlatformSettings } from "@/lib/config";
import { writeAudit } from "@/lib/audit";

// GET /api/admin/plans — all plans (including inactive/archived) + subscriber counts
export async function GET(req: Request) {
  try {
    const auth = await requireRole(req, ["super_admin"]);
    if (isResponse(auth)) return auth;
    const [plans, settings] = await Promise.all([
      db.plan.findMany({
        orderBy: [{ sortOrder: "asc" }, { priceMonthly: "asc" }],
        include: { _count: { select: { tenants: true, subscriptions: true, invoices: true } } },
      }),
      getPlatformSettings(),
    ]);
    return NextResponse.json({ plans: plans.map(serializePlan), currency: settings.currency });
  } catch (e) {
    return handleRouteError(e, "admin/plans GET");
  }
}

// POST /api/admin/plans — create a new plan
export async function POST(req: Request) {
  try {
    const auth = await requireRole(req, ["super_admin"]);
    if (isResponse(auth)) return auth;
    const body = await parseJsonLimited<any>(req, 64 * 1024);
    const { data, error } = normalizePlanInput(body, false);
    if (error || !data) return NextResponse.json({ error: error || "اطلاعات نامعتبر است" }, { status: 400 });
    const slug = data.slug!;
    const code = data.code || slug;
    const dup = await db.plan.findFirst({ where: { OR: [{ slug }, { code }] }, select: { id: true } });
    if (dup) return NextResponse.json({ error: "پلنی با این اسلاگ یا کد قبلاً وجود دارد" }, { status: 409 });
    const maxSort = await db.plan.aggregate({ _max: { sortOrder: true } });
    const plan = await db.plan.create({
      data: {
        code,
        slug,
        name: data.name!,
        nameEn: data.nameEn || "",
        description: data.description!,
        priceMonthly: data.priceMonthly!,
        originalPrice: data.originalPrice ?? null,
        billingPeriod: data.billingPeriod || "monthly",
        customPeriodDays: data.customPeriodDays ?? null,
        trialEnabled: !!data.trialEnabled,
        isActive: data.isActive !== false,
        isPublic: data.isPublic !== false,
        selfServe: data.selfServe !== false,
        popular: !!data.popular,
        sortOrder: data.sortOrder ?? (maxSort._max.sortOrder ?? 0) + 10,
        ctaText: data.ctaText || "خرید پلن",
        messageLimit: data.messageLimit ?? -1,
        conversationLimit: data.conversationLimit ?? -1,
        voiceMinutes: data.voiceMinutes ?? -1,
        tokenLimit: data.tokenLimit ?? -1,
        knowledgeItemsLimit: data.knowledgeItemsLimit ?? -1,
        knowledgeStorageMb: data.knowledgeStorageMb ?? -1,
        channelsLimit: data.channelsLimit ?? -1,
        operatorsLimit: data.operatorsLimit ?? -1,
        domainsLimit: data.domainsLimit ?? -1,
        uploadSizeMb: data.uploadSizeMb ?? -1,
        featuresJson: data.featuresJson || "[]",
        featureFlagsJson: data.featureFlagsJson || "{}",
      },
    });
    await writeAudit({ req, actor: auth, action: "admin.plan_created", targetType: "plan", targetId: plan.id, after: serializePlan(plan) });
    return NextResponse.json({ ok: true, plan: serializePlan(plan) }, { status: 201 });
  } catch (e: any) {
    if (e?.code === "P2002") return NextResponse.json({ error: "پلنی با این اسلاگ یا کد قبلاً وجود دارد" }, { status: 409 });
    return handleRouteError(e, "admin/plans POST");
  }
}
