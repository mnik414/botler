// Persian-aware text normalization, tokenization and chunking.
// Centralized so ingestion, retrieval and analytics share one behavior.

const CHAR_MAP: Record<string, string> = {
  "ي": "ی", "ى": "ی", "ئ": "ی", "ك": "ک", "ة": "ه", "ۀ": "ه", "ؤ": "و", "إ": "ا", "أ": "ا", "آ": "ا", "ٱ": "ا",
  "٠": "0", "١": "1", "٢": "2", "٣": "3", "٤": "4", "٥": "5", "٦": "6", "٧": "7", "٨": "8", "٩": "9",
  "۰": "0", "۱": "1", "۲": "2", "۳": "3", "۴": "4", "۵": "5", "۶": "6", "۷": "7", "۸": "8", "۹": "9",
};

export function normalizePersian(input: string): string {
  if (!input) return "";
  let out = String(input).toLowerCase();
  // remove diacritics/tatweel and ZWNJ (so می‌خوام == میخوام)
  out = out.replace(/[\u064b-\u065f\u0670\u0640\u200c\u200d\u200e\u200f]/g, "");
  out = out.replace(/[يىئكةۀؤإأآٱ٠-٩۰-۹]/g, (ch) => CHAR_MAP[ch] || ch);
  return out.replace(/\s+/g, " ").trim();
}

export const STOPWORDS = new Set(
  [
    "و", "در", "به", "از", "که", "این", "را", "با", "است", "برای", "یک", "های", "یا", "هم", "تا", "بر", "اما", "اگر", "چه", "چی", "چیست", "چیه", "چطور", "چگونه", "کجا", "کجاست", "کی", "کدام", "آیا", "می", "شود", "شده", "بود", "باشد", "دارد", "دارم", "دارید", "هست", "هستم", "هستید", "نیست", "من", "تو", "او", "ما", "شما", "آنها", "خود", "بعد", "قبل", "لطفا", "لطفاً", "میشه", "میتوانم", "میتوانید", "کنم", "کنید", "کن", "بده", "بدهید",
    "the", "a", "an", "is", "are", "was", "be", "of", "to", "in", "on", "for", "and", "or", "what", "how", "much", "where", "when", "who", "which", "can", "you", "i", "we", "it", "this", "that", "with", "please", "do", "does",
  ].filter(Boolean)
);

export function tokenize(input: string): string[] {
  const norm = normalizePersian(input);
  if (!norm) return [];
  return norm
    .split(/[^\p{L}\p{N}]+/u)
    .map((t) => t.trim())
    .filter((t) => t.length > 1 && !STOPWORDS.has(t));
}

// Common Persian typed in Latin script (Finglish) → Persian equivalents.
// Used to expand retrieval queries & intent detection without changing the
// original message. Order matters: phrases before single tokens.
const FINGLISH_PHRASES: [RegExp, string][] = [
  [/\bsaat\s*ekari\b|\bsaat\s*kari\b|\bsaate\s*kari\b/gi, "ساعت کاری"],
  [/\bhow\s+can\s+you\s+help\b/gi, "چه کاری می توانید انجام دهید"],
  [/\bwhat\s+can\s+you\s+do\b/gi, "چه کاری می توانید انجام دهید"],
  [/\bwho\s+are\s+you\b/gi, "تو کی هستی"],
  [/\bhow\s+are\s+you\b|\bhow\s+r\s+u\b/gi, "چطوری خوبی"],
  [/\bthank(s|\s+you)\b/gi, "ممنون تشکر"],
];

const FINGLISH_TOKENS: Record<string, string> = {
  saat: "ساعت", kari: "کاری", khadamat: "خدمات", khadamt: "خدمات", khedmat: "خدمات",
  khedmatat: "خدمات", gheymat: "قیمت", gheimat: "قیمت", gheimate: "قیمت",
  rezerv: "رزرو", reserve: "رزرو", reservation: "رزرو", booking: "رزرو",
  salam: "سلام", khobi: "خوبی", khoobi: "خوبی", chetori: "چطوری",
  chatori: "چطوری", chotor: "چطوری", mamnoon: "ممنون", mersi: "ممنون",
  bime: "بیمه", viza: "ویزا", visa: "ویزا", otel: "هتل", hotel: "هتل",
  tour: "تور", driver: "راننده", ranande: "راننده", passenger: "مسافر",
  mosafer: "مسافر", address: "آدرس", adres: "آدرس", telefon: "تلفن",
  phone: "تلفن", website: "وبسایت", support: "پشتیبانی", poshtibani: "پشتیبانی",
  khadamatetoon: "خدمات", khadamateton: "خدمات", gheymate: "قیمت",
};

