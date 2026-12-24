import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { handleRouteError } from "@/lib/http";
import { getPlatformSettings } from "@/lib/config";

// GET /api/public/settings — non-sensitive public platform display settings
export async function GET() {
  try {
    const [settings, primaryCard] = await Promise.all([
      getPlatformSettings(),
      db.paymentCard.findFirst({ where: { active: true, isPrimary: true }, orderBy: { sortOrder: "asc" } }),
    ]);
    return NextResponse.json({
      platformName: settings.platformName,
      supportEmail: settings.supportEmail,
      currency: settings.currency,
      trialDays: settings.trialDays,
      verifiedTrialDays: settings.verifiedTrialDays,
      paymentInstructions: settings.paymentInstructions,
      receiptMaxSizeMb: settings.receiptMaxSizeMb,
      invoiceExpiryHours: settings.invoiceExpiryHours,
      taxRate: settings.taxRate,
      primaryCard: primaryCard ? {
        cardNumber: primaryCard.cardNumber,
        holderName: primaryCard.holderName,
        bankName: primaryCard.bankName,
        iban: primaryCard.iban,
        note: primaryCard.note,
      } : null,
    });
  } catch (e) {
    return handleRouteError(e, "public/settings");
  }
}
