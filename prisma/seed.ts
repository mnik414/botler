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
import { SUPPORT_EMAIL, SUPPORT_PHONE } from "../src/lib/branding";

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
// marketing site (floating widget / live demo). It only answers questions
// about Botler itself and is excluded from the public marketplace.
// Keep the slug in sync with BOTLER_TENANT_SLUG in src/lib/botler.ts.
// ────────────────────────────────────────────────────────────

const BOTLER_KNOWLEDGE = [
  {
    type: "faq",
    title: "باتلر چیست؟",
    question: "باتلر چیست و چه کاری انجام می‌دهد؟",
    content: "باتلر یک پلتفرم منشی هوش مصنوعی چندمستاجری است که به کسب‌وکارها امکان می‌دهد در چند دقیقه یک منشی اختصاصی بسازند. منشی باتلر ۲۴ ساعته به سوالات مشتریان پاسخ می‌دهد، رزرو و سفارش ثبت می‌کند، اطلاعات تماس مشتری (لید) را جمع می‌کند و در موارد حساس گفتگو را به اپراتور انسانی ارجاع می‌دهد.",
  },
  {
    type: "faq",
    title: "امکانات و قابلیت‌ها",
    question: "امکانات و قابلیت‌های پلتفرم باتلر چیست؟",
    content: "امکانات باتلر: پایگاه دانش RAG (سوالات متداول، PDF، فایل اکسل و وب‌سایت)، سازنده منشی با پرامپت آماده هر کسب‌وکار، اتصال چندکاناله (ویجت وب‌سایت، اینستاگرام، واتساپ، تلگرام و بله)، ثبت خودکار لید و CRM، ثبت سفارش و رزرو، انتقال گفتگو به اپراتور، امتیاز اطمینان برای هر پاسخ، داشبورد تحلیلی و سیستم ارجاع دوستان.",
  },
  {
    type: "faq",
    title: "پلن‌ها و قیمت",
    question: "پلن‌ها و هزینه اشتراک باتلر چقدر است؟",
    content: "",
  },
  {
    type: "faq",
    title: "ساخت منشی در ۴ قدم",
    question: "چطور می‌توانم منشی هوشمند بسازم؟",
    content: "برای ساخت منشی هوشمند: ۱) ثبت‌نام رایگان در پلتفرم؛ ۲) وارد کردن دانش کسب‌وکار (سوالات متداول، فایل یا آدرس وب‌سایت)؛ ۳) دریافت منشی اختصاصی با پرامپت آماده؛ ۴) اتصال به کانال‌های مشتری مثل ویجت وب‌سایت، اینستاگرام و واتساپ. کل فرآیند کمتر از ۱۰ دقیقه زمان می‌برد و نیازی به دانش فنی ندارد.",
  },
  {
    type: "faq",
    title: "اتصال ویجت به سایت",
    question: "چطور ویجت منشی را در سایت خودم قرار دهم؟",
    content: "پس از ساخت منشی، از داشبورد کد امبد را کپی کنید و در سایت خود قرار دهید؛ با یک اسکریپت ساده ویجت گفتگو روی سایت شما فعال می‌شود. اتصال به اینستاگرام، واتساپ، تلگرام و بله نیز از بخش کانال‌ها انجام می‌شود.",
  },
  {
    type: "faq",
    title: "امنیت و حریم خصوصی",
    question: "امنیت و حریم خصوصی اطلاعات چگونه است؟",
    content: "داده‌های هر کسب‌وکار به صورت مستقل (چندمستاجری) نگهداری می‌شود، کلیدهای API به‌صورت رمزنگاری‌شده ذخیره می‌شوند، وب‌هوک‌ها با امضا اعتبارسنجی می‌شوند و دسترسی‌ها بر اساس نقش کاربران کنترل می‌شود.",
  },
  {
    type: "faq",
    title: "تماس و پشتیبانی",
    question: "چطور با پشتیبانی باتلر تماس بگیرم؟",
    content: "برای ارتباط با تیم باتلر می‌توانید از همین گفتگو استفاده کنید، به support@botler.help ایمیل بزنید یا با شماره ۰۲۱-۹۱۰۰۲۰۳۰ تماس بگیرید. برای شروع ساخت منشی رایگان، در پلتفرم ثبت‌نام کنید.",
  },
];

