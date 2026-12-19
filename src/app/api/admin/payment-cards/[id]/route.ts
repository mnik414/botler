import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { isResponse, requireRole } from "@/lib/auth";
import { parseJsonLimited, handleRouteError } from "@/lib/http";
import { cardForAudit, fixPrimaryCard, normalizeCardInput, serializeCard } from "@/lib/payment-card-admin";
import { writeAudit } from "@/lib/audit";

// PATCH /api/admin/payment-cards/[id]
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const auth = await requireRole(req, ["super_admin"]);
    if (isResponse(auth)) return auth;
    const { id } = await params;
    const existing = await db.paymentCard.findUnique({ where: { id } });
    if (!existing) return NextResponse.json({ error: "کارت یافت نشد" }, { status: 404 });
    const body = await parseJsonLimited<any>(req, 16 * 1024);
    const { data, error } = normalizeCardInput(body, true);
    if (error || !data) return NextResponse.json({ error: error || "اطلاعات کارت نامعتبر است" }, { status: 400 });
    const mergedActive = data.active !== undefined ? data.active : existing.active;
    if (data.isPrimary === true && !mergedActive) {
      return NextResponse.json({ error: "کارت غیرفعال نمی‌تواند کارت اصلی باشد" }, { status: 400 });
    }
    const card = await db.$transaction(async (tx) => {
      if (data.isPrimary === true) await tx.paymentCard.updateMany({ where: { isPrimary: true, id: { not: id } }, data: { isPrimary: false } });
      const updated = await tx.paymentCard.update({
        where: { id },
        data: {
          ...(data.cardNumber !== undefined ? { cardNumber: data.cardNumber } : {}),
          ...(data.holderName !== undefined ? { holderName: data.holderName } : {}),
          ...(data.bankName !== undefined ? { bankName: data.bankName } : {}),
          ...(data.iban !== undefined ? { iban: data.iban } : {}),
          ...(data.active !== undefined ? { active: data.active } : {}),
          ...(data.isPrimary !== undefined ? { isPrimary: data.isPrimary } : {}),
          ...(data.sortOrder !== undefined ? { sortOrder: data.sortOrder } : {}),
          ...(data.note !== undefined ? { note: data.note } : {}),
        },
      });
      await fixPrimaryCard(tx, updated.isPrimary && updated.active ? updated.id : undefined);
      return tx.paymentCard.findUniqueOrThrow({ where: { id } });
    });
    await writeAudit({
      req, actor: auth, action: "admin.payment_card_updated", targetType: "payment_card", targetId: id,
      before: cardForAudit(existing), after: cardForAudit(card),
    });
    return NextResponse.json({ ok: true, card: serializeCard(card) });
  } catch (e) {
    return handleRouteError(e, "admin/payment-cards/[id] PATCH");
  }
}

// DELETE /api/admin/payment-cards/[id]
export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const auth = await requireRole(req, ["super_admin"]);
    if (isResponse(auth)) return auth;
    const { id } = await params;
    const existing = await db.paymentCard.findUnique({ where: { id } });
    if (!existing) return NextResponse.json({ error: "کارت یافت نشد" }, { status: 404 });
    await db.$transaction(async (tx) => {
      await tx.paymentCard.delete({ where: { id } });
      await fixPrimaryCard(tx);
    });
    await writeAudit({ req, actor: auth, action: "admin.payment_card_deleted", targetType: "payment_card", targetId: id, before: cardForAudit(existing) });
    return NextResponse.json({ ok: true });
  } catch (e) {
    return handleRouteError(e, "admin/payment-cards/[id] DELETE");
  }
}
