// Log/error redaction helpers. Sensitive query parameters (webhook keys,
// tokens, signatures) and credential-like fields must never reach stdout,
// persisted logs, error sinks, or metric labels.
const SENSITIVE_QUERY_KEYS = [
  "key",
  "token",
  "access_token",
  "widgettoken",
  "secret",
  "signature",
  "sig",
  "password",
  "code",
];

const SENSITIVE_FIELD_RE = /^(key|token|widgettoken|secret|password|authorization|cookie|apikey|api_key|csrf|totp|setupToken|webhookSecret|webhook_key)$/i;

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function redactSecrets(input: string): string {
  if (!input) return input;
  let out = String(input);
  // URL query parameters: key=..., token=..., etc. (case-insensitive)
  for (const k of SENSITIVE_QUERY_KEYS) {
    const re = new RegExp(`(^|[?&\\s"'(])(${escapeRegExp(k)}=)[^&#\\s"'<>]+`, "gi");
    out = out.replace(re, "$1$2[REDACTED]");
  }
  // Authorization headers / bearer tokens
  out = out.replace(/(Bearer\s+)[A-Za-z0-9._~+/=-]+/gi, "$1[REDACTED]");
  // Bale/Telegram style bot tokens embedded in API URLs: /bot<digits>:<secret>/
  out = out.replace(/\/bot\d+:[A-Za-z0-9_-]+\//g, "/bot[REDACTED]/");
  // Encrypted secret blobs
  out = out.replace(/enc:v1:[A-Za-z0-9+/=]+/g, "enc:v1:[REDACTED]");
  return out;
}

function redactValue(value: any, depth = 0): any {
  if (depth > 6) return "[TRUNCATED]";
  if (value === null || value === undefined) return value;
  if (typeof value === "string") return redactSecrets(value);
  if (typeof value === "number" || typeof value === "boolean") return value;
  if (value instanceof Error) {
    return { name: value.name, message: redactSecrets(value.message || ""), stack: value.stack ? redactSecrets(value.stack) : undefined };
  }
  if (Array.isArray(value)) return value.map((v) => redactValue(v, depth + 1));
  if (typeof value === "object") {
    const out: Record<string, any> = {};
    for (const [k, v] of Object.entries(value)) {
      if (SENSITIVE_FIELD_RE.test(k)) out[k] = "[REDACTED]";
      else out[k] = redactValue(v, depth + 1);
    }
    return out;
  }
  return value;
}

export function redactFields(fields: Record<string, any> | undefined): Record<string, any> {
  return redactValue(fields || {}, 0);
}

export function redactError(error: unknown): string {
  if (error instanceof Error) {
    return redactSecrets(error.stack || `${error.name}: ${error.message}`);
  }
  return redactSecrets(String(error));
}
