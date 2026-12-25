// HttpOnly visitor cookie for the embedded widget. It survives localStorage
// clears (chat list + active conversation still load from the server) while
// remaining inaccessible to page scripts. The signed visitor token inside is
// the same opaque identity already used by the widget.
export const WIDGET_VISITOR_COOKIE = "botler_widget_visitor";

export function readCookie(req: Request, name: string): string {
  const raw = req.headers.get("cookie") || "";
  if (!raw) return "";
  for (const part of raw.split(";")) {
    const idx = part.indexOf("=");
    if (idx < 0) continue;
    if (part.slice(0, idx).trim() !== name) continue;
    try { return decodeURIComponent(part.slice(idx + 1).trim()); } catch { return part.slice(idx + 1).trim(); }
  }
  return "";
}

function isSecureRequest(req: Request): boolean {
  const forwarded = (req.headers.get("x-forwarded-proto") || "").split(",")[0].trim().toLowerCase();
  if (forwarded) return forwarded === "https";
  try { return new URL(req.url).protocol === "https:"; } catch { return false; }
}

export function widgetVisitorCookie(req: Request, visitorToken: string, maxAgeSec: number): string {
  const secure = isSecureRequest(req);
  const parts = [
    `${WIDGET_VISITOR_COOKIE}=${encodeURIComponent(visitorToken)}`,
    "Path=/api",
    "HttpOnly",
    `Max-Age=${Math.max(0, Math.round(maxAgeSec))}`,
    `SameSite=${secure ? "None" : "Lax"}`,
  ];
  if (secure) parts.push("Secure");
  return parts.join("; ");
}