export function expandFinglish(input: string): string {
  const raw = String(input || "");
  if (!raw) return "";
  const hints: string[] = [];
  for (const [re, fa] of FINGLISH_PHRASES) {
    if (re.test(raw)) {
      hints.push(fa);
      re.lastIndex = 0;
    }
  }
  for (const tok of raw.toLowerCase().split(/[^a-z]+/)) {
    const fa = FINGLISH_TOKENS[tok];
    if (fa) hints.push(fa);
  }
  return Array.from(new Set(hints.join(" ").split(/\s+/).filter(Boolean))).join(" ");
}

export interface TextChunk {
  text: string;
  keywords: string[];
  index: number;
}

function splitLongUnit(unit: string, maxLen: number): string[] {
  if (unit.length <= maxLen) return [unit];
  const out: string[] = [];
  let rest = unit;
  while (rest.length > maxLen) {
    // prefer sentence/space boundary
    let cut = rest.lastIndexOf(" ", maxLen);
    if (cut < maxLen * 0.5) cut = rest.lastIndexOf(".", maxLen);
    if (cut < maxLen * 0.5) cut = maxLen;
    out.push(rest.slice(0, cut).trim());
    rest = rest.slice(Math.max(0, cut - 40)).trim();
  }
  if (rest.trim()) out.push(rest.trim());
  return out;
}

function chunkBody(content: string, maxLen: number, overlap: number): string[] {
  const clean = String(content || "").replace(/\r\n/g, "\n").replace(/\u0000/g, "").trim();
  if (!clean) return [];
  const paragraphs = clean.split(/\n{1,}/).map((p) => p.trim()).filter(Boolean);
  const units: string[] = [];
  for (const p of paragraphs) {
    if (p.length > maxLen) units.push(...splitLongUnit(p, maxLen));
    else units.push(p);
  }
  const chunks: string[] = [];
  let buffer = "";
  for (const u of units) {
    if (!buffer) {
      buffer = u;
    } else if ((buffer + "\n" + u).length <= maxLen) {
      buffer += "\n" + u;
    } else {
      chunks.push(buffer);
      const tail = overlap > 0 ? buffer.slice(-overlap) : "";
      buffer = tail && (tail + "\n" + u).length <= maxLen ? `${tail}\n${u}` : u;
    }
  }
  if (buffer.trim()) chunks.push(buffer.trim());
  return chunks;
}

// Build chunks with overlap and metadata. FAQ (question provided) produces a
// single logical Q/A chunk set (no duplicate paragraph copy).
export function buildChunks(content: string, question?: string, maxLen = 700): TextChunk[] {
  const q = (question || "").trim();
  const body = String(content || "").trim();
  if (q) {
    const combined = `سوال: ${q}\nپاسخ: ${body}`;
    const parts = chunkBody(combined, maxLen, 80);
    if (parts.length <= 1) {
      const text = parts[0] || combined;
      return [{ text, keywords: tokenize(`${q} ${body}`), index: 0 }];
    }
    return parts.map((text, index) => ({ text, keywords: tokenize(text), index }));
  }
  return chunkBody(body, maxLen, 80).map((text, index) => ({ text, keywords: tokenize(text), index }));
}

export function cosineSimilarity(a: number[], b: number[]): number {
  if (!Array.isArray(a) || !Array.isArray(b) || !a.length || a.length !== b.length) return 0;
  let dot = 0, na = 0, nb = 0;
  for (let i = 0; i < a.length; i++) {
    const x = a[i], y = b[i];
    dot += x * y;
    na += x * x;
    nb += y * y;
  }
  if (na === 0 || nb === 0) return 0;
  return dot / (Math.sqrt(na) * Math.sqrt(nb));
}

export function parseJsonArray<T = any>(raw: string | null | undefined): T[] {
  try {
    const v = JSON.parse(raw || "[]");
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

export function parseJsonObject<T = any>(raw: string | null | undefined): T {
  try {
    const v = JSON.parse(raw || "{}");
    return v && typeof v === "object" && !Array.isArray(v) ? v : ({} as T);
  } catch {
    return {} as T;
  }
}
