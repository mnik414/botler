import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { isResponse, requireRole } from "@/lib/auth";
import { parseJsonLimited, handleRouteError } from "@/lib/http";
import { getPlatformSettings } from "@/lib/config";
import { cardForAudit, fixPrimaryCard, normalizeCardInput, serializeCard } from "@/lib/payment-card-admin";
import { writeAudit } from "@/lib/audit";

// GET /api/admin/payment-cards — cards + card-to-card settings
export async function GET(req: Request) {
  try {
    const auth = await requireRole(req, ["super_admin"]);
    if (isResponse(auth)) return auth;
    const [cards, settings] = await Promise.all([
      db.paymentCard.findMany({ orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }] }),
      getPlatformSettings(),
    ]);
    return NextResponse.json({
      cards: cards.map(serializeCard),
      settings: {
        paymentInstructions: settings.paymentInstructions,
        currency: settings.currency,
        invoiceExpiryHours: settings.invoiceExpiryHours,
        receiptMaxSizeMb: settings.receiptMaxSizeMb,
        taxRate: settings.taxRate,
      },
    });
  } catch (e) {
    return handleRouteError(e, "admin/payment-cards GET");
  }
}

// POST /api/admin/payment-cards — add a bank card
export async function POST(req: Request) {
  try {
    const auth = await requireRole(req, ["super_admin"]);
    if (isResponse(auth)) return auth;
    const body = await parseJsonLimited<any>(req, 16 * 1024);
    const { data, error } = normalizeCardInput(body, false);
    if (error || !data) return NextResponse.json({ error: error || "اطلاعات کارت نامعتبر است" }, { status: 400 });
    const existingCount = await db.paymentCard.count();
    const active = data.active !== false;
    const wantPrimary = data.isPrimary === true;
    const card = await db.$transaction(async (tx) => {
      if (wantPrimary) await tx.paymentCard.updateMany({ where: { isPrimary: true }, data: { isPrimary: false } });
      const created = await tx.paymentCard.create({
        data: {
          cardNumber: data.cardNumber!,
          holderName: data.holderName!,
          bankName: data.bankName || "",
          iban: data.iban || "",
          active,
          isPrimary: wantPrimary || (existingCount === 0 && active),
          sortOrder: data.sortOrder ?? existingCount + 1,
          note: data.note || "",
        },
      });
      await fixPrimaryCard(tx, created.isPrimary ? created.id : undefined);
      return tx.paymentCard.findUniqueOrThrow({ where: { id: created.id } });
    });
    await writeAudit({ req, actor: auth, action: "admin.payment_card_created", targetType: "payment_card", targetId: card.id, after: cardForAudit(card) });
    return NextResponse.json({ ok: true, card: serializeCard(card) }, { status: 201 });
  } catch (e) {
    return handleRouteError(e, "admin/payment-cards POST");
  }
}
