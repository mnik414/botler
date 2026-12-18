// Minimal ZIP reader with zip-bomb protections, used for DOCX validation and
// in-repo XLSX extraction (replaces vulnerable xlsx@0.18.5).
import zlib from "node:zlib";

export class ZipError extends Error {
  code: string;
  constructor(message: string, code = "ZIP_INVALID") {
    super(message);
    this.code = code;
  }
}

export interface ZipLimits {
  maxEntries: number;
  maxTotalUncompressed: number;
  maxSingleUncompressed: number;
  maxCompressionRatio: number;
}

const DEFAULT_LIMITS: ZipLimits = {
  maxEntries: 500,
  maxTotalUncompressed: 50 * 1024 * 1024,
  maxSingleUncompressed: 20 * 1024 * 1024,
  maxCompressionRatio: 120,
};

export interface ZipEntry {
  name: string;
  method: number;
  compressedSize: number;
  uncompressedSize: number;
  localOffset: number;
}

export function parseZipDirectory(buf: Buffer, limits: Partial<ZipLimits> = {}): { entries: ZipEntry[]; limits: ZipLimits } {
  const lim = { ...DEFAULT_LIMITS, ...limits };
  if (buf.length < 22 || buf[0] !== 0x50 || buf[1] !== 0x4b) throw new ZipError("فایل ZIP/DOCX/XLSX معتبر نیست", "ZIP_INVALID");
  // Locate End Of Central Directory (search last 64KB)
  let eocd = -1;
  const minPos = Math.max(0, buf.length - 65557);
  for (let i = buf.length - 22; i >= minPos; i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new ZipError("ساختار فایل فشرده معتبر نیست", "ZIP_INVALID");
  const entryCount = buf.readUInt16LE(eocd + 10);
  const cdSize = buf.readUInt32LE(eocd + 12);
  const cdOffset = buf.readUInt32LE(eocd + 16);
  if (entryCount > lim.maxEntries) throw new ZipError("تعداد فایل‌های داخلی بیش از حد مجاز است", "ZIP_BOMB");
  if (cdOffset + cdSize > buf.length) throw new ZipError("ساختار فایل فشرده معتبر نیست", "ZIP_INVALID");
  const entries: ZipEntry[] = [];
  let p = cdOffset;
  let totalUncompressed = 0;
  for (let i = 0; i < entryCount; i++) {
    if (p + 46 > buf.length || buf.readUInt32LE(p) !== 0x02014b50) throw new ZipError("ساختار فایل فشرده معتبر نیست", "ZIP_INVALID");
    const method = buf.readUInt16LE(p + 10);
    const compressedSize = buf.readUInt32LE(p + 20);
    const uncompressedSize = buf.readUInt32LE(p + 24);
    const nameLen = buf.readUInt16LE(p + 28);
    const extraLen = buf.readUInt16LE(p + 30);
    const commentLen = buf.readUInt16LE(p + 32);
    const localOffset = buf.readUInt32LE(p + 42);
    const name = buf.subarray(p + 46, p + 46 + nameLen).toString("utf8");
    if (uncompressedSize > lim.maxSingleUncompressed) throw new ZipError("حجم فایل‌های داخلی بیش از حد مجاز است", "ZIP_BOMB");
    totalUncompressed += uncompressedSize;
    if (totalUncompressed > lim.maxTotalUncompressed) throw new ZipError("حجم بازشده فایل فشرده بیش از حد مجاز است", "ZIP_BOMB");
    if (compressedSize > 0 && uncompressedSize / Math.max(1, compressedSize) > lim.maxCompressionRatio) {
      throw new ZipError("نسبت فشرده‌سازی غیرعادی است (احتمال zip-bomb)", "ZIP_BOMB");
    }
    entries.push({ name, method, compressedSize, uncompressedSize, localOffset });
    p += 46 + nameLen + extraLen + commentLen;
  }
  return { entries, limits: lim };
}

export function readZipEntry(buf: Buffer, entry: ZipEntry, limits: ZipLimits): Buffer {
  const p = entry.localOffset;
  if (p + 30 > buf.length || buf.readUInt32LE(p) !== 0x04034b50) throw new ZipError("ساختار فایل فشرده معتبر نیست", "ZIP_INVALID");
  const nameLen = buf.readUInt16LE(p + 26);
  const extraLen = buf.readUInt16LE(p + 28);
  const start = p + 30 + nameLen + extraLen;
  const end = start + entry.compressedSize;
  if (end > buf.length) throw new ZipError("فایل فشرده ناقص است", "ZIP_INVALID");
  const data = buf.subarray(start, end);
  if (entry.method === 0) {
    if (data.length > entry.uncompressedSize || data.length > limits.maxSingleUncompressed) throw new ZipError("حجم محتوا غیرمجاز است", "ZIP_BOMB");
    return Buffer.from(data);
  }
  if (entry.method === 8) {
    try {
      const out = zlib.inflateRawSync(data, { maxOutputLength: Math.min(limits.maxSingleUncompressed, entry.uncompressedSize || limits.maxSingleUncompressed) + 1024 });
      if (out.length > limits.maxSingleUncompressed) throw new ZipError("حجم بازشده غیرمجاز است", "ZIP_BOMB");
      return out;
    } catch (e: any) {
      if (e instanceof ZipError) throw e;
      throw new ZipError("باز کردن فایل فشرده ممکن نشد", "ZIP_BOMB");
    }
  }
  throw new ZipError("روش فشرده‌سازی پشتیبانی نمی‌شود", "ZIP_UNSUPPORTED");
}

export function validateZipPackage(buf: Buffer, requiredPaths: string[]): { entries: ZipEntry[]; limits: ZipLimits } {
  const parsed = parseZipDirectory(buf);
  const names = new Set(parsed.entries.map((e) => e.name));
  for (const req of requiredPaths) {
    if (!names.has(req)) throw new ZipError("ساختار فایل با فرمت اعلام‌شده مطابقت ندارد", "FILE_TYPE_MISMATCH");
  }
  return parsed;
}

export function readZipFile(buf: Buffer, parsed: { entries: ZipEntry[]; limits: ZipLimits }, name: string): Buffer | null {
  const entry = parsed.entries.find((e) => e.name === name);
  if (!entry) return null;
  return readZipEntry(buf, entry, parsed.limits);
}
