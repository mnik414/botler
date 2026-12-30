export const DEFAULT_HANDOFF_MESSAGE =
  "درخواست شما ثبت شد و گفتگو به اپراتور انسانی منتقل شد؛ پاسخ اپراتور همین‌جا نمایش داده می‌شود.";

export const HANDOFF_NOTE_MAX_LENGTH = 1000;

// Owners can add a short follow-up (for example WhatsApp/Bale support details)
// after the standard handoff confirmation. Keep line breaks so multi-line
// notes render as separate paragraphs in the widget.
export function sanitizeHandoffNote(value: unknown): string {
  if (typeof value !== "string") return "";
  return value
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((line) => line.replace(/[ \t]+$/g, ""))
    .join("\n")
    .trim()
    .slice(0, HANDOFF_NOTE_MAX_LENGTH);
}

export function buildHandoffReply(note?: unknown): string {
  const clean = sanitizeHandoffNote(note);
  return clean ? `${DEFAULT_HANDOFF_MESSAGE}\n\n${clean}` : DEFAULT_HANDOFF_MESSAGE;
}

// Append the configured handoff note to an existing reply (for example an AI
// answer that triggered a low-confidence handoff). If the reply already
// contains the note (deterministic handoff path), do not duplicate it.
export function appendHandoffNote(reply: string, note?: unknown): string {
  const clean = sanitizeHandoffNote(note);
  const base = String(reply || "").trim();
  if (!clean) return base;
  if (base.includes(clean)) return base;
  return base ? `${base}\n\n${clean}` : clean;
}
