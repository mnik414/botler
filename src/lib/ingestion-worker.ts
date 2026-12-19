// DB-backed ingestion job queue with an in-process worker: statuses
// queued / processing / succeeded / failed, progress, retries with backoff,
// error messages, website crawl schedule and embeddings.
import { db } from "@/lib/db";
import { buildChunks } from "@/lib/text";
import { extractFileBuffer, ExtractionError } from "@/lib/file-extract";
import { crawlWebsite } from "@/lib/crawler";
import { embedKnowledgeItem, invalidateKnowledgeCache } from "@/lib/rag";
import { raiseAlert, notifyTenant } from "@/lib/alerts";
import { logger } from "@/lib/logger";
import { expirePendingInvoices } from "@/lib/invoices";

let workerBusy = false;
let timer: ReturnType<typeof setTimeout> | null = null;

export function scheduleWorker(delayMs = 25): void {
  if (timer) return;
  timer = setTimeout(() => {
    timer = null;
    processQueue().catch((e) => logger.error("ingestion worker error", { error: String(e) }));
  }, delayMs);
  if (typeof (timer as any).unref === "function") (timer as any).unref();
}

export async function enqueueJob(input: {
  tenantId: string;
  type: "upload" | "website" | "website_recrawl" | "reindex";
  payload: Record<string, any>;
  sourceName?: string;
  knowledgeItemId?: string | null;
  maxAttempts?: number;
  scheduledAt?: Date;
  itemStatus?: string;
}) {
  const job = await db.ingestionJob.create({
    data: {
      tenantId: input.tenantId,
      type: input.type,
      status: "queued",
      payloadJson: JSON.stringify(input.payload || {}),
      sourceName: (input.sourceName || "").slice(0, 300),
      knowledgeItemId: input.knowledgeItemId || null,
      maxAttempts: Math.max(1, Math.min(input.maxAttempts || 3, 6)),
      scheduledAt: input.scheduledAt || new Date(),
    },
  });
  if (input.itemStatus && input.knowledgeItemId) {
    await db.knowledgeItem.update({
      where: { id: input.knowledgeItemId },
      data: { status: input.itemStatus, progress: 0, errorMessage: "" },
    }).catch(() => {});
  }
  invalidateKnowledgeCache(input.tenantId);
  scheduleWorker();
  return job;
}

export async function processQueue(maxJobs = 5): Promise<number> {
  // Periodic billing job piggybacks on the queue worker tick: auto-expire unpaid invoices.
  await expirePendingInvoices().catch((e) => logger.warn("invoice expiry job failed", { error: String(e) }));
  if (workerBusy) return 0;
  workerBusy = true;
  let processed = 0;
  try {
    const now = new Date();
    const jobs = await db.ingestionJob.findMany({
      where: { status: "queued", scheduledAt: { lte: now } },
      orderBy: { createdAt: "asc" },
      take: maxJobs,
    });
    for (const job of jobs) {
      await processJob(job.id);
      processed++;
    }
  } finally {
    workerBusy = false;
  }
  return processed;
}

