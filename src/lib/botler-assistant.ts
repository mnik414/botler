// Self-healing setup/sync for Botler's own assistant tenant used by the
// marketing site widget, live demo and embed preview. Idempotent and cached;
// knowledge refreshes automatically when marketing content version, plans or
// pricing/trial settings change.
import { db } from "@/lib/db";
import { getPlatformSettings } from "@/lib/config";
import { BOTLER_TENANT_SLUG } from "@/lib/botler";
import { buildChunks } from "@/lib/text";
import { invalidateKnowledgeCache } from "@/lib/rag";
import { logger } from "@/lib/logger";
import { isBotlerManuallyManaged } from "@/lib/platform-tenant";
import {
  BOTLER_AGENT_NAME,
  BOTLER_GREETING,
  BOTLER_SYSTEM_PROMPT,
  buildBotlerKnowledge,
  buildBotlerKnowledgeFingerprint,
} from "@/lib/botler-knowledge";

const CACHE_MS = 30_000;
const FINGERPRINT_KEY = "botler_kb_fingerprint";
let cachedTenantId: string | null = null;
let lastCheckedAt = 0;
let inFlight: Promise<string | null> | null = null;

export function invalidateBotlerAssistantCache(): void {
  cachedTenantId = null;
  lastCheckedAt = 0;
}

function readFingerprint(valueJson: string | null | undefined): string {
  try {
    const parsed = JSON.parse(valueJson || "{}");
    const value = parsed && typeof parsed === "object" && "value" in parsed ? parsed.value : parsed;
    return typeof value === "string" ? value : "";
  } catch {
    return "";
  }
}

