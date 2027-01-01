import { test } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";

import { toEn, toFa, formatNumber, formatDay, formatToman } from "../src/lib/format";
import { rateLimit } from "../src/lib/rate-limit";
import { validateBaseUrl } from "../src/lib/llm-providers";
import { getChannelAdapter } from "../src/lib/channel-adapters";
import { encryptSecret, decryptSecret } from "../src/lib/crypto";
import { normalizePhone, buildVerifiedCustomerBlock } from "../src/lib/ai-engine";
import { sanitizeIdentityExtra, toPublicCustomerIdentity } from "../src/lib/widget-identity";
import { addMonthsClamped } from "../src/lib/date";
import { safeEqual } from "../src/lib/safe-equal";
import { parsePagination } from "../src/lib/pagination";
import { expandFinglish } from "../src/lib/text";
import { detectSocialIntent, looksLikeOffTopic } from "../src/lib/ai-engine";
import { detectOperatorHandoffRequest } from "../src/lib/handoff-intent";
import { appendHandoffNote, buildHandoffReply, DEFAULT_HANDOFF_MESSAGE, sanitizeHandoffNote } from "../src/lib/handoff-message";
import { validateFlowDefinition, travelRoleTemplate, flowNodeActions } from "../src/lib/flow-definition";
import { findPlanByKey, requiresPaidCheckout } from "../src/lib/plans";
import { parsePageContext, pageContextIsRelevant, pageContextAllowedForTenant, PAGE_CONTEXT_MAX_TEXT } from "../src/lib/page-context";
import { buildBotlerKnowledge, buildBotlerKnowledgeFingerprint, BOTLER_SYSTEM_PROMPT } from "../src/lib/botler-knowledge";
import { buildWidgetTitle } from "../src/lib/widget-title";
import { invoiceTaxPercent } from "../src/lib/plans";
import {
  DEFAULT_ASSISTANT_POLICY,
  normalizeAssistantPolicy,
  validateActionPlan,
  sanitizeDomSnapshot,
  sanitizeStepResults,
  parseAssistantReplyPlan,
  htmlIsSafe,
  messageLooksLikePageAction,
} from "../src/lib/assistant-protocol";
import { resolveAssistantPolicy } from "../src/lib/assistant-policy";
import { buildSpeechSessionTranscript, collapseRepeatedSpeech, isSamsungAndroidBrowser, mergeSpeechBoundary, toSpeechText, normalizeSpeechLang } from "../src/lib/speech-transcript";
import { buildWidgetSnippet, WIDGET_FILE, WIDGET_CONTENT_HASH } from "../src/lib/widget-snippet";
import { parseWidgetSettings, mergeWidgetSettings } from "../src/lib/tenant-settings";
import { parseChatterAiReply, personalizeChatterLines, sanitizeChatterText } from "../src/lib/widget-chatter";
import { isValidCron, cronMatches } from "../src/lib/backup";
import { rfc3986Encode, buildSignedS3Request } from "../src/lib/s3-client";
import { homePathForRole, homeTabForRole } from "../src/lib/auth-routes";
import { effectiveTenantStatus } from "../src/lib/tenant-status";
import { cleanWidgetRoutePath, cleanWidgetRouteQuery, findBestWidgetRouteRule, normalizeWidgetRouteRules, WIDGET_ROUTE_RULES_MAX } from "../src/lib/widget-route-rules";
import { AVATAR_CATEGORIES, AVATAR_CHARACTER_IDS, AVATAR_GALLERY_ITEMS, AVATAR_ACTION_IDS, AVATAR_CORNER_IDS, avatarDisplayName, avatarPresetSettings, defaultMascotName, effectiveAssistantName, getAvatarColors, getCharacterDef, normalizeAvatarSettings, normalizeAvatarCharacterId, normalizeLauncherSize, launcherMascotPx, scaledLauncherPx, resolveAssistantGreeting } from "../src/lib/avatar/config";
import { JOB_MASCOTS, JOB_MASCOT_CATEGORIES, getJobMascot } from "../src/lib/avatar/mascots";
import { detectAvatarPlayIntent } from "../src/lib/avatar-intent";
import { buildCharacterSvg } from "../src/lib/avatar/characters";
import { bubbleDurationMs } from "../src/lib/avatar/engine";
import { AVATAR_FILE } from "../src/lib/avatar/asset";
import { sanitizePlacementLayout, placementFingerprint, heuristicPlacement, parsePlacementReply, scorePlacementCorners, collectPlacementCandidates, parsePlacementValue, preferredPlacementSide } from "../src/lib/widget-placement";
import { signWidgetPlacementToken, verifyWidgetPlacementToken } from "../src/lib/crypto";
import { readCookie, widgetVisitorCookie, WIDGET_VISITOR_COOKIE } from "../src/lib/widget-cookie";
import { DEFAULT_PUSH_SUBJECT, normalizePushSubject, normalizePushSubscriptionInput } from "../src/lib/push-utils";
import { detectBrowserFamily, installGuide, notificationBlockedGuide, urlBase64ToUint8Array } from "../src/lib/pwa-client";
import fs from "node:fs";

test("platform tenant is always active even with an expired trial subscription", () => {
  assert.equal(effectiveTenantStatus({ slug: "botler", status: "active" }, { status: "trial", renewsAt: new Date(Date.now() - 86400000) }), "active");
  assert.equal(effectiveTenantStatus({ slug: "customer", status: "active" }, { status: "trial", renewsAt: new Date(Date.now() - 86400000) }), "trial_expired");
});

test("toEn converts Persian and Arabic-Indic digits", () => {
  assert.equal(toEn("۰۹۱۲۳۴۵۶۷۸۹"), "09123456789");
  assert.equal(toEn("٠٩١٢"), "0912");
  assert.equal(toEn("abc123"), "abc123");
});

test("toFa converts latin digits", () => {
  assert.equal(toFa("0123"), "۰۱۲۳");
});

test("formatNumber groups with Persian locale", () => {
  assert.equal(formatNumber(1234567), "۱٬۲۳۴٬۵۶۷");
  assert.equal(formatToman(1000), "۱٬۰۰۰ تومان");
});

test("formatDay does not shift the day across timezones", () => {
  assert.equal(formatDay("2026-03-21"), "۱ فروردین");
});

test("rateLimit blocks after the limit and allows other keys", async () => {
  const key = `test:${Math.random()}`;
  for (let i = 0; i < 3; i++) {
    assert.equal((await rateLimit(key, 3, 60_000)).ok, true);
  }
  const blocked = await rateLimit(key, 3, 60_000);
  assert.equal(blocked.ok, false);
  assert.ok(blocked.retryAfterSec >= 1);
  assert.equal((await rateLimit(`other:${Math.random()}`, 3, 60_000)).ok, true);
});

test("validateBaseUrl rejects SSRF targets and non-https", () => {
  assert.equal(validateBaseUrl("http://api.openai.com/v1").ok, false);
  assert.equal(validateBaseUrl("https://127.0.0.1/v1").ok, false);
  assert.equal(validateBaseUrl("https://169.254.169.254/latest/meta-data").ok, false);
  assert.equal(validateBaseUrl("https://10.0.0.5/v1").ok, false);
  assert.equal(validateBaseUrl("https://localhost:8080/v1").ok, false);
  assert.equal(validateBaseUrl("not a url").ok, false);
  assert.equal(validateBaseUrl("https://api.openai.com/v1/").ok, true);
});

test("telegram adapter verifies webhook secret and extracts event key", () => {
  const adapter = getChannelAdapter("telegram");
  assert.ok(adapter);
  const ctx = { secret: "s3cret", credentials: {} };
  assert.equal(adapter.verifyWebhook({ "x-telegram-bot-api-secret-token": "s3cret" }, "", ctx), true);
  assert.equal(adapter.verifyWebhook({ "x-telegram-bot-api-secret-token": "wrong" }, "", ctx), false);
  assert.equal(adapter.verifyWebhook({}, "", ctx), false);

  const parsed = adapter.parseIncomingMessages({
    update_id: 42,
    message: { message_id: 7, text: "سلام", chat: { id: 123 }, from: { first_name: "علی" } },
  });
  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].eventKey, "42");
  assert.equal(parsed[0].senderId, "123");
  assert.equal(parsed[0].text, "سلام");
});

test("instagram adapter rejects missing app secret", () => {
  const adapter = getChannelAdapter("instagram");
  assert.ok(adapter);
  assert.equal(adapter.verifyWebhook({}, "{}", { secret: "x", credentials: {} }), false);
});

test("stub adapters reject webhooks instead of accepting everything", () => {
  for (const platform of ["widget", "voice", "airbnb"]) {
    const adapter = getChannelAdapter(platform);
    assert.ok(adapter);
    assert.equal(adapter.verifyWebhook({}, "{}", { secret: "x", credentials: {} }), false, platform);
  }
});

test("addMonthsClamped never overflows into the next month", () => {
  const localDate = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  // Jan 31 + 1 month must be Feb 28/29, not Mar 2/3
  assert.equal(localDate(addMonthsClamped(new Date(2026, 0, 31), 1)), "2026-02-28");
  assert.equal(localDate(addMonthsClamped(new Date(2024, 0, 31), 1)), "2024-02-29");
  // 12 months from Feb 29 must land on Feb 28 of the next year
  assert.equal(localDate(addMonthsClamped(new Date(2024, 1, 29), 12)), "2025-02-28");
  assert.equal(localDate(addMonthsClamped(new Date(2026, 2, 31), 3)), "2026-06-30");
});

test("normalizePhone canonicalizes Iranian mobiles and rejects digit noise", () => {
  assert.equal(normalizePhone("09123456789"), "+989123456789");
  assert.equal(normalizePhone("+98 912 345 6789"), "+989123456789");
  assert.equal(normalizePhone("۹۱۲۳۴۵۶۷۸۹"), "+989123456789");
  assert.equal(normalizePhone("00989123456789"), "+989123456789");
  // Digits inside a card/order number must NOT become a phone
  assert.equal(normalizePhone("شماره کارت 6037991234567890"), "");
  assert.equal(normalizePhone("کد سفارش 912345678"), "");
});

test("safeEqual is length-safe and value-correct", () => {
  assert.equal(safeEqual("secret", "secret"), true);
  assert.equal(safeEqual("secret", "secreT"), false);
  assert.equal(safeEqual("secret", "secret-longer"), false);
  assert.equal(safeEqual("", ""), true);
});

test("validateBaseUrl blocks IPv6/CGNAT/credential/base-path SSRF forms", () => {
  assert.equal(validateBaseUrl("https://[::ffff:127.0.0.1]/v1").ok, false);
  assert.equal(validateBaseUrl("https://[::]/v1").ok, false);
  assert.equal(validateBaseUrl("https://100.100.100.200/v1").ok, false);
  assert.equal(validateBaseUrl("https://user:pass@api.openai.com/v1").ok, false);
  assert.equal(validateBaseUrl("https://api.openai.com/v1/chat/completions").ok, false);
  assert.equal(validateBaseUrl("https://api.openai.com/v1?x=1#y").ok, true);
});

test("parsePagination bounds limit and offset", () => {
  const p = new URLSearchParams("limit=9999&offset=10");
  assert.deepEqual(parsePagination(p, { limit: 100, max: 200 }), { limit: 200, offset: 10 });
  assert.deepEqual(parsePagination(new URLSearchParams(""), { limit: 100, max: 200 }), { limit: 100, offset: 0 });
  assert.deepEqual(parsePagination(new URLSearchParams("limit=-3"), { limit: 100, max: 200 }), { limit: 100, offset: 0 });
});