async function processJob(jobId: string): Promise<void> {
  const claimed = await db.ingestionJob.updateMany({
    where: { id: jobId, status: "queued" },
    data: { status: "processing", startedAt: new Date(), progress: 5, errorMessage: "" },
  });
  if (claimed.count === 0) return;
  const job = await db.ingestionJob.update({
    where: { id: jobId },
    data: { attempts: { increment: 1 } },
  });
  if (job.knowledgeItemId) {
    await db.knowledgeItem.update({ where: { id: job.knowledgeItemId }, data: { status: "processing", progress: 10, errorMessage: "" } }).catch(() => {});
  }
  try {
    let payload: any = {};
    try { payload = JSON.parse(job.payloadJson || "{}"); } catch {}
    let itemId = job.knowledgeItemId;
    let progressUpdate = async (p: number) => {
      await db.ingestionJob.update({ where: { id: job.id }, data: { progress: p } }).catch(() => {});
      if (itemId) await db.knowledgeItem.update({ where: { id: itemId }, data: { progress: p } }).catch(() => {});
    };

    if (job.type === "upload") {
      const buffer = Buffer.from(String(payload.dataBase64 || ""), "base64");
      if (!buffer.length) throw new ExtractionError("فایل خالی است", "EMPTY_FILE");
      await progressUpdate(25);
      const extracted = await extractFileBuffer(String(payload.fileName || job.sourceName || "file"), buffer, String(payload.mime || ""));
      await progressUpdate(55);
      const chunks = buildChunks(extracted.content, undefined);
      if (!itemId) {
        const item = await db.knowledgeItem.create({
          data: {
            tenantId: job.tenantId,
            type: extracted.type,
            title: (job.sourceName || payload.fileName || "سند").slice(0, 300),
            content: extracted.content,
            chunksJson: JSON.stringify(chunks),
            status: "succeeded",
            size: extracted.content.length,
            progress: 100,
          },
        });
        itemId = item.id;
      } else {
        await db.knowledgeItem.update({
          where: { id: itemId },
          data: {
            type: extracted.type,
            content: extracted.content,
            chunksJson: JSON.stringify(chunks),
            status: "succeeded",
            size: extracted.content.length,
            progress: 80,
            errorMessage: "",
            version: { increment: 1 },
          },
        });
      }
      await progressUpdate(80);
      await embedKnowledgeItem(job.tenantId, itemId, chunks);
    } else if (job.type === "website" || job.type === "website_recrawl") {
      const url = typeof payload.url === "string" ? payload.url : "";
      if (!url) throw new Error("URL وب‌سایت نامعتبر است");
      await progressUpdate(15);
      const { pages, skipped } = await crawlWebsite(url, {
        maxPages: payload.maxPages,
        maxDepth: payload.maxDepth,
      });
      await progressUpdate(60);
      const content = pages
        .map((p) => `# ${p.title}\nمنبع: ${p.url}\n${p.text}`)
        .join("\n\n")
        .slice(0, 1_000_000);
      if (skipped.length) logger.info("crawler skipped pages", { jobId: job.id, count: skipped.length });
      const chunks = buildChunks(content, undefined);
      if (!itemId) {
        const item = await db.knowledgeItem.create({
          data: {
            tenantId: job.tenantId,
            type: "website",
            title: (job.sourceName || new URL(url).hostname).slice(0, 300),
            content,
            chunksJson: JSON.stringify(chunks),
            url,
            status: "succeeded",
            size: content.length,
            progress: 100,
          },
        });
        itemId = item.id;
      } else {
        await db.knowledgeItem.update({
          where: { id: itemId },
          data: { content, chunksJson: JSON.stringify(chunks), status: "succeeded", size: content.length, progress: 85, errorMessage: "", url, version: { increment: 1 } },
        });
      }
      await embedKnowledgeItem(job.tenantId, itemId, chunks);
      // Schedule next recrawl by creating a future job bound to the same item.
      const recrawlHours = Number(payload.recrawlHours ?? 24);
      if (Number.isFinite(recrawlHours) && recrawlHours > 0 && job.type === "website") {
        await db.ingestionJob.create({
          data: {
            tenantId: job.tenantId,
            type: "website_recrawl",
            status: "queued",
            payloadJson: JSON.stringify({ ...payload, recrawlHours }),
            sourceName: job.sourceName,
            knowledgeItemId: itemId,
            scheduledAt: new Date(Date.now() + Math.min(recrawlHours, 24 * 30) * 3600_000),
          },
        }).catch(() => {});
      }
    } else if (job.type === "reindex") {
      if (!itemId) throw new Error("منبع دانش برای بازایندکس یافت نشد");
      const item = await db.knowledgeItem.findUnique({ where: { id: itemId } });
      if (!item) throw new Error("منبع دانش یافت نشد");
      const chunks = buildChunks(item.content, item.question || undefined);
      await progressUpdate(50);
      await db.knowledgeItem.update({
        where: { id: itemId },
        data: { chunksJson: JSON.stringify(chunks), status: "succeeded", progress: 85, errorMessage: "", version: { increment: 1 } },
      });
      await embedKnowledgeItem(job.tenantId, itemId, chunks);
    } else {
      throw new Error("نوع پردازش ناشناخته است");
    }

    await db.ingestionJob.update({
      where: { id: job.id },
      data: { status: "succeeded", progress: 100, finishedAt: new Date(), knowledgeItemId: itemId, errorMessage: "" },
    });
    if (itemId) {
      await db.knowledgeItem.update({ where: { id: itemId }, data: { status: "succeeded", progress: 100, errorMessage: "" } }).catch(() => {});
    }
    invalidateKnowledgeCache(job.tenantId);
    await notifyTenant(job.tenantId, "ingestion", "پردازش منبع دانش تکمیل شد", job.sourceName || "منبع جدید آماده استفاده است.", "/?view=dashboard");
  } catch (e: any) {
    const isExtraction = e instanceof ExtractionError;
    const code = isExtraction ? e.code : "INGESTION_ERROR";
    const message = String(e?.message || e).slice(0, 800);
    const attempts = job.attempts;
    const retryable = !isExtraction || ["PDF_SERVER_ERROR", "NETWORK_ERROR", "TIMEOUT"].includes(code);
    if (retryable && attempts < job.maxAttempts) {
      const backoffMs = Math.min(30_000, 1000 * 2 ** attempts);
      await db.ingestionJob.update({
        where: { id: job.id },
        data: { status: "queued", scheduledAt: new Date(Date.now() + backoffMs), errorMessage: message },
      });
      if (job.knowledgeItemId) {
        await db.knowledgeItem.update({ where: { id: job.knowledgeItemId }, data: { status: "queued", errorMessage: message } }).catch(() => {});
      }
      scheduleWorker(backoffMs + 50);
      logger.warn("ingestion job failed, scheduled retry", { jobId: job.id, attempts, error: message });
    } else {
      await db.ingestionJob.update({
        where: { id: job.id },
        data: { status: "failed", finishedAt: new Date(), errorMessage: message },
      });
      if (job.knowledgeItemId) {
        await db.knowledgeItem.update({ where: { id: job.knowledgeItemId }, data: { status: "failed", errorMessage: message } }).catch(() => {});
      }
      invalidateKnowledgeCache(job.tenantId);
      await raiseAlert({
        type: "ingestion_failed",
        title: "پردازش منبع دانش ناموفق بود",
        message: `${job.sourceName || job.type}: ${message}`,
        severity: "warning",
        tenantId: job.tenantId,
        dedupeMinutes: 2,
        notifyAdmins: false,
      });
      logger.error("ingestion job failed permanently", { jobId: job.id, tenantId: job.tenantId, code, error: message });
    }
  }
}

export function jobErrorCode(e: any): string {
  return e instanceof ExtractionError ? e.code : "INGESTION_ERROR";
}
