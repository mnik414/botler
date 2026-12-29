// S3 backup settings, archive creation/uploads, history and cron scheduler.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { PrismaClient } from "@prisma/client";
import { db } from "@/lib/db";
import { getSetting, setSetting } from "@/lib/config";
import { encryptSecret, decryptSecret } from "@/lib/crypto";
import { logger } from "@/lib/logger";
import {
  deleteS3Object,
  listS3Objects,
  putS3Object,
  testS3Connection,
  type S3Config,
} from "@/lib/s3-client";

const execFileAsync = promisify(execFile);
const SETTING_KEY = "s3_backup";
const STATE_KEY = "s3_backup_state";
const BACKUP_KEY_RE = /^backup-\d{8}T\d{6}Z-(?:manual|cron)\.tar\.gz$/;

export interface StoredBackupConfig {
  enabled: boolean;
  endpoint: string;
  region: string;
  bucket: string;
  prefix: string;
  accessKeyId: string;
  secretAccessKeyEncrypted: string;
  forcePathStyle: boolean;
  cron: string;
  retentionDays: number;
  includeReceipts: boolean;
}

export interface BackupSettingsView {
  enabled: boolean;
  endpoint: string;
  region: string;
  bucket: string;
  prefix: string;
  accessKeyId: string;
  hasSecretAccessKey: boolean;
  forcePathStyle: boolean;
  cron: string;
  retentionDays: number;
  includeReceipts: boolean;
  configured: boolean;
}

export interface BackupRunRecord {
  id: string;
  trigger: string;
  status: string;
  bucket: string;
  key: string;
  sizeBytes: number;
  durationMs: number;
  error: string;
  startedAt: Date | string;
  finishedAt: Date | string | null;
  createdAt: Date | string;
}

const DEFAULT_CONFIG: StoredBackupConfig = {
  enabled: false,
  endpoint: "",
  region: "us-east-1",
  bucket: "",
  prefix: "botler-backups/",
  accessKeyId: "",
  secretAccessKeyEncrypted: "",
  forcePathStyle: false,
  cron: "0 3 * * *",
  retentionDays: 14,
  includeReceipts: true,
};

/* ───────────── Cron parsing (5 fields, UTC) ───────────── */

interface CronField {
  values: Set<number>;
  restricted: boolean;
}

export interface CronSpec {
  minutes: CronField;
  hours: CronField;
  daysOfMonth: CronField;
  months: CronField;
  daysOfWeek: CronField;
}

function parseCronField(raw: string, min: number, max: number, mapValue?: (n: number) => number): CronField | null {
  const text = String(raw || "").trim();
  if (!text) return null;
  const values = new Set<number>();
  const restricted = text !== "*";
  for (const part of text.split(",")) {
    const p = part.trim();
    if (!p) return null;
    const [rangePart, stepPart] = p.split("/");
    if (stepPart !== undefined && !/^\d+$/.test(stepPart)) return null;
    const step = stepPart !== undefined ? Number(stepPart) : 1;
    if (!Number.isInteger(step) || step <= 0) return null;
    let start: number;
    let end: number;
    if (rangePart === "*") {
      start = min;
      end = max;
    } else if (rangePart.includes("-")) {
      const [a, b] = rangePart.split("-");
      if (!/^\d+$/.test(a || "") || !/^\d+$/.test(b || "")) return null;
      start = Number(a);
      end = Number(b);
    } else if (/^\d+$/.test(rangePart)) {
      start = Number(rangePart);
      end = stepPart !== undefined ? max : start;
    } else {
      return null;
    }
    if (!Number.isInteger(start) || !Number.isInteger(end) || start < min || end > max || start > end) return null;
    for (let v = start; v <= end; v += step) {
      const mapped = mapValue ? mapValue(v) : v;
      if (mapped < min || mapped > max) return null;
      values.add(mapped);
    }
  }
  if (!values.size) return null;
  return { values, restricted };
}

export function parseCronExpression(expr: string): CronSpec | null {
  const parts = String(expr || "").trim().split(/\s+/);
  if (parts.length !== 5) return null;
  const minutes = parseCronField(parts[0], 0, 59);
  const hours = parseCronField(parts[1], 0, 23);
  const daysOfMonth = parseCronField(parts[2], 1, 31);
  const months = parseCronField(parts[3], 1, 12);
  const daysOfWeek = parseCronField(parts[4], 0, 7, (v) => (v === 7 ? 0 : v));
  if (!minutes || !hours || !daysOfMonth || !months || !daysOfWeek) return null;
  return { minutes, hours, daysOfMonth, months, daysOfWeek };
}

