// Deterministic "play command" detector for the mascot. It only matches whole
// short commands (e.g. «برقص», "do a little dance") so real business questions
// containing the same words (e.g. «کلاس رقص دارید؟», "dance classes?") still go
// through the normal AI + knowledge pipeline.
import type { AvatarActionId, AvatarMood } from "@/lib/avatar/config";

export interface AvatarPlayIntent {
  action: AvatarActionId;
  mood: AvatarMood;
  reply: string;
  replyLanguage: string;
}

function normalize(input: string): string {
  let s = String(input || "").toLowerCase();
  s = s.replace(/[\u200c\u200f\u200e]/g, " ");
  s = s.replace(/[يىئ]/g, "ی").replace(/ك/g, "ک").replace(/[ةۀ]/g, "ه").replace(/[أإآ]/g, "ا").replace(/ؤ/g, "و");
  s = s.replace(/[\u064B-\u065F\u0670]/g, "");
  s = s.replace(/[’'`]/g, "");
  s = s.replace(/[؟،؛٬٪]/g, " ");
  s = s.replace(/[^\w\u0600-\u06FF\s]/g, " ");
  s = s.replace(/\s+/g, " ").trim();
  return s;
}

const EN_TRAIL = /(?:\s+(?:please|pls|plz|now|for me|right now|again|from me))+$/i;
const EN_HEAD = /^(?:(?:please|pls|plz|hey|hi|hello|ok|okay|now|botler|pip|mochi|bolt|sprout)\s+)+/i;
const EN_VERB = /^(?:can you|could you|would you|will you|do|perform|show me|show|give me|give|have|take|catch|get me|get|go for|go to|go|let s|lets|let us|play|eat)\s+/;
const EN_DET = /^(?:a|an|the|some|one)\s+/;
const EN_ADJ = /^(?:little|cute|quick|happy|tiny|funny)\s+/;

const FA_TRAIL = /(?:\s+(?:لطفا|لطفاً|برام|برای من|برایم|الان|دیگه|دوباره|کمی|یه کم|باشه|عزیزم))+$/;
const FA_HEAD = /^(?:(?:لطفا|لطفاً|سلام|های|هی|بابا|باتلر|پیپ|موچی|بولت|اسپروت|خب|باشه|الان|میشه|می شه|میتونی|می تونی|برام|برای من)\s+)+/;
const FA_DET = /^(?:یه|یک)\s+/;

function cleanEnglish(input: string): string {
  let s = normalize(input);
  for (let i = 0; i < 3; i++) s = s.replace(EN_HEAD, "").trim();
  for (let i = 0; i < 3; i++) {
    const before = s;
    s = s.replace(EN_TRAIL, "").trim();
    s = s.replace(EN_VERB, "").trim();
    s = s.replace(EN_DET, "").trim();
    s = s.replace(EN_ADJ, "").trim();
    if (s === before) break;
  }
  return s.replace(EN_TRAIL, "").trim();
}

function cleanPersian(input: string): string {
  let s = normalize(input);
  for (let i = 0; i < 3; i++) {
    const before = s;
    s = s.replace(FA_HEAD, "").trim();
    s = s.replace(FA_TRAIL, "").trim();
    s = s.replace(FA_DET, "").trim();
    if (s === before) break;
  }
  return s;
}

const EN_PATTERNS: Array<[AvatarActionId, RegExp]> = [
  ["dance", /^(?:dance|happy dance|wiggle|boogie|dance a little|dance a bit)$/],
  ["jump", /^(?:jump|hop)(?: up| high| around| twice| once| a lot)?$/],
  ["spin", /^(?:spin|spin around|twirl|twirl around|flip|backflip|do a flip)$/],
  ["wave", /^(?:wave(?: hello| hi| at me| to me)?|say hi|say hello|greet(?: me)?)$/],
  ["sing", /^(?:sing|sing song|sing me song|sing a song|sing me a song|song time)$/],
  ["walk", /^(?:walk|walk around|walk about|stroll|go for walk|take walk)$/],
  ["hide", /^(?:hide|hide and seek|play hide and seek|peekaboo|peek a boo)$/],
  ["cookie", /^(?:cookie|cookie time|eat cookie|catch cookie|snack|cookie snack)$/],
  ["nap", /^(?:nap|sleep|rest|go to sleep|good night|goodnight|night night|take nap)$/],
];

const FA_PATTERNS: Array<[AvatarActionId, RegExp]> = [
  ["dance", /^(?:برقص|برقصی|رقص کن|رقص بکن|رقص|رقصیدن|برام برقص|یه رقص کن)$/],
  ["jump", /^(?:بپر|بپری|بپر بالا|بپر بپر|پرش کن|بجه|هاپ|هاپ کن|جست بزن)$/],
  ["spin", /^(?:بچرخ|بچرخی|بچرخ دور خودت|چرخ بزن|سریع بچرخ|چرخ)$/],
  ["wave", /^(?:دست تکون بده|دست تکان بده|دست تکون|دست تکون بدی|سلام کن|وو بده|تکون بده)$/],
  ["sing", /^(?:آواز بخون|اواز بخون|آواز|بخون|بخونی|ترانه بخون|آهنگ بخون|آواز بخونی)$/],
  ["walk", /^(?:قدم بزن|برو قدم بزن|قدم بزنی|قدم بزنیم|قدم|پیاده روی|برو پیاده روی|گردش کن|برو گردش|دوری بزن)$/],
  ["hide", /^(?:قایم شو|قایم بشو|قایم شی|قائم شو|قایم موشک|قایم موشک بازی|پنهان شو)$/],
  ["cookie", /^(?:کلوچه|کلوچه بده|کلوچه بدی|کلوچه بیار|کوکی|کوکی بده|کوکی بدی|کوکی بیار|بیسکویت|بیسکویت بده|کیک بده)$/],
  ["nap", /^(?:بخواب|بخوابی|چرت بزن|چرت بزنی|چرت|شب بخیر|شب خوش|استراحت کن)$/],
];

const FINGLISH_PATTERNS: Array<[AvatarActionId, RegExp]> = [
  ["dance", /^(?:beraghs|beraqs|boroqs|beraqs kon|raqs kon|beraghs baram)$/],
  ["jump", /^(?:bepar|bepari|bepar bala|bapar|jump kon)$/],
  ["spin", /^(?:bcharkh|becharkh|begard|begard dor khodet|charkh bezan)$/],
  ["wave", /^(?:dast tokon bede|dast tekun bede|salam kon)$/],
  ["sing", /^(?:awaz bekhun|avaz bekhun|bekhun|tarane bekhun)$/],
  ["walk", /^(?:ghadam bezan|boro ghadam bezan|ghadam bezani|gardesh kon)$/],
  ["hide", /^(?:ghayem sho|ghayem besho|ghaem sho|penhan sho)$/],
  ["cookie", /^(?:kolooche|kolooche bede|kooki|kooki bede|kookie bede|biscuit bede)$/],
  ["nap", /^(?:bekhab|bekhabi|chort bezan|chort bezani|shab bekheir)$/],
];

const REPLIES: Record<AvatarActionId, { fa: string; en: string; mood: AvatarMood }> = {
  dance: { fa: "دنس‌بریک! هیچ‌کس سر جاش وایسه!", en: "Dance break! Nobody stand still.", mood: "happy" },
  jump: { fa: "بپر بپر! تا اون بالاها!", en: "Up we go!", mood: "happy" },
  spin: { fa: "ویـــــی! دنیا داره می‌چرخه!", en: "Wheeeee!", mood: "surprised" },
  wave: { fa: "سلام به شما! چه خوب که اومدی.", en: "Hello, you over there!", mood: "happy" },
  sing: { fa: "لا لا لا! یه آهنگ کوچولو برات می‌خونم.", en: "La la la! Here is a little song for you.", mood: "love" },
  walk: { fa: "یه قدم کوچولو می‌زنم و برمی‌گردم.", en: "Off for a little stroll. Back soon.", mood: "curious" },
  hide: { fa: "منو نمی‌بینی... بوو! از اولش هم من بودم.", en: "You can't see me... boo! It was me all along.", mood: "surprised" },
  cookie: { fa: "کلوچه! دستت درد نکنه... خوشمزه بود!", en: "Cookie! Crunchy. Ten out of ten.", mood: "love" },
  nap: { fa: "باشه، فقط پنج دقیقه چرت می‌زنم.", en: "Okay, just five minutes of shut-eye.", mood: "sleepy" },
};

function languageIsFa(language: string | null | undefined): boolean {
  const l = String(language || "fa").toLowerCase();
  return !l || l.startsWith("fa");
}

/**
 * Detect a whole-message play command. `allowedActions` comes from the tenant's
 * avatar settings; disabled actions are never returned. Returns null for
 * anything ambiguous or business-related.
 */
export function detectAvatarPlayIntent(message: string, allowedActions: readonly string[] | null | undefined, language?: string | null): AvatarPlayIntent | null {
  const raw = String(message || "").trim();
  if (!raw || raw.length > 86) return null;
  const normalized = normalize(raw);
  if (!normalized || normalized.split(" ").length > 7) return null;

  const allowed = new Set((allowedActions || []).filter((a) => a in REPLIES));
  if (!allowed.size) return null;

  const candidates: Array<[string, Array<[AvatarActionId, RegExp]>]> = [
    [cleanPersian(raw), FA_PATTERNS],
    [cleanEnglish(raw), EN_PATTERNS],
    [normalize(raw), FINGLISH_PATTERNS],
  ];
  for (const [phrase, patterns] of candidates) {
    if (!phrase) continue;
    for (const [action, re] of patterns) {
      if (allowed.has(action) && re.test(phrase)) {
        const fa = languageIsFa(language);
        return {
          action,
          mood: REPLIES[action].mood,
          reply: fa ? REPLIES[action].fa : REPLIES[action].en,
          replyLanguage: fa ? "fa-IR" : "en-US",
        };
      }
    }
  }
  return null;
}
