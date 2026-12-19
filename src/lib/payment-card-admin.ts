// Validation + audit masking for admin-managed bank cards.
import { findForbiddenCardKeys, ibanValid, luhnValid, maskCardNumber, normalizeCardNumber, normalizeIban } from "@/lib/payment-cards";

export interface CardWriteData {
  cardNumber?: string;
  holderName?: string;
  bankName?: string;
  iban?: string;
  active?: boolean;
  isPrimary?: boolean;
  sortOrder?: number;
  note?: string;
}

export function normalizeCardInput(body: any, partial: boolean): { data?: CardWriteData; error?: string } {
  if (!body || typeof body !== "object" || Array.isArray(body)) return { error: "بدنه درخواست نامعتبر است" };
  const forbidden = findForbiddenCardKeys(body);
  if (forbidden.length) {
    return { error: "ذخیره CVV2، تاریخ انقضا، رمز کارت یا کد یک‌بارمصرف مجاز نیست. فقط شماره کارت، نام دارنده، بانک و شبا را وارد کنید." };
  }
  const has = (k: string) => Object.prototype.hasOwnProperty.call(body, k);
  const data: CardWriteData = {};

  if (has("cardNumber") || !partial) {
    const raw = typeof body.cardNumber === "string" ? body.cardNumber : "";
    const num = normalizeCardNumber(raw);
    if (!luhnValid(num)) return { error: "شماره کارت باید ۱۶ رقم معتبر (تأییدشده با الگوریتم Luhn) باشد" };
    data.cardNumber = num;
  }
  if (has("holderName") || !partial) {
    const v = typeof body.holderName === "string" ? body.holderName.trim() : "";
    if (v.length < 2 || v.length > 120) return { error: "نام دارنده کارت باید بین ۲ تا ۱۲۰ کاراکتر باشد" };
    data.holderName = v;
  }
  if (has("bankName")) {
    const v = typeof body.bankName === "string" ? body.bankName.trim() : "";
    if (v.length > 100) return { error: "نام بانک حداکثر ۱۰۰ کاراکتر است" };
    data.bankName = v;
  }
  if (has("iban")) {
    const raw = typeof body.iban === "string" ? body.iban.trim() : "";
    if (!raw) data.iban = "";
    else {
      const iban = normalizeIban(raw);
      if (!ibanValid(iban)) return { error: "شماره شبا نامعتبر است (قالب IR و ۲۴ رقم با اعتبارسنجی MOD-97)" };
      data.iban = iban;
    }
  }
  if (has("active")) data.active = !!body.active;
  if (has("isPrimary")) data.isPrimary = !!body.isPrimary;
  if (has("sortOrder")) {
    const n = Number(body.sortOrder);
    if (!Number.isFinite(n)) return { error: "ترتیب نمایش نامعتبر است" };
    data.sortOrder = Math.round(n);
  }
  if (has("note")) {
    const v = typeof body.note === "string" ? body.note.trim() : "";
    if (v.length > 300) return { error: "یادداشت حداکثر ۳۰۰ کاراکتر است" };
    data.note = v;
  }
  if (data.isPrimary === true && data.active === false) {
    return { error: "کارت غیرفعال نمی‌تواند کارت اصلی باشد" };
  }
  return { data };
}

export function cardForAudit(card: any) {
  if (!card) return card;
  const { cardNumber, iban, ...rest } = card;
  return { ...rest, cardNumber: maskCardNumber(cardNumber || ""), iban: iban ? `${String(iban).slice(0, 4)}••••${String(iban).slice(-4)}` : "" };
}

export function serializeCard(card: any) {
  return {
    id: card.id,
    cardNumber: card.cardNumber,
    holderName: card.holderName,
    bankName: card.bankName,
    iban: card.iban,
    active: card.active,
    isPrimary: card.isPrimary,
    sortOrder: card.sortOrder,
    note: card.note,
    createdAt: card.createdAt,
    updatedAt: card.updatedAt,
  };
}

// Ensure there is exactly one primary active card whenever active cards exist.
export async function fixPrimaryCard(tx: any, preferredId?: string) {
  const active = await tx.paymentCard.findMany({ where: { active: true }, orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }] });
  if (!active.length) {
    await tx.paymentCard.updateMany({ where: { isPrimary: true }, data: { isPrimary: false } });
    return;
  }
  const preferred = preferredId ? active.find((c: any) => c.id === preferredId) : null;
  const currentPrimary = active.find((c: any) => c.isPrimary);
  const chosen = preferred || currentPrimary || active[0];
  const primaries = active.filter((c: any) => c.isPrimary);
  if (primaries.length === 1 && primaries[0].id === chosen.id) return;
  await tx.paymentCard.updateMany({ where: { isPrimary: true }, data: { isPrimary: false } });
  await tx.paymentCard.update({ where: { id: chosen.id }, data: { isPrimary: true } });
}
