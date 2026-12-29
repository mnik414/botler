// Central provider resolution for chat and embeddings.
// Resolution order (chat):
//   1. agent.aiProviderId (if active and owned by tenant or global)
//   2. tenant-owned active providers ordered by priority
//   3. admin-configured global default (PlatformConfig.default_ai_provider_id)
//   4. remaining active global providers ordered by priority
// If none exist -> [] -> caller surfaces AI_NOT_CONFIGURED.
import { db } from "@/lib/db";
import { decryptSecret } from "@/lib/crypto";
import { getPlatformSettings } from "@/lib/config";
import { isDecisionModelName } from "@/lib/decision-models";
import type { AiProviderConfig } from "@/lib/llm-providers";

export interface ResolvedProvider extends AiProviderConfig {
  name: string;
  tenantId: string | null;
  isGlobal: boolean;
  circuitOpenUntil: Date | null;
  priority: number;
}

function toConfig(p: any): ResolvedProvider {
  return {
    id: p.id,
    type: p.type,
    apiKey: decryptSecret(p.apiKey),
    baseUrl: p.baseUrl,
    model: p.model,
    name: p.name,
    tenantId: p.tenantId,
    isGlobal: p.isGlobal,
    circuitOpenUntil: p.circuitOpenUntil,
    priority: p.priority || 0,
  };
}

export function applyModelOverride(providers: ResolvedProvider[], modelOverride?: string | null): ResolvedProvider[] {
  const m = (modelOverride || "").trim();
  if (!m) return providers;
  return providers.map((p) => ({ ...p, model: m }));
}

export async function resolveProviderChain(tenantId: string, agentProviderId?: string | null, modelOverride?: string | null): Promise<ResolvedProvider[]> {
  const settings = await getPlatformSettings();
  const seen = new Set<string>();
  const chain: ResolvedProvider[] = [];
  const agentCfg = await db.agent.findUnique({ where: { tenantId }, select: { decisionProviderId: true } }).catch(() => null);
  const decisionProviderId = agentCfg?.decisionProviderId || "";
  const usableForChat = (p: any) => p && p.id !== decisionProviderId && !isDecisionModelName(p.model);

  if (agentProviderId) {
    const p = await db.aiProvider.findFirst({
      where: { id: agentProviderId, isActive: true, OR: [{ tenantId }, { isGlobal: true }] },
    });
    if (p && usableForChat(p)) {
      seen.add(p.id);
      chain.push(toConfig(p));
    }
  }

  const tenantProviders = await db.aiProvider.findMany({
    where: { tenantId, isActive: true },
    orderBy: [{ priority: "desc" }, { createdAt: "asc" }],
    take: 5,
  });
  for (const p of tenantProviders) {
    if (seen.has(p.id) || !usableForChat(p)) continue;
    seen.add(p.id);
    chain.push(toConfig(p));
  }

  if (settings.defaultAiProviderId && !seen.has(settings.defaultAiProviderId)) {
    const p = await db.aiProvider.findFirst({ where: { id: settings.defaultAiProviderId, isActive: true, isGlobal: true } });
    if (p && usableForChat(p)) {
      seen.add(p.id);
      chain.push(toConfig(p));
    }
  }

  const globals = await db.aiProvider.findMany({
    where: { isGlobal: true, isActive: true },
    orderBy: [{ priority: "desc" }, { createdAt: "asc" }],
    take: 5,
  });
  for (const p of globals) {
    if (seen.has(p.id) || !usableForChat(p)) continue;
    seen.add(p.id);
    chain.push(toConfig(p));
  }

  return applyModelOverride(chain.slice(0, 6), modelOverride);
}

export async function resolveEmbeddingProvider(): Promise<ResolvedProvider | null> {
  const settings = await getPlatformSettings();
  if (!settings.embeddingProviderId) return null;
  const p = await db.aiProvider.findFirst({ where: { id: settings.embeddingProviderId, isActive: true } });
  return p ? toConfig(p) : null;
}

export async function listTenantProviders(tenantId: string) {
  return db.aiProvider.findMany({
    where: { OR: [{ tenantId }, { isGlobal: true }], AND: [{ isActive: true }] },
    orderBy: [{ isGlobal: "desc" }, { priority: "desc" }, { createdAt: "desc" }],
    select: {
      id: true, tenantId: true, name: true, type: true, baseUrl: true, model: true,
      isActive: true, isGlobal: true, healthState: true, lastError: true, lastTestedAt: true,
      lastTestOk: true, priority: true, createdAt: true,
    },
  });
}