export function isValidCron(expr: string): boolean {
  return parseCronExpression(expr) !== null;
}

export function cronMatches(expr: string, date: Date = new Date()): boolean {
  const spec = parseCronExpression(expr);
  if (!spec) return false;
  if (!spec.minutes.values.has(date.getUTCMinutes())) return false;
  if (!spec.hours.values.has(date.getUTCHours())) return false;
  if (!spec.months.values.has(date.getUTCMonth() + 1)) return false;
  const domMatch = spec.daysOfMonth.values.has(date.getUTCDate());
  const dowMatch = spec.daysOfWeek.values.has(date.getUTCDay());
  if (spec.daysOfMonth.restricted && spec.daysOfWeek.restricted) return domMatch || dowMatch;
  return domMatch && dowMatch;
}

/* ───────────── Settings storage ───────────── */

function cleanBucket(raw: unknown): string {
  const v = typeof raw === "string" ? raw.trim() : "";
  if (!v) return "";
  if (!/^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/.test(v)) {
    throw new Error("نام باکت S3 نامعتبر است (۳ تا ۶۳ کاراکتر، حروف کوچک انگلیسی، عدد، نقطه یا خط تیره)");
  }
  return v;
}

function cleanEndpoint(raw: unknown): string {
  const v = typeof raw === "string" ? raw.trim() : "";
  if (!v) return "";
  let u: URL;
  try { u = new URL(v); } catch { throw new Error("آدرس Endpoint باید یک URL معتبر با http یا https باشد"); }
  if (u.protocol !== "https:" && u.protocol !== "http:") throw new Error("آدرس Endpoint باید با http:// یا https:// شروع شود");
  if (u.username || u.password) throw new Error("نام کاربری یا رمز را داخل آدرس Endpoint قرار ندهید");
  if (u.search || u.hash) throw new Error("آدرس Endpoint نباید query یا hash داشته باشد");
  if (v.length > 400) throw new Error("آدرس Endpoint بیش از حد طولانی است");
  return v.replace(/\/+$/, "");
}

function cleanPrefix(raw: unknown): string {
  let p = typeof raw === "string" ? raw.trim() : "";
  p = p.replace(/^\/+/, "");
  if (p.includes("..") || /[\r\n\t]/.test(p)) throw new Error("پیشوند مسیر S3 نامعتبر است");
  if (p.length > 200) throw new Error("پیشوند مسیر S3 بیش از حد طولانی است");
  if (p && !p.endsWith("/")) p += "/";
  return p;
}

function cleanRegion(raw: unknown): string {
  const v = typeof raw === "string" ? raw.trim() : "";
  if (!v) return "us-east-1";
  if (!/^[a-zA-Z0-9-]{2,40}$/.test(v)) throw new Error("منطقه (Region) نامعتبر است");
  return v;
}

function cleanKeyId(raw: unknown): string {
  const v = typeof raw === "string" ? raw.trim() : "";
  if (v.length > 250 || /[\r\n\t]/.test(v)) throw new Error("Access Key ID نامعتبر است");
  return v;
}

function cleanSecret(raw: unknown): string {
  const v = typeof raw === "string" ? raw.trim() : "";
  if (v.length > 600 || /[\r\n\t]/.test(v)) throw new Error("Secret Access Key نامعتبر است");
  return v;
}

function normalizeStored(raw: unknown): StoredBackupConfig {
  const o = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  return {
    enabled: o.enabled === true,
    endpoint: typeof o.endpoint === "string" ? o.endpoint : DEFAULT_CONFIG.endpoint,
    region: typeof o.region === "string" && o.region ? o.region : DEFAULT_CONFIG.region,
    bucket: typeof o.bucket === "string" ? o.bucket : "",
    prefix: typeof o.prefix === "string" ? o.prefix : DEFAULT_CONFIG.prefix,
    accessKeyId: typeof o.accessKeyId === "string" ? o.accessKeyId : "",
    secretAccessKeyEncrypted: typeof o.secretAccessKeyEncrypted === "string" ? o.secretAccessKeyEncrypted : "",
    forcePathStyle: o.forcePathStyle === true,
    cron: typeof o.cron === "string" && o.cron.trim() ? o.cron.trim() : DEFAULT_CONFIG.cron,
    retentionDays: typeof o.retentionDays === "number" && Number.isFinite(o.retentionDays) ? o.retentionDays : DEFAULT_CONFIG.retentionDays,
    includeReceipts: o.includeReceipts !== false,
  };
}