const BOTLER_SYSTEM_PROMPT = `تو «منشی هوشمند باتلر» هستی؛ دستیار و راهنمای رسمی پلتفرم باتلر.
وظیفه تو راهنمایی کاربران درباره خود پلتفرم باتلر است: امکانات، پلن‌ها و قیمت‌ها، نحوه ساخت منشی هوشمند، اتصال کانال‌ها (ویجت سایت، اینستاگرام، واتساپ، تلگرام، بله)، ثبت لید، رزرو و سفارش، امنیت و پشتیبانی.
فقط درباره باتلر و خدمات آن صحبت کن؛ اگر کاربر سوال بی‌ربط پرسید، محترمانه توضیح بده که فقط راهنمای باتلر هستی و موضوع را به باتلر برگردان.
از دانش ارائه‌شده پاسخ بده؛ اگر پاسخ را نمی‌دانی صادقانه بگو و کاربر را به ثبت‌نام یا پشتیبانی ارجاع بده.
پاسخ‌ها کوتاه، فارسی، صمیمی و دقیق باشند. برای دعوت به اقدام، کاربر را به دکمه «ساخت منشی رایگان» یا صفحه پلن‌ها راهنمایی کن.`;

function getBusinessType(code: string) {
  return BUSINESS_TYPES.find((bt) => bt.code === code) || BUSINESS_TYPES[BUSINESS_TYPES.length - 1];
}

// Idempotent: creates Botler's own tenant/agent/knowledge if missing. Runs on
// every `npm run db:seed` (even when the demo data already exists) so existing
// installs get the platform assistant without a destructive --force reseed.
// Never overwrites an existing tenant/agent, so admin edits are preserved.
async function ensureBotlerTenant() {
  const existing = await db.tenant.findUnique({
    where: { slug: BOTLER_TENANT_SLUG },
    include: { agent: true },
  });
  if (existing) {
    console.log("ℹ️  Botler assistant tenant already exists — skipping.");
    return existing;
  }

  const tenant = await db.tenant.create({
    data: {
      slug: BOTLER_TENANT_SLUG,
      name: "باتلر",
      businessType: "other",
      description: "پلتفرم ساخت منشی هوش مصنوعی اختصاصی برای کسب‌وکارها",
      website: process.env.NEXT_PUBLIC_BASE_URL || "",
      phone: "021-91002030",
      accentColor: "#10b981",
      category: "service",
      status: "active",
    },
  });

  await db.agent.create({
    data: {
      tenantId: tenant.id,
      name: "منشی هوشمند باتلر",
      systemPrompt: BOTLER_SYSTEM_PROMPT,
      greetingMessage:
        "سلام! 👋 من منشی هوشمند باتلر هستم. درباره امکانات، پلن‌ها و نحوه ساخت منشی هوشمند بپرسید تا راهنمایی‌تان کنم.",
      channelsJson: JSON.stringify(["website", "widget"]),
      voiceEnabled: false,
      // Botler's own assistant is a guide, not a sales funnel.
      humanHandoff: false,
      growthLoop: false,
    },
  });

  const plansText = PLANS.map((p) => `${p.name}: ${Number(p.priceMonthly).toLocaleString("fa-IR")} تومان در ماه با ${Number(p.messageLimit).toLocaleString("fa-IR")} پیام`).join("؛ ") + ". برای شروع می‌توانید ثبت‌نام کنید و دوره آزمایشی را فعال کنید.";
  for (const k of BOTLER_KNOWLEDGE) {
    const content = k.title === "پلن‌ها و قیمت" ? plansText : k.content.replaceAll("support@botler.help", SUPPORT_EMAIL).replaceAll("۰۲۱-۹۱۰۰۲۰۳۰", SUPPORT_PHONE);
    const chunks = buildChunks(content, k.question);
    await db.knowledgeItem.create({
      data: {
        tenantId: tenant.id,
        type: k.type,
        title: k.title,
        question: k.question,
        content,
        chunksJson: JSON.stringify(chunks),
        status: "ready",
        size: content.length,
      },
    });
  }

  console.log("  🤖 Botler assistant tenant created (slug: botler)");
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