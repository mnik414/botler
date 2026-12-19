// Secure receipt image processing:
// - Only JPEG/PNG/WebP accepted (magic bytes + decoded metadata, no SVG/HTML/PDF)
// - Max dimensions / pixel limit, re-encoded with sharp to strip EXIF/metadata
// - Random server filename outside the public directory
// - SHA-256 of the original bytes for duplicate detection across invoices
import sharp from "sharp";
import { randomUUID, createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";

export const RECEIPT_MAX_DIMENSION = 10000;
export const RECEIPT_MAX_PIXELS = 40_000_000;

export class ReceiptError extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export function receiptsRoot(): string {
  const configured = process.env.RECEIPTS_DIR || "data/receipts";
  return path.isAbsolute(configured) ? configured : path.resolve(process.cwd(), configured);
}

export function detectImageMime(buf: Buffer): "image/jpeg" | "image/png" | "image/webp" | null {
  if (!buf || buf.length < 12) return null;
  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "image/jpeg";
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
  // WebP: RIFF....WEBP
  if (buf.subarray(0, 4).toString("ascii") === "RIFF" && buf.subarray(8, 12).toString("ascii") === "WEBP") return "image/webp";
  return null;
}

export function looksLikeDangerousMarkup(buf: Buffer): boolean {
  const head = buf.subarray(0, 512).toString("utf8").trimStart().toLowerCase();
  return head.startsWith("<svg") || head.startsWith("<!doctype") || head.startsWith("<html") || head.startsWith("<script") || head.startsWith("<?xml") || head.startsWith("%pdf");
}

export async function processReceiptImage(buffer: Buffer, maxBytes: number): Promise<{ data: Buffer; mime: "image/webp"; sha256: string; width: number; height: number; originalMime: string }> {
  if (!buffer || buffer.length === 0) throw new ReceiptError(400, "RECEIPT_EMPTY", "فایل رسید خالی است");
  if (buffer.length > maxBytes) throw new ReceiptError(413, "RECEIPT_TOO_LARGE", "حجم تصویر رسید بیش از حد مجاز است");
  if (looksLikeDangerousMarkup(buffer)) throw new ReceiptError(415, "RECEIPT_UNSUPPORTED_TYPE", "فقط تصویر JPEG، PNG یا WebP پذیرفته می‌شود");
  const magic = detectImageMime(buffer);
  if (!magic) throw new ReceiptError(415, "RECEIPT_UNSUPPORTED_TYPE", "فقط تصویر JPEG، PNG یا WebP پذیرفته می‌شود");
  const sha256 = createHash("sha256").update(buffer).digest("hex");
  try {
    const meta = await sharp(buffer, { limitInputPixels: RECEIPT_MAX_PIXELS, animated: false }).metadata();
    if (!meta.format || !["jpeg", "png", "webp"].includes(meta.format)) {
      throw new ReceiptError(415, "RECEIPT_UNSUPPORTED_TYPE", "فرمت تصویر پشتیبانی نمی‌شود");
    }
    if (!meta.width || !meta.height || meta.width < 16 || meta.height < 16) {
      throw new ReceiptError(400, "RECEIPT_CORRUPT", "تصویر رسید نامعتبر یا خراب است");
    }
    if (meta.width > RECEIPT_MAX_DIMENSION || meta.height > RECEIPT_MAX_DIMENSION) {
      throw new ReceiptError(413, "RECEIPT_DIMENSIONS_TOO_LARGE", "ابعاد تصویر رسید بیش از حد مجاز است");
    }
    // Re-encode (with EXIF orientation applied) → strips EXIF/metadata and
    // guarantees the stored file is a clean WebP image.
    const output = await sharp(buffer, { limitInputPixels: RECEIPT_MAX_PIXELS, animated: false })
      .rotate()
      .resize({ width: 2400, height: 2400, fit: "inside", withoutEnlargement: true })
      .webp({ quality: 85 })
      .toBuffer();
    const outMeta = await sharp(output).metadata();
    // Verify the re-encoded output is actually decodable.
    if (!outMeta.width || !outMeta.height) throw new ReceiptError(400, "RECEIPT_CORRUPT", "تصویر رسید نامعتبر یا خراب است");
    return { data: output, mime: "image/webp", sha256, width: outMeta.width, height: outMeta.height, originalMime: magic };
  } catch (e: any) {
    if (e instanceof ReceiptError) throw e;
    throw new ReceiptError(400, "RECEIPT_CORRUPT", "تصویر رسید خوانده نشد یا خراب است");
  }
}

export async function saveReceiptImage(tenantId: string, data: Buffer): Promise<string> {
  const safeTenant = String(tenantId).replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 60) || "unknown";
  const dir = path.join(receiptsRoot(), safeTenant);
  await fs.mkdir(dir, { recursive: true, mode: 0o700 });
  const filename = `${randomUUID()}.webp`;
  const full = path.join(dir, filename);
  await fs.writeFile(full, data, { mode: 0o600, flag: "wx" });
  return path.join(safeTenant, filename);
}

export function resolveReceiptPath(relative: string): string | null {
  if (!relative) return null;
  const root = receiptsRoot();
  const full = path.resolve(root, relative);
  if (!full.startsWith(root + path.sep)) return null; // path traversal guard
  return full;
}

export async function removeReceipt(relative: string): Promise<void> {
  const full = resolveReceiptPath(relative);
  if (!full) return;
  try { await fs.unlink(full); } catch {}
}