async function getStoredBackupConfig(): Promise<StoredBackupConfig> {
  return normalizeStored(await getSetting<any>(SETTING_KEY, DEFAULT_CONFIG));
}

function isConfigured(cfg: StoredBackupConfig): boolean {
  return !!(cfg.bucket && cfg.region && cfg.accessKeyId && cfg.secretAccessKeyEncrypted && isValidCron(cfg.cron));
}

export function toBackupSettingsView(cfg: StoredBackupConfig): BackupSettingsView {
  return {
    enabled: cfg.enabled,
    endpoint: cfg.endpoint,
    region: cfg.region,
    bucket: cfg.bucket,
    prefix: cfg.prefix,
    accessKeyId: cfg.accessKeyId,
    hasSecretAccessKey: !!cfg.secretAccessKeyEncrypted,
    forcePathStyle: cfg.forcePathStyle,
    cron: cfg.cron,
    retentionDays: cfg.retentionDays,
    includeReceipts: cfg.includeReceipts,
    configured: isConfigured(cfg),
  };
}

export async function getBackupSettingsView(): Promise<BackupSettingsView> {
  return toBackupSettingsView(await getStoredBackupConfig());
}

export async function saveBackupSettings(input: Record<string, unknown>): Promise<BackupSettingsView> {
  const current = await getStoredBackupConfig();
  const next: StoredBackupConfig = { ...current };
  if (typeof input.enabled === "boolean") next.enabled = input.enabled;
  if (input.endpoint !== undefined) next.endpoint = cleanEndpoint(input.endpoint);
  if (input.region !== undefined) next.region = cleanRegion(input.region);
  if (input.bucket !== undefined) next.bucket = cleanBucket(input.bucket);
  if (input.prefix !== undefined) next.prefix = cleanPrefix(input.prefix);
  if (input.accessKeyId !== undefined) next.accessKeyId = cleanKeyId(input.accessKeyId);
  if (input.forcePathStyle !== undefined) next.forcePathStyle = input.forcePathStyle === true;
  if (input.cron !== undefined) {
    const cron = typeof input.cron === "string" ? input.cron.trim() : "";
    if (!isValidCron(cron)) throw new Error("عبارت Cron نامعتبر است (۵ فیلد استاندارد، مثلاً 0 3 * * *)");
    next.cron = cron;
  }
  if (input.retentionDays !== undefined) {
    const n = Number(input.retentionDays);
    if (!Number.isInteger(n) || n < 1 || n > 3650) throw new Error("مدت نگهداری پشتیبان باید بین ۱ تا ۳۶۵۰ روز باشد");
    next.retentionDays = n;
  }
  if (input.includeReceipts !== undefined) next.includeReceipts = input.includeReceipts === true;
  if (input.clearSecretAccessKey === true) {
    next.secretAccessKeyEncrypted = "";
  } else if (typeof input.secretAccessKey === "string" && input.secretAccessKey.trim()) {
    const secret = cleanSecret(input.secretAccessKey);
    if (!secret) throw new Error("Secret Access Key نامعتبر است");
    next.secretAccessKeyEncrypted = encryptSecret(secret);
  }
  if (next.enabled && !isConfigured(next)) {
    throw new Error("برای فعال‌سازی پشتیبان‌گیری خودکار، نام باکت، کلید دسترسی، Secret و عبارت Cron معتبر لازم است");
  }
  await setSetting(SETTING_KEY, next);
  return toBackupSettingsView(next);
}

async function getInternalBackupConfig(): Promise<(StoredBackupConfig & { secretAccessKey: string }) | null> {
  const cfg = await getStoredBackupConfig();
  if (!cfg.bucket || !cfg.region || !cfg.accessKeyId || !cfg.secretAccessKeyEncrypted) return null;
  let secret = "";
  try { secret = decryptSecret(cfg.secretAccessKeyEncrypted); } catch { secret = ""; }
  if (!secret) return null;
  return { ...cfg, secretAccessKey: secret };
}

function toS3Config(cfg: StoredBackupConfig & { secretAccessKey: string }): S3Config {
  return {
    endpoint: cfg.endpoint,
    region: cfg.region,
    bucket: cfg.bucket,
    prefix: cfg.prefix,
    accessKeyId: cfg.accessKeyId,
    secretAccessKey: cfg.secretAccessKey,
    forcePathStyle: cfg.forcePathStyle,
  };
}

