import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { isResponse, requireTenantOwner } from "@/lib/auth";
import { parseJsonLimited, handleRouteError } from "@/lib/http";

const FAQ_READY = { in: ["ready", "succeeded"] };

// PATCH /api/flows/faq-buttons — choose & order FAQ buttons shown at chat start.
export async function PATCH(req: Request) {
  try {
    const body = await parseJsonLimited<any>(req, 16 * 1024);
    const auth = await requireTenantOwner(req, body.tenantId);
    if (isResponse(auth)) return auth;
    const rawIds: unknown[] = Array.isArray(body.faqIds) ? body.faqIds : [];
    const cleanIds: string[] = rawIds
      .filter((x): x is string => typeof x === "string" && !!x.trim())
      .map((x) => x.trim());
    const faqIds = Array.from(new Set<string>(cleanIds)).slice(0, 8);
    const faqs = await db.knowledgeItem.findMany({
      where: { tenantId: auth.tenantId, type: "faq", status: FAQ_READY },
      select: { id: true },
    });
    const validIds = new Set(faqs.map((f) => f.id));
    if (faqIds.some((id: string) => !validIds.has(id))) {
      return NextResponse.json({ error: "برخی سوالات انتخاب‌شده یافت نشدند" }, { status: 400 });
    }
    await db.$transaction(async (tx) => {
      await tx.knowledgeItem.updateMany({
        where: { tenantId: auth.tenantId, type: "faq" },
        data: { isPinned: false, pinOrder: 0 },
      });
      for (let i = 0; i < faqIds.length; i++) {
        await tx.knowledgeItem.update({ where: { id: faqIds[i] }, data: { isPinned: true, pinOrder: i } });
      }
    });
    return NextResponse.json({ ok: true, faqIds });
  } catch (e) {
    return handleRouteError(e, "flows/faq-buttons PATCH");
  }
}