test("secret encryption round-trips and leaves legacy plaintext readable", () => {
  const plain = JSON.stringify({ botToken: "123:ABC", apiKey: "sk-test" });
  const encrypted = encryptSecret(plain);
  assert.notEqual(encrypted, plain);
  assert.ok(encrypted.startsWith("enc:v1:"));
  assert.equal(decryptSecret(encrypted), plain);
  assert.equal(decryptSecret('{"legacy":true}'), '{"legacy":true}');
  assert.equal(encryptSecret(encrypted), encrypted, "already encrypted values are not double-encrypted");
});

test("Finglish hints expand common Persian queries", () => {
  assert.ok(expandFinglish("saat kari").includes("ساعت کاری"));
  assert.ok(expandFinglish("khadamt?").includes("خدمات"));
  assert.ok(expandFinglish("gheymat tura").includes("قیمت"));
});

test("social intents are recognized naturally (including Finglish) without swallowing business questions", () => {
  assert.equal(detectSocialIntent("khobi"), "how_are_you");
  assert.equal(detectSocialIntent("are you good?"), "how_are_you");
  assert.equal(detectSocialIntent("how can you help"), "capability");
  assert.equal(detectSocialIntent("تو کی هستی؟"), "who");
  assert.equal(detectSocialIntent("ممنون"), "thanks");
  assert.equal(detectSocialIntent("رزرو میز میخوام"), null);
  assert.equal(looksLikeOffTopic("پایتخت فرانسه کجاست؟"), true);
  assert.equal(looksLikeOffTopic("قیمت رزرو ون چقدر است؟"), false);
});

test("handoff note builds a multiline follow-up without changing the default when empty", () => {
  assert.equal(buildHandoffReply(""), DEFAULT_HANDOFF_MESSAGE);
  const note = "برای مشاوره درباره رژیم غذایی، در واتساپ یا بله پیام دهید.\nشماره: ۰۹۰۲۴۷۹۹۹۳۶";
  assert.equal(buildHandoffReply(`\n ${note} \r\n`), `${DEFAULT_HANDOFF_MESSAGE}\n\n${note}`);
});

test("appendHandoffNote adds the note once and cleans line endings", () => {
  const note = "خط اول\r\nخط دوم  \r\n";
  assert.equal(sanitizeHandoffNote(note), "خط اول\nخط دوم");
  assert.equal(appendHandoffNote("پاسخ منشی", note), "پاسخ منشی\n\nخط اول\nخط دوم");
  assert.equal(appendHandoffNote("پاسخ منشی\n\nخط اول\nخط دوم", note), "پاسخ منشی\n\nخط اول\nخط دوم");
  assert.equal(appendHandoffNote("پاسخ منشی", "   "), "پاسخ منشی");
});

test("explicit operator handoff requests are detected but ordinary support questions are not", () => {
  for (const msg of [
    "منو به اپراتور وصل کن",
    "لطفاً من را به یک اپراتور انسانی وصل کنید",
    "میخوام با پشتیبان صحبت کنم",
    "با آدم واقعی حرف بزنم",
    "اتصال به اپراتور",
    "اپراتور میخوام",
    "connect me to operator",
    "I want to talk to a human",
    "transfer me to a live agent",
  ]) {
    assert.equal(detectOperatorHandoffRequest(msg), true, msg);
  }
  for (const msg of [
    "شماره پشتیبانی چنده؟",
    "انسان هستی؟",
    "ساعت کاری فروشگاه چیه؟",
    "میخوام میز رزرو کنم",
    "where is your support page?",
  ]) {
    assert.equal(detectOperatorHandoffRequest(msg), false, msg);
  }
});

test("plan selection helpers resolve by code/slug and decide direct checkout", () => {
  const plans = [
    { code: "trial", slug: "trial", priceMonthly: 0, trialEnabled: true, selfServe: false },
    { code: "starter", slug: "starter", priceMonthly: 290000, trialEnabled: false, selfServe: true },
    { code: "growth", slug: "growth-plan", priceMonthly: 890000, trialEnabled: false, selfServe: true },
    { code: "legacy", slug: "legacy", priceMonthly: 100000, trialEnabled: true, selfServe: true },
    { code: "enterprise", slug: "enterprise", priceMonthly: 4990000, trialEnabled: false, selfServe: false },
    { code: "free", slug: "free", priceMonthly: 0, trialEnabled: false, selfServe: true },
  ];
  assert.equal(findPlanByKey(plans, "growth-plan")?.code, "growth");
  assert.equal(findPlanByKey(plans, "growth")?.code, "growth");
  assert.equal(findPlanByKey(plans, "missing"), undefined);
  assert.equal(findPlanByKey(plans, ""), undefined);
  assert.equal(requiresPaidCheckout(plans[0]), false, "internal trial plan needs no checkout");
  assert.equal(requiresPaidCheckout(plans[1]), true, "paid starter plan goes straight to checkout");
  assert.equal(requiresPaidCheckout(plans[2]), true, "paid self-serve plan goes straight to checkout");
  assert.equal(requiresPaidCheckout(plans[3]), true, "legacy trialEnabled flag no longer blocks checkout");
  assert.equal(requiresPaidCheckout(plans[4]), false, "non-self-serve plan cannot be bought online");
  assert.equal(requiresPaidCheckout(plans[5]), false, "free plan needs no payment");
});

test("visible page context is sanitized, bounded, domain-checked and matched to the current section", () => {
  const parsed = parsePageContext({
    url: "https://shop.example/products/1#reviews",
    title: "  محصول <ویژه>  ",
    text: "  <h1>محصول ویژه</h1><script>alert('x')</script><style>.x{}</style>\n\nقیمت: ۴۵۰ هزار تومان &nbsp; ارسال رایگان " + "ا".repeat(PAGE_CONTEXT_MAX_TEXT + 500),
  });
  assert.ok(parsed);
  assert.equal(parsed!.host, "shop.example");
  assert.ok(!parsed!.url.includes("#reviews"));
  assert.ok(!parsed!.text.includes("alert("));
  assert.ok(!parsed!.text.includes("<h1>"));
  assert.ok(parsed!.text.includes("قیمت: ۴۵۰ هزار تومان"));
  assert.equal(parsed!.text.length, PAGE_CONTEXT_MAX_TEXT);
  assert.equal(parsePageContext({ url: "javascript:alert(1)", text: "متن قابل مشاهده کافی" }), null);
  assert.equal(parsePageContext({ url: "https://shop.example/", text: "کوتاه" }), null);
  assert.equal(parsePageContext(null), null);

  const signal = pageContextIsRelevant("قیمت این محصول چنده؟", "محصول ویژه: قیمت ۴۵۰ هزار تومان و ارسال رایگان");
  assert.equal(signal.relevant, true);
  assert.ok(signal.score > 0);
  assert.equal(pageContextIsRelevant("اینجا چیه؟", "ساعات کاری: هر روز ۹ تا ۲۲").relevant, true);
  assert.equal(pageContextIsRelevant("پایتخت فرانسه کجاست؟", "قیمت ۴۵۰ هزار تومان و ارسال رایگان").relevant, false);
  assert.equal(pageContextAllowedForTenant({ host: "shop.example" }, []), true);
  assert.equal(pageContextAllowedForTenant({ host: "shop.example" }, ["*.example", "shop.example"]), true);
  assert.equal(pageContextAllowedForTenant({ host: "evil.example" }, ["shop.example"]), false);
});

test("Botler's own assistant knowledge base is complete, unique and plan-aware", () => {
  const plans = [
    { code: "trial", name: "دوره آزمایشی", priceMonthly: 0, isPublic: false, isActive: true, selfServe: false, trialEnabled: true, featuresJson: "[]", messageLimit: 1000, conversationLimit: 200, tokenLimit: 200000, voiceMinutes: 0 },
    { code: "starter", name: "استارتر", priceMonthly: 290000, isPublic: true, isActive: true, selfServe: true, billingPeriod: "monthly", featuresJson: JSON.stringify(["۱ منشی"]), messageLimit: 1000, conversationLimit: 200, tokenLimit: 200000, voiceMinutes: 0 },
    { code: "business", name: "بیزینس", priceMonthly: 1990000, isPublic: true, isActive: true, selfServe: true, billingPeriod: "monthly", featuresJson: JSON.stringify(["۳ منشی"]), messageLimit: 20000, conversationLimit: 5000, tokenLimit: 6000000, voiceMinutes: 600 },
  ];
  const settings = { currency: "toman", trialDays: 14, verifiedTrialDays: 30 };
  const items = buildBotlerKnowledge(plans, settings);
  assert.ok(items.length >= 25, `expected complete KB, got ${items.length}`);
  assert.equal(new Set(items.map((i) => i.id)).size, items.length, "knowledge ids must be unique");
  assert.equal(new Set(items.map((i) => i.key)).size, items.length, "knowledge keys must be unique");
  for (const item of items) {
    assert.ok(item.title && item.question && item.content.length >= 20, item.key);
    assert.equal(item.type, "faq");
  }
  const byKey = new Map(items.map((i) => [i.key, i]));
  assert.ok(byKey.get("plans")!.content.includes("استارتر"));
  assert.ok(byKey.get("plans")!.content.includes("بیزینس"));
  assert.ok(byKey.get("plans")!.content.includes("۲۹۰٬۰۰۰ تومان"));
  assert.ok(!byKey.get("plans")!.content.includes("• دوره آزمایشی:"), "hidden trial plan must not appear as a purchasable plan");
  assert.ok(byKey.get("trial")!.content.includes("۱۴ روز"));
  assert.ok(byKey.get("page-context")!.content.includes("پیش‌فرض خاموش"));
  assert.ok(byKey.get("guide-add-ai-chatbot-to-website"));
  assert.ok(BOTLER_SYSTEM_PROMPT.includes("باتلر"));
  const fp1 = buildBotlerKnowledgeFingerprint(plans, settings);
  const fp2 = buildBotlerKnowledgeFingerprint([plans[0], { ...plans[1], priceMonthly: 390000 }, plans[2]], settings);
  assert.notEqual(fp1, fp2, "fingerprint must change when plan pricing changes");
  const rial = buildBotlerKnowledge(plans, { ...settings, currency: "rial" });
  assert.ok(rial.find((i) => i.key === "plans")!.content.includes("۲٬۹۰۰٬۰۰۰ ریال"));
});

test("widget header avoids repeating agent/business names", () => {
  assert.equal(buildWidgetTitle("منشی هوشمند باتلر", "باتلر", true), "منشی هوشمند باتلر");
  assert.equal(buildWidgetTitle("منشی کافه آزمون", "کافه آزمون"), "منشی کافه آزمون");
  assert.equal(buildWidgetTitle("کافه آزمون", "کافه آزمون"), "کافه آزمون");
  assert.equal(buildWidgetTitle("منشی هوشمند", "کافه بامداد"), "منشی هوشمند · کافه بامداد");
  assert.equal(buildWidgetTitle("منشی کافه‌آزمون", "کافه آزمون"), "منشی کافه‌آزمون");
  assert.equal(buildWidgetTitle("دستیار فروش", "", false), "دستیار فروش");
  assert.equal(buildWidgetTitle("", "باتلر", true), "منشی هوشمند · باتلر");
  assert.equal(buildWidgetTitle(" ", "کافه بامداد"), "منشی هوشمند · کافه بامداد");
});

test("invoice displays its effective tax percent from stored amounts", () => {
  assert.equal(invoiceTaxPercent(290000, 26100), 9);
  assert.equal(invoiceTaxPercent(890000, Math.round(890000 * 0.125)), 12.5);
  assert.equal(invoiceTaxPercent(100000, 0), 0);
  assert.equal(invoiceTaxPercent(0, 100), 0);
});