export async function testBackupConnection(): Promise<{ ok: true }> {
  const cfg = await getInternalBackupConfig();
  if (!cfg) throw new Error("تنظیمات S3 کامل نیست؛ ابتدا باکت، کلیدها و Region را ذخیره کنید");
  return testS3Connection(toS3Config(cfg));
}

/* ───────────── Backup creation & upload ───────────── */

let backupInProgress = false;

function timestampForFile(date: Date): string {
  return date.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
}

function sqlQuote(value: string): string {
  return value.replace(/'/g, "''");
}

async function snapshotSqlite(snapshotPath: string): Promise<void> {
  await db.$executeRawUnsafe(`VACUUM INTO '${sqlQuote(snapshotPath)}'`);
  const stat = fs.statSync(snapshotPath);
  if (!stat.size || stat.size < 4096) throw new Error("ساخت فایل پشتیبان پایگاه‌داده ناموفق بود");
  // Verify the snapshot is a readable SQLite database.
  const checker = new PrismaClient({ datasourceUrl: `file:${snapshotPath}` });
  try {
    const rows = await checker.$queryRawUnsafe<any[]>("PRAGMA integrity_check;");
    const result = rows?.[0] ? Object.values(rows[0])[0] : "";
    if (String(result || "").toLowerCase() !== "ok") throw new Error("بررسی سلامت پشتیبان پایگاه‌داده ناموفق بود");
  } finally {
    await checker.$disconnect().catch(() => {});
  }
}

async function createBackupArchive(params: { trigger: "manual" | "cron"; includeReceipts: boolean }): Promise<{ archivePath: string; cleanup: () => void; size: number }> {
  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), "botler-backup-"));
  const archivePath = path.join(os.tmpdir(), `botler-backup-${process.pid}-${Date.now()}.tar.gz`);
  const cleanup = () => {
    try { fs.rmSync(workDir, { recursive: true, force: true }); } catch {}
    try { fs.rmSync(archivePath, { force: true }); } catch {}
  };
  try {
    const dbSnapshot = path.join(workDir, "custom.db");
    await snapshotSqlite(dbSnapshot);
    let receiptsIncluded = false;
    const receiptsSource = process.env.RECEIPTS_DIR || path.join(process.cwd(), "data", "receipts");
    if (params.includeReceipts && fs.existsSync(receiptsSource)) {
      const target = path.join(workDir, "receipts");
      fs.mkdirSync(target, { recursive: true });
      try {
        fs.cpSync(receiptsSource, target, { recursive: true });
        receiptsIncluded = true;
      } catch (e: any) {
        logger.warn("backup receipts copy failed", { error: e?.message || String(e) });
      }
    }
    fs.writeFileSync(
      path.join(workDir, "manifest.json"),
      JSON.stringify({
        app: "botler",
        format: "botler-backup-v1",
        createdAt: new Date().toISOString(),
        trigger: params.trigger,
        database: "custom.db",
        receiptsIncluded,
      }, null, 2),
      "utf8",
    );
    await execFileAsync("tar", ["-czf", archivePath, "-C", workDir, "."], { timeout: 120_000, maxBuffer: 4 * 1024 * 1024 });
    const stat = fs.statSync(archivePath);
    if (!stat.size) throw new Error("ساخت آرشیو پشتیبان ناموفق بود");
    return { archivePath, cleanup, size: stat.size };
  } catch (e) {
    cleanup();
    throw e;
  }
}

async function pruneOldBackups(cfg: StoredBackupConfig & { secretAccessKey: string }, keepPrefix: string): Promise<number> {
  if (!cfg.retentionDays || cfg.retentionDays <= 0) return 0;
  const cutoff = Date.now() - cfg.retentionDays * 86_400_000;
  const objects = await listS3Objects(toS3Config(cfg), cfg.prefix);
  let removed = 0;
  for (const obj of objects) {
    if (!obj.key.startsWith(keepPrefix)) continue;
    const relative = obj.key.slice(keepPrefix.length);
    if (!BACKUP_KEY_RE.test(relative)) continue;
    const ts = Date.parse(obj.lastModified);
    if (!Number.isFinite(ts) || ts >= cutoff) continue;
    try {
      await deleteS3Object(toS3Config(cfg), obj.key);
      removed++;
    } catch (e: any) {
      logger.warn("backup retention delete failed", { key: obj.key, error: e?.message || String(e) });
    }
  }
  return removed;
}

