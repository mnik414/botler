// Client-side API helpers
import type { AvatarActionId, AvatarMood } from "@/lib/avatar/config";
import type { ChatMessage, RagSource } from "@/lib/types";
import type { ChatAction } from "@/lib/flow-definition";

export function readClientCookie(name: string): string {
  if (typeof document === "undefined") return "";
  const parts = document.cookie.split(";");
  for (const part of parts) {
    const [k, ...v] = part.trim().split("=");
    if (k === name) return v.join("=");
  }
  return "";
}

export function csrfHeader(): Record<string, string> {
  const token = readClientCookie("csrf");
  return token ? { "x-csrf-token": token } : {};
}

export async function api<T = any>(path: string, opts?: RequestInit & { skipAuthEvent?: boolean }): Promise<T> {
  const { skipAuthEvent, ...init } = opts || {};
  const res = await fetch(path, {
    ...init,
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      ...csrfHeader(),
      ...(init.headers || {}),
    },
  });
  if (!res.ok) {
    // Credential-mismatch 401s from auth endpoints must not log the user out.
    if (res.status === 401 && !skipAuthEvent && typeof window !== "undefined") {
      window.dispatchEvent(new Event("auth:unauthorized"));
    }
    const err = await res.json().catch(() => ({ error: res.statusText }));
    const error: any = new Error(err.error || "خطای سرور");
    error.status = res.status;
    error.code = err.code;
    error.data = err;
    throw error;
  }
  return res.json();
}

export interface Session {
  id: string;
  email: string;
  name: string;
  role: string;
  avatarUrl?: string;
  emailVerified?: boolean;
  phone?: string | null;
  phoneVerified?: boolean;
  twoFactorEnabled?: boolean;
  impersonatedBy?: string | null;
  tenant: { id: string; slug: string; name: string; businessType: string; accentColor: string; status?: string; isPlatform?: boolean } | null;
}

export interface Plan {
  id: string;
  code: string;
  slug?: string;
  name: string;
  nameEn?: string;
  description: string;
  price?: number;
  priceMonthly: number;
  originalPrice?: number | null;
  billingPeriod?: string;
  customPeriodDays?: number | null;
  trialEnabled?: boolean;
  isActive?: boolean;
  isPublic?: boolean;
  selfServe?: boolean;
  isHighlighted?: boolean;
  popular: boolean;
  sortOrder?: number;
  ctaText?: string;
  archived?: boolean;
  archivedAt?: string | null;
  messageLimit: number;
  conversationLimit: number;
  voiceMinutes: number;
  tokenLimit: number;
  knowledgeItemsLimit?: number;
  knowledgeStorageMb?: number;
  channelsLimit?: number;
  operatorsLimit?: number;
  domainsLimit?: number;
  uploadSizeMb?: number;
  features: string[];
  featureFlags?: Record<string, boolean>;
  active?: boolean;
  _count?: { tenants?: number; subscriptions?: number; invoices?: number };
}

export interface MarketplaceItem {
  id: string;
  slug: string;
  name: string;
  description: string;
  businessType: string;
  businessTypeLabel: string;
  icon: string;
  category: string;
  accentColor: string;
  instagram: string;
  phone: string;
  address: string;
}

export interface KnowledgeItem {
  id: string;
  tenantId: string;
  type: string;
  title: string;
  content: string;
  question: string;
  url: string;
  status: string;
  size: number;
  createdAt: string;
}

export interface Conversation {
  id: string;
  tenantId: string;
  endUserName: string;
  endUserPhone: string;
  channel: string;
  status: string;
  confidence: number;
  satisfaction: number;
  operatorUnread?: number;
  messageCount: number;
  leadCaptured: boolean;
  createdAt: string;
  updatedAt: string;
  messages?: (ChatMessage & { id: string })[];
}

export interface Lead {
  id: string;
  tenantId: string;
  conversationId: string | null;
  name: string;
  phone: string;
  email: string;
  source: string;
  intent: string;
  status: string;
  value: number;
  createdAt: string;
  conversation?: { id: string; channel: string } | null;
}

export interface AgentConfig {
  id: string;
  tenantId: string;
  name: string;
  systemPrompt: string;
  model: string;
  temperature: number;
  confidenceThreshold: number;
  greetingMessage: string;
  handoffNote?: string;
  channels: string[];
  voiceEnabled: boolean;
  humanHandoff: boolean;
  growthLoop: boolean;
}

export interface Analytics {
  tenant: any;
  subscription: any;
  kpis: {
    totalConversations: number;
    totalLeads: number;
    convertedLeads: number;
    conversionRate: number;
    handoffCount: number;
    avgConfidence: number;
    avgSatisfaction: number;
    totalTokens: number;
    revenue: number;
    internalLeads: number;
  };
  usage: any;
  trends: { date: string; conversations: number; leads: number }[];
  channels: { channel: string; count: number }[];
  leadsByStatus: { status: string; count: number }[];
  analysis: any;
}

export interface AdminStats {
  kpis: {
    totalTenants: number;
    activeTenants: number;
    totalUsers: number;
    totalConversations: number;
    totalLeads: number;
    totalInternalLeads: number;
    mrr: number;
    totalRevenue: number;
    totalTokens: number;
  };
  plans: { plan: string; code: string; count: number; revenue: number }[];
  topTenants: { id: string; name: string; slug: string; plan: string; status: string; createdAt: string; mrr: number; tokens: number }[];
  revenueTrend: { date: string; revenue: number; conversations: number }[];
  tokenUsageByTenant: { id: string; name: string; slug?: string; plan?: string | null; isPlatform?: boolean; tokens: number }[];
  tokenUsageByModel?: { model: string; tokens: number; requests: number }[];
}

export interface ChatResponse {
  conversationId: string;
  trackToken?: string;
  reply: string;
  confidence?: number;
  sources?: RagSource[];
  actions?: ChatAction[];
  handoff: boolean;
  operatorPending?: boolean;
  lead: { detected: boolean; saved?: boolean };
  growth: { isBusinessOwner: boolean; score: number; signals: string[] };
  leadCaptured?: boolean;
  bookingCreated: { type: string; label: string } | null;
  duplicate?: boolean;
  assistantAvatar?: { action?: AvatarActionId; mood?: AvatarMood; text?: string } | null;
  replyLanguage?: string;
}