test("guided flow validation and option mapping", () => {
  const template = travelRoleTemplate();
  const ok = validateFlowDefinition(template);
  assert.equal(ok.ok, true);
  if (!ok.ok) return;
  assert.equal(ok.definition.nodes.length, 3);
  const root = ok.definition.nodes.find((n) => n.id === ok.definition.startNodeId)!;
  const actions = flowNodeActions("flow-1", root);
  assert.equal(actions.length, 3);
  assert.equal(actions[0].kind, "flow_option");
  assert.equal(actions[2].kind, "send");
  assert.equal(actions[2].sendText, "سوالات متداول");
  const withHandoff = { ...root, options: [...root.options, { id: "human", label: "اتصال به اپراتور", action: "handoff" as const }] };
  assert.ok(flowNodeActions("flow-1", withHandoff).some((a) => a.label === "اتصال به اپراتور"));
  assert.ok(!flowNodeActions("flow-1", withHandoff, { allowHandoff: false }).some((a) => a.label === "اتصال به اپراتور"));

  const badNext = validateFlowDefinition({
    startNodeId: "a",
    nodes: [{ id: "a", message: "سلام", options: [{ id: "x", label: "برو", action: "next", nextNodeId: "missing" }] }],
  });
  assert.equal(badNext.ok, false);
  const duplicate = validateFlowDefinition({
    startNodeId: "a",
    nodes: [
      { id: "a", message: "سلام", options: [] },
      { id: "a", message: "تکراری", options: [] },
    ],
  });
  assert.equal(duplicate.ok, false);
});

test("assistant policy: every layer (platform, plan, tenant, voice quota) can only tighten", () => {
  const platform = {
    assistant: {
      actionsEnabled: true,
      allowHtmlEdits: true,
      visibleOnly: true,
      maxActionsPerTurn: 8,
      maxStepsPerAction: 20,
      timeoutMs: 9000,
      maxSnapshotChars: 20000,
      maxTextChars: 8000,
      sttProviderId: "",
      sttModel: "",
    },
  };
  const tenant = { assistantActionsEnabled: true, assistantAllowHtmlEdits: true, assistantVisibleOnly: false, assistantVoiceEnabled: true, assistantReadAloudEnabled: true };
  const on = resolveAssistantPolicy({ platform, planFlags: { pageActions: true }, voiceMinutesLimit: 120, widgetSettings: tenant });
  assert.equal(on.actionsEnabled, true);
  assert.equal(on.allowHtmlEdits, true);
  assert.equal(on.voiceInputEnabled, true);
  assert.equal(on.voiceReadAloudEnabled, true);
  assert.equal(on.visibleOnly, true, "platform visibleOnly enforces over tenant");
  assert.equal(on.maxActionsPerTurn, 8);
  assert.equal(on.maxStepsPerAction, 20);
  // Tenant can also opt into visible-only when platform leaves it disabled.
  const platformVisibleOff = { assistant: { ...platform.assistant, visibleOnly: false } };
  assert.equal(resolveAssistantPolicy({ platform: platformVisibleOff, planFlags: { pageActions: true }, voiceMinutesLimit: 120, widgetSettings: tenant }).visibleOnly, false);
  assert.equal(resolveAssistantPolicy({ platform: platformVisibleOff, planFlags: { pageActions: true }, voiceMinutesLimit: 120, widgetSettings: { ...tenant, assistantVisibleOnly: true } }).visibleOnly, true);
  // Platform master switches off: all off regardless of plan/tenant.
  const platformOff = { assistant: { ...platform.assistant, actionsEnabled: false, allowHtmlEdits: false } };
  const off = resolveAssistantPolicy({ platform: platformOff, planFlags: { pageActions: true }, voiceMinutesLimit: 120, widgetSettings: tenant });
  assert.equal(off.actionsEnabled, false);
  assert.equal(off.allowHtmlEdits, false);
  // Plan flag required and defaults closed.
  assert.equal(resolveAssistantPolicy({ platform, planFlags: {}, voiceMinutesLimit: 120, widgetSettings: tenant }).actionsEnabled, false);
  // Tenant opt-in required.
  assert.equal(resolveAssistantPolicy({ platform, planFlags: { pageActions: true }, voiceMinutesLimit: 120, widgetSettings: { ...tenant, assistantActionsEnabled: false } }).actionsEnabled, false);
  // HTML edits require platform + tenant (and actions enabled).
  assert.equal(resolveAssistantPolicy({ platform, planFlags: { pageActions: true }, voiceMinutesLimit: 120, widgetSettings: { ...tenant, assistantAllowHtmlEdits: false } }).allowHtmlEdits, false);
  // Voice disabled when plan voiceMinutes = 0; read-aloud defaults true when voice enabled.
  const noVoice = resolveAssistantPolicy({ platform, planFlags: { pageActions: true }, voiceMinutesLimit: 0, widgetSettings: { ...tenant, assistantReadAloudEnabled: true } });
  assert.equal(noVoice.voiceInputEnabled, false);
  assert.equal(noVoice.voiceReadAloudEnabled, false);
  const defaultRead = resolveAssistantPolicy({ platform, planFlags: { pageActions: true }, voiceMinutesLimit: -1, widgetSettings: { ...tenant, assistantReadAloudEnabled: true } });
  assert.equal(defaultRead.voiceInputEnabled, true);
  // Normalization clamps caps and defaults off.
  const clamped = normalizeAssistantPolicy({ actionsEnabled: true, maxActionsPerTurn: 999, maxStepsPerAction: 0, timeoutMs: 5, maxSnapshotChars: 999999, maxTextChars: 1 });
  assert.equal(clamped.actionsEnabled, true);
  assert.equal(clamped.allowHtmlEdits, false);
  assert.equal(clamped.maxActionsPerTurn, 10);
  assert.equal(clamped.maxStepsPerAction, 1);
  assert.equal(clamped.timeoutMs, 1000);
  assert.equal(clamped.maxSnapshotChars, 30000);
  assert.equal(clamped.maxTextChars, 1000);
  assert.equal(DEFAULT_ASSISTANT_POLICY.actionsEnabled, false);
  assert.equal(DEFAULT_ASSISTANT_POLICY.visibleOnly, true);
});

test("page action intent detection covers Persian action requests without flagging normal questions", () => {
  for (const msg of [
    "صفحه را پایین بکش",
    "تب مشخصات را باز کن",
    "سفارش را ثبت کن",
    "عنوان را قرمز کن",
    "کد تزریق کن",
    "پنل را باز کن",
    "بنر را عوض کن",
    "برو پایین و نام را علی بگذار",
    "click the button",
  ]) {
    assert.equal(messageLooksLikePageAction(msg), true, `should detect action: ${msg}`);
  }
  for (const msg of [
    "کدام رژیم فرشته کتو برای من مناسب است؟ لطفاً تفاوت برنامه‌ها را توضیح بده.",
    "ساعات کاری شما چطور است؟",
    "قیمت این محصول چنده؟",
    "سلام خوبی؟",
  ]) {
    assert.equal(messageLooksLikePageAction(msg), false, `should stay informational: ${msg}`);
  }
});

test("declarative action plan validation enforces allow-list, HTML safety and policy gates", () => {
  const policy = normalizeAssistantPolicy({ actionsEnabled: true, allowHtmlEdits: false, maxStepsPerAction: 3 });
  const scroll = validateActionPlan({ summary: "اسکرول", steps: [{ op: "scroll", dy: 500 }], done: true }, policy);
  assert.equal(scroll.ok, true);
  const fill = validateActionPlan({ summary: "پر کردن", steps: [{ op: "fill", selector: "input[name=name]", value: "علی" }, { op: "click", selector: "button", text: "ثبت" }] }, policy);
  assert.equal(fill.ok, true);
  assert.equal(validateActionPlan({ summary: "x", steps: [{ op: "fetch", url: "https://evil.test" }] }, policy).ok, false);
  assert.equal(validateActionPlan({ summary: "x", steps: [{ op: "click", selector: "" }] }, policy).ok, false);
  assert.equal(validateActionPlan({ summary: "x", steps: [{ op: "scroll" }, { op: "scroll" }, { op: "scroll" }, { op: "scroll" }] }, policy).ok, false);
  // HTML edits disabled by policy.
  const htmlBlocked = validateActionPlan({ summary: "x", steps: [{ op: "htmlSet", selector: "#hero", html: "<b>سلام</b>" }] }, policy);
  assert.equal(htmlBlocked.ok, false);
  const htmlPolicy = normalizeAssistantPolicy({ actionsEnabled: true, allowHtmlEdits: true });
  const htmlOk = validateActionPlan({ summary: "x", steps: [{ op: "htmlSet", selector: "#hero", html: "<b>سلام</b>" }, { op: "styleSet", selector: "#hero", property: "color", value: "#f00" }] }, htmlPolicy);
  assert.equal(htmlOk.ok, true);
  const withUndo = validateActionPlan({ summary: "x", steps: [{ op: "click", selector: "#open" }], undoSteps: [{ op: "classRemove", selector: "#panel", value: "opened" }] }, htmlPolicy);
  assert.equal(withUndo.ok, true);
  if (withUndo.ok) assert.equal(withUndo.plan.undoSteps?.[0].op, "classRemove");
  assert.equal(validateActionPlan({ summary: "x", steps: [{ op: "click", selector: "#open" }], undoSteps: [{ op: "htmlSet", selector: "#a", html: "<script>x</script>" }] }, htmlPolicy).ok, false);
  // Unsafe HTML / CSS / attributes are rejected.
  assert.equal(htmlIsSafe("<b>ok</b>"), true);
  assert.equal(htmlIsSafe('<img src=x onerror="alert(1)">'), false);
  assert.equal(htmlIsSafe("<script>alert(1)</script>"), false);
  assert.equal(htmlIsSafe('<a href="javascript:alert(1)">x</a>'), false);
  for (const step of [
    { op: "htmlSet", selector: "#a", html: "<script>alert(1)</script>" },
    { op: "htmlAppend", selector: "#a", html: '<iframe src="https://evil.test"></iframe>' },
    { op: "styleSet", selector: "#a", property: "background", value: "url(https://evil.test/x.png)" },
    { op: "styleSet", selector: "#a", property: "position", value: "fixed" },
    { op: "attrSet", selector: "#a", name: "onclick", value: "alert(1)" },
    { op: "attrSet", selector: "#a", name: "src", value: "https://evil.test/x" },
  ]) {
    assert.equal(validateActionPlan({ summary: "x", steps: [step] }, htmlPolicy).ok, false, `should reject ${JSON.stringify(step)}`);
  }
  // Actions globally disabled => any plan is rejected.
  const off = normalizeAssistantPolicy({ actionsEnabled: false });
  assert.equal(validateActionPlan({ summary: "x", steps: [{ op: "scroll", dy: 10 }] }, off).ok, false);
});

