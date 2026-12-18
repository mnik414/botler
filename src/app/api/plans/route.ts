import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { handleRouteError } from "@/lib/http";

export async function GET() {
  try {
    const plans = await db.plan.findMany({ orderBy: { priceMonthly: "asc" } });
    return NextResponse.json(
      plans.map((p) => {
        let features: string[] = [];
        try {
          const parsed = JSON.parse(p.featuresJson);
          if (Array.isArray(parsed)) features = parsed.filter((f: unknown) => typeof f === "string");
        } catch {}
        return {
          id: p.id, code: p.code, name: p.name, description: p.description, priceMonthly: p.priceMonthly,
          messageLimit: p.messageLimit, conversationLimit: p.conversationLimit, voiceMinutes: p.voiceMinutes,
          tokenLimit: p.tokenLimit, features, popular: p.popular,
        };
      })
    );
  } catch (e) {
    return handleRouteError(e, "plans");
  }
}
