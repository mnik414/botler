import { NextResponse } from "next/server";
import fs from "node:fs";
import path from "node:path";
import { db } from "@/lib/db";
import { isResponse, requireRole } from "@/lib/auth";
import { handleRouteError } from "@/lib/http";
import { getPlatformSettings } from "@/lib/config";

export async function GET(req: Request) {
  try {
    const auth = await requireRole(req, ["super_admin"]);
    if (isResponse(auth)) return auth;

    const started = performance.now();
    let dbUp = false;
    let migrations = 0;
    try {
      await db.$queryRaw`SELECT 1`;
      dbUp = true;
      const m = await db.$queryRaw<{ count: bigint }[]>`SELECT COUNT(*) as count FROM _prisma_migrations WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL`;
      migrations = Number(m?.[0]?.count || 0);
    } catch {}
    const dbLatencyMs = Number((performance.now() - started).toFixed(2));

    const [jobGroups, failedEvents, providers, channelGroups, alerts, settings, recentFailedJobs] = await Promise.all([
      db.ingestionJob.groupBy({ by: ["status"], _count: { _all: true } }),
      db.processedEvent.count({ where: { status: { in: ["failed", "dead"] } } }),
      db.aiProvider.findMany({
        orderBy: [{ healthState: "desc" }, { createdAt: "desc" }],
        select: { id: true, name: true, type: true, model: true, isActive: true, isGlobal: true, healthState: true, failureCount: true, circuitOpenUntil: true, lastError: true, lastTestedAt: true, lastTestOk: true, tenant: { select: { name: true } } },
        take: 100,
      }),
      db.channelConnection.groupBy({ by: ["status"], _count: { _all: true } }),
      db.alert.findMany({ where: { resolvedAt: null }, orderBy: { createdAt: "desc" }, take: 50 }),
      getPlatformSettings(),
      db.ingestionJob.findMany({ where: { status: "failed" }, orderBy: { finishedAt: "desc" }, take: 10, select: { id: true, tenantId: true, type: true, sourceName: true, errorMessage: true, finishedAt: true, attempts: true } }),
    ]);

    const jobCounts: Record<string, number> = { queued: 0, processing: 0, succeeded: 0, failed: 0 };
    for (const g of jobGroups) jobCounts[g.status] = g._count._all;
    const channelCounts: Record<string, number> = {};
    for (const g of channelGroups) channelCounts[g.status] = g._count._all;

    let disk: any = null;
    try {
      const st: any = (fs as any).statfsSync ? (fs as any).statfsSync(process.cwd()) : null;
      if (st) disk = { totalBytes: Number(st.bsize) * Number(st.blocks), freeBytes: Number(st.bsize) * Number(st.bavail) };
    } catch {}

    let version = "unknown";
    try {
      const pkg = JSON.parse(fs.readFileSync(path.join(process.cwd(), "package.json"), "utf8"));
      version = pkg.version || "unknown";
    } catch {}

    const activeProviders = providers.filter((p) => p.isActive);
    const healthyProviders = activeProviders.filter((p) => p.healthState === "healthy").length;
    const downProviders = activeProviders.filter((p) => p.healthState === "down").length;
    const criticalAlerts = alerts.filter((a) => a.severity === "critical").length;
    const degraded = !dbUp || jobCounts.failed > 0 || failedEvents > 0 || downProviders > 0 || criticalAlerts > 0 || (activeProviders.length > 0 && healthyProviders === 0);
    const status = !dbUp ? "down" : degraded ? "degraded" : "ok";

    return NextResponse.json({
      status,
      time: new Date().toISOString(),
      uptimeSec: Math.round(process.uptime()),
      version,
      db: { up: dbUp, latencyMs: dbLatencyMs, migrations },
      queues: { ingestion: jobCounts, failedWebhookEvents: failedEvents },
      providers: providers.map((p) => ({ ...p, circuitOpen: !!p.circuitOpenUntil && p.circuitOpenUntil.getTime() > Date.now() })),
      channels: channelCounts,
      alerts,
      recentFailedJobs,
      disk,
      memory: process.memoryUsage(),
      config: {
        defaultAiProviderId: settings.defaultAiProviderId,
        embeddingProviderId: settings.embeddingProviderId,
        features: settings.featureFlags,
      },
    });
  } catch (e) {
    return handleRouteError(e, "admin/health");
  }
}
