// Deterministic detection of an explicit request to talk to a human operator.
// Used so typing "connect me to an operator" behaves like clicking the
// widget's operator-connection button instead of waiting on the LLM.
import { expandFinglish, normalizePersian } from "@/lib/text";

const HUMAN_FA = "(?:اپراتور(?:\\s+انسانی)?|پشتیبان(?:\\s+انسانی)?|پشتیبانی\\s+انسانی|کارشناس(?:\\s+پشتیبانی)?|نماینده|انسان\\s+واقعی|ادم\\s+واقعی|شخص\\s+واقعی)";
const REQUEST_FA = "(?:میخوام|میخواهم|میخواستم|نیاز\\s+دارم|لطفا|باید|میشه|میتونم)";
const CONNECT_FA = "(?:وصل|اتصال|انتقال|ارجاع|تبدیل|صدا\\s*کردن)";

const FA_PATTERNS: RegExp[] = [
  // "وصل کن به اپراتور" / "اتصال به اپراتور" / "انتقال بده به پشتیبان"
  new RegExp(`${CONNECT_FA}\\s*(?:کن|کنید|کنین|بده|بدید|بدهید|شو|شود|بشم|بشوم|بشیم|بشید|میشه|میشود|کردن|کرد)?(?:\\s+(?:من|ما|منو|مارو))?\\s*(?:به|با|روی|سراغ)?\\s*(?:یه\\s+|یک\\s+|تیم\\s+|همکاران\\s+)?${HUMAN_FA}`),
  // "به اپراتور وصل کن" / "منو به یک اپراتور انسانی وصل کنید"
  new RegExp(`(?:به|با)\\s*(?:یه\\s+|یک\\s+|تیم\\s+|همکاران\\s+)?${HUMAN_FA}\\s*(?:رو|را)?\\s*${CONNECT_FA}\\s*(?:کن|کنید|کنین|بده|بدید|بدهید|شو|شود|بشم|بشوم|بشیم|بشید|میشه|میشود)?`),
  // "با اپراتور صحبت کنم" / "میخوام با پشتیبان حرف بزنم" / "با یک انسان تماس بگیرم"
  new RegExp(`(?:با|به)\\s*(?:یه\\s+|یک\\s+|تیم\\s+|همکاران\\s+)?${HUMAN_FA}\\s*(?:صحبت|حرف|گفتگو|چت|تماس|ارتباط)`),
  // "گفتگو با اپراتور" / "ارتباط با پشتیبانی انسانی" / "چت با کارشناس"
  new RegExp(`(?:گفتگو|گفتوگو|چت|ارتباط|درخواست)\\s*(?:با|به)?\\s*(?:یه\\s+|یک\\s+)?${HUMAN_FA}`),
  // "اپراتور میخوام" / "پشتیبان انسانی لازم دارم" / "کارشناس پشتیبانی لطفا"
  new RegExp(`${HUMAN_FA}\\s*(?:${REQUEST_FA}|لازم\\s+دارم|میخوام|میخواهم|بفرست|بیار|صدا\\s*کن)`),
  // "میخوام اپراتور" / "لطفا پشتیبان انسانی" / "نیاز دارم به اپراتور"
  new RegExp(`${REQUEST_FA}\\s*(?:با\\s+|به\\s+)?(?:یه\\s+|یک\\s+)?${HUMAN_FA}`),
  // "پشتیبانی انسانی" / "اپراتور انسانی" on its own is an explicit handoff request.
  /(?:اپراتور|پشتیبان|پشتیبانی)\s+انسانی|(?:انسان|ادم|شخص)\s+(?:واقعی|انسانی)/,
];

const EN_PATTERNS: RegExp[] = [
  // "connect me to an operator" / "transfer me to a human" / "put me through to support"
  /\b(?:connect|put|transfer|route|send|take|hand)\s+(?:me\s+|us\s+)?(?:over\s+|through\s+)?(?:to|with)\s+(?:a\s+|an\s+|the\s+)?(?:human|operator|agent|support|representative|person|someone|live\s+(?:agent|chat|person|support))\b/i,
  // "talk to a human" / "speak with an operator" / "chat to support"
  /\b(?:talk|speak|chat)\s+(?:to|with)\s+(?:a\s+|an\s+|the\s+)?(?:human|operator|agent|support|representative|person|someone|live\s+(?:agent|person|support))\b/i,
  // "human agent" / "live operator" / "real person"
  /\b(?:human|live|real)\s+(?:agent|operator|person|support|representative)\b/i,
  // "operator please" / "agent wanted"
  /\b(?:operator|agent|representative)\s+(?:please|now)\b/i,
];

export function detectOperatorHandoffRequest(message: string): boolean {
  const raw = String(message || "").trim();
  if (!raw) return false;
  const t = `${normalizePersian(raw)} ${normalizePersian(expandFinglish(raw))}`;
  return FA_PATTERNS.some((re) => re.test(t)) || EN_PATTERNS.some((re) => re.test(raw));
}
