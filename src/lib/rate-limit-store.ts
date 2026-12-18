// Rate-limit store abstraction: in-memory default, Redis when REDIS_URL is set,
// plus DB-durable buckets for critical limits (login/signup).
import net from "node:net";
import tls from "node:tls";
import { db } from "@/lib/db";

export interface RateStoreResult {
  count: number;
  resetAtMs: number;
}

export interface RateLimitStore {
  incr(key: string, windowMs: number): Promise<RateStoreResult>;
  reset?: () => void;
}

interface Bucket { count: number; resetAt: number }
const memory = new Map<string, Bucket>();
const MAX_KEYS = 50_000;
let lastSweep = 0;
function sweep(now: number) {
  if (now - lastSweep < 60_000 && memory.size < MAX_KEYS) return;
  lastSweep = now;
  for (const [k, b] of memory) if (b.resetAt <= now) memory.delete(k);
  if (memory.size >= MAX_KEYS) {
    let removed = 0;
    for (const k of memory.keys()) { memory.delete(k); if (++removed >= MAX_KEYS / 2) break; }
  }
}

export const memoryStore: RateLimitStore = {
  async incr(key, windowMs) {
    const now = Date.now();
    sweep(now);
    const bucket = memory.get(key);
    if (!bucket || bucket.resetAt <= now) {
      const fresh = { count: 1, resetAt: now + windowMs };
      memory.set(key, fresh);
      return { count: fresh.count, resetAtMs: fresh.resetAt };
    }
    bucket.count += 1;
    return { count: bucket.count, resetAtMs: bucket.resetAt };
  },
  reset() { memory.clear(); },
};

// Minimal RESP client for INCR/PEXPIRE/PTTL (no dependency). Falls back to memory on error.
class MiniRedis {
  private socket: net.Socket | null = null;
  private buffer = "";
  private pending: ((line: string) => void)[] = [];
  private queue: Promise<any> = Promise.resolve();
  private url: URL;
  constructor(url: string) {
    this.url = new URL(url);
  }
  private connect(): Promise<void> {
    if (this.socket && !this.socket.destroyed) return Promise.resolve();
    return new Promise((resolve, reject) => {
      const port = Number(this.url.port || 6379);
      const sock = this.url.protocol === "rediss:"
        ? tls.connect({ host: this.url.hostname, port })
        : net.connect({ host: this.url.hostname, port });
      let ready = false;
      const fail = (e: any) => { if (!ready) reject(e); else { this.socket = null; } };
      sock.on("error", fail);
      sock.on("data", (chunk: Buffer) => {
        this.buffer += chunk.toString("utf8");
        const lines = this.buffer.split("\r\n");
        this.buffer = lines.pop() || "";
        for (const line of lines) {
          const cb = this.pending.shift();
          if (cb) cb(line);
        }
      });
      sock.on("close", () => { this.socket = null; });
      const onConnect = async () => {
        this.socket = sock;
        const pass = decodeURIComponent(this.url.password || "");
        const user = decodeURIComponent(this.url.username || "");
        if (pass) await this.commandRaw(user ? `AUTH ${user} ${pass}` : `AUTH ${pass}`);
        const dbIndex = this.url.pathname.replace("/", "");
        if (dbIndex) await this.commandRaw(`SELECT ${Number(dbIndex) || 0}`);
        ready = true;
        resolve();
      };
      if (this.url.protocol === "rediss:") sock.once("secureConnect", onConnect);
      else sock.once("connect", onConnect);
    });
  }
  private commandRaw(cmd: string): Promise<string> {
    return new Promise((resolve, reject) => {
      if (!this.socket) return reject(new Error("redis not connected"));
      this.pending.push((line) => resolve(line));
      this.socket.write(`*${cmd.split(" ").length}\r\n` + cmd.split(" ").map((p) => `$${Buffer.byteLength(p)}\r\n${p}\r\n`).join(""));
    });
  }
  private async command(parts: string[]): Promise<any> {
    await this.connect();
    const payload = `*${parts.length}\r\n` + parts.map((p) => `$${Buffer.byteLength(p)}\r\n${p}\r\n`).join("");
    return new Promise((resolve, reject) => {
      if (!this.socket) return reject(new Error("redis not connected"));
      this.pending.push((line) => {
        if (line.startsWith("-")) return reject(new Error(line.slice(1)));
        resolve(line.startsWith(":") ? Number(line.slice(1)) : line);
      });
      this.socket.write(payload);
    });
  }
  run<T>(fn: () => Promise<T>): Promise<T> {
    const next = this.queue.then(fn, fn);
    this.queue = next.catch(() => {});
    return next;
  }
  async incrWindow(key: string, windowMs: number): Promise<RateStoreResult> {
    return this.run(async () => {
      const count = await this.command(["INCR", key]);
      let pttl = await this.command(["PTTL", key]);
      if (pttl < 0) {
        await this.command(["PEXPIRE", key, String(windowMs)]);
        pttl = windowMs;
      }
      return { count, resetAtMs: Date.now() + Number(pttl) };
    });
  }
}

