// Next.js instrumentation hook — runs once per server process before serving
// requests: env validation, SQLite pragmas, background worker scheduling.
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;

  const { validateEnv } = await import("@/lib/env");
  validateEnv();

  if (process.env.DATABASE_URL?.startsWith("file:")) {
    const { initSqlite } = await import("@/lib/db");
    await initSqlite();
  }

  // Background pipelines (safe no-op if already scheduled / on edge).
  try {
    const { scheduleWorker, processQueue } = await import("@/lib/ingestion-worker");
    scheduleWorker(1000);
    const workerTimer = setInterval(() => { processQueue(10).catch(() => {}); }, 15_000);
    (workerTimer as any).unref?.();
    const { runHealthChecks } = await import("@/lib/health-check");
    const healthTimer = setInterval(() => { runHealthChecks().catch(() => {}); }, 30 * 60_000);
    (healthTimer as any).unref?.();
    // One delayed health pass after boot.
    const bootHealth = setTimeout(() => { runHealthChecks().catch(() => {}); }, 60_000);
    (bootHealth as any).unref?.();
    // Widget interaction telemetry retention: keep only the last 30 days.
    const { cleanupWidgetInteractionEvents } = await import("@/lib/widget-analytics");
    const runWidgetCleanup = () => {
      cleanupWidgetInteractionEvents()
        .then((removed) => {
          if (removed > 0) console.log(`[instrumentation] removed ${removed} expired widget interaction events`);
        })
        .catch((err) => console.error("[instrumentation] widget interaction cleanup failed", err));
    };
    runWidgetCleanup();
    const widgetCleanupTimer = setInterval(runWidgetCleanup, 6 * 60 * 60_000);
    (widgetCleanupTimer as any).unref?.();
    // S3 backup cron scheduler (checks every minute; runs only when enabled).
    const { startBackupScheduler } = await import("@/lib/backup");
    startBackupScheduler();
  } catch (e) {
    console.error("[instrumentation] background scheduler failed", e);
  }
}
