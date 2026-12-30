import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getBusinessType } from "@/lib/business-types";
import { BOTLER_TENANT_SLUG } from "@/lib/botler";
import { ensureBotlerAssistant } from "@/lib/botler-assistant";
import { clientIp, rateLimit, tooManyRequests } from "@/lib/rate-limit";
import { parseWidgetSettings } from "@/lib/tenant-settings";
import { effectiveAssistantName, resolveAssistantGreeting } from "@/lib/avatar/config";

// GET /api/public/assistant — public projection of Botler's own receptionist.
// The marketing site uses it to render the platform's assistant (floating
// widget, live demo) instead of any customer business.
export async function GET(req: Request) {
  const limit = await rateLimit(`assistant-public:${clientIp(req)}`, 120, 60_000);
  if (!limit.ok) return tooManyRequests(limit.retryAfterSec);

  // Self-heal/refresh Botler's own assistant tenant + complete knowledge base
  // so the marketing site widget always works even on existing installs that
  // predate the dedicated assistant seed/sync.
  await ensureBotlerAssistant().catch(() => null);

  const tenant = await db.tenant.findUnique({
    where: { slug: BOTLER_TENANT_SLUG },
    select: {
      id: true,
      slug: true,
      name: true,
      description: true,
      businessType: true,
      category: true,
      accentColor: true,
      instagram: true,
      phone: true,
      address: true,
      status: true,
      widgetSettingsJson: true,
      agent: { select: { name: true, greetingMessage: true } },
    },
  });

  if (!tenant || tenant.status !== "active") {
    return NextResponse.json({ error: "assistant not found" }, { status: 404 });
  }

  const bt = getBusinessType(tenant.businessType);
  const widgetSettings = parseWidgetSettings(tenant.widgetSettingsJson);
  const agentName = effectiveAssistantName(tenant.agent?.name, widgetSettings);
  const rawGreeting = widgetSettings.greeting || tenant.agent?.greetingMessage || `سلام! من ${agentName} هستم. چطور می‌توانم کمکتان کنم؟`;
  const greetingMessage = widgetSettings.greeting
    ? widgetSettings.greeting
    : resolveAssistantGreeting(rawGreeting, { oldName: tenant.agent?.name || "", newName: agentName, businessName: tenant.name });
  return NextResponse.json({
    id: tenant.id,
    slug: tenant.slug,
    name: tenant.name,
    description: tenant.description,
    businessType: tenant.businessType,
    businessTypeLabel: bt.label,
    icon: bt.icon,
    category: tenant.category,
    accentColor: tenant.accentColor,
    instagram: tenant.instagram,
    phone: tenant.phone,
    address: tenant.address,
    agentName: agentName || null,
    greetingMessage: greetingMessage || null,
  });
}
