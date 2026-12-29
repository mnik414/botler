// Effective page-assistant policy: every layer can only tighten.
// platform master switch/caps ∩ plan entitlement (pageActions + voiceMinutes) ∩ tenant widget opt-in.
import { normalizeAssistantPolicy, type AssistantPolicy } from "@/lib/assistant-protocol";
import type { PlatformSettings } from "@/lib/config";
import type { WidgetSettings } from "@/lib/tenant-settings";
import { getPlatformSettings } from "@/lib/config";
import { getTenantEntitlements } from "@/lib/entitlements";

export interface AssistantPolicyInputs {
  platform: Pick<PlatformSettings, "assistant">;
  planFlags?: Record<string, boolean> | null;
  voiceMinutesLimit?: number | null;
  widgetSettings: Pick<
    WidgetSettings,
    "assistantActionsEnabled" | "assistantAllowHtmlEdits" | "assistantVisibleOnly" | "assistantVoiceEnabled" | "assistantReadAloudEnabled"
  >;
}

export function resolveAssistantPolicy(inputs: AssistantPolicyInputs): AssistantPolicy {
  const { platform, planFlags, widgetSettings } = inputs;
  const cfg = platform.assistant;
  const planAllowsActions = planFlags?.pageActions === true;
  const actionsEnabled = cfg.actionsEnabled === true && planAllowsActions && widgetSettings.assistantActionsEnabled === true;
  const allowHtmlEdits = actionsEnabled && cfg.allowHtmlEdits === true && widgetSettings.assistantAllowHtmlEdits === true;
  const voiceLimit = inputs.voiceMinutesLimit === undefined || inputs.voiceMinutesLimit === null ? -1 : inputs.voiceMinutesLimit;
  const planAllowsVoice = voiceLimit !== 0; // -1 unlimited, >0 quota, 0 disabled
  const voiceInputEnabled = planAllowsVoice && widgetSettings.assistantVoiceEnabled === true;
  const voiceReadAloudEnabled = voiceInputEnabled && widgetSettings.assistantReadAloudEnabled !== false;
  // Every layer can only tighten: the platform cap OR tenant opt-in enforces it.
  const visibleOnly = cfg.visibleOnly !== false || widgetSettings.assistantVisibleOnly === true;
  return normalizeAssistantPolicy({
    actionsEnabled,
    allowHtmlEdits,
    voiceInputEnabled,
    voiceReadAloudEnabled,
    visibleOnly,
    maxActionsPerTurn: cfg.maxActionsPerTurn,
    maxStepsPerAction: cfg.maxStepsPerAction,
    timeoutMs: cfg.timeoutMs,
    maxSnapshotChars: cfg.maxSnapshotChars,
    maxTextChars: cfg.maxTextChars,
  });
}

export function assistantPolicyActive(policy: AssistantPolicy): boolean {
  return policy.actionsEnabled || policy.voiceInputEnabled || policy.voiceReadAloudEnabled;
}

export async function getEffectiveAssistantPolicy(
  tenantId: string,
  widgetSettings: Pick<
    WidgetSettings,
    "assistantActionsEnabled" | "assistantAllowHtmlEdits" | "assistantVisibleOnly" | "assistantVoiceEnabled" | "assistantReadAloudEnabled"
  >,
  platformOverride?: PlatformSettings,
): Promise<AssistantPolicy> {
  const [platform, ent] = await Promise.all([
    platformOverride ? Promise.resolve(platformOverride) : getPlatformSettings(),
    getTenantEntitlements(tenantId).catch(() => null),
  ]);
  return resolveAssistantPolicy({
    platform,
    planFlags: ent?.featureFlags || {},
    voiceMinutesLimit: typeof ent?.voiceMinutes === "number" ? ent.voiceMinutes : -1,
    widgetSettings,
  });
}
