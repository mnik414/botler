// Rich, realistic Persian demo fixtures for UI/UX screenshot review and visual tests.
// Runs only against a temporary review/test database and receipts directory.
import fs from "node:fs";
import path from "node:path";
import bcrypt from "bcryptjs";
import sharp from "sharp";
import type { PrismaClient } from "@prisma/client";
import { planToSnapshot } from "../../src/lib/plans";

const OWNER_PASSWORD = "OwnerPass123!";

export interface UiFixtureIds {
  cafeTenantId: string;
  emptyTenantId: string;
  clinicTenantId: string;
  botlerTenantId: string;
  cafeOwnerEmail: string;
  emptyOwnerEmail: string;
  operatorEmail: string;
  clinicOwnerEmail: string;
  checkoutPendingId: string;
  checkoutRejectedId: string;
  checkoutPaidId: string;
  checkoutSubmittedId: string;
  adminEmail: string;
  adminPassword: string;
  ownerPassword: string;
}

export async function seedUiFixtures(
  prisma: PrismaClient,
  ctx: { receiptsDir: string },
  opts: { adminEmail?: string; adminPassword?: string } = {}
): Promise<UiFixtureIds> {
  const plans = await prisma.plan.findMany();
  const byCode = (c: string) => plans.find((p) => p.code === c)!;
  const starter = byCode("starter");
  const growth = byCode("growth");
  const business = byCode("business");

  // Long-name plan to test overflow on pricing cards.
  await prisma.plan.upsert({
    where: { code: "pro-plus" },
    create: {
      code: "pro-plus", slug: "pro-plus", name: "پلن حرفه‌ای ویژه کسب‌وکارهای در حال رشد", nameEn: "Pro Plus",
      description: "مناسب تیم‌های فروش و پشتیبانی با چند شعبه و حجم بالای گفتگو؛ شامل پایگاه دانش پیشرفته، کانال‌های بیشتر و گزارش‌های کامل.",
      priceMonthly: 1450000, originalPrice: 1800000, billingPeriod: "quarterly", trialEnabled: false, isActive: true, isPublic: true, selfServe: true,
      sortOrder: 25, ctaText: "شروع پلن حرفه‌ای", messageLimit: 9000, conversationLimit: 2500, voiceMinutes: 240, tokenLimit: 2500000,
      knowledgeItemsLimit: 500, knowledgeStorageMb: 350, channelsLimit: 8, operatorsLimit: 8, domainsLimit: 5, uploadSizeMb: 25,
      featuresJson: JSON.stringify(["۹۰۰۰ پیام در ماه", "۲۵۰۰ گفتگو در ماه", "۸ اپراتور", "اتصال ۸ کانال", "گزارش‌های پیشرفته", "پشتیبانی اولویت‌دار"]),
      featureFlagsJson: JSON.stringify({ humanHandoff: true, bookings: true, leadCapture: true, export: true, customBranding: true, apiAccess: true, prioritySupport: true }),
      popular: true,
    },
    update: {},
  });

  // Platform payment settings
  for (const [key, value] of Object.entries({
    payment_instructions: "مبلغ فاکتور را دقیقاً به شماره کارت زیر واریز کنید. پس از واریز، تصویر رسید را در همین صفحه بارگذاری نمایید. در صورت نیاز شماره پیگیری و چهار رقم آخر کارت پرداخت‌کننده را وارد کنید. تأیید پرداخت معمولاً کمتر از یک روز کاری زمان می‌برد.",
    currency: "toman",
    invoice_expiry_hours: 48,
    receipt_max_size_mb: 5,
  })) {
    await prisma.platformConfig.upsert({ where: { key }, create: { key, valueJson: JSON.stringify({ value }) }, update: { valueJson: JSON.stringify({ value }) } });
  }

  // Bank cards (valid Luhn numbers)
  const cards = [
    { cardNumber: "6037991234567893", holderName: "شرکت باتلر — حساب دریافت وجه", bankName: "بانک ملی ایران", iban: "IR820540102680020817909002", isPrimary: true, sortOrder: 1, note: "کارت اصلی پرداخت — لطفاً مبلغ دقیق فاکتور را واریز کنید." },
    { cardNumber: "6219861234567898", holderName: "پشتیبانی مالی باتلر", bankName: "بانک سامان", iban: "", isPrimary: false, sortOrder: 2, note: "کارت پشتیبان (فقط در صورت اعلام پشتیبانی)" },
  ];
  for (const c of cards) {
    const exists = await prisma.paymentCard.findFirst({ where: { cardNumber: c.cardNumber } });
    if (!exists) await prisma.paymentCard.create({ data: { ...c, active: true } });
  }

  const pw = await bcrypt.hash(OWNER_PASSWORD, 4);

  // Botler's own assistant tenant (for marketing floating widget / demo)
  const botler = await prisma.tenant.upsert({
    where: { slug: "botler" },
    create: {
      slug: "botler", name: "منشی هوشمند باتلر", businessType: "other", category: "service", description: "منشی هوشمند پلتفرم باتلر برای پاسخ به سوالات شما درباره امکانات، پلن‌ها و راه‌اندازی.",
      phone: "02191002030", address: "تهران", hours: "پاسخ‌گویی ۲۴ ساعته", accentColor: "#059669", planId: growth.id, status: "active",
      agent: { create: { name: "منشی باتلر", systemPrompt: "تو منشی هوشمند باتلر هستی و فقط درباره پلتفرم باتلر پاسخ می‌دهی.", greetingMessage: "سلام! من منشی هوشمند باتلر هستم. درباره امکانات، پلن‌ها یا ساخت منشی چه سوالی دارید؟" } },
      subscription: { create: { planId: growth.id, status: "active", renewsAt: new Date(Date.now() + 60 * 86400000), planSnapshotJson: JSON.stringify(planToSnapshot(growth)) } },
    },
    update: {},
  });
  const botlerFaq = await prisma.knowledgeItem.count({ where: { tenantId: botler.id } });
  if (botlerFaq === 0) {
    await prisma.knowledgeItem.create({ data: { tenantId: botler.id, type: "faq", title: "باتلر چیست؟", question: "باتلر چیست؟", content: "باتلر یک پلتفرم ایرانی برای ساخت منشی هوشمند هوش مصنوعی اختصاصی کسب‌وکارهاست که در ویجت سایت، تلگرام و بله مسنجر پاسخ می‌دهد.", status: "ready", size: 140 } });
  }

  // Rich cafe tenant
  const cafe = await prisma.tenant.create({
    data: {
      slug: "demo-cafe", name: "کافه رستوران بامداد", businessType: "restaurant", category: "food",
      description: "کافه‌رستورانی دنج در قلب شهر با منوی متنوع صبحانه، قهوه‌های تخصصی، پاستا و پیتزا؛ فضای مناسب دورهمی‌های کاری و خانوادگی با پارکینگ اختصاصی. رزرو میز از طریق منشی هوشمند و تلفن امکان‌پذیر است.",
      phone: "021-88123456", address: "تهران، الهیه، خیابان فرشته، پلاک ۱۲، طبقه همکف", website: "https://example.com/cafe-bamdad", instagram: "@cafe_bamdad", whatsapp: "+989121234567",
      hours: "هر روز از ساعت ۹ صبح تا ۱۲ نیمه‌شب (جمعه‌ها تا ۱ بامداد)", accentColor: "#f59e0b", planId: growth.id,
      allowedDomainsJson: JSON.stringify(["cafe-bamdad.example", "www.cafe-bamdad.example"]),
      widgetSettingsJson: JSON.stringify({ position: "left", bubbleText: "سوالی دارید؟ بپرسید", showSources: false, showConfidence: false, quickQuestions: ["ساعت کاری چطور است؟", "منو و قیمت‌ها", "رزرو میز"] }),
      socialJson: JSON.stringify({ instagram: "https://instagram.com/cafe_bamdad", telegram: "https://t.me/cafe_bamdad" }),
      requestedPlanCode: "growth", status: "active", indexable: true, publicFaqEnabled: true,
      agent: { create: { name: "منشی کافه بامداد", systemPrompt: "تو منشی کافه رستوران بامداد هستی؛ مودب، دقیق و کوتاه پاسخ بده.", greetingMessage: "سلام! به کافه رستوران بامداد خوش آمدید. برای رزرو میز یا اطلاع از منو چه کمکی می‌توانم بکنم؟", humanHandoff: true, growthLoop: true, captureLeads: true } },
      subscription: { create: { planId: growth.id, status: "active", renewsAt: new Date(Date.now() + 18 * 86400000), messageUsage: 1840, conversationUsage: 412, tokenUsage: 654000, planSnapshotJson: JSON.stringify(planToSnapshot(growth)) } },
      referral: { create: { code: "CAFEBAM2026", clicks: 180, signups: 4, credits: 500000 } },
      channelConnections: { create: { platform: "telegram", status: "connected", handle: "@bamdad_cafe_bot", autoReply: true, handoffEnabled: true, lastMessageAt: new Date(Date.now() - 3600_000), lastTestOk: true, messageCount: 320 } },
      widgetInstalls: { create: { origin: "cafe-bamdad.example", ip: "203.0.113.5", count: 12, userAgent: "Mozilla/5.0" } },
    },
    include: { agent: true },
  });

  // Rich knowledge base with long titles/contents
  const faqs = [
    { q: "ساعات کاری کافه بامداد چیست؟", a: "کافه بامداد هر روز از ساعت ۹ صبح تا ۱۲ نیمه‌شب پذیرای شماست و جمعه‌ها تا ساعت ۱ بامداد باز است. در تعطیلات رسمی نیز مثل روزهای عادی فعال هستیم." },
    { q: "آیا امکان رزرو میز وجود دارد؟", a: "بله، برای رزرو میز کافی است تاریخ، ساعت و تعداد نفرات را به منشی بگویید. برای جمع‌های بالای ۶ نفر رزرو از قبل توصیه می‌شود و میز شما تا ۱۵ دقیقه بعد از زمان رزرو نگه داشته می‌شود." },
    { q: "منو و قیمت‌های کافه شامل چه مواردی است؟", a: "منوی ما شامل صبحانه کامل (۹۵ تا ۱۸۰ هزار تومان)، قهوه‌های تخصصی (۳۵ تا ۸۵ هزار تومان)، پاستا و پیتزا (۱۸۰ تا ۳۲۰ هزار تومان)، سالادها و دسرهای خانگی است. منوی گیاهی نیز موجود است." },
    { q: "آیا پارکینگ دارید؟", a: "بله، پارکینگ اختصاصی رایگان برای مشتریان در طبقه منفی یک ساختمان در دسترس است. ظرفیت پارکینگ محدود است و در ساعات شلوغ امکان استفاده از پارکینگ عمومی خیابان مجاور نیز وجود دارد." },
    { q: "امکان برگزاری جشن تولد یا دورهمی کاری وجود دارد؟", a: "بله، بخش خصوصی سالن با ظرفیت ۲۰ نفر برای دورهمی‌های کاری و جشن‌های کوچک قابل رزرو است. کیک و تزیینات را می‌توانید هماهنگ کنید؛ برای هماهنگی با سرپرست سالن تماس بگیرید." },
    { q: "آیا منوی گیاهی و بدون گلوتن دارید؟", a: "بله، چند گزینه گیاهی و چند پیشنهاد مناسب رژیم بدون گلوتن در منو داریم. در صورت حساسیت غذایی، هنگام سفارش به منشی اطلاع دهید تا همکاران آشپزخانه را مطلع کنند." },
    { q: "شیوه پرداخت در کافه چگونه است؟", a: "پرداخت در محل با کارت‌های بانکی و همچنین سفارش آنلاین با پرداخت اینترنتی امکان‌پذیر است. برای سفارش‌های سازمانی امکان صدور فاکتور رسمی وجود دارد." },
    { q: "چطور می‌توانم با پرسنل صحبت کنم؟", a: "می‌توانید تلفنی با شماره ۰۲۱-۸۸۱۲۳۴۵۶ تماس بگیرید یا درخواست تماس خود را به منشی بدهید تا همکاران ما با شما تماس بگیرند." },
  ];
  for (const [i, f] of faqs.entries()) {
    await prisma.knowledgeItem.create({
      data: {
        tenantId: cafe.id, type: "faq", title: i === 2 ? "منو و قیمت‌های کامل کافه رستوران بامداد شامل صبحانه، قهوه، پاستا، پیتزا و دسرهای خانگی" : f.q,
        question: f.q, content: f.a, status: "ready", size: f.a.length,
        chunksJson: JSON.stringify([{ text: f.a, keywords: f.q.split(/\s+/).slice(0, 4) }]),
      },
    });
  }
  await prisma.knowledgeItem.create({ data: { tenantId: cafe.id, type: "text", title: "قوانین رزرو و لغو میز", content: "رزرو میز تا ۱۵ دقیقه پس از زمان اعلام‌شده نگه داشته می‌شود. لغو رزرو تا ۲ ساعت قبل بدون هزینه است.", status: "ready", size: 100 } });

  // Conversations & messages
  const convSeeds = [
    { name: "مریم احمدی", phone: "+989121234567", status: "ai", channel: "widget", count: 4, satisfaction: 5, msgs: ["سلام، ساعت کاری کافه چطوره؟", "سلام! هر روز ۹ صبح تا ۱۲ نیمه‌شب باز هستیم.", "برای ۴ نفر امشب میز دارید؟", "بله، رزرو میز برای شما ثبت شد."] },
    { name: "علیرضا محمدی‌نژاد", phone: "+989351112233", status: "handoff", channel: "telegram", count: 6, satisfaction: 4, msgs: ["سلام، برای جشن تولد ۲۰ نفره امکان رزرو بخش خصوصی هست؟", "بخش خصوصی سالن ظرفیت ۲۰ نفر دارد.", "منوی ویژه تولد دارید؟", "اجازه بدهید همکارانم بررسی کنند و پاسخ دقیق بدهند."] },
    { name: "Sara Karimi", phone: "+989121112233", status: "closed", channel: "widget", count: 2, satisfaction: 4, msgs: ["Is there a parking lot?", "Yes, free parking is available in the basement."] },
    { name: "حسین رضایی", phone: "+989123334444", status: "ai", channel: "widget", count: 3, satisfaction: 0, msgs: ["سلام قیمت صبحانه چنده؟", "صبحانه کامل بین ۹۵ تا ۱۸۰ هزار تومان است.", "ممنون"] },
    { name: "نگار کریمی", phone: "+989124445555", status: "closed", channel: "widget", count: 5, satisfaction: 5, msgs: ["رزرو میز برای ۵ نفر فردا ساعت ۸ شب", "رزرو شما ثبت شد.", "پارکینگ دارید؟", "بله پارکینگ اختصاصی داریم.", "عالی"] },
  ];
  for (const c of convSeeds) {
    await prisma.conversation.create({
      data: {
        tenantId: cafe.id, endUserName: c.name, endUserPhone: c.phone, channel: c.channel, status: c.status,
        confidence: 0.82, satisfaction: c.satisfaction, messageCount: c.count, leadCaptured: c.phone !== "", trackToken: `track-${Math.random().toString(36).slice(2, 14)}`,
        createdAt: new Date(Date.now() - Math.random() * 5 * 86400000),
        messages: { create: c.msgs.map((m, i) => ({ role: i % 2 === 0 ? "user" : "assistant", content: m, confidence: i % 2 ? 0.86 : 0 })) },
      },
    });
  }
  // Leads with long names/notes
  for (const l of [
    { name: "مریم احمدی", phone: "+989121234567", intent: "reservation", status: "converted", value: 1200000 },
    { name: "علیرضا محمدی‌نژاد اصفهانی", phone: "+989351112233", intent: "booking", status: "new", value: 4500000 },
    { name: "سارا کریمی", phone: "+989121112233", intent: "order", status: "contacted", value: 850000 },
    { name: "حسین رضایی", phone: "+989123334444", intent: "inquiry", status: "new", value: 0 },
    { name: "شرکت بازرگانی پارس‌تجارت بین‌الملل", phone: "+982188776655", intent: "callback", status: "lost", value: 12000000 },
  ]) {
    await prisma.lead.create({ data: { tenantId: cafe.id, name: l.name, phone: l.phone, intent: l.intent, status: l.status, value: l.value, email: l.name.includes("شرکت") ? "office@parstrade.example" : "" } });
  }
  // Bookings
  await prisma.booking.create({ data: { tenantId: cafe.id, type: "reservation", status: "pending", payloadJson: JSON.stringify({ details: "میز ۴ نفره کنار پنجره، ساعت ۲۰:۳۰" }), scheduledAt: new Date(Date.now() + 86400000) } });
  await prisma.booking.create({ data: { tenantId: cafe.id, type: "reservation", status: "confirmed", payloadJson: JSON.stringify({ details: "جشن تولد ۲۰ نفره در بخش خصوصی" }), scheduledAt: new Date(Date.now() + 2 * 86400000) } });
  await prisma.booking.create({ data: { tenantId: cafe.id, type: "order", status: "cancelled", payloadJson: JSON.stringify({ details: "سفارش بیرون‌بر ۳ پیتزا مخصوص" }), scheduledAt: new Date(Date.now() - 2 * 86400000) } });
  await prisma.unansweredQuestion.create({ data: { tenantId: cafe.id, question: "آیا امکان اجاره کل فضای کافه برای مراسم عروسی وجود دارد؟", reason: "no_source" } });
  await prisma.unansweredQuestion.create({ data: { tenantId: cafe.id, question: "گزینه بدون لاکتوز برای قهوه دارید؟", reason: "low_confidence" } });
  await prisma.notification.create({ data: { tenantId: cafe.id, type: "lead", title: "لید جدید ثبت شد", body: "مریم احمدی برای رزرو میز شماره تماس خود را ثبت کرد.", link: "/?view=dashboard" } });
  await prisma.notification.create({ data: { tenantId: cafe.id, type: "invoice_approved", title: "فاکتور تأیید شد", body: "اشتراک پلن گراث فعال شد." } });

  // Receipt file for submitted invoice
  const receiptRelative = `${cafe.id}/receipt-demo.webp`;
  const receiptDir = path.join(ctx.receiptsDir, cafe.id);
  fs.mkdirSync(receiptDir, { recursive: true });
  const receiptBuffer = await sharp({
    create: { width: 720, height: 960, channels: 3, background: { r: 245, g: 242, b: 232 } },
  }).composite([{ input: Buffer.from(`<svg width="720" height="960" xmlns="http://www.w3.org/2000/svg"><rect x="24" y="24" width="672" height="912" rx="24" fill="#fff" stroke="#10b981" stroke-width="4"/><rect x="64" y="70" width="200" height="28" rx="8" fill="#10b981"/><rect x="64" y="130" width="590" height="16" rx="6" fill="#cbd5e1"/><rect x="64" y="170" width="420" height="12" rx="5" fill="#e2e8f0"/><rect x="64" y="220" width="590" height="1" fill="#e2e8f0"/><rect x="64" y="260" width="300" height="16" rx="6" fill="#94a3b8"/><rect x="500" y="260" width="154" height="16" rx="6" fill="#0f172a"/><rect x="64" y="310" width="260" height="14" rx="5" fill="#cbd5e1"/><rect x="520" y="310" width="134" height="14" rx="5" fill="#cbd5e1"/><rect x="64" y="360" width="590" height="1" fill="#e2e8f0"/><text x="360" y="470" text-anchor="middle" font-size="42" font-weight="700" fill="#059669">پرداخت موفق</text><text x="360" y="530" text-anchor="middle" font-size="28" fill="#475569">491,000 تومان</text><text x="360" y="620" text-anchor="middle" font-size="22" fill="#64748b">کد پیگیری: ۷۸۴۵۹۲۱۳۶</text></svg>`), top: 0, left: 0 }]).webp({ quality: 82 }).toBuffer();
  fs.writeFileSync(path.join(receiptDir, "receipt-demo.webp"), receiptBuffer);

  const mkInvoice = async (data: any) => {
    const base = {
      tenantId: cafe.id, planId: growth.id, subtotal: growth.priceMonthly, tax: Math.round(growth.priceMonthly * 0.09), amount: growth.priceMonthly + Math.round(growth.priceMonthly * 0.09),
      billingCycle: "monthly", months: 1, planSnapshotJson: JSON.stringify(planToSnapshot(growth)),
      periodStart: new Date(), periodEnd: new Date(Date.now() + 30 * 86400000), displayedCardMasked: "•••• •••• •••• 7893",
      ...data,
    };
    const inv = await prisma.invoice.create({ data: base });
    await prisma.invoiceEvent.create({ data: { invoiceId: inv.id, type: "created", actorRole: "owner", message: "فاکتور صادر شد." } });
    return inv;
  };
  const pending = await mkInvoice({ invoiceNumber: "BL-20261219-PEND01", status: "pending_payment", expiresAt: new Date(Date.now() + 36 * 3600_000), createdAt: new Date(Date.now() - 2 * 3600_000) });
  await prisma.invoiceEvent.create({ data: { invoiceId: pending.id, type: "created", actorRole: "owner", message: "فاکتور در انتظار پرداخت است." } });
  const submitted = await mkInvoice({
    invoiceNumber: "BL-20261219-REV001", status: "receipt_submitted", expiresAt: new Date(Date.now() + 30 * 3600_000),
    receiptFile: receiptRelative, receiptMime: "image/webp", receiptSha256: "a".repeat(64), receiptUploadedAt: new Date(Date.now() - 3600_000),
    trackingNumber: "782451963214", payerCardLast4: "4321", paymentDate: new Date(Date.now() - 7200_000), receiptAttempts: 1,
    createdAt: new Date(Date.now() - 6 * 3600_000),
  });
  await prisma.invoiceEvent.create({ data: { invoiceId: submitted.id, type: "receipt_uploaded", actorRole: "owner", message: "رسید پرداخت بارگذاری شد و در انتظار بررسی است." } });
  const paid = await mkInvoice({
    invoiceNumber: "BL-20261120-PAID1", status: "paid", paidAt: new Date(Date.now() - 25 * 86400000), paymentRef: "TRX-884120", confirmedBy: "admin", confirmedAt: new Date(Date.now() - 25 * 86400000), fulfilledAt: new Date(Date.now() - 25 * 86400000),
  });
  await prisma.invoiceEvent.create({ data: { invoiceId: paid.id, type: "approved", actorRole: "admin", message: "پرداخت تأیید شد و پلن فعال گردید." } });
  const rejected = await mkInvoice({
    invoiceNumber: "BL-20261210-REJ01", status: "rejected", rejectionReason: "تصویر رسید ناخوانا است؛ لطفاً تصویر کامل و واضح بارگذاری کنید.", reviewedAt: new Date(Date.now() - 86400000),
    createdAt: new Date(Date.now() - 3 * 86400000),
  });
  await prisma.invoiceEvent.create({ data: { invoiceId: rejected.id, type: "rejected", actorRole: "admin", message: "تصویر رسید ناخوانا است." } });
  await mkInvoice({ invoiceNumber: "BL-20261205-EXP01", status: "expired", expiresAt: new Date(Date.now() - 86400000), createdAt: new Date(Date.now() - 5 * 86400000) });

  // Users for cafe
  const cafeOwner = await prisma.user.create({ data: { email: "owner-ui@test.local", name: "مریم احمدی", role: "business_owner", tenantId: cafe.id, passwordHash: pw, emailVerifiedAt: new Date() } });
  await prisma.user.create({ data: { email: "operator-ui@test.local", name: "رضا اپراتور", role: "operator", tenantId: cafe.id, passwordHash: pw, emailVerifiedAt: new Date() } });

  // Empty tenant with very long name (empty states + overflow checks)
  const empty = await prisma.tenant.create({
    data: {
      slug: "demo-empty", name: "فروشگاه اینترنتی نمونه با نام بسیار طولانی برای آزمون سرریز متن در کارت‌ها و جدول‌های داشبورد", businessType: "store", category: "shop",
      description: "", phone: "021-91002030", accentColor: "#8b5cf6", planId: starter.id, status: "active", indexable: false, publicFaqEnabled: false,
      agent: { create: { name: "منشی فروشگاه", systemPrompt: "", greetingMessage: "سلام! چطور می‌توانم کمک کنم؟" } },
      subscription: { create: { planId: starter.id, status: "trial", renewsAt: new Date(Date.now() + 6 * 86400000), planSnapshotJson: JSON.stringify(planToSnapshot(starter)) } },
      referral: { create: { code: "EMPTYSHOP26" } },
    },
  });
  await prisma.user.create({ data: { email: "empty-ui@test.local", name: "مالک فروشگاه نمونه", role: "business_owner", tenantId: empty.id, passwordHash: pw, emailVerifiedAt: new Date() } });

  // Clinic tenant (rich, public page second example)
  const clinic = await prisma.tenant.create({
    data: {
      slug: "demo-clinic", name: "کلینیک تخصصی نور", businessType: "clinic", category: "medical",
      description: "کلینیک تخصصی قلب، داخلی، پوست و مو با پزشکان متخصص و نوبت‌دهی آنلاین؛ پذیرش بیماران از شنبه تا چهارشنبه ساعت ۱۶ تا ۲۰ و پنجشنبه‌ها ۹ تا ۱۳.",
      phone: "021-22009988", address: "تهران، سعادت‌آباد، بلوار دریا، ساختمان پزشکان نور", hours: "شنبه تا چهارشنبه ۱۶ تا ۲۰، پنجشنبه ۹ تا ۱۳", accentColor: "#0ea5e9", planId: business.id, status: "active", indexable: true, publicFaqEnabled: true,
      socialJson: JSON.stringify({ instagram: "https://instagram.com/clinic_noor" }),
      agent: { create: { name: "منشی کلینیک نور", systemPrompt: "تو منشی کلینیک نور هستی.", greetingMessage: "سلام! برای دریافت نوبت یا اطلاعات پزشکان چه کمکی می‌توانم بکنم؟" } },
      subscription: { create: { planId: business.id, status: "active", renewsAt: new Date(Date.now() + 45 * 86400000), messageUsage: 640, conversationUsage: 120, tokenUsage: 240000, planSnapshotJson: JSON.stringify(planToSnapshot(business)) } },
      referral: { create: { code: "CLINICNOOR" } },
    },
  });
  for (const f of [
    { q: "ساعات ویزیت کلینیک نور چگونه است؟", a: "پذیرش بیماران شنبه تا چهارشنبه از ساعت ۱۶ تا ۲۰ و پنجشنبه‌ها از ۹ تا ۱۳ انجام می‌شود." },
    { q: "چه متخصصینی در کلینیک حضور دارند؟", a: "متخصصین قلب و عروق، داخلی، پوست و مو، جراح عمومی، ارتوپدی و زنان." },
  ]) {
    await prisma.knowledgeItem.create({ data: { tenantId: clinic.id, type: "faq", title: f.q, question: f.q, content: f.a, status: "ready", size: f.a.length } });
  }
  await prisma.user.create({ data: { email: "clinic-ui@test.local", name: "دکتر سارا نوری", role: "business_owner", tenantId: clinic.id, passwordHash: pw, emailVerifiedAt: new Date() } });

  // Suspended tenant (should 404)
  await prisma.tenant.create({
    data: {
      slug: "demo-suspended", name: "کسب‌وکار معلق نمونه", businessType: "store", description: "این کسب‌وکار موقتاً غیرفعال شده است.", planId: starter.id, status: "suspended",
      agent: { create: { name: "منشی" } },
      subscription: { create: { planId: starter.id, status: "active", renewsAt: new Date(Date.now() + 10 * 86400000), planSnapshotJson: JSON.stringify(planToSnapshot(starter)) } },
    },
  });

  return {
    cafeTenantId: cafe.id, emptyTenantId: empty.id, clinicTenantId: clinic.id, botlerTenantId: botler.id,
    cafeOwnerEmail: "owner-ui@test.local", emptyOwnerEmail: "empty-ui@test.local", operatorEmail: "operator-ui@test.local", clinicOwnerEmail: "clinic-ui@test.local",
    checkoutPendingId: pending.id, checkoutRejectedId: rejected.id, checkoutPaidId: paid.id, checkoutSubmittedId: submitted.id,
    adminEmail: opts.adminEmail || "admin@test.local", adminPassword: opts.adminPassword || "AdminPass123!", ownerPassword: OWNER_PASSWORD,
  };
}