let redisClient: MiniRedis | null = null;
let redisWarned = false;

export function getRedisStore(): RateLimitStore | null {
  const url = process.env.REDIS_URL;
  if (!url) return null;
  if (!redisClient) redisClient = new MiniRedis(url);
  const client = redisClient;
  return {
    async incr(key, windowMs) {
      try {
        return await client.incrWindow(`rl:${key}`, windowMs);
      } catch (e: any) {
        if (!redisWarned) {
          redisWarned = true;
          console.warn("[rate-limit] Redis unavailable, falling back to memory:", e?.message);
        }
        return memoryStore.incr(key, windowMs);
      }
    },
  };
}

export async function getStore(): Promise<RateLimitStore> {
  return getRedisStore() || memoryStore;
}

// Durable DB-backed fallback for critical limits. Survives restarts and is
// shared across processes. Uses a conditional UPDATE for atomicity.
export async function incrDurable(key: string, limit: number, windowMs: number): Promise<{ ok: boolean; retryAfterSec: number }> {
  const now = new Date();
  const resetAt = new Date(now.getTime() + windowMs);
  try {
    // Try atomic increment of an existing, unexpired bucket under the limit.
    const updated = await db.rateLimitBucket.updateMany({
      where: { key, resetAt: { gt: now }, count: { lt: limit } },
      data: { count: { increment: 1 } },
    });
    if (updated.count > 0) return { ok: true, retryAfterSec: 0 };
    const existing = await db.rateLimitBucket.findUnique({ where: { key } });
    if (!existing) {
      try {
        await db.rateLimitBucket.create({ data: { key, count: 1, resetAt } });
        return { ok: true, retryAfterSec: 0 };
      } catch (e: any) {
        if (e?.code === "P2002") {
          const retry = await db.rateLimitBucket.updateMany({
            where: { key, resetAt: { gt: now }, count: { lt: limit } },
            data: { count: { increment: 1 } },
          });
          if (retry.count > 0) return { ok: true, retryAfterSec: 0 };
          const row = await db.rateLimitBucket.findUnique({ where: { key } });
          return { ok: false, retryAfterSec: Math.max(1, Math.ceil(((row?.resetAt?.getTime() || Date.now()) - Date.now()) / 1000)) };
        }
        throw e;
      }
    }
    if (existing.resetAt <= now) {
      // Expired bucket: reset atomically only if still expired.
      const reset = await db.rateLimitBucket.updateMany({
        where: { key, resetAt: { lte: now } },
        data: { count: 1, resetAt },
      });
      if (reset.count > 0) return { ok: true, retryAfterSec: 0 };
      return { ok: false, retryAfterSec: Math.max(1, Math.ceil((existing.resetAt.getTime() - now.getTime()) / 1000)) };
    }
    return { ok: false, retryAfterSec: Math.max(1, Math.ceil((existing.resetAt.getTime() - now.getTime()) / 1000)) };
  } catch (e) {
    console.error("[rate-limit] durable bucket failed, memory fallback", e);
    const r = await memoryStore.incr(`durable:${key}`, windowMs);
    return r.count <= limit ? { ok: true, retryAfterSec: 0 } : { ok: false, retryAfterSec: Math.max(1, Math.ceil((r.resetAtMs - Date.now()) / 1000)) };
  }
}
