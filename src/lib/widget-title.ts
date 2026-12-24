// Widget header title builder. Agent names are often created as
// "منشی <business name>" (or "منشی هوشمند باتلر"), so naively appending the
// business/brand name repeats it. Show the brand only when it adds new info.
function normalizeName(value: string): string {
  return String(value || "")
    .replace(/[يى]/g, "ی")
    .replace(/ك/g, "ک")
    .replace(/[\u200c\u200d]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

export function buildWidgetTitle(agentName: string, tenantName: string, isBotler = false): string {
  const agent = String(agentName || "").trim() || "منشی هوشمند";
  const brand = String(isBotler ? "باتلر" : tenantName || "").trim();
  if (!brand) return agent;
  const a = normalizeName(agent);
  const b = normalizeName(brand);
  if (a.includes(b)) return agent;
  if (b.includes(a)) return brand;
  return `${agent} · ${brand}`;
}
