// Verifies PDF ingestion in `next dev` (in addition to the standalone build
// covered by integration tests).
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import bcrypt from "bcryptjs";
import { PrismaClient } from "@prisma/client";
import { PLAN_SEED } from "../prisma/seed-data";
import { TestClient, uploadFile, waitFor } from "./helpers/test-env";

test("PDF upload and extraction works under next dev", { timeout: 120000 }, async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "butler-dev-"));
  const dbUrl = `file:${path.join(tmp, "dev.db")}`;
  const mig = spawnSync("npx", ["prisma", "migrate", "deploy"], { env: { ...process.env, DATABASE_URL: dbUrl }, encoding: "utf8" });
  assert.equal(mig.status, 0, mig.stderr);
  const prisma = new PrismaClient({ datasourceUrl: dbUrl });
  const plan = await prisma.plan.create({ data: { code: "growth", name: "Growth", description: "growth", priceMonthly: 100000, messageLimit: 1000, conversationLimit: 100, voiceMinutes: 0, tokenLimit: 100000, featuresJson: "[]" } });
  const tenant = await prisma.tenant.create({ data: { slug: "devpdf", name: "دِو PDF", businessType: "other", planId: plan.id, status: "active", subscription: { create: { planId: plan.id, status: "active", renewsAt: new Date(Date.now() + 86400000 * 30) } }, agent: { create: { name: "منشی" } } } });
  await prisma.user.create({ data: { email: "dev@test.local", name: "Dev Owner", passwordHash: await bcrypt.hash("DevPass123!", 4), role: "business_owner", tenantId: tenant.id, emailVerifiedAt: new Date() } });
  const port = 3500 + Math.floor(Math.random() * 500);
  const base = `http://127.0.0.1:${port}`;
  const devDistDir = ".next-devpdf";
  const devDistAbs = path.resolve(process.cwd(), devDistDir);
  fs.rmSync(devDistAbs, { recursive: true, force: true });
  const logs: string[] = [];
  const proc = spawn(path.resolve(process.cwd(), "node_modules/.bin/next"), ["dev", "-p", String(port), "-H", "127.0.0.1"], {
    cwd: process.cwd(),
    env: { ...process.env, NODE_ENV: "development", NEXT_DIST_DIR: devDistDir, DATABASE_URL: dbUrl, JWT_SECRET: "dev-pdf-test-secret-0123456789abcdef0123456789", SECRETS_ENCRYPTION_KEY: "dev-pdf-enc-key-0123456789abcdef01234567", NEXT_PUBLIC_BASE_URL: base, TRUSTED_PROXY_COUNT: "1" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  proc.stdout?.on("data", (d) => logs.push(String(d)));
  proc.stderr?.on("data", (d) => logs.push(String(d)));
  try {
    await waitFor(async () => {
      try { return (await fetch(`${base}/api/health`)).ok; } catch { return false; }
    }, 90000, 1000);
    const client = new TestClient(base, "203.0.113.200");
    assert.equal((await client.login("dev@test.local", "DevPass123!")).status, 200);
    const up = await uploadFile(client, "", path.resolve(process.cwd(), "tests/fixtures/sample-en.pdf"), { tenantId: tenant.id, title: "Dev PDF", type: "pdf" });
    assert.equal(up.status, 202, up.text);
    const job = await waitFor(async () => {
      const jobs = (await client.get(`/api/knowledge/jobs?tenantId=${tenant.id}`)).json as any[];
      const j = jobs.find((x) => x.id === up.json.job.id);
      return j && (j.status === "succeeded" || j.status === "failed") ? j : null;
    }, 30000, 300);
    assert.equal(job.status, "succeeded", JSON.stringify(job));
    const item = await prisma.knowledgeItem.findUniqueOrThrow({ where: { id: up.json.id } });
    assert.ok(item.content.includes("Hello Butler PDF 123"));
  } finally {
    try { proc.kill("SIGTERM"); } catch {}
    await new Promise((r) => setTimeout(r, 500));
    try { if (proc.exitCode === null) proc.kill("SIGKILL"); } catch {}
    await prisma.$disconnect().catch(() => {});
    fs.rmSync(tmp, { recursive: true, force: true });
    fs.rmSync(devDistAbs, { recursive: true, force: true });
  }
});
