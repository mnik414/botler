// Runs Lighthouse (mobile + desktop) against the production build with the
// realistic demo fixtures and writes a summary JSON for SEO_REPORT.md.
// Usage: npx tsx scripts/lighthouse-audit.ts
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { startMockAi, startTestEnv, seedAdmin } from "../tests/helpers/test-env";
import { seedUiFixtures } from "../tests/helpers/ui-fixtures";

const OUT_DIR = path.resolve(process.cwd(), "docs/seo");
fs.mkdirSync(OUT_DIR, { recursive: true });

async function main() {
  const mockAi = await startMockAi();
  const env = await startTestEnv({
    mockAi,
    extraEnv: { LOG_LEVEL: "error" },
    setupDb: async (prisma, ctx) => {
      await seedAdmin(prisma, "admin@test.local", "AdminPass123!");
      await seedUiFixtures(prisma, ctx, { adminEmail: "admin@test.local", adminPassword: "AdminPass123!" });
    },
  });
  const pages = [
    { name: "home-mobile", path: "/", preset: "" },
    { name: "home-desktop", path: "/", preset: "desktop" },
    { name: "pricing-mobile", path: "/pricing", preset: "" },
    { name: "pricing-desktop", path: "/pricing", preset: "desktop" },
    { name: "features-mobile", path: "/features", preset: "" },
    { name: "features-desktop", path: "/features", preset: "desktop" },
    { name: "faq-mobile", path: "/faq", preset: "" },
    { name: "guide-mobile", path: "/guides/add-ai-chatbot-to-website", preset: "" },
    { name: "tenant-mobile", path: "/demo-cafe", preset: "" },
  ];
  const summary: any[] = [];
  try {
    const lhBin = path.resolve(process.cwd(), "node_modules/lighthouse/cli/index.js");
    for (const p of pages) {
      const out = path.join("/tmp/opencode", `lh-${p.name}.json`);
      const args = [
        lhBin, env.base + p.path,
        "--output=json", `--output-path=${out}`, "--quiet",
        "--chrome-flags=--headless=new --no-sandbox --disable-gpu --disable-dev-shm-usage",
        "--max-wait-for-load=45000",
      ];
      if (p.preset) args.push("--preset=" + p.preset);
      const res = spawnSync(process.execPath, args, { encoding: "utf8", timeout: 120000, env: { ...process.env, CHROME_PATH: process.env.CHROME_PATH || "/usr/bin/google-chrome" } });
      if (res.status !== 0 || !fs.existsSync(out)) {
        console.error("Lighthouse failed for", p.name, res.status, (res.stderr || res.stdout || "").slice(-500));
        summary.push({ name: p.name, path: p.path, error: (res.stderr || res.stdout || "").slice(-500) });
        continue;
      }
      const report = JSON.parse(fs.readFileSync(out, "utf8"));
      const c = report.categories || {};
      const a = report.audits || {};
      const row = {
        name: p.name, path: p.path, url: env.base + p.path,
        performance: Math.round((c.performance?.score ?? 0) * 100),
        accessibility: Math.round((c.accessibility?.score ?? 0) * 100),
        bestPractices: Math.round((c["best-practices"]?.score ?? 0) * 100),
        seo: Math.round((c.seo?.score ?? 0) * 100),
        lcpMs: Math.round(a["largest-contentful-paint"]?.numericValue ?? 0),
        cls: Number((a["cumulative-layout-shift"]?.numericValue ?? 0).toFixed(3)),
        tbtMs: Math.round(a["total-blocking-time"]?.numericValue ?? 0),
        speedIndexMs: Math.round(a["speed-index"]?.numericValue ?? 0),
        failedAudits: Object.values(a).filter((x: any) => x && x.score !== null && x.score < 1 && ["binary", "numeric"].includes(x.scoreDisplayMode)).map((x: any) => x.id).slice(0, 20),
      };
      summary.push(row);
      console.log(JSON.stringify(row));
    }
  } finally {
    await env.close();
    await mockAi.close();
  }
  fs.writeFileSync(path.join(OUT_DIR, "lighthouse-summary.json"), JSON.stringify(summary, null, 2));
  const failed = summary.filter((r) => r.error || r.performance < 85 || r.accessibility < 95 || r.bestPractices < 95 || r.seo < 95);
  console.log("Lighthouse pages:", summary.length, "below target:", failed.length);
  if (failed.length) { console.log(JSON.stringify(failed, null, 2)); process.exit(1); }
}
main().catch((e) => { console.error(e); process.exit(1); });
