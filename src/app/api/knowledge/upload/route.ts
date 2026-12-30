import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getAuthUser, isResponse, requireTenantOwner } from "@/lib/auth";
import { clientIp, rateLimit, tooManyRequests } from "@/lib/rate-limit";
import { readFormLimited, handleRouteError, jsonError } from "@/lib/http";
import { getPlatformSettings } from "@/lib/config";
import { ALLOWED_UPLOAD_EXTENSIONS, assertMagicMatches } from "@/lib/file-extract";
import { enqueueJob } from "@/lib/ingestion-worker";
import { guardBytes, guardCount } from "@/lib/plan-guards";
import { markBotlerManuallyManagedIfPlatform } from "@/lib/platform-tenant";
import path from "node:path";

// POST /api/knowledge/upload — bounded streaming upload → DB job queue.
// Statuses are tracked in IngestionJob and KnowledgeItem (queued/processing/succeeded/failed).
export async function POST(req: Request) {
  try {
    const ip = clientIp(req);
    const limit = await rateLimit(`upload:${ip}`, 30, 10 * 60_000);
    if (!limit.ok) return tooManyRequests(limit.retryAfterSec);

    // Authenticate before reading the body (prevents unauthenticated uploads). Super admin
    // must pass tenantId in the form, so their form parsing happens after user check.
    const user = await getAuthUser(req);
    if (!user) return jsonError(401, "لطفاً ابتدا وارد حساب خود شوید");
    if (user.role === "super_admin") {
      // defer tenant check until form parsed
    } else if (user.role !== "business_owner") {
      return jsonError(403, "دسترسی غیرمجاز — این عملیات نیاز به دسترسی خاص دارد");
    }

    const settings = await getPlatformSettings();
    const maxUpload = settings.limits.maxUploadBytes;
    const maxBody = maxUpload + 512 * 1024;
    const formData = await readFormLimited(req, maxBody);

    const tenantId = formData.get("tenantId");
    const auth = await requireTenantOwner(req, typeof tenantId === "string" ? tenantId : user.tenantId);
    if (isResponse(auth)) return auth;

    const file = formData.get("file");
    if (!(file instanceof File)) return NextResponse.json({ error: "فایلی انتخاب نشده است" }, { status: 400 });
    if (file.size === 0) return NextResponse.json({ error: "فایل خالی است" }, { status: 400 });
    if (file.size > maxUpload) {
      return NextResponse.json({ error: `حداکثر حجم فایل ${Math.round(maxUpload / (1024 * 1024))} مگابایت است` }, { status: 413 });
    }
    const ext = path.extname(file.name || "").toLowerCase();
    if (!ALLOWED_UPLOAD_EXTENSIONS.includes(ext)) {
      return NextResponse.json(
        { error: "فرمت فایل پشتیبانی نمی‌شود. فرمت‌های مجاز: PDF, DOCX, XLSX, CSV, TXT, MD, JSON", code: "UNSUPPORTED_FORMAT" },
        { status: 400 }
      );
    }
    const planUploadGuard = await guardBytes(auth.tenantId, "uploadSizeMb", 0, file.size);
    if (!planUploadGuard.ok) return NextResponse.json({ error: planUploadGuard.error, code: planUploadGuard.code }, { status: 413 });
    const kbCount = await db.knowledgeItem.count({ where: { tenantId: auth.tenantId } });
    const countGuard = await guardCount(auth.tenantId, "knowledgeItemsLimit", kbCount);
    if (!countGuard.ok) return NextResponse.json({ error: countGuard.error, code: countGuard.code }, { status: 403 });
    const used = await db.knowledgeItem.aggregate({ where: { tenantId: auth.tenantId }, _sum: { size: true } });
    const storageGuard = await guardBytes(auth.tenantId, "knowledgeStorageMb", used._sum.size || 0, file.size);
    if (!storageGuard.ok) return NextResponse.json({ error: storageGuard.error, code: storageGuard.code }, { status: 403 });
    const buffer = Buffer.from(await file.arrayBuffer());
    // Fast magic-byte validation before enqueueing (distinct user-friendly errors).
    try {
      assertMagicMatches(ext, buffer);
    } catch (e: any) {
      return NextResponse.json({ error: e.message, code: e.code || "INVALID_FILE" }, { status: e.status || 400 });
    }

    const titleRaw = formData.get("title");
    const fallbackTitle = (file.name || "سند").replace(/\.[^.]+$/, "");
    const title = typeof titleRaw === "string" && titleRaw.trim() ? titleRaw.trim().slice(0, 300) : fallbackTitle.slice(0, 300);
    const requestedType = String(formData.get("type") || "");
    const typeMap: Record<string, string> = { pdf: "pdf", docx: "docx", excel: "excel", csv: "csv", text: "text" };

    const item = await db.knowledgeItem.create({
      data: {
        tenantId: auth.tenantId,
        type: typeMap[requestedType] || (ext === ".pdf" ? "pdf" : ext === ".docx" ? "docx" : ext === ".xlsx" ? "excel" : ext === ".csv" ? "csv" : "text"),
        title,
        content: "",
        status: "queued",
        progress: 0,
        size: buffer.length,
      },
    });
    const job = await enqueueJob({
      tenantId: auth.tenantId,
      type: "upload",
      sourceName: title,
      knowledgeItemId: item.id,
      payload: { fileName: file.name, mime: file.type, dataBase64: buffer.toString("base64") },
      maxAttempts: 3,
    });
    await markBotlerManuallyManagedIfPlatform(auth.tenantId);

    return NextResponse.json(
      { id: item.id, status: "queued", progress: 0, job: { id: job.id, status: job.status }, message: "فایل در صف پردازش قرار گرفت." },
      { status: 202 }
    );
  } catch (e) {
    return handleRouteError(e, "knowledge/upload");
  }
}
