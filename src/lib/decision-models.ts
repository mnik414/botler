// Pure helpers shared by server and client code. Decision models accept input
// and return calibrated probabilities/choices (e.g. Gemini Decision 2, Jev).
export function isDecisionModelName(model: string | null | undefined): boolean {
  const m = String(model || "").trim().toLowerCase();
  if (!m) return false;
  return (
    /(^|[\/_.:-])decision([\/_.:-]|$)/.test(m) ||
    /gemini-decision/.test(m) ||
    /(^|\/)jev-\d/.test(m) ||
    /mercury-decide/.test(m) ||
    /(^|\/)clef(-|$)/.test(m) ||
    /(^|\/)liquid\/d1/.test(m)
  );
}

export function decisionModelPlaceholder(type: string | null | undefined): string {
  switch ((type || "").toLowerCase()) {
    case "gemini":
    case "opencode":
      return "gemini-decision-2";
    case "openrouter":
      return "google/gemini-decision-2";
    case "openai":
      return "gpt-6-luna";
    default:
      return "gemini-decision-2";
  }
}

export function decisionApiLabel(type: string | null | undefined): string {
  switch ((type || "").toLowerCase()) {
    case "opencode":
      return "OpenCode Go / Console (Decisions API)";
    case "openrouter":
      return "OpenRouter (Decisions API)";
    case "gemini":
      return "Google AI Studio (Decisions API)";
    case "openai":
      return "OpenAI (Decisions API)";
    case "custom":
      return "OpenAI-compatible Decisions endpoint";
    default:
      return "واحد پشتیبانی نمی‌شود";
  }
}
