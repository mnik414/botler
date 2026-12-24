#!/usr/bin/env node
// Fails CI if single-source constants are re-defined in multiple files.
import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const RULES = [
  { name: "SELF_SERVE_PLANS (must not exist)", regex: /SELF_SERVE_PLANS/, allowed: [] },
  { name: "DEFAULT_TAX_RATE_PERCENT", regex: /(?:const|let|var)\s+DEFAULT_TAX_RATE_PERCENT\s*=/, allowed: ["src/lib/plans.ts"] },
  { name: "BOTLER_TENANT_SLUG", regex: /(?:const|let|var)\s+BOTLER_TENANT_SLUG\s*=/, allowed: ["src/lib/botler.ts"] },
  { name: "REFERRAL constants", regex: /(?:const|let|var)\s+REFERRAL_(SIGNUP_CREDITS|SIGNUP_COMMISSION|WELCOME_CREDITS|COMMISSION_PERCENT)\s*=/, allowed: ["src/lib/referral.ts"] },
  { name: "Widget snippet loader", regex: /AIReceptionist\.init\(\$\{JSON\.stringify|AIReceptionist\.init\(\{/, allowed: ["src/lib/widget-snippet.ts"] },
  { name: "Widget version literal", regex: /WIDGET_VERSION\s*=/, allowed: ["src/lib/widget-snippet.ts", "public/widget.js"] },
  { name: "PLAN_SEED (seed catalogue only)", regex: /PLAN_SEED\s*=\s*\[/, allowed: ["prisma/seed-data.ts"] },
  { name: "hard-coded plan price literal", regex: /(priceMonthly|price)\s*:\s*[1-9]\d{4,}\b/, allowed: ["prisma/seed-data.ts"] },
  { name: "hard-coded plan names catalogue", regex: /name\s*:\s*"(استارتر|گراث|بیزینس|سازمانی)"/, allowed: ["prisma/seed-data.ts"] },
  { name: "hard-coded plan features array", regex: /featuresJson\s*:\s*(JSON\.stringify\()?\[/, allowed: ["prisma/seed-data.ts"] },
  { name: "hard-coded plans array", regex: /(?:const|let|var)\s+(PLANS|PLAN_DATA|PRICING_PLANS|DEFAULT_PLANS)\s*=\s*\[/, allowed: [] },
  { name: "hard-coded USDT exchange feed", regex: /(nobitex|wallex|ramzinex|usdt-rate)/i, allowed: ["src/app/api/billing/usdt-rate/route.ts"] },
  { name: "BUSINESS_TYPES array", regex: /const\s+BUSINESS_TYPES\s*[:=]/, allowed: ["src/lib/business-types.ts"] },
  { name: "TOKEN_COST_TOMAN", regex: /(?:const|let|var)\s+TOKEN_COST_TOMAN\s*=/, allowed: ["src/lib/pricing.ts"] },
  { name: "Branding constants", regex: /(?:const|let|var)\s+(PLATFORM_NAME|SUPPORT_EMAIL)\s*=/, allowed: ["src/lib/branding.ts"] },
];

function walk(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (["node_modules", ".next", ".git", "backups", "out"].includes(entry.name)) continue;
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(p));
    else if (/\.(ts|tsx|js|mjs|cjs)$/.test(entry.name)) out.push(p);
  }
  return out;
}

const files = walk(ROOT).map((f) => path.relative(ROOT, f).replace(/\\/g, "/"));
let failed = false;
for (const rule of RULES) {
  const hits = [];
  for (const f of files) {
    if (f.startsWith("tests/") || f.startsWith("scripts/")) continue;
    const txt = fs.readFileSync(path.join(ROOT, f), "utf8");
    if (rule.regex.test(txt)) {
      if (!rule.allowed.includes(f)) hits.push(f);
    }
  }
  if (hits.length) {
    console.error(`DUPLICATION: ${rule.name} redefined outside ${rule.allowed.join(", ")}: ${hits.join(", ")}`);
    failed = true;
  }
}
if (failed) process.exit(1);
console.log("check-duplication: OK — all single-source constants are centralized");
