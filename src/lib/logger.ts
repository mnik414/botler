// Structured JSON logger with request IDs and pluggable error sink (Sentry-compatible DSN hook).
import { redactFields, redactSecrets } from "@/lib/redact";

type Level = "debug" | "info" | "warn" | "error";

const SINK_URL = process.env.LOG_SINK_URL || "";
const SENTRY_DSN = process.env.SENTRY_DSN || "";

function write(level: Level, msg: string, fields: Record<string, any> = {}) {
  const safeFields = redactFields(fields);
  const entry: Record<string, any> = {
    ts: new Date().toISOString(),
    level,
    msg: redactSecrets(msg),
    ...safeFields,
  };
  const line = redactSecrets(JSON.stringify(entry, (_k, v) => {
    if (typeof v === "string" && v.length > 2000) return v.slice(0, 2000) + "…";
    if (v instanceof Error) return { name: v.name, message: v.message };
    return v;
  }));
  if (level === "error") console.error(line);
  else if (level === "warn") console.warn(line);
  else console.log(line);

  if (level === "error" && SINK_URL) {
    try {
      // Best-effort, never awaited to avoid blocking requests.
      fetch(SINK_URL, { method: "POST", headers: { "content-type": "application/json" }, body: line }).catch(() => {});
    } catch {}
  }
  if (level === "error" && SENTRY_DSN) {
    // Sentry envelope capture hook without SDK dependency; the owner can also install
    // @sentry/node and wire it in instrumentation.ts.
    try {
      const u = new URL(SENTRY_DSN);
      fetch(`${u.origin}/api/${u.pathname.replace(/^\//, "").split("/").pop()}/envelope/`, {
        method: "POST",
        body: redactSecrets(JSON.stringify({ message: msg, extra: safeFields })),
      }).catch(() => {});
    } catch {}
  }
}

export const logger = {
  debug: (msg: string, fields?: Record<string, any>) => process.env.LOG_LEVEL === "debug" && write("debug", msg, fields),
  info: (msg: string, fields?: Record<string, any>) => write("info", msg, fields),
  warn: (msg: string, fields?: Record<string, any>) => write("warn", msg, fields),
  error: (msg: string, fields?: Record<string, any>) => write("error", msg, fields),
  child: (base: Record<string, any>) => ({
    debug: (msg: string, fields?: Record<string, any>) => logger.debug(msg, { ...base, ...fields }),
    info: (msg: string, fields?: Record<string, any>) => logger.info(msg, { ...base, ...fields }),
    warn: (msg: string, fields?: Record<string, any>) => logger.warn(msg, { ...base, ...fields }),
    error: (msg: string, fields?: Record<string, any>) => logger.error(msg, { ...base, ...fields }),
  }),
};
