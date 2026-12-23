import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { isResponse, requireTenant, requireTenantOwner } from "@/lib/auth";
import { parseJsonLimited, handleRouteError } from "@/lib/http";
import { parseFlowDefinition, validateFlowDefinition } from "@/lib/flow-definition";

const FAQ_READY = { in: ["ready", "succeeded"] };

// GET /api/flows?tenantId= — guided flows + FAQ items for the owner builder.
export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const auth = await requireTenant(req, searchParams.get("tenantId"));
    if (isResponse(auth)) return auth;
    const [flows, faqs] = await Promise.all([
      db.chatFlow.findMany({ where: { tenantId: auth.tenantId }, orderBy: [{ isActive: "desc" }, { updatedAt: "desc" }], take: 30 }),
      db.knowledgeItem.findMany({
        where: { tenantId: auth.tenantId, type: "faq", status: FAQ_READY },
        select: { id: true, title: true, question: true, isPinned: true, pinOrder: true, createdAt: true },
        orderBy: [{ isPinned: "desc" }, { pinOrder: "asc" }, { createdAt: "desc" }],
        take: 60,
      }),
    ]);
    return NextResponse.json({
      flows: flows.map((f) => ({
        id: f.id,
        name: f.name,
        isActive: f.isActive,
        nodesJson: f.nodesJson,
        definition: parseFlowDefinition(f.nodesJson),
        createdAt: f.createdAt,
        updatedAt: f.updatedAt,
      })),
      faqs,
    });
  } catch (e) {
    return handleRouteError(e, "flows GET");
  }
}

// POST /api/flows — create a guided start flow.
export async function POST(req: Request) {
  try {
    const body = await parseJsonLimited<any>(req, 64 * 1024);
    const auth = await requireTenantOwner(req, body.tenantId);
    if (isResponse(auth)) return auth;
    const existingCount = await db.chatFlow.count({ where: { tenantId: auth.tenantId } });
    if (existingCount >= 20) return NextResponse.json({ error: "حداکثر ۲۰ مسیر گفتگو مجاز است" }, { status: 400 });
    const validated = validateFlowDefinition(body.definition ?? body.nodes ?? body.nodesJson);
    if (!validated.ok) return NextResponse.json({ error: validated.error }, { status: 400 });
    const name = typeof body.name === "string" && body.name.trim() ? body.name.trim().slice(0, 120) : "مسیر گفتگو";
    const isActive = !!body.isActive;
    const flow = await db.$transaction(async (tx) => {
      if (isActive) await tx.chatFlow.updateMany({ where: { tenantId: auth.tenantId, isActive: true }, data: { isActive: false } });
      return tx.chatFlow.create({
        data: { tenantId: auth.tenantId, name, isActive, nodesJson: JSON.stringify(validated.definition) },
      });
    });
    return NextResponse.json({ id: flow.id, name: flow.name, isActive: flow.isActive, definition: validated.definition, createdAt: flow.createdAt, updatedAt: flow.updatedAt }, { status: 201 });
  } catch (e) {
    return handleRouteError(e, "flows POST");
  }
}
