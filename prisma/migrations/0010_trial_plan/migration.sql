-- Dedicated internal trial plan, separate from paid/public plans.
INSERT INTO "Plan" (
    "id", "code", "slug", "name", "nameEn", "description",
    "priceMonthly", "originalPrice", "billingPeriod", "customPeriodDays",
    "trialEnabled", "isActive", "isPublic", "selfServe", "sortOrder",
    "ctaText", "archivedAt",
    "messageLimit", "conversationLimit", "voiceMinutes", "tokenLimit",
    "knowledgeItemsLimit", "knowledgeStorageMb", "channelsLimit",
    "operatorsLimit", "domainsLimit", "uploadSizeMb",
    "featuresJson", "featureFlagsJson", "popular", "createdAt", "updatedAt"
)
SELECT
    'plan_trial_default', 'trial', 'trial', 'دوره آزمایشی', 'Trial',
    'دوره آزمایشی رایگان برای آشنایی با منشی هوشمند',
    0, NULL, 'monthly', NULL,
    1, 1, 0, 0, 100,
    'شروع دوره آزمایشی', NULL,
    1000, 200, 0, 200000,
    50, 50, 2,
    1, 1, 5,
    '["۱ منشی هوشمند","۱۰۰۰ پیام در دوره آزمایشی","پشتیبانی وب‌سایت","۱ کاربر","گزارش پایه"]',
    '{"humanHandoff":true,"bookings":true,"leadCapture":true,"export":true,"customBranding":false,"apiAccess":false,"prioritySupport":false}',
    0, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
WHERE NOT EXISTS (SELECT 1 FROM "Plan" WHERE "code" = 'trial' OR "slug" = 'trial');

-- Starter is now a paid plan; the trial is granted via the dedicated plan above.
UPDATE "Plan" SET "trialEnabled" = 0 WHERE "code" = 'starter';
UPDATE "Plan" SET "ctaText" = 'خرید استارتر' WHERE "code" = 'starter' AND "ctaText" = 'شروع رایگان';

-- If the legacy verified-trial setting pointed at Starter, move it to the new trial plan.
UPDATE "PlatformConfig"
SET "valueJson" = '{"value":"trial"}'
WHERE "key" = 'trial_plan' AND "valueJson" LIKE '%"starter"%';
