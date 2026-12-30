import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { isResponse, requireTenant, requireTenantOwner } from "@/lib/auth";
import { clientIp, rateLimit, tooManyRequests } from "@/lib/rate-limit";
import { parsePagination } from "@/lib/pagination";
import { parseJsonLimited, handleRouteError, HttpError } from "@/lib/http";
import { buildChunks } from "@/lib/text";
import { embedKnowledgeItem, invalidateKnowledgeCache } from "@/lib/rag";
import { enqueueJob } from "@/lib/ingestion-worker";
import { isPrivateHostname } from "@/lib/safe-http";
import { guardCount, guardBytes } from "@/lib/plan-guards";
import { markBotlerManuallyManagedIfPlatform } from "@/lib/platform-tenant";

const ALLOWED_TYPES = ["faq", "text", "website"];
const MAX_CONTENT_LENGTH = 1_000_000;

function safeChunks(json: string): any[] {
  try {
    const parsed = JSON.parse(json || "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const requestedTenant = searchParams.get("tenantId");
  const wantsPublic = searchParams.get("public") === "1";

  const auth = await requireTenant(req, requestedTenant);
  if (isResponse(auth)) {
    if (wantsPublic && requestedTenant) {
      const limit = await rateLimit(`knowledge-public:${clientIp(req)}`, 60, 60_000);
      if (!limit.ok) return tooManyRequests(limit.retryAfterSec);
      const tenant = await db.tenant.findUnique({ where: { id: requestedTenant }, select: { status: true, deletedAt: true } });
      if (!tenant || tenant.deletedAt || tenant.status === "deleted" || tenant.status === "suspended") {
        return NextResponse.json([]);
      }
      const faqs = await db.knowledgeItem.findMany({
        where: { tenantId: requestedTenant, type: "faq", status: { in: ["ready", "succeeded"] } },
        select: { id: true, title: true, question: true, content: true, type: true, createdAt: true },
        orderBy: { createdAt: "desc" },
        take: 50,
      });
      return NextResponse.json(faqs);
    }
    return auth;
  }

  const { limit, offset } = parsePagination(searchParams, { limit: 500, max: 1000 });
  const items = await db.knowledgeItem.findMany({
    where: { tenantId: auth.tenantId },
    orderBy: { createdAt: "desc" },
    take: limit,
    skip: offset,
  });
  const jobs = await db.ingestionJob.findMany({
    where: { tenantId: auth.tenantId },
    orderBy: { createdAt: "desc" },
    take: 30,
    select: { id: true, type: true, status: true, progress: true, sourceName: true, errorMessage: true, attempts: true, maxAttempts: true, knowledgeItemId: true, createdAt: true, finishedAt: true },
  });
  return NextResponse.json(items.map((i) => ({ ...i, chunks: safeChunks(i.chunksJson), jobs: jobs.filter((j) => j.knowledgeItemId === i.id) })));
}

export async function POST(req: Request) {
  try {
    const limit = await rateLimit(`knowledge-write:${clientIp(req)}`, 60, 10 * 60_000);
    if (!limit.ok) return tooManyRequests(limit.retryAfterSec);

    const body = await parseJsonLimited<any>(req, 1_200_000);
    const auth = await requireTenantOwner(req, body.tenantId);
    if (isResponse(auth)) return auth;

    const existingCount = await db.knowledgeItem.count({ where: { tenantId: auth.tenantId } });
    const countGuard = await guardCount(auth.tenantId, "knowledgeItemsLimit", existingCount);
    if (!countGuard.ok) return NextResponse.json({ error: countGuard.error, code: countGuard.code }, { status: 403 });

    const { type, title, content, question, url } = body;
    if (typeof title !== "string" || !title.trim()) {
      return NextResponse.json({ error: "عنوان الزامی است" }, { status: 400 });
    }
    const safeType = typeof type === "string" && ALLOWED_TYPES.includes(type) ? type : "text";

    if (safeType === "website") {
      if (typeof url !== "string" || !url.trim()) return NextResponse.json({ error: "آدرس وب‌سایت الزامی است" }, { status: 400 });
      let parsed: URL;
      try { parsed = new URL(url.trim()); } catch { return NextResponse.json({ error: "آدرس وب‌سایت نامعتبر است" }, { status: 400 }); }
      if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return NextResponse.json({ error: "فقط آدرس‌های http/https مجاز هستند" }, { status: 400 });
      if (process.env.CRAWLER_ALLOW_PRIVATE !== "1" && isPrivateHostname(parsed.hostname)) return NextResponse.json({ error: "آدرس‌های داخلی/خصوصی مجاز نیستند" }, { status: 400 });
      const item = await db.knowledgeItem.create({
        data: {
          tenantId: auth.tenantId,
          type: "website",
          title: title.trim().slice(0, 300),
          content: "",
          url: parsed.toString().slice(0, 2000),
          status: "queued",
          progress: 0,
        },
      });
      const job = await enqueueJob({
        tenantId: auth.tenantId,
        type: "website",
        sourceName: title.trim().slice(0, 300),
        knowledgeItemId: item.id,
        payload: { url: parsed.toString(), maxPages: 8, maxDepth: 1, recrawlHours: 24 },
      });
      await markBotlerManuallyManagedIfPlatform(auth.tenantId);
      return NextResponse.json({ ...item, job: { id: job.id, status: job.status }, status: "queued" }, { status: 202 });
    }

    if (typeof content !== "string" || !content.trim()) {
      return NextResponse.json({ error: "عنوان و محتوا الزامی است" }, { status: 400 });
    }
    if (content.length > MAX_CONTENT_LENGTH) {
      return NextResponse.json({ error: `محتوا بیش از حد طولانی است (حداکثر ${MAX_CONTENT_LENGTH.toLocaleString("fa-IR")} کاراکتر)` }, { status: 400 });
    }
    if (safeType === "faq" && (typeof question !== "string" || !question.trim())) {
      return NextResponse.json({ error: "سوال برای سوال متداول الزامی است" }, { status: 400 });
    }
    const used = await db.knowledgeItem.aggregate({ where: { tenantId: auth.tenantId }, _sum: { size: true } });
    const storageGuard = await guardBytes(auth.tenantId, "knowledgeStorageMb", used._sum.size || 0, content.length);
    if (!storageGuard.ok) return NextResponse.json({ error: storageGuard.error, code: storageGuard.code }, { status: 403 });
    const chunks = buildChunks(content, safeType === "faq" ? question : undefined);
    const item = await db.knowledgeItem.create({
      data: {
        tenantId: auth.tenantId,
        type: safeType,
        title: title.trim().slice(0, 300),
        content,
        question: typeof question === "string" ? question.trim().slice(0, 1000) : "",
        url: typeof url === "string" ? url.slice(0, 2000) : "",
        chunksJson: JSON.stringify(chunks),
        status: "ready",
        size: content.length,
        progress: 100,
      },
    });
    if (auth.tenantId) {
      await markBotlerManuallyManagedIfPlatform(auth.tenantId);
      await embedKnowledgeItem(auth.tenantId, item.id, chunks);
      invalidateKnowledgeCache(auth.tenantId);
    }
    return NextResponse.json({ ...item, chunks }, { status: 201 });
  } catch (e) {
    return handleRouteError(e, "knowledge");
  }
}