export async function runBackupNow(trigger: "manual" | "cron"): Promise<BackupRunRecord> {
  if (backupInProgress) throw new Error("یک پشتیبان‌گیری در حال اجرا است؛ کمی بعد دوباره تلاش کنید");
  const cfg = await getInternalBackupConfig();
  if (!cfg) throw new Error("تنظیمات S3 کامل نیست؛ ابتدا باکت، کلیدها و Region را ذخیره کنید");
  backupInProgress = true;
  const startedAt = new Date();
  let archiveCleanup: (() => void) | null = null;
  let uploadedKey = "";
  try {
    const archive = await createBackupArchive({
      trigger,
      includeReceipts: cfg.includeReceipts !== false,
    });
    archiveCleanup = archive.cleanup;
    const buf = fs.readFileSync(archive.archivePath);
    const stamp = timestampForFile(startedAt);
    uploadedKey = `${cfg.prefix}backup-${stamp}-${trigger}.tar.gz`;
    await putS3Object(toS3Config(cfg), uploadedKey, buf, "application/gzip");
    // Retention failure must not mark a successful upload as failed.
    try {
      await pruneOldBackups(cfg, cfg.prefix);
    } catch (e: any) {
      logger.warn("backup retention prune failed", { error: e?.message || String(e) });
    }
    const finishedAt = new Date();
    const run = await db.backupRun.create({
      data: {
        trigger,
        status: "success",
        bucket: cfg.bucket,
        key: uploadedKey,
        sizeBytes: buf.length,
        durationMs: Math.max(0, finishedAt.getTime() - startedAt.getTime()),
        error: "",
        startedAt,
        finishedAt,
      },
    });
    await db.backupRun.deleteMany({
      where: { id: { notIn: (await db.backupRun.findMany({ orderBy: { createdAt: "desc" }, take: 100, select: { id: true } })).map((r) => r.id) } },
    }).catch(() => {});
    return run;
  } catch (e: any) {
    const finishedAt = new Date();
    const message = String(e?.message || e || "backup failed").slice(0, 800);
    logger.error("backup failed", { trigger, error: message });
    await db.backupRun.create({
      data: {
        trigger,
        status: "failed",
        bucket: cfg.bucket,
        key: uploadedKey,
        sizeBytes: 0,
        durationMs: Math.max(0, finishedAt.getTime() - startedAt.getTime()),
        error: message,
        startedAt,
        finishedAt,
      },
    }).catch(() => {});
    throw new Error(message);
  } finally {
    archiveCleanup?.();
    backupInProgress = false;
  }
}

export async function listBackupRuns(limit = 25): Promise<BackupRunRecord[]> {
  return db.backupRun.findMany({ orderBy: { createdAt: "desc" }, take: Math.max(1, Math.min(100, limit)) });
}

/* ───────────── Cron scheduler ───────────── */

export async function runBackupSchedulerTick(now: Date = new Date()): Promise<{ ran: boolean; skipped?: string }> {
  const cfg = await getStoredBackupConfig();
  if (!cfg.enabled) return { ran: false, skipped: "disabled" };
  if (!isConfigured(cfg)) return { ran: false, skipped: "not_configured" };
  if (!cronMatches(cfg.cron, now)) return { ran: false, skipped: "cron" };
  const slot = now.toISOString().slice(0, 16);
  const state = await getSetting<{ lastCronSlot?: string }>(STATE_KEY, {});
  if (state && state.lastCronSlot === slot) return { ran: false, skipped: "already_ran" };
  await setSetting(STATE_KEY, { ...(state || {}), lastCronSlot: slot, lastTriggeredAt: now.toISOString() });
  try {
    await runBackupNow("cron");
    return { ran: true };
  } catch (e: any) {
    logger.error("scheduled backup failed", { error: e?.message || String(e) });
    return { ran: true, skipped: "failed" };
  }
}

export function startBackupScheduler(): void {
  const g = globalThis as any;
  if (g.__botlerBackupSchedulerStarted) return;
  g.__botlerBackupSchedulerStarted = true;
  const tick = () => {
    runBackupSchedulerTick().catch((e) => logger.warn("backup scheduler tick failed", { error: e?.message || String(e) }));
  };
  const first = setTimeout(tick, 15_000);
  (first as any).unref?.();
  const timer = setInterval(tick, 60_000);
  (timer as any).unref?.();
}
