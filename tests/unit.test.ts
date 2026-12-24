import { test } from "node:test";
import assert from "node:assert/strict";

import { toEn, toFa, formatNumber, formatDay, formatToman } from "../src/lib/format";
import { rateLimit } from "../src/lib/rate-limit";
import { validateBaseUrl } from "../src/lib/llm-providers";
import { getChannelAdapter } from "../src/lib/channel-adapters";
import { encryptSecret, decryptSecret } from "../src/lib/crypto";
import { normalizePhone } from "../src/lib/ai-engine";
import { addMonthsClamped } from "../src/lib/date";
import { safeEqual } from "../src/lib/safe-equal";
import { parsePagination } from "../src/lib/pagination";
import { expandFinglish } from "../src/lib/text";
import { detectSocialIntent, looksLikeOffTopic } from "../src/lib/ai-engine";
import { validateFlowDefinition, travelRoleTemplate, flowNodeActions } from "../src/lib/flow-definition";
import { findPlanByKey, requiresPaidCheckout } from "../src/lib/plans";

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
