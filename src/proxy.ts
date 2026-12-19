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
    "font-src 'self' data:",
    "connect-src 'self' https://botler.help",
    "media-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join("; ");
}

const CSRF_EXEMPT_PREFIXES = ["/api/channels/webhook/"];

export default async function proxy(req: NextRequest) {
  const { pathname, searchParams } = req.nextUrl;
  const isEmbed = pathname === "/" && searchParams.get("embed") === "1" && !!searchParams.get("tenantId");
  const isApi = pathname.startsWith("/api/");
  const requestId = req.headers.get("x-request-id") || crypto.randomUUID();

  // CSRF/Origin validation for cookie-authenticated non-GET API requests.
  if (isApi && isMutating(req.method) && requestHasAuthCookie(req) && !CSRF_EXEMPT_PREFIXES.some((p) => pathname.startsWith(p))) {
    const origin = req.headers.get("origin");
    const referer = req.headers.get("referer");
    const source = origin || referer;
    if (source && !originMatchesHost(req, source)) {
      return NextResponse.json({ error: "درخواست از مبدأ نامعتبر رد شد", code: "CSRF_ORIGIN_MISMATCH" }, { status: 403 });
    }
    const csrfCookie = readCookie(req, CSRF_COOKIE);
    if (csrfCookie) {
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
  return res;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|widget.js|logo.svg|robots.txt).*)"],
};
