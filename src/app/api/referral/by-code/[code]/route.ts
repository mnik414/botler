import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { clientIp, rateLimit, tooManyRequests } from "@/lib/rate-limit";
import { REFERRAL_WELCOME_CREDITS, REFERRAL_COMMISSION_PERCENT } from "@/lib/referral";
import { handleRouteError } from "@/lib/http";

export async function GET(req: Request, { params }: { params: Promise<{ code: string }> }) {
  try {
    const limit = await rateLimit(`ref-code:${clientIp(req)}`, 30, 60_000);
    if (!limit.ok) return tooManyRequests(limit.retryAfterSec);
    const { code } = await params;
    if (!code || code.length > 32) return NextResponse.json({ error: "کد معرفی یافت نشد" }, { status: 404 });
    const referral = await db.referral.findUnique({
      where: { code: code.toUpperCase() },
      include: { tenant: { select: { name: true, slug: true, businessType: true, accentColor: true } } },
    });
    if (!referral) return NextResponse.json({ error: "کد معرفی یافت نشد" }, { status: 404 });
    return NextResponse.json({
      code: referral.code,
      rewardCredits: REFERRAL_WELCOME_CREDITS,
      commissionPercent: REFERRAL_COMMISSION_PERCENT,
      tenant: {
        name: referral.tenant.name,
        slug: referral.tenant.slug,
        businessType: referral.tenant.businessType,
        accentColor: referral.tenant.accentColor,
      },
    });
  } catch (e) {
    return handleRouteError(e, "referral/by-code");
  }
}
