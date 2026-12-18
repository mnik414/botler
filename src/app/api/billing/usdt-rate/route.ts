import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { clientIp, rateLimit, tooManyRequests } from "@/lib/rate-limit";
import { getPlatformSettings } from "@/lib/config";
import { handleRouteError } from "@/lib/http";

const CACHE_KEY = "usdt_toman_rate";
const CACHE_TTL_MS = 10 * 60 * 1000;
const FALLBACK_RATE = 160000;
const VALID_MIN = 10000;
const VALID_MAX = 100_000_000;

interface RateCache { rate: number; source: string; fetchedAt: string }

let inflight: Promise<RateCache> | null = null;
let memCache: RateCache | null = null;

async function fetchRate(source: string, fn: () => Promise<number | null>): Promise<RateCache | null> {
  try {
    const rate = await fn();
    if (typeof rate === "number" && Number.isFinite(rate) && rate >= VALID_MIN && rate <= VALID_MAX) {
      return { rate: Math.round(rate), source, fetchedAt: new Date().toISOString() };
    }
  } catch {}
  return null;
}

const SOURCES: [string, () => Promise<number | null>][] = [
  ["Nobitex", async () => {
    const res = await fetch("https://api.nobitex.ir/market/stats?srcCurrency=usdt&dstCurrency=rls", { signal: AbortSignal.timeout(6000), headers: { "User-Agent": "Butler/1.0" } });
    if (!res.ok) return null;
    const data = await res.json();
    const latest = data?.stats?.["usdt-rls"]?.latest;
    return latest != null && !isNaN(Number(latest)) ? Number(latest) / 10 : null;
  }],
  ["Wallex", async () => {
    const res = await fetch("https://api.wallex.ir/v1/market?quote_currency=tmn", { signal: AbortSignal.timeout(6000), headers: { "User-Agent": "Butler/1.0" } });
    if (!res.ok) return null;
    const data = await res.json();
    const m = data?.result?.symbols?.["USDTTMN"];
    const price = Number(m?.latest || m?.ask || m?.bid);
    return Number.isFinite(price) && price > 0 ? price : null;
  }],
  ["Ramzinex", async () => {
    const res = await fetch("https://publicapi.ramzinex.com/exchange/api/v1.0/exchange/pairs/?base_symbol=usdt&quote_symbol=rls", { signal: AbortSignal.timeout(6000), headers: { "User-Agent": "Butler/1.0" } });
    if (!res.ok) return null;
    const data = await res.json();
    const price = Number(data?.data?.price || data?.data?.last_price);
    return Number.isFinite(price) && price > 0 ? price / 10 : null;
  }],
];

async function readStored(): Promise<RateCache | null> {
  try {
    const cfg = await db.platformConfig.findUnique({ where: { key: CACHE_KEY } });
    if (!cfg) return null;
    const parsed = JSON.parse(cfg.valueJson);
    const value = parsed?.value !== undefined ? parsed.value : parsed;
    if (value && typeof value.rate === "number" && value.rate > 0) return value as RateCache;
  } catch {}
  return null;
}

async function storeRate(cache: RateCache) {
  memCache = cache;
  try {
    await db.platformConfig.upsert({
      where: { key: CACHE_KEY },
      create: { key: CACHE_KEY, valueJson: JSON.stringify(cache) },
      update: { valueJson: JSON.stringify(cache) },
    });
  } catch {}
}

async function resolveRate(): Promise<{ rate: number; source: string; cached: boolean; fetchedAt: string }> {
  const settings = await getPlatformSettings();
  if (settings.usdtRateOverride) {
    return { rate: settings.usdtRateOverride, source: "admin_override", cached: true, fetchedAt: new Date().toISOString() };
  }
  if (memCache && Date.now() - new Date(memCache.fetchedAt).getTime() < CACHE_TTL_MS) {
    return { ...memCache, cached: true };
  }
  const stored = await readStored();
  if (stored && Date.now() - new Date(stored.fetchedAt).getTime() < CACHE_TTL_MS) {
    memCache = stored;
    return { ...stored, cached: true };
  }
  if (!inflight) {
    inflight = (async () => {
      for (const [name, fn] of SOURCES) {
        const result = await fetchRate(name, fn);
        if (result) { await storeRate(result); return result; }
      }
      return stored || { rate: FALLBACK_RATE, source: "fallback (last known/default)", fetchedAt: new Date().toISOString() };
    })().finally(() => { inflight = null; });
  }
  const fresh = await inflight;
  return { ...fresh, cached: false };
}

export async function GET(req: Request) {
  try {
    const limit = await rateLimit(`usdt-rate:${clientIp(req)}`, 30, 60_000);
    if (!limit.ok) return tooManyRequests(limit.retryAfterSec);
    const result = await resolveRate();
    return NextResponse.json(result, { headers: { "Cache-Control": "public, max-age=60" } });
  } catch (e) {
    return handleRouteError(e, "billing/usdt-rate");
  }
}
