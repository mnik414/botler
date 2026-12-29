// Next.js 16 proxy (Node runtime): security headers, CSP frame-ancestors,
// Origin/CSRF checks for cookie-authenticated mutations, request IDs.
import { NextResponse, type NextRequest } from "next/server";
import { isMutating, requestHasAuthCookie, readCookie, CSRF_COOKIE, CSRF_HEADER, originMatchesHost } from "@/lib/csrf";

function baseCsp(dev: boolean): string {
  return [
    "default-src 'self'",
    `script-src 'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https:",
    "font-src 'self' data: https:",
    "connect-src 'self' https://botler.help",
    "media-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join("; ");
}

const CSRF_EXEMPT_PREFIXES = ["/api/channels/webhook/"];
// Public auth/signup endpoints don't authenticate via the session cookie, so a
// stale `token` cookie must not block them with a double-submit mismatch.
// Origin/Referer validation still applies when an auth cookie is present.
const CSRF_TOKEN_EXEMPT_PATHS = new Set([
  "/api/auth/login",
  "/api/auth/sms/request",
  "/api/auth/sms/verify",
  "/api/auth/forgot-password",
  "/api/auth/reset-password",
  "/api/auth/verify-email",
  "/api/auth/resend-verification",
  "/api/tenants",
]);

export default async function proxy(req: NextRequest) {
  const { pathname, searchParams } = req.nextUrl;
  const host = (req.headers.get("host") || "").split(":")[0].toLowerCase();
  // Canonical host: www.botler.help → https://botler.help (single origin for cookies/SEO).
  if (host === "www.botler.help") {
    const target = `https://botler.help${pathname}${req.nextUrl.search}`;
    return NextResponse.redirect(target, 308);
  }
  if (host === "botler.help" && req.headers.get("x-forwarded-proto") === "http") {
    return NextResponse.redirect(`https://botler.help${pathname}${req.nextUrl.search}`, 308);
  }
  // Lowercase canonical paths for public pages (e.g. /Features → /features).
  const isApi = pathname.startsWith("/api/");
  if (!isApi && pathname !== pathname.toLowerCase()) {
    return NextResponse.redirect(new URL(`${pathname.toLowerCase()}${req.nextUrl.search}`, req.url), 308);
  }
  const isEmbed = pathname === "/" && searchParams.get("embed") === "1" && !!searchParams.get("tenantId");
  const requestId = req.headers.get("x-request-id") || crypto.randomUUID();
  const viewParam = searchParams.get("view") || "";
  const noindex = isApi || isEmbed || pathname.startsWith("/checkout") || pathname === "/login" || pathname === "/signup"
    || ["dashboard", "admin", "operator", "login", "signup", "verify-email", "reset-password", "widget-demo", "track"].includes(viewParam);

  // CSRF/Origin validation for cookie-authenticated non-GET API requests.
  if (isApi && isMutating(req.method) && requestHasAuthCookie(req) && !CSRF_EXEMPT_PREFIXES.some((p) => pathname.startsWith(p))) {
    const origin = req.headers.get("origin");
    const referer = req.headers.get("referer");
    const source = origin || referer;
    if (source && !originMatchesHost(req, source)) {
      return NextResponse.json({ error: "درخواست از مبدأ نامعتبر رد شد", code: "CSRF_ORIGIN_MISMATCH" }, { status: 403 });
    }
    const csrfCookie = readCookie(req, CSRF_COOKIE);
    if (csrfCookie && !CSRF_TOKEN_EXEMPT_PATHS.has(pathname)) {
      const provided = req.headers.get(CSRF_HEADER) || "";
      if (!provided || provided !== csrfCookie) {
        return NextResponse.json({ error: "توکن امنیتی درخواست نامعتبر است. صفحه را تازه‌سازی کنید.", code: "CSRF_TOKEN_INVALID" }, { status: 403 });
      }
    }
  }

  // Structured request log with request IDs (skip noisy health checks).
  if (isApi && pathname !== "/api/health" && pathname !== "/api/ready") {
    try { const { logger } = await import("@/lib/logger"); logger.info("http_request", { requestId, method: req.method, path: pathname }); } catch {}
  }

  // Clone incoming request headers (cookie, x-forwarded-for, etc. must pass through).
  const headers = new Headers(req.headers);
  headers.set("x-request-id", requestId);

  if (isApi) {
    const res = NextResponse.next({ request: { headers } });
    res.headers.set("x-request-id", requestId);
    res.headers.set("X-Content-Type-Options", "nosniff");
    if (noindex) res.headers.set("X-Robots-Tag", "noindex, nofollow");
    return res;
  }

  let frameAncestors = "'none'";
  if (isEmbed) {
    try {
      const tenantId = searchParams.get("tenantId")!;
      const { db } = await import("@/lib/db");
      const tenant = await db.tenant.findUnique({ where: { id: tenantId }, select: { allowedDomainsJson: true } });
      const { parseAllowedDomains, frameAncestorsForDomains } = await import("@/lib/tenant-settings");
      const domains = parseAllowedDomains(tenant?.allowedDomainsJson);
      frameAncestors = frameAncestorsForDomains(domains);
    } catch {
      frameAncestors = "*";
    }
  } else {
    headers.set("X-Frame-Options", "DENY");
  }
  const csp = `${baseCsp(process.env.NODE_ENV !== "production")}; frame-ancestors ${frameAncestors}`;

  const res = NextResponse.next({ request: { headers } });
  res.headers.set("x-request-id", requestId);
  res.headers.set("Content-Security-Policy", csp);
  if (isEmbed) {
    res.headers.delete("X-Frame-Options");
  } else {
    res.headers.set("X-Frame-Options", "DENY");
  }
  res.headers.set("X-Content-Type-Options", "nosniff");
  res.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  res.headers.set("Permissions-Policy", "camera=(), geolocation=(), microphone=(self)");
  res.headers.set("Strict-Transport-Security", "max-age=63072000; includeSubDomains");
  if (noindex) res.headers.set("X-Robots-Tag", "noindex, nofollow");
  return res;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|widget.js|logo.svg|robots.txt).*)"],
};
