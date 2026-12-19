import { NextResponse } from "next/server";
import { db } from "@/lib/db";

// Prometheus-compatible metrics endpoint. If METRICS_TOKEN is configured, require Bearer auth.
export async function GET(req: Request) {
  const token = process.env.METRICS_TOKEN;
  if (token) {
    const auth = req.headers.get("authorization") || "";
    if (auth !== `Bearer ${token}`) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const lines: string[] = [];
  const add = (name: string, value: number, help: string, labels = "") => {
    lines.push(`# HELP ${name} ${help}`);
    lines.push(`# TYPE ${name} gauge`);
    lines.push(`${name}${labels} ${value}`);
  };
  add("botler_uptime_seconds", Math.round(process.uptime()), "Process uptime in seconds");
  const mem = process.memoryUsage();
  add("botler_memory_rss_bytes", mem.rss, "Resident set size");
  add("botler_memory_heap_used_bytes", mem.heapUsed, "V8 heap used");
  try {
    const [tenants, convos, jobs, failedEvents, providers, alerts, failedJobs] = await Promise.all([
      db.tenant.count({ where: { status: "active", deletedAt: null } }),
      db.conversation.count(),
      db.ingestionJob.groupBy({ by: ["status"], _count: { _all: true } }),
      db.processedEvent.count({ where: { status: { in: ["failed", "dead"] } } }),
      db.aiProvider.groupBy({ by: ["healthState"], _count: { _all: true } }),
      db.alert.count({ where: { resolvedAt: null } }),
      db.ingestionJob.count({ where: { status: "failed" } }),
    ]);
    add("botler_active_tenants", tenants, "Active tenants");
    add("botler_conversations_total", convos, "Total conversations");
    add("botler_failed_webhook_events", failedEvents, "Failed webhook deliveries");
    add("botler_unresolved_alerts", alerts, "Unresolved admin alerts");
    add("botler_failed_jobs", failedJobs, "Permanently failed ingestion jobs");
    for (const j of jobs) add("botler_ingestion_jobs", j._count._all, "Ingestion jobs by status", `{status="${j.status}"}`);
    for (const p of providers) add("botler_ai_providers", p._count._all, "AI providers by health", `{health="${p.healthState}"}`);
  } catch (e) {
    add("botler_db_up", 0, "Database reachable");
  }
  return new NextResponse(lines.join("\n") + "\n", { headers: { "Content-Type": "text/plain; version=0.0.4; charset=utf-8", "Cache-Control": "no-store" } });
}
