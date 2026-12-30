#!/usr/bin/env npx tsx
/**
 * CLI seed script for the Botler (باتلر) platform.
 * Usage: npm run db:seed
 * 
 * Seeds the database with demo plans, tenants, users, and sample data.
 * Only seeds if the database is empty (checks if any plans exist).
 * Pass --force to re-seed from scratch (wipes all data first).
 */
import { PrismaClient } from "@prisma/client";
import * as path from "path";
import * as fs from "fs";
import bcrypt from "bcryptjs";
import { BUSINESS_TYPES } from "../src/lib/business-types";
import { PLAN_SEED as PLANS } from "./seed-data";
import { BOTLER_TENANT_SLUG } from "../src/lib/botler";
import { buildChunks } from "../src/lib/text";
import { SUPPORT_EMAIL } from "../src/lib/branding";
import {
  BOTLER_AGENT_NAME,
  BOTLER_GREETING,
  BOTLER_SYSTEM_PROMPT,
  buildBotlerKnowledge,
  buildBotlerKnowledgeFingerprint,
} from "../src/lib/botler-knowledge";

// Determine the DB path — look for .env or use default
const envPath = path.resolve(process.cwd(), ".env");
if (fs.existsSync(envPath)) {
  const envContent = fs.readFileSync(envPath, "utf-8");
  const match = envContent.match(/DATABASE_URL=file:(.+)/);
  if (match) {
    const dbPath = match[1].trim();
    // If path is absolute, ensure directory exists
    if (dbPath.startsWith("/")) {
      const dir = path.dirname(dbPath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
    }
  }
}

const db = new PrismaClient({
  log: ["error", "warn"],
});

const DEMO_TENANTS = [
  {
    slug: "cafe-bamdad",
    name: "کافه بامداد",
    businessType: "restaurant",
    description: "کافه‌رستوران دنج با منوی متنوع کافه و غذاهای ایتالیایی",
    phone: "021-88123456",
    address: "تهران، الهیه، خیابان فرشته",
    instagram: "@cafe_bamdad",
    accentColor: "#f59e0b",
    category: "food",
    knowledge: [
      { type: "faq", title: "ساعات کاری", question: "ساعات کاری کافه بامداد چیست؟", content: "کافه بامداد هر روز از ساعت ۹ صبح تا ۱۲ نیمه‌شب پذیرای شما عزیزان است. در تعطیلات نیز همان ساعات فعال هستیم." },
      { type: "faq", title: "منو و قیمت", question: "منو و قیمت‌ها چطور است؟", content: "منو شامل قهوه‌های تخصصی (۳۵ تا ۸۵ هزار تومان)، صبحانه (۹۵ تا ۱۸۰ هزار تومان)، پاستا و پیتزا (۱۸۰ تا ۳۲۰ هزار تومان) و دسرهای خانگی است." },
      { type: "faq", title: "رزرو میز", question: "آیا می‌توان میز رزرو کرد؟", content: "بله، رزرو میز امکان‌پذیر است. لطفاً تعداد نفرات و تاریخ و ساعت مورد نظر را بفرمایید. رزرو برای جمع‌های بالای ۶ نفر توصیه می‌شود." },
    ],
  },
  {
    slug: "clinic-noor",
    name: "کلینیک تخصصی نور",
    businessType: "clinic",
    description: "کلینیک تخصصی با پزشکان جراح، داخلی، قلب و پوست",
    phone: "021-22009988",
    address: "تهران، سعادت‌آباد، بلوار دریا",
    instagram: "@clinic_noor",
    accentColor: "#0ea5e9",
    category: "medical",
    knowledge: [
      { type: "faq", title: "متخصصین", question: "چه متخصصینی دارید؟", content: "کلینیک نور دارای متخصصین قلب و عروق، داخلی، پوست و مو، جراح عمومی، ارتوپد و زنان است." },
      { type: "faq", title: "ساعات وصول", question: "ساعات وصول بیماران؟", content: "شنبه تا چهارشنبه از ساعت ۱۶ تا ۲۰ و پنجشنبه ۹ تا ۱۳." },
    ],
  },
  {
    slug: "shop-modern",
    name: "فروشگاه مدرن‌کالا",
    businessType: "store",
    description: "فروشگاه آنلاین لوازم خانگی و دیجیتال",
    phone: "021-91002030",
    address: "تهران، جمهوری، پاساژ علاءالدین",
    instagram: "@modernkala",
    accentColor: "#8b5cf6",
    category: "shop",
    knowledge: [
      { type: "faq", title: "ارسال و پیک", question: "هزینه و زمان ارسال چقدر است؟", content: "ارسال در تهران با پیک موتور ۲۴ ساعته (۴۵ هزار تومان)، در شهرستان‌ها با پست ۲ تا ۴ روز کاری." },
      { type: "faq", title: "گارانتی", question: "گارانتی محصولات چگونه است؟", content: "تمام محصولات با گارانتی اصالت و سلامت فیزیکی عرضه می‌شوند." },
    ],
  },
  {
    slug: "travel-parastoo",
    name: "آژانس مسافرتی پرستو",
    businessType: "travel",
    description: "آژانس گردشگری با تورهای داخلی و خارجی",
    phone: "021-88776655",
    address: "تهران، میرداماد، برج پارسیان",
    instagram: "@parastoo_travel",
    accentColor: "#ec4899",
    category: "travel",
    knowledge: [
      { type: "faq", title: "تورهای فعال", question: "تورهای فعلی کدامند؟", content: "تورهای فعال: کیش ۳ روزه از ۴٫۵ میلیون، استانبول ۵ روزه از ۱۲ میلیون، دبی ۴ روزه از ۹ میلیون." },
      { type: "faq", title: "ویزا", question: "برای ویزا چه مدارکی لازم است؟", content: "پاسپورت با حداقل ۶ ماه اعتبار، عکس پرسنلی، سفرنامه، گواهی شغل." },
    ],
  },
  {
    slug: "academy-zaban",
    name: "آموزشگاه زبان آرمان",
    businessType: "academy",
    description: "آموزشگاه زبان انگلیسی، آلمانی و فرانسوی",
    phone: "021-77665544",
    address: "تهران، شهرک غرب، بلوار فرحزادی",
    instagram: "@arman_academy",
    accentColor: "#14b8a6",
    category: "education",
    knowledge: [
      { type: "faq", title: "دوره‌ها", question: "چه دوره‌هایی دارید؟", content: "دوره‌های انگلیسی (عمومی، آیلتس، تافل)، آلمانی (A1 تا C1)، فرانسوی و اسپانیایی." },
      { type: "faq", title: "کلاس آنلاین", question: "کلاس آنلاین هم دارید؟", content: "بله، تمام دوره‌ها به صورت حضوری، آنلاین (Google Meet) و ترکیبی برگزار می‌شوند." },
    ],
  },
];

// ────────────────────────────────────────────────────────────
// Botler's own assistant — the platform's own receptionist shown on the
// marketing site (floating widget / live demo). Complete knowledge base is
// generated from the site's marketing content + DB plans by the shared
// builder, then synced idempotently so existing installs get updates too.
// ────────────────────────────────────────────────────────────

function getBusinessType(code: string) {
  return BUSINESS_TYPES.find((bt) => bt.code === code) || BUSINESS_TYPES[BUSINESS_TYPES.length - 1];
}

// Idempotent: creates Botler's own tenant/agent and syncs its complete
// knowledge base (matched by title for legacy rows, deterministic ids for new
// items). Runs on every `npm run db:seed` (even when demo data exists).
async function ensureBotlerTenant() {
  const settings = { currency: "toman", trialDays: 14, verifiedTrialDays: 30, supportEmail: SUPPORT_EMAIL };
  const knowledge = buildBotlerKnowledge(PLANS as any, settings);
  const fingerprint = buildBotlerKnowledgeFingerprint(PLANS as any, settings);

  let tenant = await db.tenant.findUnique({
    where: { slug: BOTLER_TENANT_SLUG },
    include: { agent: true },
  });
  if (!tenant) {
    tenant = await db.tenant.create({
      data: {
        slug: BOTLER_TENANT_SLUG,
        name: "باتلر",
        businessType: "other",
        description: "پلتفرم ساخت منشی هوشمند هوش مصنوعی اختصاصی برای کسب‌وکارها",
        website: process.env.NEXT_PUBLIC_BASE_URL || "https://botler.help",
        phone: "021-91002030",
        accentColor: "#10b981",
        category: "service",
        status: "active",
      },
      include: { agent: true },
    });
    console.log("  🤖 Botler assistant tenant created (slug: botler)");
  }

  const overrideRow = await db.platformConfig.findUnique({ where: { key: "botler_manual_override" } }).catch(() => null);
  let manualOverride = false;
  try {
    const parsed = JSON.parse(overrideRow?.valueJson || "{}");
    manualOverride = (parsed && typeof parsed === "object" && "value" in parsed ? parsed.value : parsed) === true;
  } catch {}

  const agentData = {
    name: BOTLER_AGENT_NAME,
    systemPrompt: BOTLER_SYSTEM_PROMPT,
    greetingMessage: BOTLER_GREETING,
    channelsJson: JSON.stringify(["website", "widget"]),
  };
  if (!tenant.agent) {
    await db.agent.create({
      data: {
        tenantId: tenant.id,
        ...agentData,
        voiceEnabled: false,
        // Botler's own assistant is a guide, not a sales funnel.
        humanHandoff: false,
        growthLoop: false,
      },
    });
  } else if (!manualOverride) {
    await db.agent.update({ where: { tenantId: tenant.id }, data: agentData }).catch(() => {});
  }

  if (!manualOverride) {
    const existing = await db.knowledgeItem.findMany({
      where: { tenantId: tenant.id },
      select: { id: true, title: true },
    });
    const byTitle = new Map(existing.map((item) => [item.title, item.id]));
    for (const entry of knowledge) {
      const chunks = buildChunks(entry.content, entry.question);
      const chunksJson = JSON.stringify(chunks);
      const legacyId = byTitle.get(entry.title);
      if (legacyId) {
        await db.knowledgeItem.update({
          where: { id: legacyId },
          data: {
            type: entry.type,
            title: entry.title,
            question: entry.question,
            content: entry.content,
            chunksJson,
            status: "ready",
            errorMessage: "",
            size: entry.content.length,
            progress: 100,
            version: { increment: 1 },
          },
        });
      } else {
        await db.knowledgeItem.create({
          data: {
            id: entry.id,
            tenantId: tenant.id,
            type: entry.type,
            title: entry.title,
            question: entry.question,
            content: entry.content,
            chunksJson,
            status: "ready",
            size: entry.content.length,
            progress: 100,
          },
        });
      }
    }
    await db.platformConfig.upsert({
      where: { key: "botler_kb_fingerprint" },
      create: { key: "botler_kb_fingerprint", valueJson: JSON.stringify({ value: fingerprint }) },
      update: { valueJson: JSON.stringify({ value: fingerprint }) },
    });
  }
  console.log(`  🤖 Botler assistant ready (${knowledge.length} knowledge items)`);
  return tenant;
}

async function seedDatabase(force = false) {
  // A fresh migrate deploy already inserts the dedicated trial plan, so only
  // treat the DB as seeded once real seed data (users) exists.
  const existing = await db.plan.count();
  const existingUsers = await db.user.count();
  if (existing > 0 && existingUsers > 0 && !force) {
    console.log("✅ Database already seeded (found existing data). Use --force to re-seed.");
    return { seeded: false };
  }

  if (force) {
    console.log("⚠️  Force mode: wiping all existing data...");
    await db.message.deleteMany();
    await db.booking.deleteMany();
    await db.lead.deleteMany();
    await db.tokenUsageLog.deleteMany();
    await db.internalLead.deleteMany();
    await db.invoice.deleteMany();
    await db.subscription.deleteMany();
    await db.referral.deleteMany();
    await db.conversation.deleteMany();
    await db.knowledgeItem.deleteMany();
    await db.agent.deleteMany();
    await db.user.deleteMany();
    await db.channelConnection.deleteMany();
    await db.processedEvent.deleteMany();
    await db.aiProvider.deleteMany();
    await db.tenant.deleteMany();
    await db.plan.deleteMany();
    await db.platformConfig.deleteMany();
  }

  console.log("🌱 Seeding database...");

  // Plans
  const planMap: Record<string, string> = {};
  for (const p of PLANS) {
    const plan = await db.plan.upsert({ where: { code: p.code }, create: p, update: {} });
    planMap[p.code] = plan.id;
    console.log(`  📋 Plan: ${p.name} (${p.code})`);
  }

  const adminHash = await bcrypt.hash("admin", 10);
  const demoHash = await bcrypt.hash("demo123", 10);

  // Super admin
  await db.user.create({
    data: {
      email: "admin@email.com",
      name: "مدیر سیستم",
      role: "super_admin",
      passwordHash: adminHash,
    },
  });
  console.log(`  👤 Super admin: admin@email.com / admin`);

  const now = new Date();
  let totalRevenue = 0;

  for (let i = 0; i < DEMO_TENANTS.length; i++) {
    const t = DEMO_TENANTS[i];
    const bt = getBusinessType(t.businessType);
    const planCode = ["starter", "growth", "business", "growth", "business"][i] || "growth";
    const planId = planMap[planCode];

    const tenant = await db.tenant.create({
      data: {
        slug: t.slug,
        name: t.name,
        businessType: t.businessType,
        description: t.description,
        phone: t.phone,
        address: t.address,
        instagram: t.instagram,
        accentColor: t.accentColor,
        category: t.category,
        planId,
        status: "active",
      },
    });

    // Users
    const ownerEmail = `owner${i + 1}@${t.slug}.com`;
    await db.user.create({ data: { email: ownerEmail, name: `مدیر ${t.name}`, role: "business_owner", tenantId: tenant.id, passwordHash: demoHash } });
    await db.user.create({ data: { email: `op${i + 1}@${t.slug}.com`, name: `اپراتور ${t.name}`, role: "operator", tenantId: tenant.id, passwordHash: demoHash } });

    // Agent
    await db.agent.create({
      data: {
        tenantId: tenant.id,
        name: `منشی ${t.name}`,
        systemPrompt: bt.prompt,
        greetingMessage: `سلام! من منشی هوشمند ${t.name} هستم. چطور می‌توانم کمکتان کنم؟`,
        channelsJson: JSON.stringify(["website", "widget", "instagram", "whatsapp"]),
        voiceEnabled: planCode === "business" || planCode === "enterprise",
      },
    });

    // Knowledge
    for (const k of t.knowledge) {
      const chunks = buildChunks(k.content, k.type === "faq" ? k.question : undefined);
      await db.knowledgeItem.create({
        data: { tenantId: tenant.id, type: k.type, title: k.title, question: k.question || "", content: k.content, chunksJson: JSON.stringify(chunks), status: "ready", size: k.content.length },
      });
    }

    // Subscription
    const plan = PLANS.find((p) => p.code === planCode)!;
    await db.subscription.create({
      data: {
        tenantId: tenant.id,
        planId,
        status: "active",
        renewsAt: new Date(now.getFullYear(), now.getMonth() + 1, now.getDate()),
      },
    });
    totalRevenue += plan.priceMonthly;

    // Invoices
    for (let m = 0; m < 3; m++) {
      await db.invoice.create({
        data: { tenantId: tenant.id, planId, amount: plan.priceMonthly, status: "paid", periodStart: new Date(now.getFullYear(), now.getMonth() - m, 1), periodEnd: new Date(now.getFullYear(), now.getMonth() - m + 1, 0) },
      });
    }

    // Referral
    await db.referral.create({
      data: { tenantId: tenant.id, code: t.slug.toUpperCase().replace(/-/g, "").slice(0, 8) },
    });

    console.log(`  🏪 ${t.name} (${ownerEmail} / demo123)`);
  }

  await db.platformConfig.upsert({
    where: { key: "platform_stats" },
    create: { key: "platform_stats", valueJson: JSON.stringify({ seededAt: now.toISOString(), totalRevenue }) },
    update: { valueJson: JSON.stringify({ seededAt: now.toISOString(), totalRevenue }) },
  });

  console.log(`\n✅ Seed complete!`);
  console.log(`   ${PLANS.length} plans, ${DEMO_TENANTS.length} tenants`);
  console.log(`   Admin: admin@email.com / admin`);
  console.log(`   Demo users: owner1@... / demo123`);

  return { seeded: true, plans: PLANS.length, tenants: DEMO_TENANTS.length, totalRevenue };
}

// Ensure the dedicated internal trial plan exists on databases migrated from
// older versions (where Starter doubled as the trial plan).
async function ensureTrialPlan() {
  const trialSeed = PLANS.find((p) => p.code === "trial");
  if (trialSeed) {
    const existing = await db.plan.findFirst({
      where: { OR: [{ code: trialSeed.code }, { slug: trialSeed.slug }] },
      select: { id: true },
    });
    if (!existing) {
      await db.plan.create({ data: trialSeed });
      console.log(`  📋 Plan: ${trialSeed.name} (${trialSeed.code})`);
    }
  }
  await db.plan.updateMany({ where: { code: "starter", trialEnabled: true }, data: { trialEnabled: false } });
}

// Run as CLI
async function main() {
  const force = process.argv.includes("--force");

  // Safety guard: demo data contains known default credentials. Never seed a
  // production database unless the operator explicitly opts in.
  if (process.env.NODE_ENV === "production" && process.env.ALLOW_PROD_SEED !== "1") {
    console.error(
      "❌ Refusing to seed a production database (demo credentials are public). " +
        "Set ALLOW_PROD_SEED=1 to override at your own risk."
    );
    process.exit(1);
  }

  try {
    await seedDatabase(force);
    // Always ensure the dedicated trial plan and the platform's own assistant
    // exist (both idempotent).
    await ensureTrialPlan();
    await ensureBotlerTenant();
  } catch (e: any) {
    console.error("❌ Seed failed:", e.message);
    process.exit(1);
  } finally {
    await db.$disconnect();
  }
}

main();