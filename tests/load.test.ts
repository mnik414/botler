import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { startMockAi, startTestEnv } from "./helpers/test-env";

test("load smoke: concurrent public requests stay healthy (error rate <1%, p95 <2s)", { timeout: 90000 }, async () => {
  const mockAi = await startMockAi();
  const env = await startTestEnv({ mockAi });
  try {
    const res = spawnSync(process.execPath, ["tests/load/smoke.mjs"], {
      env: { ...process.env, LOAD_BASE_URL: env.base, LOAD_TOTAL: "200", LOAD_CONCURRENCY: "20" },
      encoding: "utf8",
      timeout: 60000,
    });
    console.log(res.stdout);
    assert.equal(res.status, 0, res.stderr + res.stdout);
    assert.ok(res.stdout.includes("load smoke: OK"));
  } finally {
    await env.close();
    await mockAi.close();
  }
});
