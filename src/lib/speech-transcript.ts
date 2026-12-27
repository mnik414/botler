// Browser dictation transcript helpers: merging interim/final results while
// tolerating browsers that emit cumulative/interim duplicates or restart after
// silence. Pure functions, safe on client and server (unit-tested).

export type SpeechAlternativeLike = { transcript?: string };
export type SpeechResultLike = {
  isFinal: boolean;
  length?: number;
  [index: number]: SpeechAlternativeLike | undefined;
};
export type SpeechResultListLike = {
  length: number;
  [index: number]: SpeechResultLike | undefined;
};

export function normalizeSpeechText(text: string): string {
  return String(text ?? "").replace(/\s+/g, " ").trim();
}

function comparableWord(word: string): string {
  return word.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "").toLowerCase();
}

function comparableWords(text: string): string[] {
  return normalizeSpeechText(text)
    .split(" ")
    .map(comparableWord)
    .filter(Boolean);
}

function containsWordPhrase(haystackText: string, needleText: string): boolean {
  const haystack = comparableWords(haystackText);
  const needle = comparableWords(needleText);
  if (needle.length === 0 || needle.length > haystack.length) return false;
  for (let start = 0; start <= haystack.length - needle.length; start++) {
    let matches = true;
    for (let i = 0; i < needle.length; i++) {
      if (haystack[start + i] !== needle[i]) {
        matches = false;
        break;
      }
    }
    if (matches) return true;
  }
  return false;
}

function mergeInterimText(base: string, addition: string): string {
  const left = normalizeSpeechText(base);
  const right = normalizeSpeechText(addition);
  if (!left) return right;
  if (!right) return left;
  if (containsWordPhrase(right, left)) return right;
  if (containsWordPhrase(left, right)) return left;
  return mergeSpeechBoundary(left, right);
}

export function mergeSpeechBoundary(base: string, addition: string): string {
  const left = normalizeSpeechText(base);
  const right = normalizeSpeechText(addition);
  if (!left) return right;
  if (!right) return left;
  const leftWords = left.split(" ");
  const rightWords = right.split(" ");
  const maxOverlap = Math.min(leftWords.length, rightWords.length);
  let overlap = 0;
  for (let size = maxOverlap; size >= 1; size--) {
    let matches = true;
    for (let i = 0; i < size; i++) {
      const a = comparableWord(leftWords[leftWords.length - size + i]);
      const b = comparableWord(rightWords[i]);
      if (!a || !b || a !== b) {
        matches = false;
        break;
      }
    }
    if (matches) {
      overlap = size;
      break;
    }
  }
  if (overlap >= rightWords.length) return left;
  return [...leftWords, ...rightWords.slice(overlap)].join(" ");
}

export function buildSpeechSessionTranscript(results: SpeechResultListLike): { text: string; interim: boolean } {
  const finals: Array<{ index: number; text: string }> = [];
  const interims: Array<{ index: number; text: string }> = [];
  for (let i = 0; i < results.length; i++) {
    const result = results[i];
    if (!result) continue;
    const text = normalizeSpeechText(result[0]?.transcript ?? "");
    if (!text) continue;
    if (result.isFinal) finals.push({ index: i, text });
    else interims.push({ index: i, text });
  }
  finals.sort((a, b) => a.index - b.index);
  interims.sort((a, b) => a.index - b.index);
  let finalText = "";
  // Merge final segments (not plain concatenation) so browsers that re-emit a
  // cumulative final result do not duplicate the repeated boundary.
  for (const item of finals) finalText = mergeSpeechBoundary(finalText, item.text);
  let interimText = "";
  for (const item of interims) interimText = mergeInterimText(interimText, item.text);
  const text = interimText ? mergeSpeechBoundary(finalText, interimText) : finalText;
  return { text, interim: interimText.length > 0 };
}

// Samsung Internet on Android has a known Web Speech bug: `continuous = true`
// repeats words/results. Detect its UA so the widget can use one-shot
// recognition sessions (restarted safely by the loader) and de-duplicate any
// repeated segments it still emits.
export function isSamsungAndroidBrowser(userAgent: string | null | undefined): boolean {
  const ua = String(userAgent || "");
  return /SamsungBrowser/i.test(ua) || (/\bAndroid\b/i.test(ua) && /\bSamsung\b/i.test(ua));
}

// Collapse immediately repeated words or multi-word phrases, e.g.
// "سلام سلام خوبی خوبی" -> "سلام خوبی" and "a b a b" -> "a b".
export function collapseRepeatedSpeech(text: string): string {
  const normalized = normalizeSpeechText(text);
  if (!normalized) return "";
  const words = normalized.split(" ");
  if (words.length < 2) return normalized;
  const out: string[] = [];
  let i = 0;
  while (i < words.length) {
    let skip = 0;
    const maxChunk = Math.min(8, out.length, words.length - i);
    for (let size = maxChunk; size >= 1; size--) {
      let matches = true;
      for (let j = 0; j < size; j++) {
        if (comparableWord(out[out.length - size + j]) !== comparableWord(words[i + j])) {
          matches = false;
          break;
        }
      }
      if (matches) {
        skip = size;
        break;
      }
    }
    if (skip > 0) {
      i += skip;
    } else {
      out.push(words[i]);
      i++;
    }
  }
  return out.join(" ");
}

export const SPEECH_REGION_BY_LANG: Record<string, string> = {
  fa: "fa-IR",
  en: "en-US",
  ar: "ar-SA",
  tr: "tr-TR",
  de: "de-DE",
  fr: "fr-FR",
  es: "es-ES",
  ru: "ru-RU",
  zh: "zh-CN",
  hi: "hi-IN",
  ur: "ur-PK",
};

export function normalizeSpeechLang(raw: string | undefined | null, fallback = "fa-IR"): string {
  const cleaned = (raw ?? "").trim().replace(/_/g, "-");
  if (!cleaned) return fallback || "fa-IR";
  if (/^[a-z]{2}$/i.test(cleaned)) return SPEECH_REGION_BY_LANG[cleaned.toLowerCase()] || cleaned;
  const match = /^([a-z]{2,3})-([a-z0-9]{2,8})$/i.exec(cleaned);
  if (match) return `${match[1].toLowerCase()}-${match[2].toUpperCase()}`;
  return cleaned;
}

export function toSpeechText(text: string): string {
  return String(text || "")
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/^\s{0,3}#{1,6}\s+/gm, "")
    .replace(/[*_~>|]{1,3}/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 6000);
}