test("assistant reply parsing: fenced JSON, plain fallback, dropped invalid actions, snapshot sanitization", () => {
  const policy = normalizeAssistantPolicy({ actionsEnabled: true, allowHtmlEdits: false });
  const parsed = parseAssistantReplyPlan("```json\n{\"reply\":\"\",\"summary\":\"اسکرول شد\",\"replyLanguage\":\"fa-IR\",\"action\":{\"summary\":\"اسکرول\",\"steps\":[{\"op\":\"scroll\",\"dy\":300}],\"done\":false}}\n```", policy);
  assert.ok(parsed);
  assert.equal(parsed!.plan.summary, "اسکرول شد");
  assert.equal(parsed!.plan.replyLanguage, "fa-IR");
  assert.equal(parsed!.plan.action?.steps[0].op, "scroll");
  assert.equal(parsed!.plan.action?.done, false);
  assert.equal(parseAssistantReplyPlan("فقط یک پاسخ متنی معمولی", policy), null);
  const dropped = parseAssistantReplyPlan(JSON.stringify({ reply: "", summary: "تغییر رنگ", replyLanguage: "fa", action: { summary: "x", steps: [{ op: "styleSet", selector: "#a", property: "color", value: "red" }] } }), policy);
  assert.ok(dropped);
  assert.equal(dropped!.plan.action, null);
  assert.ok(dropped!.droppedActionError);
  const offPolicy = normalizeAssistantPolicy({ actionsEnabled: false });
  const disabled = parseAssistantReplyPlan(JSON.stringify({ reply: "سلام", summary: "", replyLanguage: "", action: { summary: "x", steps: [{ op: "scroll", dy: 10 }] } }), offPolicy);
  assert.ok(disabled);
  assert.equal(disabled!.plan.action, null);
  assert.equal(disabled!.plan.reply, "سلام");
  assert.ok(disabled!.droppedActionError);

  const snap = sanitizeDomSnapshot({
    title: "T", url: "https://x.test", viewport: { width: 800, height: 600, scrollX: 0, scrollY: 20, pageHeight: 2000 },
    visibleHtml: "<main>سلام</main>", text: "متن", controls: Array.from({ length: 100 }, (_, i) => `<button>${i}</button>`),
    scrollables: Array.from({ length: 20 }, (_, i) => `s${i}`), truncated: false,
  }, 5000);
  assert.ok(snap);
  assert.equal(snap!.controls.length, 30);
  assert.equal(snap!.scrollables.length, 5);
  assert.equal(snap!.viewport.scrollY, 20);
  const visibleSnap = sanitizeDomSnapshot({
    title: "T", url: "https://x.test", viewport: { width: 800, height: 600, scrollX: 0, scrollY: 0, pageHeight: 2000 },
    visibleHtml: "<main>سلام</main>", text: "متن", controls: ["<button>دیدنی</button>", "<button>پنهان</button> [offscreen]"],
    scrollables: ["<div>s</div>"], truncated: false,
  }, 5000, { visibleOnly: true });
  assert.ok(visibleSnap);
  assert.equal(visibleSnap!.controls.length, 1, "visibleOnly strips offscreen controls");
  assert.equal(visibleSnap!.controls[0], "<button>دیدنی</button>");
  assert.equal(sanitizeDomSnapshot({ controls: [], visibleHtml: "", text: "" }), null);
  assert.equal(sanitizeStepResults([{ summary: "a", ok: true, output: "x".repeat(999) }], 1)[0].output!.length, 500);
});

test("speech transcript utilities merge overlaps, sessions and markdown-free speech text", () => {
  assert.equal(mergeSpeechBoundary("سلام حالت چطوره", "چطوره خوبی"), "سلام حالت چطوره خوبی");
  const built = buildSpeechSessionTranscript({
    length: 2,
    0: { isFinal: true, 0: { transcript: "سلام" } },
    1: { isFinal: false, 0: { transcript: "سلام دنیا" } },
  } as any);
  assert.equal(built.text, "سلام دنیا");
  assert.equal(built.interim, true);
  const repeatedFinals = buildSpeechSessionTranscript({
    length: 2,
    0: { isFinal: true, 0: { transcript: "سلام" } },
    1: { isFinal: true, 0: { transcript: "سلام" } },
  } as any);
  assert.equal(repeatedFinals.text, "سلام", "repeated cumulative final segments must be merged without duplication");
  assert.equal(isSamsungAndroidBrowser("Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/25.0 Chrome/121.0.0.0 Mobile Safari/537.36"), true);
  assert.equal(isSamsungAndroidBrowser("Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/121 Mobile Safari/537.36"), false);
  assert.equal(collapseRepeatedSpeech("سلام سلام خوبی خوبی"), "سلام خوبی");
  assert.equal(collapseRepeatedSpeech("سلام خوبی سلام خوبی چطوری"), "سلام خوبی چطوری");
  assert.equal(toSpeechText("**سلام** [لینک](https://x.test)\n```js\nx()\n```"), "سلام لینک");
  assert.equal(normalizeSpeechLang("fa"), "fa-IR");
  assert.equal(normalizeSpeechLang("en-us"), "en-US");
});

