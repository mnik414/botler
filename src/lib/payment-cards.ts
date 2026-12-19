// Card-to-card payment card validation & masking.
// Security policy: CVV2, card expiry, PIN and OTP are NEVER requested/stored.
export const FORBIDDEN_CARD_KEYS = [
  "cvv", "cvv2", "cvc", "cvc2", "securitycode", "security_code",
  "expiry", "expirydate", "expiry_date", "expmonth", "expmonth", "expyear",
  "pin", "otp", "password", "cardpassword",
];

export function toLatinDigits(input: string): string {
  return String(input || "")
    .replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)));
}

export function digitsOnly(input: string): string {
  return toLatinDigits(input).replace(/\D/g, "");
}

export function normalizeCardNumber(input: string): string {
  return digitsOnly(input);
}

export function luhnValid(cardNumber: string): boolean {
  const num = normalizeCardNumber(cardNumber);
  if (num.length !== 16 || !/^\d{16}$/.test(num)) return false;
  let sum = 0;
  for (let i = 0; i < num.length; i++) {
    let n = Number(num[num.length - 1 - i]);
    if (i % 2 === 1) {
      n *= 2;
      if (n > 9) n -= 9;
    }
    sum += n;
  }
  return sum % 10 === 0;
}

export function formatCardNumberFa(input: string): string {
  const num = normalizeCardNumber(input);
  const grouped = num.replace(/(\d{4})(?=\d)/g, "$1-").replace(/-/g, " ");
  const fa = grouped.replace(/\d/g, (d) => "۰۱۲۳۴۵۶۷۸۹"[Number(d)]);
  return fa;
}

export function maskCardNumber(input: string): string {
  const num = normalizeCardNumber(input);
  if (num.length < 4) return "••••";
  return `•••• •••• •••• ${num.slice(-4)}`;
}

export function normalizeIban(input: string): string {
  return toLatinDigits(input).toUpperCase().replace(/[\s-]/g, "");
}

export function ibanValid(input: string): boolean {
  const iban = normalizeIban(input);
  if (!iban) return false;
  if (!/^IR\d{24}$/.test(iban)) return false;
  // ISO 13616 MOD-97 check
  const rearranged = iban.slice(4) + iban.slice(0, 4);
  let remainder = 0;
  for (const ch of rearranged) {
    const value = /[0-9]/.test(ch) ? ch : String(ch.charCodeAt(0) - 55);
    for (const digit of value) remainder = (remainder * 10 + Number(digit)) % 97;
  }
  return remainder === 1;
}

export function formatIbanFa(input: string): string {
  const iban = normalizeIban(input);
  return `IR${iban.slice(2)}`.replace(/\d/g, (d) => "۰۱۲۳۴۵۶۷۸۹"[Number(d)]);
}

export function findForbiddenCardKeys(obj: unknown): string[] {
  const found: string[] = [];
  const walk = (v: any, prefix = "") => {
    if (!v || typeof v !== "object") return;
    if (Array.isArray(v)) { v.forEach((x, i) => walk(x, `${prefix}[${i}]`)); return; }
    for (const [k, val] of Object.entries(v)) {
      const norm = k.toLowerCase().replace(/[^a-z0-9_]/g, "");
      if (FORBIDDEN_CARD_KEYS.some((f) => norm === f || norm.includes("cvv") || norm.includes("cvc"))) {
        found.push(prefix ? `${prefix}.${k}` : k);
      }
      walk(val, prefix ? `${prefix}.${k}` : k);
    }
  };
  walk(obj);
  return found;
}

export function formatCardForCopy(input: string): string {
  return normalizeCardNumber(input); // plain 16 digits for clipboard
}
