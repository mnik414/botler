import { NextResponse } from "next/server";
import { db } from "@/lib/db";

// Minimal liveness/readiness probe for load balancers & Docker healthcheck.
// Detailed diagnostics are only exposed to authenticated admins (/api/admin/health).
export async function GET() {
  try {
    await db.$queryRaw`SELECT 1`;
    return NextResponse.json({ ok: true }, { status: 200, headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    console.error("[health] db check failed", e);
    return NextResponse.json({ ok: false }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
