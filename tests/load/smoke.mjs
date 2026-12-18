#!/usr/bin/env node
// Load smoke test: concurrent requests to health, marketplace and plans.
const base = process.env.LOAD_BASE_URL || "http://127.0.0.1:3000";
const concurrency = Number(process.env.LOAD_CONCURRENCY || 20);
const total = Number(process.env.LOAD_TOTAL || 200);
const urls = ["/api/health", "/api/marketplace", "/api/plans"];
const latencies = [];
let errors = 0;
async function one(i) {
  const path = urls[i % urls.length];
  const start = performance.now();
  try {
    // Simulate distinct clients behind a trusted proxy so per-IP rate limits are not the bottleneck under test.
    const ip = `198.51.${Math.floor(i / 200) % 250}.${(i % 200) + 1}`;
    const res = await fetch(base + path, { signal: AbortSignal.timeout(5000), headers: { "x-forwarded-for": ip } });
    if (res.status >= 500 || res.status === 0) errors++;
    await res.arrayBuffer();
  } catch { errors++; }
  latencies.push(performance.now() - start);
}
async function worker(from, to) { for (let i = from; i < to; i++) await one(i); }
const started = performance.now();
const per = Math.ceil(total / concurrency);
await Promise.all(Array.from({ length: concurrency }, (_, w) => worker(w * per, Math.min(total, (w + 1) * per))));
latencies.sort((a, b) => a - b);
const p95 = latencies[Math.floor(latencies.length * 0.95)] || 0;
const avg = latencies.reduce((s, v) => s + v, 0) / (latencies.length || 1);
const errorRate = errors / (latencies.length || 1);
console.log(JSON.stringify({ total: latencies.length, errors, errorRate: Number(errorRate.toFixed(4)), avgMs: Number(avg.toFixed(1)), p95Ms: Number(p95.toFixed(1)), durationMs: Math.round(performance.now() - started) }, null, 2));
if (errorRate > 0.01) { console.error("FAIL: error rate > 1%"); process.exit(1); }
if (p95 > 2000) { console.error("FAIL: p95 latency > 2000ms"); process.exit(1); }
console.log("load smoke: OK");
