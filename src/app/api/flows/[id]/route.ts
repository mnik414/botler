import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { isResponse, requireTenantOwner } from "@/lib/auth";
import { parseJsonLimited, handleRouteError } from "@/lib/http";
import { parseFlowDefinition, validateFlowDefinition } from "@/lib/flow-definition";

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const body = await parseJsonLimited<any>(req, 64 * 1024);
    const auth = await requireTenantOwner(req, body.tenantId);
    if (isResponse(auth)) return auth;
    const existing = await db.chatFlow.findFirst({ where: { id, tenantId: auth.tenantId } });
    if (!existing) return NextResponse.json({ error: "مسیر گفتگو یافت نشد" }, { status: 404 });

    const data: any = {};
    if (typeof body.name === "string" && body.name.trim()) data.name = body.name.trim().slice(0, 120);
    if (body.definition !== undefined || body.nodes !== undefined || body.nodesJson !== undefined) {
      const validated = validateFlowDefinition(body.definition ?? body.nodes ?? body.nodesJson);
      if (!validated.ok) return NextResponse.json({ error: validated.error }, { status: 400 });
      data.nodesJson = JSON.stringify(validated.definition);
    }
    const wantsActive = typeof body.isActive === "boolean" ? body.isActive : null;
    if (wantsActive !== null) data.isActive = wantsActive;

    const flow = await db.$transaction(async (tx) => {
      if (wantsActive === true) await tx.chatFlow.updateMany({ where: { tenantId: auth.tenantId, isActive: true, id: { not: id } }, data: { isActive: false } });
      return tx.chatFlow.update({ where: { id }, data });
    });
    return NextResponse.json({
      id: flow.id,
      name: flow.name,
      isActive: flow.isActive,
      nodesJson: flow.nodesJson,
      definition: parseFlowDefinition(flow.nodesJson),
      createdAt: flow.createdAt,
      updatedAt: flow.updatedAt,
    });
  } catch (e) {
    return handleRouteError(e, "flows PATCH");
  }
}

export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const { searchParams } = new URL(req.url);
    const auth = await requireTenantOwner(req, searchParams.get("tenantId"));
    if (isResponse(auth)) return auth;
    const existing = await db.chatFlow.findFirst({ where: { id, tenantId: auth.tenantId }, select: { id: true } });
    if (!existing) return NextResponse.json({ error: "not found" }, { status: 404 });
    await db.chatFlow.delete({ where: { id } });
    return NextResponse.json({ ok: true });
  } catch (e) {
    return handleRouteError(e, "flows DELETE");
  }
}