async function syncBotlerAssistant(force: boolean): Promise<string | null> {
  const [settings, plans] = await Promise.all([
    getPlatformSettings(),
    db.plan.findMany({
      where: { archivedAt: null, isActive: true, isPublic: true },
      orderBy: [{ sortOrder: "asc" }, { priceMonthly: "asc" }],
    }),
  ]);
  const knowledge = buildBotlerKnowledge(plans, settings);
  const fingerprint = buildBotlerKnowledgeFingerprint(plans, settings);

  let tenant = await db.tenant.findUnique({
    where: { slug: BOTLER_TENANT_SLUG },
    include: { agent: true },
  });
  if (!tenant) {
    tenant = await db.tenant.create({
      data: {
        slug: BOTLER_TENANT_SLUG,
        name: "باتلر",
        businessType: "other",
        description: "پلتفرم ساخت منشی هوشمند هوش مصنوعی اختصاصی برای کسب‌وکارها",
        website: process.env.NEXT_PUBLIC_SITE_URL || process.env.NEXT_PUBLIC_BASE_URL || "https://botler.help",
        phone: "021-91002030",
        accentColor: "#10b981",
        category: "service",
        status: "active",
      },
      include: { agent: true },
    });
    logger.info("Botler assistant tenant created", { tenantId: tenant.id });
  }
  if (tenant.status !== "active" || tenant.deletedAt) {
    tenant = await db.tenant.update({
      where: { id: tenant.id },
      data: { status: "active", deletedAt: null },
      include: { agent: true },
    });
  }

  // Once the platform owner edits Botler's assistant/knowledge via its
  // dashboard, those changes are authoritative: keep creating a missing agent
  // if needed, but never overwrite manual edits with generated marketing copy.
  if (await isBotlerManuallyManaged()) {
    if (!tenant.agent) {
      await db.agent.create({
        data: {
          tenantId: tenant.id,
          name: BOTLER_AGENT_NAME,
          systemPrompt: BOTLER_SYSTEM_PROMPT,
          greetingMessage: BOTLER_GREETING,
          channelsJson: JSON.stringify(["website", "widget"]),
          voiceEnabled: false,
          humanHandoff: false,
          growthLoop: false,
        },
      }).catch(() => {});
    }
    return tenant.id;
  }

  const configRow = await db.platformConfig.findUnique({ where: { key: FINGERPRINT_KEY } });
  const savedFingerprint = readFingerprint(configRow?.valueJson);
  const agentHasChannels = (() => {
    try {
      const channels = JSON.parse(tenant.agent?.channelsJson || "[]");
      return Array.isArray(channels) && channels.includes("widget") && channels.includes("website");
    } catch {
      return false;
    }
  })();
  const needsSync = force || savedFingerprint !== fingerprint || !tenant.agent || !agentHasChannels;

  if (!tenant.agent) {
    await db.agent.create({
      data: {
        tenantId: tenant.id,
        name: BOTLER_AGENT_NAME,
        systemPrompt: BOTLER_SYSTEM_PROMPT,
        greetingMessage: BOTLER_GREETING,
        channelsJson: JSON.stringify(["website", "widget"]),
        voiceEnabled: false,
        humanHandoff: false,
        growthLoop: false,
      },
    });
  } else if (needsSync) {
    await db.agent.update({
      where: { tenantId: tenant.id },
      data: {
        name: BOTLER_AGENT_NAME,
        systemPrompt: BOTLER_SYSTEM_PROMPT,
        greetingMessage: BOTLER_GREETING,
        channelsJson: JSON.stringify(["website", "widget"]),
      },
    }).catch(() => {});
  }

  if (needsSync) {
    const existing = await db.knowledgeItem.findMany({
      where: { tenantId: tenant.id },
      select: { id: true, type: true, title: true, question: true, content: true, chunksJson: true },
    });
    const byId = new Map(existing.map((item) => [item.id, item]));
    const byTitle = new Map(existing.map((item) => [item.title, item]));
    const keepIds = new Set<string>();

    for (const entry of knowledge) {
      // Reuse legacy seeded rows (matched by title) so upgrades don't duplicate.
      const match = byId.get(entry.id) || byTitle.get(entry.title);
      const chunks = buildChunks(entry.content, entry.question);
      const chunksJson = JSON.stringify(chunks);
      if (!match) {
        await db.knowledgeItem.create({
          data: {
            id: entry.id,
            tenantId: tenant.id,
            type: entry.type,
            title: entry.title,
            question: entry.question,
            content: entry.content,
            chunksJson,
            status: "ready",
            size: entry.content.length,
            progress: 100,
          },
        });
        keepIds.add(entry.id);
        continue;
      }
      keepIds.add(match.id);
      if (
        match.type !== entry.type ||
        match.title !== entry.title ||
        match.question !== entry.question ||
        match.content !== entry.content ||
        match.chunksJson !== chunksJson
      ) {
        await db.knowledgeItem.update({
          where: { id: match.id },
          data: {
            type: entry.type,
            title: entry.title,
            question: entry.question,
            content: entry.content,
            chunksJson,
            status: "ready",
            errorMessage: "",
            size: entry.content.length,
            progress: 100,
            version: { increment: 1 },
          },
        });
      }
    }

    // Remove only deterministic auto-generated items that are no longer in the default KB.
    const stale = existing.filter((item) => item.id.startsWith("botler-kb-") && !keepIds.has(item.id));
    if (stale.length) {
      await db.knowledgeItem.deleteMany({
        where: { tenantId: tenant.id, id: { in: stale.map((item) => item.id) } },
      });
    }

    await db.platformConfig.upsert({
      where: { key: FINGERPRINT_KEY },
      create: { key: FINGERPRINT_KEY, valueJson: JSON.stringify({ value: fingerprint }) },
      update: { valueJson: JSON.stringify({ value: fingerprint }) },
    });
    invalidateKnowledgeCache(tenant.id);
    logger.info("Botler assistant knowledge synced", { tenantId: tenant.id, items: knowledge.length, fingerprint });
  }

  return tenant.id;
}

export async function ensureBotlerAssistant(opts: { force?: boolean } = {}): Promise<string | null> {
  if (!opts.force && cachedTenantId && Date.now() - lastCheckedAt < CACHE_MS) {
    return cachedTenantId;
  }
  if (inFlight) return inFlight;
  inFlight = syncBotlerAssistant(!!opts.force)
    .then((id) => {
      cachedTenantId = id;
      lastCheckedAt = Date.now();
      return id;
    })
    .catch((e: any) => {
      logger.warn("Botler assistant ensure failed", { error: e?.message });
      lastCheckedAt = 0;
      return cachedTenantId;
    })
    .finally(() => {
      inFlight = null;
    });
  return inFlight;
}