test("widget loader mirrors the page-assistant protocol and snippet uses the new hashed file", () => {
  const loader = fs.readFileSync("public/widget.js", "utf8");
  const hashed = fs.readFileSync(`public/${WIDGET_FILE}`, "utf8");
  assert.equal(crypto.createHash("sha256").update(hashed).digest("hex").slice(0, 10), WIDGET_CONTENT_HASH, "hashed loader must be the minified build of public/widget.js");
  for (const token of ["assistant:snapshot-request", "assistant:action-execute", "assistant:action-undo", "assistant:ptt-start", "assistant:state", "assistant:policy", "assistant:avatar-cue", "assistant:widget-ready", "/api/widget/config", "/api/widget/placement", "BotlerAvatar", "launcherStyle", "launcherSize", "--b-scale", "smartPlacementEnabled", "b-place-wait", "corner-top", "routeRules", "applyActiveRouteRule", "setMargins", "showShadow", "htmlSet", "styleSet", "classAdd", "waitFor", "scroll", "fill", "setPerch", "appearanceReady", "panel-skeleton", "configRetryTimer"]) {
    assert.ok(loader.includes(token), `loader must implement/forward ${token}`);
  }
  assert.ok(!loader.includes("defaultAvatarConfig"), "loader must never paint a default mascot config");
  assert.ok(!loader.includes('character: av.character || "pip"'), "mascot launcher must use only the fetched character");
  assert.ok(!loader.includes('palette: typeof av.palette === "string" ? av.palette : "lavender"'), "mascot launcher must use only the fetched palette");
  assert.ok(!/state\.launcherStyle\s*=\s*"round"/.test(loader), "mascot failures must never downgrade to a round/default launcher");
  assert.ok(!loader.includes("}, 2500);"), "loader must not reveal default appearance after a timeout");
  assert.ok(loader.includes("CONFIG_REQUEST_TIMEOUT_MS") && loader.includes("CONFIG_RETRY_MAX_MS"), "config fetch must retry with a bounded backoff");
  assert.ok(!/\bpoint\s*:/.test(loader), "smart placement must only allow the four corners");
  assert.ok(!/new Function|eval\s*\(/.test(loader), "loader must not use eval/new Function (host CSP safe)");
  assert.ok(!loader.includes(".launcher.mascot.loading"), "mascot launcher must never paint a static loading placeholder");
  const snippet = buildWidgetSnippet({ origin: "https://botler.help", tenantId: "t" });
  assert.ok(snippet.includes(WIDGET_FILE));
  const mascotSnippet = buildWidgetSnippet({ origin: "https://botler.help", tenantId: "t", launcherStyle: "mascot", accentColor: "#8b5cf6" });
  assert.ok(mascotSnippet.includes("\"launcherStyle\":\"mascot\""));
  assert.ok(mascotSnippet.includes("\"accentColor\":\"#8b5cf6\""));
  const smartSnippet = buildWidgetSnippet({ origin: "https://botler.help", tenantId: "t", smartPlacementEnabled: true, smartPlacementMode: "hide" });
  assert.ok(smartSnippet.includes("\"smartPlacementEnabled\":true"));
  assert.ok(smartSnippet.includes("\"smartPlacementMode\":\"hide\""));
});

test("direct floating widget honors configured right-side placement", () => {
  const src = fs.readFileSync("src/components/widget/chat-widget.tsx", "utf8");
  assert.match(src, /settings\?\.position === "right" \? "right" : "left"/);
  assert.match(src, /position:\s*widgetSide/);
  assert.ok(!src.includes("fixed bottom-5 left-5"), "launcher/panel must not be hard-coded bottom-left");
  assert.match(src, /if \(!session && !sessionError\) return null;/, "floating launcher must wait for widget session instead of flashing the default pill");
  const lazy = fs.readFileSync("src/components/marketing/lazy-assistant.tsx", "utf8");
  assert.ok(!lazy.includes("scrollY > 240"), "marketing assistant must appear without requiring a scroll");
});

test("launcher style and avatar settings are normalized, merged and backward compatible", () => {
  const legacy = parseWidgetSettings("{}");
  assert.equal(legacy.positionExplicit, false);
  assert.equal(legacy.launcherStyle, "classic");
  assert.equal(legacy.launcherSize, 100);
  assert.equal(legacy.smartPlacementEnabled, false);
  assert.equal(legacy.smartPlacementMode, "smooth");
  assert.equal(legacy.avatar.character, "pip");
  assert.equal(legacy.avatar.palette, "lavender");
  assert.equal(legacy.avatar.customColor, "#b7a4ff");
  assert.equal(legacy.avatar.name, "");
  assert.equal(legacy.avatar.preset, "playful");
  assert.equal(legacy.avatar.shadow, true);
  assert.equal(legacy.avatar.interactions.actions.length, AVATAR_ACTION_IDS.length);
  assert.equal(legacy.aiChatterEnabled, false);
  assert.equal(legacy.aiChatterFunny, true);
  assert.equal(legacy.aiChatterInformative, true);
  assert.equal(legacy.aiChatterPersonalize, false);
  assert.equal(legacy.aiChatterCooldownSec, 90);
  assert.equal(legacy.aiChatterCustomEnabled, false);
  assert.equal(legacy.aiChatterCustomPrompt, "");
  assert.equal(legacy.bubbleBaseTimeoutMs, 3000);
  assert.equal(legacy.bubbleSmartTimeout, true);
  assert.equal(parseWidgetSettings(JSON.stringify({ aiChatterCustomPrompt: "<b>سلام</b>" })).aiChatterCustomPrompt, "bسلام/b");
  assert.equal(parseWidgetSettings(JSON.stringify({ bubbleBaseTimeoutMs: 100 })).bubbleBaseTimeoutMs, 1000);
  assert.equal(parseWidgetSettings(JSON.stringify({ bubbleBaseTimeoutMs: 99999 })).bubbleBaseTimeoutMs, 30000);
  assert.equal(mergeWidgetSettings("{}", { bubbleBaseTimeoutMs: 5000, bubbleSmartTimeout: false }).bubbleBaseTimeoutMs, 5000);
  assert.equal(mergeWidgetSettings("{}", { bubbleSmartTimeout: false }).bubbleSmartTimeout, false);
  assert.equal(parseWidgetSettings(JSON.stringify({ aiChatterCooldownSec: 5 })).aiChatterCooldownSec, 15);
  assert.equal(parseWidgetSettings(JSON.stringify({ aiChatterCooldownSec: 9999 })).aiChatterCooldownSec, 600);
  const chatterSet = mergeWidgetSettings("{}", { aiChatterEnabled: true, aiChatterFunny: false, aiChatterInformative: true, aiChatterCustomEnabled: true, aiChatterCustomPrompt: "جمله‌های تشویقی کوتاه", aiChatterPersonalize: true, aiChatterCooldownSec: 180 });
  assert.equal(chatterSet.aiChatterEnabled, true);
  assert.equal(chatterSet.aiChatterFunny, false);
  assert.equal(chatterSet.aiChatterInformative, true);
  assert.equal(chatterSet.aiChatterCustomEnabled, true);
  assert.equal(chatterSet.aiChatterCustomPrompt, "جمله‌های تشویقی کوتاه");
  assert.equal(chatterSet.aiChatterPersonalize, true);
  assert.equal(chatterSet.aiChatterCooldownSec, 180);
  // Returned objects must not share mutable defaults.
  legacy.avatar.interactions.actions.push("dance");
  assert.equal(parseWidgetSettings("{}").avatar.interactions.actions.filter((a) => a === "dance").length, 1);

  const parsed = parseWidgetSettings(JSON.stringify({
    launcherStyle: "mascot", launcherSize: 50, smartPlacementEnabled: true, smartPlacementMode: "hide",
    avatar: {
      character: "choux", name: "  آرزو  ", palette: "custom", customColor: "#abcdef", preset: "freedom", size: "lg",
      interactions: { drag: false, roam: "near", volume: 999, napAfterSec: 2, actions: ["dance", "dance", "nope", "jump"] },
    },
  }));
  assert.equal(parsed.launcherStyle, "mascot");
  assert.equal(parsed.launcherSize, 50);
  assert.equal(parseWidgetSettings(JSON.stringify({ launcherSize: 500 })).launcherSize, 150);
  assert.equal(parseWidgetSettings(JSON.stringify({ launcherSize: 1 })).launcherSize, 50);
  assert.equal(parseWidgetSettings(JSON.stringify({ launcherSize: "75" })).launcherSize, 75);
  assert.equal(mergeWidgetSettings("{}", { launcherSize: 50 }).launcherSize, 50);
  assert.equal(mergeWidgetSettings(JSON.stringify({ launcherSize: 50 }), {}).launcherSize, 50);
  assert.equal(normalizeLauncherSize(undefined), 100);
  assert.equal(scaledLauncherPx(56, 50), 28);
  assert.equal(launcherMascotPx("md", 50), 58);
  assert.equal(launcherMascotPx("md", 50, true), 48);
  assert.equal(parsed.positionExplicit, false);
  assert.equal(parseWidgetSettings(JSON.stringify({ position: "right" })).positionExplicit, true);
  assert.equal(parseWidgetSettings(JSON.stringify({ position: "right" })).position, "right");
  assert.equal(mergeWidgetSettings("{}", { position: "left" }).positionExplicit, true);
  assert.equal(mergeWidgetSettings("{}", { bubbleText: "hi" }).positionExplicit, false);
  assert.equal(parsed.smartPlacementEnabled, true);
  assert.equal(parsed.smartPlacementMode, "hide");
  assert.equal(parsed.avatar.character, "choux");
  assert.equal(parsed.avatar.name, "آرزو");
  assert.equal(parsed.avatar.palette, "custom", "job mascots keep their custom color palette");
  assert.equal(parsed.avatar.customColor, "#abcdef");
  assert.equal(parsed.avatar.preset, "freedom");
  assert.equal(parsed.avatar.size, "lg");
  assert.equal(parsed.avatar.interactions.drag, false, "explicit field overrides the freedom preset");
  assert.equal(parsed.avatar.interactions.roam, "near");
  assert.equal(parsed.avatar.interactions.volume, 100);
  assert.equal(parsed.avatar.interactions.napAfterSec, 10);
  assert.deepEqual(parsed.avatar.interactions.actions, ["dance", "jump"]);
  assert.equal(parseWidgetSettings(JSON.stringify({ avatar: { shadow: false } })).avatar.shadow, false);
  assert.equal(parseWidgetSettings(JSON.stringify({ avatar: { shadow: "nope" } })).avatar.shadow, true);

  const invalid = parseWidgetSettings(JSON.stringify({
    launcherStyle: "rocket",
    avatar: { character: "alien", name: 42, size: "giant", preset: "chaos", interactions: { roam: "moon", idle: "wild", volume: "loud", actions: "dance" } },
  }));
  assert.equal(invalid.launcherStyle, "classic");
  assert.equal(invalid.smartPlacementEnabled, false);
  assert.equal(invalid.smartPlacementMode, "smooth");
  assert.equal(invalid.avatar.character, "pip");
  assert.equal(invalid.avatar.name, "");
  assert.equal(invalid.avatar.palette, "lavender");
  assert.equal(invalid.avatar.customColor, "#b7a4ff");
  assert.equal(invalid.avatar.size, "md");
  assert.equal(invalid.avatar.preset, "playful");
  assert.equal(invalid.avatar.interactions.roam, "near");
  assert.equal(invalid.avatar.interactions.idle, "lively");
  assert.equal(invalid.avatar.interactions.volume, 45);

  // Original funny mascot ids remain valid and are restored.
  assert.equal(normalizeAvatarSettings({ character: "mochi" }).character, "mochi");
  assert.equal(normalizeAvatarSettings({ character: "bolt" }).character, "bolt");
  assert.equal(normalizeAvatarSettings({ character: "sprout" }).character, "sprout");
  assert.equal(getCharacterDef("pip").kind, "funny");
  assert.equal(getCharacterDef("mochi").kind, "funny");
  assert.equal(getCharacterDef("pip-support").kind, "job");
  assert.equal(normalizeAvatarCharacterId("unknown"), "pip");

  const calm = mergeWidgetSettings("{}", { launcherStyle: "mascot", avatar: { preset: "calm", character: "choux", name: "آرزو", shadow: false } });
  assert.equal(calm.launcherStyle, "mascot");
  assert.equal(calm.avatar.shadow, false);
  assert.equal(avatarPresetSettings("freedom", calm.avatar).shadow, false);
  assert.equal(mergeWidgetSettings(JSON.stringify(calm), { avatar: { character: "pip" } }).avatar.shadow, false);
  assert.equal(calm.avatar.preset, "calm");
  assert.equal(calm.avatar.interactions.drag, false);
  assert.equal(calm.avatar.interactions.sound, false);
  const tweaked = mergeWidgetSettings(JSON.stringify(calm), { avatar: { interactions: { drag: true } } });
  assert.equal(tweaked.avatar.preset, "calm");
  assert.equal(tweaked.avatar.interactions.drag, true);
  assert.equal(tweaked.avatar.interactions.roam, "dock");
  assert.equal(tweaked.avatar.character, "choux");
  assert.equal(tweaked.avatar.name, "آرزو", "renaming the mascot survives unrelated widget setting merges");

  const preset = avatarPresetSettings("freedom", calm.avatar);
  assert.equal(preset.preset, "freedom");
  assert.equal(preset.interactions.roam, "page");
  assert.equal(preset.interactions.drag, true);
  assert.equal(preset.character, "choux", "presets keep the chosen character");
  assert.equal(preset.name, "آرزو", "presets keep the chosen mascot name");
  assert.equal(getAvatarColors("pip", "custom", "#123456").body, "#123456");
  assert.equal(getAvatarColors("pip", "custom", "not-a-color").body, "#b7a4ff");
  assert.equal(getAvatarColors("pip", "sky").body, "#7fc8f8");
  assert.equal(normalizeAvatarSettings({ palette: "aqua", character: "mochi" }).palette, "cream", "unknown palette falls back to the character default");
  const jobBaseColor = getAvatarColors("choux", "default").body;
  assert.match(jobBaseColor, /^#[0-9a-f]{6}$/);
  assert.equal(getAvatarColors("choux", "default", "#123456").body, jobBaseColor, "default job palette ignores a stale custom color");
  assert.equal(getAvatarColors("choux", "custom", "#123456").body, "#123456");
  const customJob = normalizeAvatarSettings({ character: "choux", palette: "custom", customColor: "#123456" });
  assert.equal(customJob.palette, "custom");
  assert.equal(customJob.customColor, "#123456");
  assert.equal(mergeWidgetSettings(JSON.stringify({ avatar: customJob }), { avatar: { name: "آرزو" } }).avatar.palette, "custom", "custom job color survives unrelated avatar updates");
  assert.equal(normalizeAvatarSettings({ character: "choux", palette: "custom", customColor: "bad" }).palette, "default", "invalid custom color falls back to the built-in job color");

  // Mascot naming helpers + custom name awareness.
  assert.equal(defaultMascotName("pip"), "Pip");
  assert.equal(defaultMascotName("pip-support"), "Pip");
  assert.equal(defaultMascotName("choux"), "Choux");
  assert.equal(avatarDisplayName({ character: "choux", name: "" }), "Choux");
  assert.equal(avatarDisplayName({ character: "choux", name: "آرزو" }), "آرزو");
  assert.equal(effectiveAssistantName("منشی کافه", { launcherStyle: "classic", avatar: { character: "choux", name: "آرزو" } }), "منشی کافه");
  assert.equal(effectiveAssistantName("منشی کافه", { launcherStyle: "mascot", avatar: { character: "choux", name: "آرزو" } }), "آرزو");
  assert.equal(effectiveAssistantName("منشی کافه", { launcherStyle: "mascot", avatar: { character: "choux", name: "" } }), "منشی کافه", "legacy mascot tenants keep their assistant name until they choose one");
  assert.equal(
    resolveAssistantGreeting("سلام! من منشی هوشمند کسب‌وکار شما هستم. چطور می‌توانم کمک کنم؟", { oldName: "منشی هوشمند", newName: "آرزو" }),
    "سلام! من آرزو هستم. چطور می‌توانم کمک کنم؟",
  );
  assert.equal(
    resolveAssistantGreeting("سلام! من منشی کافه آزمون هستم.", { oldName: "منشی کافه آزمون", newName: "آرزو", businessName: "کافه آزمون" }),
    "سلام! من آرزو هستم.",
  );
  assert.equal(resolveAssistantGreeting("سلام از کافه آزمون", { oldName: "منشی کافه آزمون", newName: "آرزو", businessName: "کافه آزمون" }), "سلام از کافه آزمون");
});

test("job mascot catalog keeps 100 job mascots while restoring the 4 funny originals", () => {
  assert.equal(JOB_MASCOTS.length, 100);
  assert.equal(AVATAR_GALLERY_ITEMS.length, 104);
  assert.equal(AVATAR_CHARACTER_IDS.length, 104);
  assert.equal(AVATAR_CATEGORIES.length, 11);
  assert.equal(AVATAR_CATEGORIES[0].id, "funny");
  assert.match(AVATAR_CATEGORIES[0].labelFa, /Funny/);
  assert.deepEqual(
    AVATAR_GALLERY_ITEMS.filter((m) => m.categoryId === "funny").map((m) => m.id),
    ["pip", "mochi", "bolt", "sprout"],
  );
  assert.equal(new Set(JOB_MASCOTS.map((m) => m.id)).size, 100);
  assert.equal(new Set(JOB_MASCOTS.map((m) => m.name)).size, 100, "every job mascot has its own name");
  assert.equal(getJobMascot("pip-support").name, "Pip");
  assert.equal(getJobMascot("choux").job, "Chef");
  assert.equal(JOB_MASCOTS.find((m) => m.id === "hana")?.categoryFa, "پذیرش و پشتیبانی");
  for (const id of AVATAR_CHARACTER_IDS) {
    const def = getCharacterDef(id);
    assert.ok(def.name.length > 0 && def.job.length > 0 && def.kit.length > 0);
  }
  assert.equal(detectSocialIntent("اسم ماسکوت چیه؟"), "who");
  assert.equal(detectSocialIntent("اسم تو چیه"), "who");
  assert.equal(detectSocialIntent("what's your name?"), "who");
});

test("AI chatter output is sanitized and personalized safely", () => {
  const parsed = parseChatterAiReply("```json\n{\"lines\":[\"{{name}} جان، امروز چه رژیمی بهتر از لبخند؟\",\"<script>bad</script>\",\"https://evil.test\",\"{{name}} جان، امروز چه رژیمی بهتر از لبخند؟\",\" {{unknown}} \"]}\n```", "funny");
  assert.equal(parsed.length, 1);
  assert.equal(parsed[0], "{{name}} جان، امروز چه رژیمی بهتر از لبخند؟");
  assert.equal(sanitizeChatterText("- ۱. سلام   دنیا"), "سلام دنیا");
  assert.equal(sanitizeChatterText("x".repeat(300)).length, 130);
  assert.equal(sanitizeChatterText("دارم شمارو نگاه می‌کنم!"), "");
  assert.equal(sanitizeChatterText("I see your cursor."), "");
  assert.equal(sanitizeChatterText("می‌بینمت، می‌دونم کجایی!"), "");
  assert.equal(sanitizeChatterText("با چاقو میام سراغت"), "");
  assert.equal(sanitizeChatterText("سلام! امروز چه خبر؟"), "سلام! امروز چه خبر؟");

  const lines = [
    { text: "{{name}} جان، {{days}} روز از {{plan}} مونده!", kind: "funny" as const },
    { text: "{{plan}} عالیه!", kind: "informative" as const },
    { text: "امروز هوا آفتابیه!", kind: "funny" as const },
    { text: "امروز {{name}} قهرمانه!", kind: "funny" as const },
  ];
  const personalized = personalizeChatterLines(lines, { name: "مریم کولیوند", activePlan: { programName: "پروتکل ۳۰ روزه", daysRemaining: 21 } }, { personalize: true });
  assert.equal(personalized.length, 4);
  assert.ok(personalized[0].text.includes("مریم"));
  assert.ok(personalized.some((l) => l.text.includes("۲۱") || l.text.includes("21")));
  assert.ok(personalized.some((l) => l.text.includes("پروتکل ۳۰ روزه")));
  assert.ok(personalized.every((l) => !l.text.includes("{{")));

  const noIdentity = personalizeChatterLines(lines, null, { personalize: true });
  assert.deepEqual(noIdentity.map((l) => l.text), ["امروز هوا آفتابیه!"]);
  const notPersonalized = personalizeChatterLines(lines, { name: "مریم", activePlan: { programName: "پروتکل", daysRemaining: 10 } }, { personalize: false });
  assert.deepEqual(notPersonalized.map((l) => l.text), ["امروز هوا آفتابیه!"]);
});

test("backup cron expressions match UTC schedules safely", () => {
  assert.equal(isValidCron("0 3 * * *"), true);
  assert.equal(isValidCron("*/15 0-6 * * 1-5"), true);
  assert.equal(isValidCron("61 3 * * *"), false);
  assert.equal(isValidCron("0 3 * *"), false);
  assert.equal(isValidCron("not a cron"), false);
  const daily = new Date("2026-12-29T03:00:00Z");
  assert.equal(cronMatches("0 3 * * *", daily), true);
  assert.equal(cronMatches("0 3 * * *", new Date("2026-12-29T03:01:00Z")), false);
  assert.equal(cronMatches("0 3 * * *", new Date("2026-12-29T04:00:00Z")), false);
  assert.equal(cronMatches("0 3 * * 0", new Date("2026-12-27T03:00:00Z")), true);
  assert.equal(cronMatches("0 3 * * 0", new Date("2026-12-28T03:00:00Z")), false);
  assert.equal(cronMatches("0 3 1 * *", new Date("2026-12-01T03:00:00Z")), true);
});

test("S3 SigV4 signing builds canonical requests for path-style and virtual-hosted endpoints", () => {
  assert.equal(rfc3986Encode("a b+c"), "a%20b%2Bc");
  const base = {
    region: "us-east-1",
    bucket: "my-bucket",
    prefix: "backups/",
    accessKeyId: "AKIAIOSFODNN7EXAMPLE",
    secretAccessKey: "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY",
    endpoint: "",
  };
  const signed = buildSignedS3Request({
    method: "PUT",
    cfg: { ...base, forcePathStyle: false },
    key: "backups/backup-20261229T030000Z-manual.tar.gz",
    body: Buffer.from("hello"),
    contentType: "application/gzip",
    now: new Date("2026-12-29T03:00:00Z"),
  });
  assert.equal(signed.url.startsWith("https://my-bucket.s3.us-east-1.amazonaws.com/backups/"), true);
  assert.ok(signed.headers.Authorization.startsWith("AWS4-HMAC-SHA256 Credential=AKIAIOSFODNN7EXAMPLE/20261229/us-east-1/s3/aws4_request"));
  assert.ok(signed.headers.Authorization.includes("SignedHeaders=content-type;host;x-amz-content-sha256;x-amz-date"));
  assert.ok(signed.headers["x-amz-date"] === "20261229T030000Z");
  const pathStyle = buildSignedS3Request({
    method: "GET",
    cfg: { ...base, endpoint: "https://storage.example.ir", forcePathStyle: true },
    key: "",
    query: { "list-type": "2", prefix: "backups/", "max-keys": "1000" },
    now: new Date("2026-12-29T03:00:00Z"),
  });
  assert.ok(pathStyle.url.startsWith("https://storage.example.ir/my-bucket?"));
  assert.ok(pathStyle.url.includes("list-type=2"));
  assert.equal(homePathForRole("super_admin"), "/?view=admin");
  assert.equal(homePathForRole("business_owner"), "/?view=dashboard&tab=conversations");
  assert.equal(homePathForRole("operator"), "/?view=operator");
  assert.equal(homeTabForRole("super_admin"), null);
  assert.equal(homeTabForRole("business_owner"), "conversations");
  assert.equal(homeTabForRole("operator"), null);
});

test("mascot dialog timeout respects admin base and smart length mode", () => {
  assert.equal(bubbleDurationMs("سلام", { baseMs: 3000, smart: false }), 3000);
  assert.equal(bubbleDurationMs("سلام", { baseMs: 3000, smart: true }), 3000 + 4 * 60);
  assert.equal(bubbleDurationMs("سلام", { baseMs: 5000, smart: false }), 5000);
  const longText = "این یک جمله طولانی برای آزمایش مدت زمان نمایش حباب گفتگوی ماسکوت است که باید به اندازه کافی روی صفحه بماند تا کاربر بتواند آن را بخواند.";
  assert.ok(bubbleDurationMs(longText, { baseMs: 3000, smart: true }) > 7000);
  assert.ok(bubbleDurationMs(longText, { baseMs: 3000, smart: true }) > bubbleDurationMs(longText, { baseMs: 3000, smart: false }));
  assert.ok(bubbleDurationMs("x".repeat(2000), { baseMs: 30000, smart: true }) <= 60000);
});

test("route placement rules are normalized, clamped, merged and backward compatible", () => {
  assert.deepEqual(parseWidgetSettings("{}").routeRules, []);
  assert.deepEqual(parseWidgetSettings(JSON.stringify({ routeRules: "nope" })).routeRules, []);
  assert.equal(cleanWidgetRoutePath("/plan?tab=progress"), "/plan");
  assert.equal(cleanWidgetRoutePath("https://example.com/plan/"), "/plan");
  assert.equal(cleanWidgetRoutePath("/plan/"), "/plan");
  assert.equal(cleanWidgetRoutePath("/plan/*"), "/plan/*");
  assert.equal(cleanWidgetRoutePath("plan"), "/plan");
  assert.equal(cleanWidgetRoutePath(""), "");
  assert.equal(cleanWidgetRoutePath("/bad path"), "");
  assert.equal(cleanWidgetRoutePath("/bad#hash"), "/bad");

  assert.equal(cleanWidgetRouteQuery("?tab=progress&mode=*"), "tab=progress&mode=*");
  assert.equal(cleanWidgetRouteQuery("tab=progress#x"), "tab=progress");
  assert.equal(cleanWidgetRouteQuery("bad query"), "");

  const rules = normalizeWidgetRouteRules([
    { path: "/plan?tab=1", hidden: false, corner: "bottom-left", marginX: 10.6, marginY: 9000 },
    { path: "/plan", hidden: true, corner: "bogus", marginX: -20, marginY: "50" },
    { path: "/plan/", query: "tab=2", minWidth: 801, maxWidth: 1200, hidden: false },
    { path: "/hidden", hidden: true, corner: "bottom-left", marginX: 12, marginY: 34 },
    { path: "", hidden: true },
    "bad",
  ]);
  assert.deepEqual(rules, [
    { path: "/plan", query: "tab=1", minWidth: null, maxWidth: null, hidden: false, corner: "bottom-left", marginX: 11, marginY: 800 },
    { path: "/plan", query: "", minWidth: null, maxWidth: null, hidden: true, corner: "bottom-right", marginX: 0, marginY: 50 },
    { path: "/plan", query: "tab=2", minWidth: 801, maxWidth: 1200, hidden: false, corner: "bottom-right", marginX: 16, marginY: 16 },
    { path: "/hidden", query: "", minWidth: null, maxWidth: null, hidden: true, corner: "bottom-left", marginX: 12, marginY: 34 },
  ]);

  // Matching: wildcard path, query conditions and viewport width specificity.
  const mediaRules = normalizeWidgetRouteRules([
    { path: "/plan", maxWidth: 800, corner: "bottom-left", marginX: 10, marginY: 12 },
    { path: "/plan", minWidth: 801, corner: "bottom-right", marginX: 20, marginY: 24 },
    { path: "/plan", query: "tab=progress", minWidth: 801, corner: "bottom-left", marginX: 5, marginY: 6 },
    { path: "/plan/*", corner: "bottom-right", marginX: 1, marginY: 2 },
    { path: "/plan/*", query: "mode=full", maxWidth: 800, hidden: true },
  ]);
  assert.equal(findBestWidgetRouteRule(mediaRules, { pathname: "/plan", search: "", width: 390 })?.marginX, 10);
  assert.equal(findBestWidgetRouteRule(mediaRules, { pathname: "/plan", search: "", width: 1280 })?.marginX, 20);
  assert.equal(findBestWidgetRouteRule(mediaRules, { pathname: "/plan", search: "?tab=progress", width: 1280 })?.marginX, 5);
  assert.equal(findBestWidgetRouteRule(mediaRules, { pathname: "/plan/checkout", search: "?tab=progress", width: 1280 })?.marginX, 1);
  assert.equal(findBestWidgetRouteRule(mediaRules, { pathname: "/plan/checkout", search: "?mode=full", width: 390 })?.hidden, true);
  assert.equal(findBestWidgetRouteRule(mediaRules, { pathname: "/other", search: "", width: 390 }), null);

  const stored = JSON.stringify({ routeRules: rules });
  const parsed = parseWidgetSettings(stored);
  assert.deepEqual(parsed.routeRules, rules);
  assert.deepEqual(mergeWidgetSettings(stored, { bubbleText: "سلام" }).routeRules, rules, "unrelated saves preserve route rules");
  assert.deepEqual(mergeWidgetSettings(stored, { routeRules: [] }).routeRules, []);
  const reset = mergeWidgetSettings(stored, { routeRules: [{ path: "/plan", hidden: false, corner: "bottom-right", marginX: 10, marginY: 76 }] });
  assert.deepEqual(reset.routeRules, [{ path: "/plan", query: "", minWidth: null, maxWidth: null, hidden: false, corner: "bottom-right", marginX: 10, marginY: 76 }]);

  const many = normalizeWidgetRouteRules(Array.from({ length: WIDGET_ROUTE_RULES_MAX + 12 }, (_, i) => ({ path: `/p${i}` })));
  assert.equal(many.length, WIDGET_ROUTE_RULES_MAX);
  const loader = fs.readFileSync("public/widget.js", "utf8");
  assert.ok(loader.includes("routeRules") && loader.includes("applyActiveRouteRule") && loader.includes("--b-fab-left"));
  assert.ok(loader.includes("routeQueryMatches") && loader.includes("routeWidthMatches") && loader.includes("scheduleRouteReevaluate"));
});

test("avatar play intent only matches whole commands and respects the action allow-list", () => {
  const all = [...AVATAR_ACTION_IDS];
  assert.equal(detectAvatarPlayIntent("برقص", all, "fa")?.action, "dance");
  assert.equal(detectAvatarPlayIntent("لطفاً برقص برام!", all, "fa")?.action, "dance");
  assert.equal(detectAvatarPlayIntent("میشه برقصی؟", all, "fa")?.action, "dance");
  assert.equal(detectAvatarPlayIntent("یه کلوچه بده", all, "fa")?.action, "cookie");
  assert.equal(detectAvatarPlayIntent("قایم شو", all, "fa")?.action, "hide");
  assert.equal(detectAvatarPlayIntent("do a little dance!", all, "en")?.action, "dance");
  assert.equal(detectAvatarPlayIntent("Can you dance for me, please?", all, "en")?.action, "dance");
  assert.equal(detectAvatarPlayIntent("hey mochi, spin around", all, "en")?.action, "spin");
  assert.equal(detectAvatarPlayIntent("catch a cookie", all, "en")?.action, "cookie");
  assert.equal(detectAvatarPlayIntent("Good night!", all, "en")?.action, "nap");
  assert.equal(detectAvatarPlayIntent("sing me a song", all, "en")?.action, "sing");
  // Business questions containing the same words must never hijack the AI.
  assert.equal(detectAvatarPlayIntent("کلاس رقص دارید؟", all, "fa"), null);
  assert.equal(detectAvatarPlayIntent("قیمت کلوچه چنده؟", all, "fa"), null);
  assert.equal(detectAvatarPlayIntent("Do you have dance classes?", all, "en"), null);
  assert.equal(detectAvatarPlayIntent("How much is a cookie?", all, "en"), null);
  assert.equal(detectAvatarPlayIntent("Where do you hide the prices?", all, "en"), null);
  assert.equal(detectAvatarPlayIntent("", all, "en"), null);
  // Disabled actions are not offered.
  assert.equal(detectAvatarPlayIntent("برقص", ["cookie"], "fa"), null);
  assert.equal(detectAvatarPlayIntent("برقص", [], "fa"), null);
  assert.equal(detectAvatarPlayIntent("cookie", ["dance", "cookie"], "en")?.reply.includes("Cookie"), true);
  assert.equal(detectAvatarPlayIntent("cookie", ["dance", "cookie"], "fa")?.replyLanguage, "fa-IR");
});

test("avatar runtime asset, the 4 funny rigs and all 100 dynamic job mascots are generated", () => {
  const asset = fs.readFileSync(`public${AVATAR_FILE}`, "utf8");
  assert.ok(asset.length > 20_000 && asset.length < 500_000, "avatar runtime should stay a compact cached asset");
  assert.ok(asset.includes("BotlerAvatar"));
  assert.ok(!/new Function|eval\s*\(/.test(asset), "avatar runtime must be CSP-safe");
  for (const id of ["pip", "mochi", "bolt", "sprout"]) {
    const svg = buildCharacterSvg(id, "custom", "#336699", `t-${id}`);
    assert.ok(svg.startsWith("<svg") && svg.includes("bav-face") && svg.includes("bav-eL") && svg.includes("bav-pawR"), `${id} funny rig must expose shared face parts`);
    assert.ok(svg.includes(`t-${id}Body`), `${id} funny rig keeps its palette gradient`);
    assert.ok(!svg.includes("undefined") && !svg.includes("NaN"));
  }
  for (const m of JOB_MASCOTS) {
    const svg = buildCharacterSvg(m.id, "custom", "#336699", `t-${m.id}`);
    assert.ok(svg.startsWith("<svg") && svg.includes('data-rig="job"') && svg.includes('class="mascot bav-svg"'), `${m.id} must render the dynamic job-mascot rig`);
    assert.ok(svg.includes('aria-label="' + m.name + ', ' + m.job + '"'));
    assert.ok(svg.includes(`t-${m.id}${m.index}`), `${m.id} must use a unique gradient/clip prefix`);
    assert.ok(svg.includes("#336699"), `${m.id} must honor a custom body color`);
    const defaultSvg = buildCharacterSvg(m.id, "default", "#336699", `d-${m.id}`);
    assert.ok(!defaultSvg.includes("#336699"), `${m.id} default palette must keep its original fixed hue`);
    assert.ok(svg.includes('class="bav-face"') && svg.includes('class="bav-eL"') && svg.includes('class="bav-mLine"'));
    assert.ok(svg.includes('class="bav-handL"') || svg.includes('class="bav-hands-both"'), `${m.id} must expose hand rig groups`);
    assert.ok(svg.includes('class="bav-earL"') || svg.includes('bav-ears-static'), `${m.id} must expose ear rig groups`);
    assert.ok(!svg.includes("undefined") && !svg.includes("NaN"));
  }
});

test("smart placement sanitizes layouts, scores corners and caches by HTML fingerprint", () => {
  const layout = sanitizePlacementLayout({
    viewport: { w: 1200, h: 800 },
    fabSize: 116,
    regions: [
      { tag: "DIV", pos: "fixed", role: "dialog", label: "  Cookie   banner <script> ", x: 0, y: 714, w: 1200, h: 86 },
      { tag: "DIV", pos: "fixed", role: "", label: "Promo", x: 16, y: 16, w: 300, h: 140 },
      { tag: "DIV", pos: "fixed", role: "", label: "Promo 2", x: 884, y: 16, w: 300, h: 140 },
    ],
    controls: [{ kind: "button", label: "Accept", pos: "fixed", x: 1000, y: 730, w: 120, h: 40 }, { kind: "button", label: "Ignore me", x: "NaN", y: 0, w: 0, h: 0 }],
  });
  assert.equal(layout.regions.length, 3);
  assert.equal(layout.regions[0].label, "Cookie banner script");
  assert.equal(layout.controls.length, 1);
  assert.equal(layout.controls[0].pos, "fixed");
  const heuristic = heuristicPlacement(layout, "bottom-left");
  assert.equal(heuristic.placement, "bottom-left", "fixed bottom-right control makes bottom-left the clearest corner");
  assert.ok(heuristic.scores.every((c) => AVATAR_CORNER_IDS.includes(c.corner)));
  assert.ok(heuristic.scores.find((c) => c.corner === "top-left")!.risk > heuristic.scores.find((c) => c.corner === "bottom-left")!.risk);
  const empty = heuristicPlacement(sanitizePlacementLayout({ viewport: { w: 1280, h: 800 }, fabSize: 64 }), "bottom-left");
  assert.equal(empty.placement, "bottom-right", "empty layout still prefers the right side even when left was requested");
  const bannerOnly = heuristicPlacement(sanitizePlacementLayout({
    viewport: { w: 1200, h: 800 }, fabSize: 116,
    regions: [{ tag: "div", pos: "fixed", role: "", label: "cookie", x: 0, y: 700, w: 1200, h: 100 }],
  }), "bottom-left");
  assert.equal(bannerOnly.placement, "top-right", "when both bottom corners are blocked, the right top corner wins the tie");
  assert.equal(placementFingerprint(layout).length, 32);
  assert.notEqual(placementFingerprint(layout), placementFingerprint({ ...layout, fabSize: 120 }));
  assert.notEqual(placementFingerprint(layout, "left"), placementFingerprint(layout, "right"), "side preference is part of the placement cache key");
  assert.equal(sanitizePlacementLayout({ viewport: { w: 99999, h: -5 }, fabSize: 9999, regions: new Array(60).fill({ x: 0, y: 0, w: 10, h: 10 }) }).viewport.w, 6000);
  assert.equal(sanitizePlacementLayout({ regions: new Array(60).fill({ x: 0, y: 0, w: 10, h: 10 }) }).regions.length, 28);
  const scores = scorePlacementCorners(layout, "bottom-left");
  assert.equal(scores.length, 4);
});

test("smart placement AI reply parsing is strict and tolerant of wrappers", () => {
  const allowed = [...AVATAR_CORNER_IDS];
  assert.deepEqual(parsePlacementReply('{"placement":"top-right","reason":"Free corner"}', allowed), { placement: "top-right", reason: "Free corner" });
  assert.equal(parsePlacementReply('```json\n{"placement":"bottom-left","reason":"ok"}\n```', allowed)?.placement, "bottom-left");
  assert.equal(parsePlacementReply('I choose "placement": "top-left" because it is clear.', allowed)?.placement, "top-left");
  assert.equal(parsePlacementReply("bottom-right", allowed)?.placement, "bottom-right");
  assert.equal(parsePlacementReply('{"placement":"middle","reason":"nope"}', allowed), null);
  assert.equal(parsePlacementReply("no idea", allowed), null);
  assert.equal(parsePlacementReply('{"placement":"top-right"}', ["bottom-left"])?.placement, undefined);
});

test("smart placement only offers the four corners and ignores scrollable content", () => {
  const scrollable = sanitizePlacementLayout({
    viewport: { w: 1200, h: 800 },
    fabSize: 116,
    regions: [
      { tag: "header", pos: "static", role: "banner", label: "page header", x: 0, y: 0, w: 1200, h: 120 },
      { tag: "footer", pos: "static", role: "contentinfo", label: "page footer", x: 0, y: 700, w: 1200, h: 100 },
    ],
    controls: [
      { kind: "button", label: "scrollable buy button", pos: "static", x: 1000, y: 720, w: 140, h: 48 },
      { kind: "button", label: "legacy control without pos", x: 1000, y: 720, w: 140, h: 48 },
    ],
  });
  const candidates = collectPlacementCandidates(scrollable, "bottom-left");
  assert.deepEqual(candidates.map((c) => c.placement).sort(), [...AVATAR_CORNER_IDS].sort());
  assert.ok(candidates.every((c) => c.kind === "corner" && c.corner === c.placement));
  assert.equal(heuristicPlacement(scrollable, "bottom-left").placement, "bottom-right", "scrollable content must not push the FAB away from bottom-right");

  const layout = sanitizePlacementLayout({
    viewport: { w: 1200, h: 800 },
    fabSize: 116,
    regions: [{ tag: "div", pos: "fixed", role: "dialog", label: "ride options sheet", x: 0, y: 430, w: 1200, h: 370 }],
    controls: [{ kind: "button", label: "current location", pos: "fixed", x: 1116, y: 360, w: 48, h: 48 }],
  });
  const allowed = [...AVATAR_CORNER_IDS];
  const cornerCandidates = collectPlacementCandidates(layout, "bottom-left");
  assert.equal(cornerCandidates.length, 4);
  const fallback = heuristicPlacement(layout, "bottom-left");
  assert.equal(fallback.placement, "top-right", "a fixed bottom sheet pushes the FAB to the top, preferring the right side");
  const topRight = cornerCandidates.find((c) => c.placement === "top-right")!;
  assert.equal(parsePlacementReply(JSON.stringify({ candidate: topRight.id, reason: "clear of bottom sheet" }), allowed, { candidates: cornerCandidates, layout })?.placement, "top-right");
  assert.equal(parsePlacementValue("point:930:320", layout), null, "free points are not accepted");
  assert.equal(parsePlacementReply('{"x":930,"y":320,"reason":"free point"}', allowed, { candidates: cornerCandidates, layout }), null);
  assert.equal(parsePlacementReply('{"placement":{"x":500,"y":300}}', allowed, { candidates: cornerCandidates, layout }), null);
  assert.equal(parsePlacementReply("point:930:320", allowed), null);
  assert.equal(parsePlacementValue("top-right", layout)?.placement, "top-right");

  // A fixed floating button at bottom-right blocks it; top-right still wins over bottom-left.
  const fixedButton = sanitizePlacementLayout({
    viewport: { w: 1200, h: 800 },
    fabSize: 116,
    controls: [{ kind: "button", label: "support", pos: "fixed", x: 1080, y: 680, w: 80, h: 80 }],
  });
  assert.equal(heuristicPlacement(fixedButton, "bottom-right").placement, "top-right", "right side is preferred over left when bottom-right has a fixed button");
  // When right corners are blocked, the left side is used.
  const rightBlocked = sanitizePlacementLayout({
    viewport: { w: 1200, h: 800 },
    fabSize: 116,
    regions: [
      { tag: "div", pos: "fixed", role: "dialog", label: "right drawer", x: 900, y: 0, w: 300, h: 800 },
      { tag: "div", pos: "fixed", role: "", label: "bottom sheet", x: 0, y: 650, w: 1200, h: 150 },
    ],
  });
  assert.equal(heuristicPlacement(rightBlocked, "bottom-right").placement, "top-left");
});

test("smart placement always prefers the right side for right-handed reach", () => {
  assert.equal(preferredPlacementSide("left", true, 390), "right");
  assert.equal(preferredPlacementSide("right", true, 390), "right");
  assert.equal(preferredPlacementSide("left", true, 1280), "right");
  assert.equal(preferredPlacementSide("left", false, 390), "right");
  assert.equal(preferredPlacementSide("right", false, 390), "right");
  assert.equal(preferredPlacementSide("left", false, 1280), "right");
  const layout = sanitizePlacementLayout({ viewport: { w: 390, h: 800 }, fabSize: 92 });
  const rightCorner = heuristicPlacement(layout, "bottom-left");
  assert.equal(rightCorner.placement, "bottom-right");
  const mobileCandidates = collectPlacementCandidates(layout, "bottom-left");
  assert.equal(mobileCandidates[0].placement, "bottom-right");
  assert.ok(mobileCandidates.every((c) => c.side === "left" || c.side === "right"));
  assert.equal(mobileCandidates[0].side, "right");
});

test("placement tickets and visitor cookies are signed and validated", () => {
  process.env.WIDGET_SIGNING_KEY = "placement-test-secret";
  const exp = Math.floor(Date.now() / 1000) + 60;
  const token = signWidgetPlacementToken({ v: 1, tenantId: "t1", origin: "shop.test", exp });
  const parsed = verifyWidgetPlacementToken(token);
  assert.equal(parsed?.tenantId, "t1");
  assert.equal(parsed?.origin, "shop.test");
  assert.equal(verifyWidgetPlacementToken(token.replace(/.$/, (c) => (c === "a" ? "b" : "a"))), null);
  assert.equal(verifyWidgetPlacementToken(signWidgetPlacementToken({ v: 1, tenantId: "t1", origin: "", exp: exp - 120 })), null);
  const plainReq = new Request("http://localhost:3000/api/widget/session", { headers: { cookie: `${WIDGET_VISITOR_COOKIE}=abc%2Edef; other=1` } });
  assert.equal(readCookie(plainReq, WIDGET_VISITOR_COOKIE), "abc.def");
  const httpCookie = widgetVisitorCookie(plainReq, "signed.token", 3600);
  assert.ok(httpCookie.includes("HttpOnly") && httpCookie.includes("Path=/api") && httpCookie.includes("SameSite=Lax"));
  assert.ok(!httpCookie.includes("Secure"));
  const httpsReq = new Request("https://botler.help/api/widget/session", { headers: { "x-forwarded-proto": "https" } });
  const secureCookie = widgetVisitorCookie(httpsReq, "signed.token", 3600);
  assert.ok(secureCookie.includes("SameSite=None") && secureCookie.includes("Secure") && secureCookie.includes("HttpOnly"));
});

test("verified customer extra is sanitized, capped, and injected with high priority", () => {
  assert.equal(sanitizeIdentityExtra(123), "");
  assert.equal(sanitizeIdentityExtra("  a <b>\r\n\r\n  c  "), "a b\nc");
  const long = "س".repeat(2000);
  const capped = sanitizeIdentityExtra(long);
  assert.ok(Array.from(capped).length <= 1000);
  assert.ok(Buffer.byteLength(capped, "utf8") <= 2000);
  const identity = {
    phone: "09120000000",
    name: "سارا",
    customerId: "c1",
    extra: "پشتیبان اختصاصی کاربر: 09962836003\nتعداد کل برنامه‌ها: 2",
  };
  const pub = toPublicCustomerIdentity(identity);
  assert.ok(pub && !("extra" in pub));
  assert.equal(pub.phone, "09120000000");
  const block = buildVerifiedCustomerBlock(identity);
  assert.ok(block.includes("<verified_extra>"));
  assert.ok(block.includes("09962836003"));
  assert.ok(block.includes("اولویت بالا"));
  assert.ok(block.includes("فقط اگر در همین بلوک آمده باشد"));
  assert.ok(!block.includes("</verified_extra></verified_extra>"));
});


test("push VAPID subject and subscription input validation", () => {
  assert.equal(normalizePushSubject(""), DEFAULT_PUSH_SUBJECT);
  assert.equal(normalizePushSubject("mailto:admin@botler.help"), "mailto:admin@botler.help");
  assert.equal(normalizePushSubject("https://botler.help"), "https://botler.help/");
  assert.throws(() => normalizePushSubject("http://botler.help"));
  assert.throws(() => normalizePushSubject("mailto:not-an-email"));
  const p256dh = "B".repeat(40);
  const auth = "a".repeat(16);
  const sub = normalizePushSubscriptionInput({ endpoint: "https://fcm.googleapis.com/fcm/send/abc", keys: { p256dh, auth } });
  assert.ok(sub);
  assert.equal(sub!.endpoint, "https://fcm.googleapis.com/fcm/send/abc");
  assert.equal(sub!.auth, auth);
  assert.equal(normalizePushSubscriptionInput({ endpoint: "http://insecure.example/x", keys: { p256dh, auth } }), null);
  assert.equal(normalizePushSubscriptionInput({ endpoint: "https://example.com/x", keys: { p256dh: "short", auth } }), null);
  assert.equal(normalizePushSubscriptionInput({ endpoint: "https://example.com/x", keys: { p256dh, auth: "bad key!" } }), null);
});

test("PWA browser detection and manual notification/install guides", () => {
  assert.equal(detectBrowserFamily("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36"), "chrome");
  assert.equal(detectBrowserFamily("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36 Edg/131.0"), "edge");
  assert.equal(detectBrowserFamily("Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:133.0) Gecko/20100101 Firefox/133.0"), "firefox");
  assert.equal(detectBrowserFamily("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Version/17.0 Mobile Safari/604.1"), "ios");
  assert.equal(detectBrowserFamily("Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36"), "android-chrome");
  assert.equal(detectBrowserFamily("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/17.0 Safari/605.1.15"), "safari");

  const blockedChrome = notificationBlockedGuide("chrome");
  assert.ok(blockedChrome.steps.length >= 3);
  assert.ok(blockedChrome.steps.some((step) => step.includes("اعلان")));
  assert.ok(blockedChrome.note && blockedChrome.note.includes("chrome://settings/content/notifications"));
  const blockedIosTab = notificationBlockedGuide("ios", { isStandalone: false });
  assert.ok(blockedIosTab.steps.some((step) => step.includes("Add to Home Screen")));
  const blockedIosApp = notificationBlockedGuide("ios", { isStandalone: true });
  assert.ok(blockedIosApp.steps.some((step) => step.includes("Allow Notifications")));
  assert.ok(installGuide("ios").note?.includes("16.4"));
  assert.ok(installGuide("chrome").steps.length >= 2);
  assert.equal(urlBase64ToUint8Array("AQAB").length, 3);
});

test("PWA service worker, manifest, push routes and operator-request trigger are wired", () => {
  const sw = fs.readFileSync("public/sw.js", "utf8");
  assert.ok(sw.includes('addEventListener("push"'));
  assert.ok(sw.includes('addEventListener("notificationclick"'));
  assert.ok(sw.includes('addEventListener("fetch"'));
  assert.ok(sw.includes("/offline.html"));

  const manifest = JSON.parse(fs.readFileSync("public/site.webmanifest", "utf8"));
  assert.equal(manifest.start_url, "/app/login");
  assert.equal(manifest.scope, "/");
  assert.equal(manifest.display, "standalone");
  assert.ok(manifest.icons.some((i: any) => i.sizes === "192x192"));
  assert.ok(manifest.icons.some((i: any) => i.sizes === "512x512"));
  assert.ok(manifest.shortcuts.some((c: any) => c.url === "/?view=operator"));
  assert.ok(manifest.shortcuts.some((c: any) => c.url === "/?view=dashboard&tab=conversations"));

  const appRoute = fs.readFileSync("src/app/app/route.ts", "utf8");
  assert.ok(appRoute.includes("homePathForRole") && appRoute.includes("PWA_LOGIN_PATH"));
  assert.ok(sw.includes("Response.redirect") && sw.includes("/app/login"));
  assert.ok(!sw.includes('redirect: "follow"'), "legacy /app launches must use a real redirect, not masked fetch");
  const appLoginRoute = fs.readFileSync("src/app/app/login/page.tsx", "utf8");
  assert.ok(appLoginRoute.includes('variant="app"') && appLoginRoute.includes("homePathForRole"));
  const loginComponent = fs.readFileSync("src/components/public/login.tsx", "utf8");
  assert.ok(loginComponent.includes('variant?: "page" | "app"') && loginComponent.includes("اپ مدیران کسب‌وکار"));
  const registrar = fs.readFileSync("src/components/pwa/service-worker-registrar.tsx", "utf8");
  assert.ok(registrar.includes("/sw.js") && registrar.includes("updateViaCache"));
  const layout = fs.readFileSync("src/app/layout.tsx", "utf8");
  assert.ok(layout.includes("ServiceWorkerRegistrar") && layout.includes("/site.webmanifest?v=3"));
  const nextConfig = fs.readFileSync("next.config.ts", "utf8");
  assert.ok(nextConfig.includes('source: "/site.webmanifest"') && nextConfig.includes("no-cache, no-store, must-revalidate"));
  const adminRoute = fs.readFileSync("src/app/api/admin/push/route.ts", "utf8");
  assert.ok(adminRoute.includes('requireRole(req, ["super_admin"])'));
  const subscribeRoute = fs.readFileSync("src/app/api/push/subscribe/route.ts", "utf8");
  assert.ok(subscribeRoute.includes("savePushSubscription") && subscribeRoute.includes("removePushSubscription"));
  const alerts = fs.readFileSync("src/lib/alerts.ts", "utf8");
  assert.ok(alerts.includes('type === "handoff"') && alerts.includes("sendOperatorRequestPush"));
  const pushLib = fs.readFileSync("src/lib/push.ts", "utf8");
  assert.ok(pushLib.includes("generateVAPIDKeys") && pushLib.includes("encryptSecret") && pushLib.includes('role: { in: ["business_owner", "operator"] }'));
  const provider = fs.readFileSync("src/components/pwa/pwa-provider.tsx", "utf8");
  assert.ok(provider.includes("notificationBlockedGuide") && provider.includes("بررسی مجدد"));
  const homeApp = fs.readFileSync("src/components/app/home-app.tsx", "utf8");
  assert.ok(homeApp.includes("PwaProvider"));
  assert.ok(fs.existsSync("public/offline.html"));
});
