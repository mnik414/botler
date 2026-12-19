// Invoice helpers: numbering, expiry, primary card selection, events.
import { db } from "@/lib/db";
import { randomBytes } from "node:crypto";

export function makeInvoiceNumber(now = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `BL-${y}${m}${d}-${randomBytes(3).toString("hex").toUpperCase()}`;
}

export async function uniqueInvoiceNumber(now = new Date()): Promise<string> {
  for (let i = 0; i < 8; i++) {
    const num = makeInvoiceNumber(now);
    const exists = await db.invoice.findUnique({ where: { invoiceNumber: num }, select: { id: true } });
    if (!exists) return num;
  }
  return `BL-${Date.now().toString(36).toUpperCase()}-${randomBytes(4).toString("hex").toUpperCase()}`;
}

export async function getPrimaryCard() {
  const primary = await db.paymentCard.findFirst({ where: { active: true, isPrimary: true }, orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }] });
  if (primary) return primary;
  return db.paymentCard.findFirst({ where: { active: true }, orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }] });
}

export function publicCard(card: any) {
  if (!card) return null;
  return {
    id: card.id,
    cardNumber: card.cardNumber,
    holderName: card.holderName,
    bankName: card.bankName || "",
    iban: card.iban || "",
    note: card.note || "",
  };
}

export async function addInvoiceEvent(invoiceId: string, type: string, opts: { actorRole?: string; actorId?: string; message?: string; metadata?: Record<string, any> } = {}) {
  try {
    await db.invoiceEvent.create({
      data: {
        invoiceId,
        type,
        actorRole: opts.actorRole || "system",
        actorId: opts.actorId || "",
        message: (opts.message || "").slice(0, 1000),
        metadataJson: JSON.stringify(opts.metadata || {}),
      },
    });
  } catch {}
}

// Auto-expire unpaid invoices (pending_payment / legacy pending) past expiresAt.
export async function expirePendingInvoices(now = new Date()): Promise<number> {
  const overdue = await db.invoice.findMany({
    where: {
      status: { in: ["pending_payment", "pending"] },
      expiresAt: { not: null, lte: now },
    },
    select: { id: true, tenantId: true, invoiceNumber: true },
    take: 500,
  });
  let expired = 0;
  for (const inv of overdue) {
    const updated = await db.invoice.updateMany({
      where: { id: inv.id, status: { in: ["pending_payment", "pending"] } },
      data: { status: "expired" },
    });
    if (updated.count === 1) {
      expired++;
      await addInvoiceEvent(inv.id, "expired", { message: "مهلت پرداخت فاکتور به پایان رسید." });
      await db.notification.create({
        data: {
          tenantId: inv.tenantId,
          type: "invoice_expired",
          title: "فاکتور منقضی شد",
          body: `مهلت پرداخت فاکتور ${inv.invoiceNumber || inv.id.slice(-8)} به پایان رسید.`,
          link: "/?view=dashboard",
        },
      }).catch(() => {});
    }
  }
  return expired;
}

// Lazy expiry for a single invoice on read.
export async function expireInvoiceIfOverdue(invoice: any, now = new Date()): Promise<any> {
  if (!invoice) return invoice;
  if ((invoice.status === "pending_payment" || invoice.status === "pending") && invoice.expiresAt && new Date(invoice.expiresAt).getTime() <= now.getTime()) {
    const updated = await db.invoice.updateMany({ where: { id: invoice.id, status: { in: ["pending_payment", "pending"] } }, data: { status: "expired" } });
    if (updated.count === 1) {
      await addInvoiceEvent(invoice.id, "expired", { message: "مهلت پرداخت فاکتور به پایان رسید." });
      return { ...invoice, status: "expired" };
    }
    const fresh = await db.invoice.findUnique({ where: { id: invoice.id } });
    return fresh || invoice;
  }
  return invoice;
}
