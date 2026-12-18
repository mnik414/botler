// CSRF / Origin helpers for cookie-authenticated mutating requests.
export const CSRF_COOKIE = "csrf";
export const CSRF_HEADER = "x-csrf-token";

export function isMutating(method: string): boolean {
  return !["GET", "HEAD", "OPTIONS"].includes(method.toUpperCase());
}

export function normalizedHost(raw: string | null): string {
  if (!raw) return "";
  try {
    return new URL(raw.includes("://") ? raw : `https://${raw}`).host.toLowerCase();
  } catch {
    return raw.toLowerCase();
  }
}

export function originMatchesHost(req: Request, originOrReferer: string | null): boolean {
  if (!originOrReferer) return false;
  try {
    const originHost = new URL(originOrReferer).host.toLowerCase();
    const host = normalizedHost(req.headers.get("host") || req.headers.get("x-forwarded-host"));
    return !!host && originHost === host;
  } catch {
    return false;
  }
}

export function requestHasAuthCookie(req: Request): boolean {
  const cookie = req.headers.get("cookie") || "";
  return /(?:^|;\s*)token=/.test(cookie);
}

export function readCookie(req: Request, name: string): string | null {
  const cookie = req.headers.get("cookie") || "";
  for (const part of cookie.split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === name) return v.join("=");
  }
  return null;
}

export function newCsrfToken(): string {
  const bytes = new Uint8Array(24);
  globalThis.crypto.getRandomValues(bytes);
  return Array.from(bytes).map((b) => b.toString(16).padStart(2, "0")).join("");
}
