import { NextResponse } from "next/server";
import { getPushPublicConfig } from "@/lib/push";

export const dynamic = "force-dynamic";

// Public VAPID configuration needed by the browser to create a push subscription.
export async function GET() {
  const config = await getPushPublicConfig();
  return NextResponse.json(config, { headers: { "Cache-Control": "no-store" } });
}
