import { NextResponse } from "next/server";
import { db } from "@/lib/db";

// Readiness probe with degraded-state reporting (no sensitive details).
export async function GET() {
  let dbUp = false;
  let queueFailed = 0;
  let queueBacklog = 0;
  let migrations = 0;
  try {
    await db.$queryRaw`SELECT 1`;
    dbUp = true;
    const m = await db.$queryRaw<{ count: bigint }[]>`SELECT COUNT(*) as count FROM _prisma_migrations WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL`;
    migrations = Number(m?.[0]?.count || 0);
    const [failed, backlog] = await Promise.all([
      db.ingestionJob.count({ where: { status: "failed" } }),
      db.ingestionJob.count({ where: { status: { in: ["queued", "processing"] } } }),
    ]);
    queueFailed = failed;
    queueBacklog = backlog;
  } catch {}
  const checks = {
    db: dbUp && migrations > 0 ? "ok" : dbUp ? "degraded" : "down",
    migrations: migrations > 0 ? "ok" : "down",
    queue: queueFailed > 0 ? "degraded" : queueBacklog > 50 ? "degraded" : "ok",
  };
  const status = !dbUp || migrations === 0 ? "down" : Object.values(checks).some((v) => v === "degraded") ? "degraded" : "ok";
  return NextResponse.json({ status, checks, time: new Date().toISOString() }, { status: status === "down" ? 503 : 200, headers: { "Cache-Control": "no-store" } });
}
