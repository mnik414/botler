// File extraction with magic-byte validation, distinct error codes, zip-bomb
// protections, PDF worker fix (dev + standalone) and optional OCR hook.
import path from "node:path";
import fs from "node:fs";
import { execFile } from "node:child_process";
import { validateZipPackage, ZipError, type ZipEntry, type ZipLimits } from "@/lib/zip";
import { extractXlsx } from "@/lib/xlsx-reader";
import { getPlatformSettings } from "@/lib/config";

export class ExtractionError extends Error {
  code: string;
  status: number;
  constructor(message: string, code: string, status = 400) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

export const ALLOWED_UPLOAD_EXTENSIONS = [".pdf", ".docx", ".xlsx", ".csv", ".txt", ".md", ".json"];

export type ExtractedType = "pdf" | "docx" | "excel" | "csv" | "text";

function extensionOf(name: string): string {
  return path.extname(name || "").toLowerCase();
}

function isPdfMagic(buf: Buffer): boolean {
  return buf.length >= 5 && buf.subarray(0, 5).toString("latin1") === "%PDF-";
}

function isZipMagic(buf: Buffer): boolean {
  return buf.length >= 4 && buf[0] === 0x50 && buf[1] === 0x4b && (buf[2] === 0x03 || buf[2] === 0x05 || buf[2] === 0x07);
}

function decodeText(buf: Buffer): string {
  if (buf.length >= 2 && buf[0] === 0xff && buf[1] === 0xfe) return buf.subarray(2).toString("utf16le");
  if (buf.length >= 2 && buf[0] === 0xfe && buf[1] === 0xff) return Buffer.from(buf.subarray(2)).swap16().toString("utf16le");
  if (buf.length >= 3 && buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf) return buf.subarray(3).toString("utf8");
  return buf.toString("utf8");
}

export function assertMagicMatches(ext: string, buf: Buffer): void {
  if (buf.length === 0) throw new ExtractionError("فایل خالی است", "EMPTY_FILE");
  if (ext === ".pdf" && !isPdfMagic(buf)) {
    throw new ExtractionError("فایل انتخاب‌شده یک PDF معتبر نیست (یا فایل خراب است).", "CORRUPT_FILE");
  }
  if ((ext === ".docx" || ext === ".xlsx") && !isZipMagic(buf)) {
    throw new ExtractionError("فایل انتخاب‌شده با پسوند اعلام‌شده مطابقت ندارد یا خراب است.", "CORRUPT_FILE");
  }
}

function resolvePdfWorker(): string {
  const candidates = [
    process.env.PDF_WORKER_PATH || "",
    path.resolve(process.cwd(), "node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs"),
    path.resolve(process.cwd(), ".next/standalone/node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs"),
    path.resolve(process.cwd(), "prisma/node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs"),
  ].filter(Boolean);
  for (const c of candidates) {
    try { if (fs.existsSync(c)) return c; } catch {}
  }
  return candidates[0];
}

let pdfWorkerConfigured = false;
async function extractPdf(buffer: Buffer): Promise<string> {
  if (!isPdfMagic(buffer)) throw new ExtractionError("فایل انتخاب‌شده یک PDF معتبر نیست.", "CORRUPT_FILE");
  try {
    const { PDFParse } = await import("pdf-parse");
    if (!pdfWorkerConfigured) {
      const worker = resolvePdfWorker();
      if (worker && fs.existsSync(worker)) {
        PDFParse.setWorker(worker);
        pdfWorkerConfigured = true;
      }
    }
    const parser = new PDFParse({ data: buffer });
    try {
      const result = await parser.getText();
      const text = String(result?.text || "").replace(/\n-- \d+ of \d+ --\n?/g, "\n").trim();
      if (text.length >= 5) return text;
    } finally {
      await parser.destroy().catch(() => {});
    }
  } catch (e: any) {
    if (e instanceof ExtractionError) throw e;
    const msg = String(e?.message || e);
    if (/password|encrypted/i.test(msg)) throw new ExtractionError("این PDF رمزگذاری شده است و قابل خواندن نیست.", "PDF_ENCRYPTED");
    if (/worker|Cannot find module/i.test(msg)) {
      console.error("[file-extract] pdf worker failure", msg);
      throw new ExtractionError("پردازش PDF در سرور با خطا مواجه شد. لطفاً با پشتیبانی تماس بگیرید.", "PDF_SERVER_ERROR", 500);
    }
    throw new ExtractionError("فایل PDF خراب است یا ساختار آن قابل خواندن نیست.", "CORRUPT_FILE");
  }

  // No extractable text: scanned or blank PDF → optional OCR hook, else clear message.
  const settings = await getPlatformSettings();
  if (settings.featureFlags.ocr && process.env.OCR_COMMAND) {
    try {
      const text = await runOcrHook(buffer);
      if (text.trim().length >= 5) return text.trim();
    } catch (e) {
      console.error("[file-extract] OCR hook failed", e);
    }
  }
  throw new ExtractionError(
    "متنی از PDF استخراج نشد. به نظر می‌رسد این PDF اسکن‌شده/تصویری یا خالی است؛ در حال حاضر OCR برای PDFهای اسکن‌شده فعال نیست.",
    "SCANNED_PDF_UNSUPPORTED",
    422
  );
}

function runOcrHook(buffer: Buffer): Promise<string> {
  return new Promise((resolve, reject) => {
    const tmpFile = path.join(process.env.TMPDIR || "/tmp", `botler-ocr-${Date.now()}-${Math.random().toString(16).slice(2)}.pdf`);
    fs.writeFileSync(tmpFile, buffer);
    const cmd = (process.env.OCR_COMMAND || "").replace(/\{file\}/g, tmpFile);
    execFile("sh", ["-c", cmd], { timeout: 25000, maxBuffer: 2 * 1024 * 1024 }, (err, stdout) => {
      try { fs.unlinkSync(tmpFile); } catch {}
      if (err) reject(err);
      else resolve(String(stdout || ""));
    });
  });
}

async function extractDocx(buffer: Buffer): Promise<string> {
  try {
    // Zip-bomb + structure validation before handing to mammoth.
    validateZipPackage(buffer, ["[Content_Types].xml", "word/document.xml"]);
  } catch (e: any) {
    if (e instanceof ZipError) {
      if (e.code === "ZIP_BOMB") throw new ExtractionError("ساختار فایل Word مشکوک است (فایل فشرده بیش از حد بزرگ/پیچیده).", "ZIP_BOMB");
      if (e.code === "FILE_TYPE_MISMATCH") throw new ExtractionError("فایل انتخاب‌شده یک DOCX معتبر نیست (ممکن است DOC قدیمی یا فایل دیگری باشد).", "UNSUPPORTED_FORMAT");
      throw new ExtractionError("فایل DOCX خراب است.", "CORRUPT_FILE");
    }
    throw e;
  }
  try {
    const mammoth = await import("mammoth");
    const result = await mammoth.extractRawText({ buffer });
    return String(result.value || "");
  } catch {
    throw new ExtractionError("خواندن فایل DOCX ممکن نشد؛ فایل ممکن است خراب باشد.", "CORRUPT_FILE");
  }
}

function extractExcel(buffer: Buffer): string {
  try {
    const text = extractXlsx(buffer);
    if (!text.trim()) throw new ExtractionError("متنی در فایل اکسل یافت نشد.", "EMPTY_CONTENT");
    return text;
  } catch (e: any) {
    if (e instanceof ExtractionError) throw e;
    if (e instanceof ZipError) {
      if (e.code === "ZIP_BOMB") throw new ExtractionError("ساختار فایل اکسل مشکوک است (فایل فشرده بیش از حد بزرگ/پیچیده).", "ZIP_BOMB");
      throw new ExtractionError("فایل XLSX خراب است یا ساختار معتبر ندارد.", "CORRUPT_FILE");
    }
    if (e?.message === "FILE_TYPE_MISMATCH") throw new ExtractionError("فایل انتخاب‌شده یک XLSX معتبر نیست.", "UNSUPPORTED_FORMAT");
    throw new ExtractionError("خواندن فایل اکسل ممکن نشد؛ فایل ممکن است خراب باشد.", "CORRUPT_FILE");
  }
}

export async function extractFileBuffer(fileName: string, buffer: Buffer, mime = ""): Promise<{ content: string; type: ExtractedType; warnings: string[] }> {
  const ext = extensionOf(fileName);
  if (ext === ".xls") {
    throw new ExtractionError("فرمت قدیمی XLS پشتیبانی نمی‌شود. لطفاً فایل را با پسوند XLSX ذخیره کنید.", "UNSUPPORTED_FORMAT");
  }
  if (!ALLOWED_UPLOAD_EXTENSIONS.includes(ext)) {
    throw new ExtractionError("فرمت فایل پشتیبانی نمی‌شود. فرمت‌های مجاز: PDF, DOCX, XLSX, CSV, TXT, MD, JSON", "UNSUPPORTED_FORMAT");
  }
  assertMagicMatches(ext, buffer);
  let content = "";
  let type: ExtractedType = "text";
  if (ext === ".pdf") { content = await extractPdf(buffer); type = "pdf"; }
  else if (ext === ".docx") { content = await extractDocx(buffer); type = "docx"; }
  else if (ext === ".xlsx") { content = extractExcel(buffer); type = "excel"; }
  else if (ext === ".csv") { content = decodeText(buffer); type = "csv"; }
  else { content = decodeText(buffer); type = "text"; }
  content = content.replace(/\u0000/g, "").replace(/\r\n/g, "\n").trim();
  if (content.length < 5) throw new ExtractionError("متنی از فایل استخراج نشد.", "EMPTY_CONTENT");
  const warnings: string[] = [];
  if (content.length > 200_000) warnings.push("متن استخراج‌شده بسیار طولانی است؛ به‌طور کامل ذخیره شد و بدون حذف پردازش می‌شود.");
  const MAX_CONTENT = 1_000_000;
  if (content.length > MAX_CONTENT) {
    throw new ExtractionError(`متن استخراج‌شده بیش از حد طولانی است (${content.length} کاراکتر؛ حداکثر ${MAX_CONTENT}). لطفاً فایل را به بخش‌های کوچک‌تر تقسیم کنید.`, "CONTENT_TOO_LARGE");
  }
  return { content, type, warnings };
}
