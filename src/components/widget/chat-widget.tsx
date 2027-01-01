"use client";
import { useEffect, useRef, useState, useCallback, useMemo, type PointerEvent as ReactPointerEvent } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import {
  MessageSquare, X, Send, Sparkles, FileText, Mic, MicOff, Paperclip,
  ShieldCheck, AlertCircle, Bot, Wifi, Headphones, Plus, ArrowDown,
  History, ArrowRight, Loader2, Volume2, Undo2, Check, AlertTriangle,
} from "lucide-react";
import { api, csrfHeader, type ChatResponse } from "@/lib/api-client";
import type { ChatAction, ChatFaqButton, ChatStartFlow } from "@/lib/flow-definition";
import { MarkdownMessage } from "@/components/widget/markdown-message";
import { AvatarPortrait } from "@/components/widget/avatar-portrait";
import { BOTLER_TENANT_SLUG } from "@/lib/botler";
import { getSiteUrl } from "@/lib/branding";
import { buildWidgetTitle } from "@/lib/widget-title";
import { toFa } from "@/lib/format";
import { toast } from "sonner";
import {
  DEFAULT_ASSISTANT_POLICY,
  normalizeAssistantPolicy,
  type AssistantActionPlan,
  type AssistantDomSnapshot,
  type AssistantPolicy,
  type AssistantStepResult,
} from "@/lib/assistant-protocol";
import { captureDomSnapshot, executeDomActionPlan } from "@/lib/widget-dom";
import { toSpeechText, normalizeSpeechLang } from "@/lib/speech-transcript";
import { useBrowserDictation } from "@/components/widget/use-widget-dictation";
import { launcherMascotPx, normalizeLauncherSize, scaledLauncherPx, type AvatarActionId, type AvatarMood, type AvatarSettings, type LauncherStyle } from "@/lib/avatar/config";
import { mountAvatar, type AvatarController } from "@/lib/avatar/engine";

interface FloatingWidgetProps {
  tenantId: string;
  initialOpen?: boolean;
  variant?: "floating" | "panel";
  accentColor?: string;
  businessName?: string;
  disablePageContext?: boolean;
}

type AssistantPhase = "idle" | "recording" | "transcribing" | "thinking" | "speaking";
type AssistantNoticeState = {
  message: string;
  tone: "info" | "error" | "action";
  canUndo?: boolean;
  undo?: () => Promise<void>;
};
type PendingConfirmationState = { message: string };
type AvatarCue = {
  text?: string;
  action?: AvatarActionId;
  mood?: AvatarMood;
};
type AssistantActionEnvelope = {
  assistantAction?: AssistantActionPlan | null;
  assistantPolicy?: AssistantPolicy | null;
  assistantToolCall?: { id?: string; name?: string } | null;
  assistantAvatar?: { action?: AvatarActionId; mood?: AvatarMood; text?: string } | null;
  summary?: string;
  replyLanguage?: string;
  conversationId?: string;
  trackToken?: string;
};

const HOLD_TO_TALK_MS = 350;
const SPEECH_LOCALE_FALLBACK: Record<string, string> = {
  fa: "fa-IR", en: "en-US", ar: "ar-SA", tr: "tr-TR", de: "de-DE", fr: "fr-FR", es: "es-ES", ru: "ru-RU", zh: "zh-CN",
};

function resolveSpeechLocale(tenantLang: string | undefined, widgetLang: string | undefined): string {
  const override = (widgetLang || "").trim();
  if (override) return normalizeSpeechLang(override, "fa-IR");
  const base = (tenantLang || "fa").toLowerCase();
  return SPEECH_LOCALE_FALLBACK[base] || normalizeSpeechLang(base, "fa-IR");
}

interface PageContextPayload {
  url: string;
  title: string;
  text: string;
}

function captureVisiblePageContext(): PageContextPayload | null {
  if (typeof window === "undefined" || typeof document === "undefined" || !document.body) return null;
  const vw = window.innerWidth || document.documentElement.clientWidth || 0;
  const vh = window.innerHeight || document.documentElement.clientHeight || 0;
  if (vw < 10 || vh < 10) return null;
  const MAX_TEXT = 6000;
  const parts: string[] = [];
  let total = 0;
  let visited = 0;
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const styleCache = new WeakMap<Element, CSSStyleDeclaration>();
  const intersects = (r: DOMRect | undefined) => !!r && r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < vh && r.right > 0 && r.left < vw;
  const skipTags = new Set(["SCRIPT", "STYLE", "NOSCRIPT", "TEMPLATE", "SVG", "CANVAS", "IFRAME", "OBJECT"]);
  let node: Node | null;
  while ((node = walker.nextNode()) && visited < 4000 && total < MAX_TEXT) {
    visited++;
    const raw = node.nodeValue || "";
    if (!raw || !/\S/.test(raw)) continue;
    const el = node.parentElement;
    if (!el) continue;
    if (skipTags.has(el.tagName.toUpperCase())) continue;
    let skip = false;
    let elem: Element | null = el;
    while (elem && elem !== document.body) {
      if (skipTags.has(elem.tagName.toUpperCase())) { skip = true; break; }
      if (elem.id === "ai-receptionist-host" || elem.hasAttribute("data-botler-widget") || elem.hasAttribute("hidden") || elem.getAttribute("aria-hidden") === "true" || elem.getAttribute("contenteditable") === "true") {
        skip = true;
        break;
      }
      elem = elem.parentElement;
    }
    if (skip) continue;
    const rect = el.getBoundingClientRect();
    if (!intersects(rect)) continue;
    let cs = styleCache.get(el);
    if (!cs) {
      try { cs = window.getComputedStyle(el); styleCache.set(el, cs); } catch {}
    }
    if (cs && (cs.display === "none" || cs.visibility === "hidden" || cs.visibility === "collapse" || cs.opacity === "0")) continue;
    if (rect.top < 0 || rect.bottom > vh) {
      try {
        const range = document.createRange();
        range.selectNodeContents(node);
        if (!intersects(range.getBoundingClientRect())) continue;
      } catch {}
    }
    let txt = raw.replace(/\s+/g, " ").trim();
    if (!txt) continue;
    if (total + txt.length + 1 > MAX_TEXT) txt = txt.slice(0, Math.max(0, MAX_TEXT - total - 1));
    if (txt) { parts.push(txt); total += txt.length + 1; }
  }
  const text = parts.join(" ").replace(/\s+/g, " ").trim().slice(0, MAX_TEXT);
  if (text.length < 20) return null;
  return {
    url: window.location.href,
    title: (document.title || "").replace(/\s+/g, " ").trim().slice(0, 200),
    text,
  };
}

interface WidgetMsg {
  id: string;
  role: "user" | "assistant" | "operator";
  content: string;
  confidence?: number;
  sources?: { title?: string }[];
  createdAt?: string;
  deliveryStatus?: string;
  actions?: ChatAction[];
}

interface WidgetSessionInfo {
  token: string;
  visitorToken?: string;
  tenant: { id: string; slug: string; name: string; accentColor: string; logoUrl?: string; language?: string };
  agent: { name: string; greetingMessage: string };
  widgetSettings: {
    position: "left" | "right"; launcherStyle?: LauncherStyle; launcherSize?: number; avatar?: AvatarSettings;
    bubbleText: string; logoUrl: string; showSources: boolean; showConfidence: boolean;
    quickQuestions: string[]; greeting: string; accentColor: string; fontFamily?: string; fontUrl?: string; pageContextEnabled?: boolean;
    assistantActionsEnabled?: boolean; assistantAllowHtmlEdits?: boolean; assistantVoiceEnabled?: boolean;
    assistantReadAloudEnabled?: boolean; assistantVoiceLang?: string;
    aiChatterEnabled?: boolean; aiChatterFunny?: boolean; aiChatterInformative?: boolean;
    aiChatterCustomEnabled?: boolean; aiChatterCustomPrompt?: string; aiChatterPersonalize?: boolean; aiChatterCooldownSec?: number;
    bubbleBaseTimeoutMs?: number; bubbleSmartTimeout?: boolean;
  };
  verifiedIdentity?: {
    phone?: string;
    name?: string;
    customerId?: string;
    activePlan?: {
      programName: string;
      totalDays: number;
      startDate: string;
      endDate: string;
      daysRemaining: number;
    };
  } | null;
  assistantPolicy?: AssistantPolicy;
  humanHandoffEnabled?: boolean;
  serverStt?: boolean;
  startFlow?: ChatStartFlow | null;
  faqButtons?: ChatFaqButton[];
}

interface WidgetConversation {
  id: string;
  trackToken: string;
  title: string;
  status: string;
  messageCount: number;
  createdAt?: string;
  updatedAt?: string;
}

type WidgetSessionResult =
  | { ok: true; data: WidgetSessionInfo }
  | { ok: false; status: number; code?: string; error: string; challenge?: string; difficulty?: number };

const FEEDBACK_FACES: Array<{ rating: number; emoji: string; label: string }> = [
  { rating: 1, emoji: "😞", label: "خیلی ناراضی" },
  { rating: 2, emoji: "🙁", label: "ناراضی" },
  { rating: 3, emoji: "😐", label: "معمولی" },
  { rating: 4, emoji: "😊", label: "راضی" },
  { rating: 5, emoji: "🤩", label: "خیلی راضی" },
];

function storageKey(tenantId: string) { return `butler:conv:${tenantId}`; }
function visitorStorageKey(tenantId: string) { return `butler:visitor:${tenantId}`; }

function readIdentityFromHash(): { token: string; checked: boolean } {
  if (typeof window === "undefined") return { token: "", checked: false };
  try {
    const params = new URLSearchParams(window.location.hash.replace(/^#/, ""));
    return {
      token: params.get("identity") || "",
      checked: params.get("identityChecked") === "1",
    };
  } catch {
    return { token: "", checked: false };
  }
}

function formatConversationDate(iso?: string): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  try {
    return new Intl.DateTimeFormat("fa-IR", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" }).format(d);
  } catch {
    return d.toLocaleDateString("fa-IR");
  }
}

function hexLuminance(hex: string): number {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || "");
  if (!m) return 0;
  const rgb = [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)));
  return 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
}
// Ensures white text on a brand accent keeps WCAG AA (4.5:1) contrast by
// progressively darkening light accents (e.g. amber/lime).
function accessibleAccent(hex: string): string {
  const m = /^#([0-9a-f]{6})$/i.exec(hex || "");
  if (!m) return hex;
  const r0 = parseInt(m[1].slice(0, 2), 16), g0 = parseInt(m[1].slice(2, 4), 16), b0 = parseInt(m[1].slice(4, 6), 16);
  for (let f = 0; f <= 0.8; f += 0.05) {
    const hex2 = "#" + [r0, g0, b0].map((v) => Math.max(0, Math.round(v * (1 - f))).toString(16).padStart(2, "0")).join("");
    if (1.05 / (hexLuminance(hex2) + 0.05) >= 4.5) return hex2;
  }
  return "#0f172a";
}


async function solvePow(challenge: string, difficulty: number): Promise<string> {
  const prefix = "0".repeat(difficulty);
  for (let nonce = 0; nonce < 5_000_000; nonce++) {
    const data = new TextEncoder().encode(`${challenge}:${nonce}`);
    if (globalThis.crypto?.subtle) {
      const hash = await crypto.subtle.digest("SHA-256", data);
      const hex = Array.from(new Uint8Array(hash)).map((b) => b.toString(16).padStart(2, "0")).join("");
      if (hex.startsWith(prefix)) return String(nonce);
    } else return "0";
  }
  return "0";
}

async function fetchWidgetSession(
  tenantId: string,
  opts: { visitorToken?: string; challenge?: string; nonce?: string; identityToken?: string; identityChecked?: boolean } = {}
): Promise<WidgetSessionResult> {
  const body: Record<string, any> = { tenantId };
  if (opts.visitorToken) body.visitorToken = opts.visitorToken;
  if (opts.identityToken) body.identityToken = opts.identityToken;
  if (opts.identityChecked === true) body.identityChecked = true;
  if (opts.challenge && opts.nonce) { body.challenge = opts.challenge; body.nonce = opts.nonce; }
  const res = await fetch("/api/widget/session", {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json", ...csrfHeader() },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (res.ok) return { ok: true, data };
  return {
    ok: false,
    status: res.status,
    code: data.code,
    error: data.error || "خطا در برقراری نشست ویجت",
    challenge: typeof data.challenge === "string" ? data.challenge : undefined,
    difficulty: typeof data.difficulty === "number" ? data.difficulty : undefined,
  };
}

function WidgetChatSkeleton({ accent }: { accent?: string }) {
  const knownAccent = !!accent && /^#[0-9a-fA-F]{3,8}$/.test(accent);
  const headerStyle = knownAccent
    ? { background: `linear-gradient(135deg, ${accessibleAccent(accent!)}, ${accent})` }
    : undefined;
  const pulse = "animate-pulse motion-reduce:animate-none";
  return (
    <div
      dir="rtl"
      data-botler-widget="1"
      data-widget-skeleton="1"
      aria-busy="true"
      aria-label="در حال بارگذاری گفتگو"
      className="relative flex flex-col h-full min-h-0 bg-card rounded-2xl overflow-hidden shadow-2xl border"
    >
      <div className={`px-4 py-3 flex items-center justify-between gap-3 shrink-0 ${knownAccent ? "text-white" : "bg-muted/70"}`} style={headerStyle}>
        <div className="flex items-center gap-3 min-w-0 flex-1">
          <span className={`size-10 shrink-0 rounded-full ${knownAccent ? "bg-white/25" : "bg-muted"} ${pulse}`} />
          <span className="flex-1 min-w-0 space-y-2">
            <span className={`block h-3 w-1/2 rounded-full ${knownAccent ? "bg-white/45" : "bg-muted-foreground/20"} ${pulse}`} />
            <span className={`block h-2 w-1/3 rounded-full ${knownAccent ? "bg-white/30" : "bg-muted-foreground/15"} ${pulse}`} />
          </span>
        </div>
        <span className="flex items-center gap-2 shrink-0">
          <span className={`size-6 rounded-full ${knownAccent ? "bg-white/20" : "bg-muted"} ${pulse}`} />
          <span className={`size-6 rounded-full ${knownAccent ? "bg-white/20" : "bg-muted"} ${pulse}`} />
        </span>
      </div>
      <div className="flex-1 min-h-0 overflow-hidden bg-muted/30 px-3 py-4 space-y-3">
        <div className="flex justify-end">
          <span className={`block h-14 w-[74%] rounded-2xl rounded-tl-sm bg-muted ${pulse}`} />
        </div>
        <div className="flex justify-start">
          <span className={`block h-10 w-[56%] rounded-2xl rounded-tr-sm bg-muted/80 ${pulse}`} style={{ animationDelay: "120ms" }} />
        </div>
        <div className="flex justify-end">
          <span className={`block h-12 w-[62%] rounded-2xl rounded-tl-sm bg-muted ${pulse}`} style={{ animationDelay: "240ms" }} />
        </div>
        <div className="flex justify-end gap-2 pt-1">
          <span className={`block h-7 w-20 rounded-full border bg-background ${pulse}`} />
          <span className={`block h-7 w-16 rounded-full border bg-background ${pulse}`} style={{ animationDelay: "120ms" }} />
          <span className={`block h-7 w-[4.5rem] rounded-full border bg-background ${pulse}`} style={{ animationDelay: "240ms" }} />
        </div>
      </div>
      <div className="border-t p-2.5 bg-card shrink-0" style={{ paddingBottom: "calc(10px + env(safe-area-inset-bottom, 0px))" }}>
        <div className="flex items-center gap-1.5">
          <span className={`size-8 shrink-0 rounded-lg bg-muted ${pulse}`} />
          <span className={`size-8 shrink-0 rounded-lg bg-muted ${pulse}`} />
          <span className={`h-10 flex-1 rounded-md bg-muted ${pulse}`} />
          <span className={`size-9 shrink-0 rounded-md ${pulse}`} style={{ background: knownAccent ? accent : "var(--muted)" }} />
        </div>
        <div className="mt-2 flex items-center justify-between gap-2 px-1">
          <span className={`block h-2 w-24 rounded-full bg-muted ${pulse}`} />
          <span className={`block h-2 w-16 rounded-full bg-muted ${pulse}`} />
        </div>
      </div>
      <span className="sr-only">در حال بارگذاری گفتگو…</span>
    </div>
  );
}

export function FloatingWidget({ tenantId, initialOpen = false, variant = "floating", accentColor, disablePageContext = false }: FloatingWidgetProps) {
  const [open, setOpen] = useState(initialOpen);
  const [messages, setMessages] = useState<WidgetMsg[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [trackToken, setTrackToken] = useState<string | null>(null);
  const [session, setSession] = useState<WidgetSessionInfo | null>(null);
  const [sessionError, setSessionError] = useState<string | null>(null);
  const [handoff, setHandoff] = useState(false);
  const operatorHandoffEnabled = session?.humanHandoffEnabled !== false;
  const [rated, setRated] = useState(false);
  const [assistantPolicy, setAssistantPolicy] = useState<AssistantPolicy>(DEFAULT_ASSISTANT_POLICY);
  const [hfPhase, setHfPhase] = useState<AssistantPhase>("idle");
  const [hfTranscript, setHfTranscript] = useState("");
  const [assistantNotice, setAssistantNotice] = useState<AssistantNoticeState | null>(null);
  const [pendingConfirmation, setPendingConfirmation] = useState<PendingConfirmationState | null>(null);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [busyLabel, setBusyLabel] = useState("");
  const [inIframe, setInIframe] = useState(false);
  const [showFeedback, setShowFeedback] = useState(false);
  const [showJump, setShowJump] = useState(false);
  const [conversations, setConversations] = useState<WidgetConversation[]>([]);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [conversationLoading, setConversationLoading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const inputValueRef = useRef("");
  const scrollRef = useRef<HTMLDivElement>(null);
  const assistantPolicyRef = useRef<AssistantPolicy>(DEFAULT_ASSISTANT_POLICY);
  const serverSttRef = useRef(false);
  const hfPhaseRef = useRef<AssistantPhase>("idle");
  const activeRunRef = useRef(false);
  const voiceTurnRef = useRef(false);
  const confirmResolverRef = useRef<((ok: boolean) => void) | null>(null);
  const speakSeqRef = useRef(0);
  const ttsWatchdogRef = useRef<number | null>(null);
  const snapshotReqRef = useRef(new Map<string, { resolve: (v: AssistantDomSnapshot | null) => void; timer: number }>());
  const actionReqRef = useRef(new Map<string, { resolve: (v: any) => void; timer: number }>());
  const undoReqRef = useRef(new Map<string, { resolve: (v: { ok: boolean; error?: string }) => void; timer: number }>());
  const pttModeRef = useRef<"idle" | "dictation" | "server">("idle");
  const pttRecorderRef = useRef<MediaRecorder | null>(null);
  const pttStreamRef = useRef<MediaStream | null>(null);
  const pttChunksRef = useRef<Blob[]>([]);
  const pttDiscardRef = useRef(false);
  const pttStartedAtRef = useRef(0);
  const pttHeldRef = useRef(false);
  const pttFinalRef = useRef<(text: string) => void>(() => {});
  const pttErrorRef = useRef<(message: string) => void>(() => {});
  const pttStopWatchdogRef = useRef<number | null>(null);
  const parentHandlersRef = useRef<{ message: (ev: MessageEvent) => void }>({ message: () => {} });
  const fabRef = useRef<HTMLButtonElement>(null);
  const mascotPanelRef = useRef<HTMLDivElement>(null);
  const directAvatarRef = useRef<AvatarController | null>(null);
  const mascotGreetedRef = useRef(false);
  const fabPointerRef = useRef<{ id: number; x: number; y: number; holding: boolean; cancel: boolean; dragging: boolean } | null>(null);
  const fabHoldTimerRef = useRef<number | null>(null);
  const fabSuppressClickRef = useRef(false);
  const sessionTokenRef = useRef<string>("");
  const visitorTokenRef = useRef<string>("");
  const identityRef = useRef<{ token: string; checked: boolean }>(readIdentityFromHash());
  const initPromiseRef = useRef<Promise<WidgetSessionInfo | null> | null>(null);
  const conversationRef = useRef<{ id: string | null; token: string | null }>({ id: null, token: null });
  const pageContextEnabledRef = useRef(false);
  const handoffEnabledRef = useRef(true);
  const loadingRef = useRef(false);
  const ratedRef = useRef(false);
  const stickRef = useRef(true);
  const autoScrollRef = useRef<"instant" | "smooth" | null>("instant");
  const lastSigRef = useRef("");
  const lastScrollSigRef = useRef("");
  const setBusy = useCallback((v: boolean) => { loadingRef.current = v; setLoading(v); }, []);

  const dictationLanguage = resolveSpeechLocale(session?.tenant?.language, session?.widgetSettings?.assistantVoiceLang);

  const applyAssistantPolicy = useCallback((raw: unknown) => {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return;
    const next = normalizeAssistantPolicy(raw as Partial<AssistantPolicy>);
    assistantPolicyRef.current = next;
    setAssistantPolicy(next);
  }, []);

  const setPhase = useCallback((phase: AssistantPhase) => {
    hfPhaseRef.current = phase;
    setHfPhase(phase);
  }, []);

  // Forward avatar cues to the host loader (embedded) or to a directly mounted
  // avatar FAB on the same page (Botler's own site / previews).
  const emitAvatarCue = useCallback((cue: AvatarCue) => {
    if (typeof window === "undefined") return;
    try {
      if (window.parent !== window) window.parent.postMessage({ type: "assistant:avatar-cue", cue }, "*");
    } catch {}
    try {
      window.dispatchEvent(new CustomEvent("botler:avatar-cue", { detail: cue }));
    } catch {}
  }, []);

  // Mic button dictation writes into the text input (PTT auto-sends separately).
  const inputDictation = useBrowserDictation({
    lang: dictationLanguage,
    getBaseText: () => inputValueRef.current,
    onUpdate: (text) => setInput(text),
    onError: (message) => setVoiceError(message),
  });
  const listening = inputDictation.listening;

  // Hold-to-talk browser dictation fallback (server STT is used when configured).
  const pttDictation = useBrowserDictation({
    lang: dictationLanguage,
    getBaseText: () => "",
    onUpdate: (text) => setHfTranscript(text),
    onError: (message) => pttErrorRef.current(message),
    onStop: (text) => pttFinalRef.current(text),
  });

  useEffect(() => { inputValueRef.current = input; }, [input]);
  useEffect(() => { setInIframe(typeof window !== "undefined" && window.parent !== window); }, []);

  useEffect(() => {
    pageContextEnabledRef.current = !!session?.widgetSettings?.pageContextEnabled;
  }, [session?.widgetSettings?.pageContextEnabled]);

  useEffect(() => {
    handoffEnabledRef.current = session?.humanHandoffEnabled !== false;
  }, [session?.humanHandoffEnabled]);

  // Apply the tenant's custom widget font inside the chat iframe. The iframe is
  // cross-origin from the host site, so it must load the font URL itself.
  useEffect(() => {
    if (typeof document === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const rawFamily = (params.get("font") || session?.widgetSettings?.fontFamily || "").trim();
    const rawUrl = (params.get("fontUrl") || session?.widgetSettings?.fontUrl || "").trim();
    const family = /^[a-zA-Z0-9 _-]{1,80}$/.test(rawFamily) ? rawFamily : "";
    const url = /^https?:\/\/[^\s"'<>]{1,500}$/i.test(rawUrl) ? rawUrl : "";
    const styleId = "botler-widget-font-override";
    let style = document.getElementById(styleId) as HTMLStyleElement | null;
    if (!family) {
      if (style) style.remove();
      document.body.style.removeProperty("--font-vazirmatn");
      return;
    }
    if (!style) {
      style = document.createElement("style");
      style.id = styleId;
      document.head.appendChild(style);
    }
    const stack = `"${family}", "Vazirmatn", system-ui, -apple-system, "Segoe UI", Tahoma, sans-serif`;
    style.textContent =
      (url
        ? `@font-face{font-family:"${family}";src:url("${url}") format("woff2");font-weight:100 900;font-style:normal;font-display:swap;}`
        : "") +
      `body{--font-vazirmatn:${stack} !important;font-family:${stack} !important;}`;
    document.body.style.setProperty("--font-vazirmatn", stack);
  }, [session?.widgetSettings?.fontFamily, session?.widgetSettings?.fontUrl]);

  // Tell the host loader whether the tenant owner allowed visible page context.
  useEffect(() => {
    if (!inIframe) return;
    try {
      window.parent.postMessage(
        { type: "ai-receptionist:page-context-config", enabled: !!session?.widgetSettings?.pageContextEnabled },
        "*"
      );
    } catch {}
  }, [inIframe, session?.widgetSettings?.pageContextEnabled]);

  // Let the host loader know when the chat composer opens/closes the mobile
  // keyboard so it can fit the panel above the keyboard reliably on iOS too.
  useEffect(() => {
    if (!inIframe) return;
    const isEditable = (target: EventTarget | null) => {
      const el = target as HTMLElement | null;
      if (!el || !el.tagName) return false;
      const tag = el.tagName.toUpperCase();
      return tag === "INPUT" || tag === "TEXTAREA" || el.isContentEditable === true;
    };
    const notify = (focused: boolean) => {
      try { window.parent.postMessage({ type: "ai-receptionist:input-focus", focused }, "*"); } catch {}
    };
    const onFocusIn = (ev: FocusEvent) => { if (isEditable(ev.target)) notify(true); };
    const onFocusOut = (ev: FocusEvent) => { if (isEditable(ev.target)) notify(false); };
    document.addEventListener("focusin", onFocusIn);
    document.addEventListener("focusout", onFocusOut);
    return () => {
      document.removeEventListener("focusin", onFocusIn);
      document.removeEventListener("focusout", onFocusOut);
    };
  }, [inIframe]);

  // Announce readiness once the initial boot has settled (success or error),
  // so the host loader can swap its skeleton for either the chat or the error.
  useEffect(() => {
    if (!inIframe || (!session && !sessionError)) return;
    try { window.parent.postMessage({ type: "assistant:widget-ready" }, "*"); } catch {}
  }, [inIframe, session, sessionError]);

  useEffect(() => {
    if (!inIframe) return;
    try { window.parent.postMessage({ type: "assistant:policy", policy: assistantPolicy }, "*"); } catch {}
  }, [inIframe, assistantPolicy]);

  // Mirror voice/notice/confirmation state to the host HUD (plain cloneable data only).
  useEffect(() => {
    if (!inIframe) return;
    try {
      window.parent.postMessage(
        {
          type: "assistant:state",
          state: {
            phase: hfPhase,
            transcript: hfTranscript,
            notice: assistantNotice ? { message: assistantNotice.message, tone: assistantNotice.tone, canUndo: !!assistantNotice.undo } : null,
            confirmation: pendingConfirmation ? { message: pendingConfirmation.message } : null,
          },
        },
        "*"
      );
    } catch {}
  }, [inIframe, hfPhase, hfTranscript, assistantNotice, pendingConfirmation]);

  // Responses from the host loader (snapshots, action results, undo, PTT gestures).
  useEffect(() => {
    if (typeof window === "undefined") return;
    const onMessage = (ev: MessageEvent) => {
      if (window.parent === window || ev.source !== window.parent) return;
      const data = ev.data;
      if (!data || typeof data !== "object") return;
      if (data.type === "assistant:snapshot") {
        const pending = snapshotReqRef.current.get(data.requestId);
        if (pending) pending.resolve((data.snapshot as AssistantDomSnapshot | null) || null);
        return;
      }
      if (data.type === "assistant:action-result") {
        const pending = actionReqRef.current.get(data.requestId);
        if (pending) pending.resolve(data);
        return;
      }
      if (data.type === "assistant:undo-result") {
        const pending = undoReqRef.current.get(data.requestId);
        if (pending) pending.resolve({ ok: !!data.ok, error: typeof data.error === "string" ? data.error : undefined });
        return;
      }
      if (typeof data.type === "string" && data.type.startsWith("assistant:")) {
        parentHandlersRef.current.message(ev);
      }
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, []);

  const getPageContext = useCallback(async (): Promise<PageContextPayload | null> => {
    if (disablePageContext || !pageContextEnabledRef.current) return null;
    if (!inIframe) {
      const params = typeof window !== "undefined" ? new URLSearchParams(window.location.search) : null;
      if (params?.get("embed") === "1") return null;
      return captureVisiblePageContext();
    }
    const requestId = `pc-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    return new Promise((resolve) => {
      let settled = false;
      let timer: ReturnType<typeof setTimeout> | null = null;
      const finish = (ctx: PageContextPayload | null) => {
        if (settled) return;
        settled = true;
        window.removeEventListener("message", onMessage);
        if (timer) clearTimeout(timer);
        resolve(ctx);
      };
      const onMessage = (ev: MessageEvent) => {
        if (ev.source !== window.parent || !ev.data || ev.data.type !== "ai-receptionist:page-context" || ev.data.requestId !== requestId) return;
        const raw = ev.data.context;
        if (!raw || typeof raw.text !== "string") { finish(null); return; }
        const text = raw.text.replace(/\s+/g, " ").trim().slice(0, 6000);
        if (text.length < 20) { finish(null); return; }
        finish({
          url: typeof raw.url === "string" ? raw.url.slice(0, 500) : "",
          title: typeof raw.title === "string" ? raw.title.slice(0, 200) : "",
          text,
        });
      };
      timer = setTimeout(() => finish(null), 900);
      window.addEventListener("message", onMessage);
      try {
        window.parent.postMessage({ type: "ai-receptionist:page-context-request", requestId }, "*");
      } catch {
        finish(null);
      }
    });
  }, [disablePageContext, inIframe]);

  // Keep refs for polling callbacks
  useEffect(() => {
    conversationRef.current = { id: conversationId, token: trackToken };
  }, [conversationId, trackToken]);

  const initSession = useCallback((): Promise<WidgetSessionInfo | null> => {
    if (initPromiseRef.current) return initPromiseRef.current;
    const pending = (async (): Promise<WidgetSessionInfo | null> => {
      if (!visitorTokenRef.current) {
        try { visitorTokenRef.current = localStorage.getItem(visitorStorageKey(tenantId)) || ""; } catch {}
      }
      const visitorToken = visitorTokenRef.current || undefined;
      const identityToken = identityRef.current.token || undefined;
      const identityChecked = identityRef.current.checked;
      let r = await fetchWidgetSession(tenantId, { visitorToken, identityToken, identityChecked });
      if (!r.ok && r.code === "POW_REQUIRED" && r.challenge) {
        const nonce = await solvePow(r.challenge, Number(r.difficulty || 3));
        r = await fetchWidgetSession(tenantId, { visitorToken, identityToken, identityChecked, challenge: r.challenge, nonce });
      }
      if (!r.ok) {
        setSessionError(r.error);
        return null;
      }
      setSession(r.data);
      setSessionError(null);
      handoffEnabledRef.current = r.data.humanHandoffEnabled !== false;
      if (!handoffEnabledRef.current) setHandoff(false);
      sessionTokenRef.current = r.data.token;
      applyAssistantPolicy(r.data.assistantPolicy);
      serverSttRef.current = !!r.data.serverStt;
      if (r.data.visitorToken) {
        visitorTokenRef.current = r.data.visitorToken;
        try { localStorage.setItem(visitorStorageKey(tenantId), r.data.visitorToken); } catch {}
      }
      return r.data;
    })().finally(() => {
      initPromiseRef.current = null;
    });
    initPromiseRef.current = pending;
    return pending;
  }, [tenantId, applyAssistantPolicy]);

  const applyIdentityUpdate = useCallback(async (token: string, checked: boolean) => {
    identityRef.current = { token, checked };
    if (!sessionTokenRef.current) return;
    try {
      const res = await fetch("/api/widget/identify", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json", ...csrfHeader() },
        body: JSON.stringify({
          tenantId,
          widgetToken: sessionTokenRef.current,
          visitorToken: visitorTokenRef.current || undefined,
          identityToken: token || "",
          identityChecked: checked === true,
        }),
      });
      const j = (await res.json().catch(() => ({}))) as {
        visitorToken?: string;
        verifiedIdentity?: WidgetSessionInfo["verifiedIdentity"];
      };
      if (res.ok) {
        if (j.visitorToken) {
          visitorTokenRef.current = j.visitorToken;
          try { localStorage.setItem(visitorStorageKey(tenantId), j.visitorToken); } catch {}
        }
        setSession((prev) => (prev ? { ...prev, verifiedIdentity: j.verifiedIdentity || null } : prev));
      }
    } catch {
      /* ignore transient identify errors */
    }
  }, [tenantId]);

  const loadHistory = useCallback(async (cid: string, tok: string, opts?: { initial?: boolean }): Promise<boolean> => {
    try {
      const res = await fetch(`/api/chat/history?tenantId=${encodeURIComponent(tenantId)}&conversationId=${encodeURIComponent(cid)}&trackToken=${encodeURIComponent(tok)}`, { credentials: "include", headers: csrfHeader() });
      if (conversationRef.current.id !== cid) return false; // stale poll after "new chat"
      if (!res.ok) {
        if (res.status === 404) {
          try { localStorage.removeItem(storageKey(tenantId)); } catch {}
          setConversationId(null); setTrackToken(null); setMessages([]);
          conversationRef.current = { id: null, token: null };
          lastSigRef.current = "";
        }
        return false;
      }
      const data = await res.json();
      if (conversationRef.current.id !== cid) return false;
      setHandoff(!!handoffEnabledRef.current && data.status === "handoff");
      if (Array.isArray(data.messages)) {
        const mapped: WidgetMsg[] = data.messages.map((m: any) => ({
          id: m.id, role: m.role === "operator" ? "operator" : m.role === "assistant" ? "assistant" : "user",
          content: m.content, createdAt: m.createdAt,
          confidence: data.showConfidence ? m.confidence : undefined,
          sources: data.showSources ? m.sources : undefined,
          deliveryStatus: m.deliveryStatus,
          actions: Array.isArray(m.actions) && m.actions.length ? m.actions : undefined,
        }));
        const sig = mapped.map((m) => `${m.id}:${m.content.length}:${m.actions?.length || 0}:${m.deliveryStatus || ""}`).join("|");
        if (sig !== lastSigRef.current && !loadingRef.current) {
          lastSigRef.current = sig;
          if (opts?.initial) autoScrollRef.current = "instant";
          setMessages(mapped);
          if (mapped.some((m) => m.role === "user") && !ratedRef.current) setShowFeedback(true);
        }
      }
      return true;
    } catch { return false; }
  }, [tenantId]);

  const loadConversations = useCallback(async (opts: { silent?: boolean } = {}): Promise<WidgetConversation[]> => {
    if (!opts.silent) setHistoryLoading(true);
    if (!opts.silent) setHistoryError(null);
    try {
      const active = conversationRef.current;
      const buildUrl = () => {
        const params = new URLSearchParams({
          tenantId,
          widgetToken: sessionTokenRef.current || "",
          visitorToken: visitorTokenRef.current || "",
        });
        if (active.id && active.token) {
          params.set("claimConversationId", active.id);
          params.set("claimTrackToken", active.token);
        }
        return `/api/widget/conversations?${params.toString()}`;
      };
      const fetchList = () => fetch(buildUrl(), { credentials: "include", headers: csrfHeader(), cache: "no-store" });
      if (!sessionTokenRef.current) await initSession();
      let res = await fetchList();
      if (res.status === 401) {
        const data = await res.clone().json().catch(() => ({}));
        if (data?.code === "WIDGET_TOKEN_INVALID" || data?.code === "VISITOR_TOKEN_INVALID") {
          const refreshed = await initSession();
          if (refreshed) res = await fetchList();
        }
      }
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data?.error || "دریافت گفتگوها ناموفق بود");
      }
      const data = await res.json();
      let list: WidgetConversation[] = [];
      if (Array.isArray(data.conversations)) {
        list = data.conversations
          .map((c: any) => ({
            id: String(c?.id || ""),
            trackToken: String(c?.trackToken || ""),
            title: String(c?.title || "گفتگو"),
            status: String(c?.status || "ai"),
            messageCount: Number(c?.messageCount || 0),
            createdAt: typeof c?.createdAt === "string" ? c.createdAt : undefined,
            updatedAt: typeof c?.updatedAt === "string" ? c.updatedAt : undefined,
          }))
          .filter((c: WidgetConversation) => !!c.id && !!c.trackToken);
        setConversations(list);
      }
      return list;
    } catch (e: any) {
      if (!opts.silent) setHistoryError(e?.message || "دریافت گفتگوها ناموفق بود");
      return [];
    } finally {
      if (!opts.silent) setHistoryLoading(false);
    }
  }, [tenantId, initSession]);

  const persistConversation = useCallback((cid: string, tok: string) => {
    try { localStorage.setItem(storageKey(tenantId), JSON.stringify({ conversationId: cid, trackToken: tok })); } catch {}
  }, [tenantId]);

  useEffect(() => {
    if (!historyOpen) return;
    void loadConversations();
  }, [historyOpen, loadConversations]);

  // Initial boot + restore: localStorage is only a fast hint. The HttpOnly
  // visitor cookie + server conversation list let the widget restore the
  // latest chat even when local data is gone, and keep the chat list synced.
  useEffect(() => {
    let mounted = true;
    setConversationId(null); setTrackToken(null); setMessages([]); setHandoff(false); setRated(false); setShowFeedback(false);
    setConversations([]); setHistoryOpen(false); setHistoryLoading(false); setHistoryError(null); setConversationLoading(false);
    ratedRef.current = false;
    loadingRef.current = false; setLoading(false);
    lastSigRef.current = "";
    conversationRef.current = { id: null, token: null };
    stickRef.current = true;
    autoScrollRef.current = "instant";
    initPromiseRef.current = null;
    pageContextEnabledRef.current = false;
    visitorTokenRef.current = "";
    try { visitorTokenRef.current = localStorage.getItem(visitorStorageKey(tenantId)) || ""; } catch {}
    (async () => {
      const sess = await initSession();
      if (!mounted || !sess) return;
      let restored = false;
      try {
        const saved = localStorage.getItem(storageKey(tenantId));
        if (saved) {
          const parsed = JSON.parse(saved);
          if (parsed?.conversationId && parsed?.trackToken) {
            setConversationId(parsed.conversationId);
            setTrackToken(parsed.trackToken);
            conversationRef.current = { id: parsed.conversationId, token: parsed.trackToken };
            setConversationLoading(true);
            try {
              restored = await loadHistory(parsed.conversationId, parsed.trackToken, { initial: true });
            } finally {
              if (mounted) setConversationLoading(false);
            }
          }
        }
      } catch {}
      const list = await loadConversations({ silent: true });
      if (!mounted || restored || !list.length) return;
      // Local storage was empty/stale (or its conversation vanished): fall back
      // to the newest conversation owned by this visitor on the server.
      const latest = list[0];
      setConversationId(latest.id);
      setTrackToken(latest.trackToken);
      conversationRef.current = { id: latest.id, token: latest.trackToken };
      persistConversation(latest.id, latest.trackToken);
      setConversationLoading(true);
      try { await loadHistory(latest.id, latest.trackToken, { initial: true }); } finally { if (mounted) setConversationLoading(false); }
    })();
    return () => { mounted = false; };
  }, [tenantId, initSession, loadHistory, loadConversations, persistConversation]);

  // Keep the chat list fresh from the server while the widget is open.
  useEffect(() => {
    if (!open || !session) return;
    const timer = setInterval(() => {
      if (!loadingRef.current) void loadConversations({ silent: true });
    }, 15000);
    return () => clearInterval(timer);
  }, [open, session, loadConversations]);

  // Smart auto-scroll: initial/restored history jumps instantly; sending a
  // message scrolls smoothly; streaming pins only when already at bottom.
  useEffect(() => {
    if (!open) return;
    const el = scrollRef.current;
    if (!el) return;
    const last = messages[messages.length - 1];
    const sig = `${messages.length}:${last?.id || ""}:${last?.content.length || 0}:${loading ? 1 : 0}`;
    const mode = autoScrollRef.current;
    autoScrollRef.current = null;
    if (mode) {
      el.scrollTo({ top: el.scrollHeight, behavior: mode });
      lastScrollSigRef.current = sig;
      return;
    }
    if (sig !== lastScrollSigRef.current) {
      lastScrollSigRef.current = sig;
      if (stickRef.current) el.scrollTop = el.scrollHeight;
      else if (messages.length > 0) setShowJump(true);
    }
  }, [messages, loading, open]);

  const onMessagesScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    const near = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
    stickRef.current = near;
    if (near) setShowJump(false);
  };
  const jumpToLatest = () => {
    const el = scrollRef.current;
    if (!el) return;
    stickRef.current = true;
    setShowJump(false);
    el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
  };

  // Poll server history for operator replies (silently; no scroll/skeleton).
  useEffect(() => {
    if (!open || !conversationId || !trackToken) return;
    const timer = setInterval(() => { loadHistory(conversationId, trackToken); }, 4000);
    return () => clearInterval(timer);
  }, [open, conversationId, trackToken, loadHistory]);

  // ── Page assistant: TTS, notices, host bridge, action loop ──────────────
  const assistantNoticeRef = useRef<AssistantNoticeState | null>(null);
  useEffect(() => { assistantNoticeRef.current = assistantNotice; }, [assistantNotice]);

  const showNotice = useCallback((notice: AssistantNoticeState) => setAssistantNotice(notice), []);
  const dismissNotice = useCallback(() => setAssistantNotice(null), []);

  const clearTtsWatchdog = useCallback(() => {
    if (ttsWatchdogRef.current !== null) {
      window.clearTimeout(ttsWatchdogRef.current);
      ttsWatchdogRef.current = null;
    }
  }, []);

  const stopSpeaking = useCallback(() => {
    speakSeqRef.current += 1;
    clearTtsWatchdog();
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      try { window.speechSynthesis.cancel(); } catch {}
    }
    if (hfPhaseRef.current === "speaking") setPhase("idle");
  }, [clearTtsWatchdog, setPhase]);

  const unlockSpeechSynthesis = useCallback(() => {
    if (typeof window === "undefined" || !("speechSynthesis" in window) || typeof SpeechSynthesisUtterance === "undefined") return;
    try {
      if (window.speechSynthesis.speaking || window.speechSynthesis.pending) return;
      const warmup = new SpeechSynthesisUtterance("");
      warmup.volume = 0;
      window.speechSynthesis.speak(warmup);
    } catch {}
  }, []);

  const speakReply = useCallback((text: string, requestedLang?: string, fallbackMessage = ""): boolean => {
    const clean = toSpeechText(text);
    if (!clean) return false;
    if (typeof window === "undefined" || !("speechSynthesis" in window) || typeof SpeechSynthesisUtterance === "undefined") {
      if (hfPhaseRef.current === "speaking") setPhase("idle");
      if (fallbackMessage) showNotice({ message: fallbackMessage, tone: "info" });
      return false;
    }
    try { window.speechSynthesis.cancel(); } catch {}
    clearTtsWatchdog();
    const seq = ++speakSeqRef.current;
    const lang = normalizeSpeechLang(requestedLang || dictationLanguage, dictationLanguage);
    const utterance = new SpeechSynthesisUtterance(clean);
    utterance.lang = lang;
    utterance.rate = 1;
    utterance.pitch = 1;
    utterance.volume = 1;
    try {
      const voices = window.speechSynthesis.getVoices?.() ?? [];
      const target = lang.toLowerCase();
      const base = target.split("-")[0];
      const match = voices.find((v) => (v.lang || "").replace("_", "-").toLowerCase() === target)
        || voices.find((v) => (v.lang || "").replace("_", "-").toLowerCase().split("-")[0] === base);
      if (match) utterance.voice = match;
    } catch {}
    setPhase("speaking");
    const finish = () => {
      if (speakSeqRef.current !== seq) return;
      clearTtsWatchdog();
      if (hfPhaseRef.current === "speaking") setPhase("idle");
    };
    utterance.onend = finish;
    utterance.onerror = (event) => {
      if (speakSeqRef.current !== seq) return;
      const reason = (event as SpeechSynthesisErrorEvent).error;
      finish();
      if (reason !== "interrupted" && reason !== "canceled" && fallbackMessage) {
        showNotice({ message: fallbackMessage, tone: "info" });
      }
    };
    const watchdogMs = Math.min(90000, Math.max(15000, clean.length * 110));
    ttsWatchdogRef.current = window.setTimeout(finish, watchdogMs);
    try {
      window.speechSynthesis.speak(utterance);
      return true;
    } catch {
      finish();
      if (fallbackMessage) showNotice({ message: fallbackMessage, tone: "info" });
      return false;
    }
  }, [clearTtsWatchdog, dictationLanguage, setPhase, showNotice]);

  const handleUndoNotice = useCallback(async () => {
    const undo = assistantNoticeRef.current?.undo;
    if (!undo) return;
    try {
      await undo();
      showNotice({ message: "اقدام برگردانده شد.", tone: "info" });
    } catch (e) {
      showNotice({ message: e instanceof Error ? e.message : "بازگردانی اقدام ناموفق بود.", tone: "error" });
    }
  }, [showNotice]);

  const askConfirmation = useCallback((message: string): Promise<boolean> => {
    return new Promise<boolean>((resolve) => {
      confirmResolverRef.current = resolve;
      setPendingConfirmation({ message });
    });
  }, []);

  const resolveConfirmation = useCallback((confirmed: boolean) => {
    const resolver = confirmResolverRef.current;
    confirmResolverRef.current = null;
    setPendingConfirmation(null);
    resolver?.(confirmed);
  }, []);

  const requestHostResponse = useCallback(<T,>(
    type: string,
    payload: Record<string, unknown>,
    map: Map<string, { resolve: (v: T) => void; timer: number }>,
    timeoutMs = 2500,
  ): Promise<T> => {
    return new Promise<T>((resolve, reject) => {
      if (typeof window === "undefined" || window.parent === window) { reject(new Error("no-host")); return; }
      const requestId = `${type}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const timer = window.setTimeout(() => {
        map.delete(requestId);
        reject(new Error("مهلت پاسخ صفحه میزبان تمام شد."));
      }, timeoutMs);
      map.set(requestId, {
        resolve: (value: T) => {
          window.clearTimeout(timer);
          map.delete(requestId);
          resolve(value);
        },
        timer,
      });
      try {
        window.parent.postMessage({ type, requestId, ...payload }, "*");
      } catch (e) {
        window.clearTimeout(timer);
        map.delete(requestId);
        reject(e instanceof Error ? e : new Error("ارتباط با صفحه میزبان ناموفق بود."));
      }
    });
  }, []);

  const requestAssistantSnapshot = useCallback(async (): Promise<AssistantDomSnapshot | null> => {
    const policy = assistantPolicyRef.current;
    if (!policy.actionsEnabled || disablePageContext) return null;
    if (inIframe) {
      try {
        const snap = await requestHostResponse<AssistantDomSnapshot | null>(
          "assistant:snapshot-request", {}, snapshotReqRef.current as any, 2500,
        );
        return snap || null;
      } catch {
        return null;
      }
    }
    try {
      return captureDomSnapshot({
        maxHtmlChars: policy.maxSnapshotChars,
        maxTextChars: policy.maxTextChars,
        visibleOnly: policy.visibleOnly,
      });
    } catch {
      return null;
    }
  }, [inIframe, disablePageContext, requestHostResponse]);

  const executeAssistantAction = useCallback(async (plan: AssistantActionPlan): Promise<{
    ok: boolean; summary: string; error?: string; output?: string; undo?: () => Promise<void>;
  }> => {
    const policy = assistantPolicyRef.current;
    if (!policy.actionsEnabled || disablePageContext) {
      return { ok: false, summary: plan.summary, error: "اقدامات صفحه غیرفعال است." };
    }
    if (inIframe) {
      try {
        const result = await requestHostResponse<any>(
          "assistant:action-execute",
          { plan },
          actionReqRef.current as any,
          Math.max(4000, policy.timeoutMs + 4000),
        );
        if (!result || !result.ok) {
          return { ok: false, summary: (result && result.summary) || plan.summary, error: (result && result.error) || "اقدام ناموفق بود." };
        }
        const undo = result.hasUndo && result.undoId
          ? async () => {
              const u = await requestHostResponse<{ ok: boolean; error?: string }>(
                "assistant:action-undo", { undoId: result.undoId }, undoReqRef.current as any, 5000,
              );
              if (!u || !u.ok) throw new Error((u && u.error) || "بازگردانی ناموفق بود.");
            }
          : undefined;
        return { ok: true, summary: result.summary || plan.summary, output: result.output, undo };
      } catch (e) {
        return { ok: false, summary: plan.summary, error: e instanceof Error ? e.message : "ارتباط با صفحه میزبان ناموفق بود." };
      }
    }
    const outcome = await executeDomActionPlan(plan, { allowHtmlEdits: policy.allowHtmlEdits, timeoutMs: policy.timeoutMs });
    return { ok: outcome.ok, summary: outcome.summary, error: outcome.error, output: outcome.output, undo: outcome.ok ? outcome.undo : undefined };
  }, [inIframe, disablePageContext, requestHostResponse]);

  const commitAssistantText = useCallback(async (assistantText: string): Promise<{ conversationId?: string; trackToken?: string; answer: string }> => {
    if (!sessionTokenRef.current) await initSession();
    const cid = conversationRef.current.id;
    const tok = conversationRef.current.token;
    if (!cid || !tok) throw new Error("گفتگو یافت نشد.");
    const res = await fetch("/api/chat", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json", ...csrfHeader() },
      body: JSON.stringify({
        tenantId,
        conversationId: cid,
        trackToken: tok,
        widgetToken: sessionTokenRef.current,
        visitorToken: visitorTokenRef.current || undefined,
        commit: { assistantText },
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data?.error || "ذخیره پاسخ ناموفق بود.");
    if (data.conversationId) { setConversationId(data.conversationId); conversationRef.current.id = data.conversationId; }
    if (data.trackToken) { setTrackToken(data.trackToken); conversationRef.current.token = data.trackToken; }
    if (data.conversationId && data.trackToken) persistConversation(data.conversationId, data.trackToken);
    return {
      conversationId: data.conversationId,
      trackToken: data.trackToken,
      answer: typeof data.answer === "string" && data.answer.trim() ? data.answer.trim() : assistantText || "انجام شد.",
    };
  }, [tenantId, initSession]);

  const postAssistantContinuation = useCallback(async (
    previousSteps: AssistantStepResult[],
    snapshot: AssistantDomSnapshot | null,
    voiceMode: boolean,
  ): Promise<any> => {
    if (!sessionTokenRef.current) await initSession();
    const cid = conversationRef.current.id;
    const tok = conversationRef.current.token;
    if (!cid || !tok) throw new Error("گفتگو یافت نشد.");
    const res = await fetch("/api/chat", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json", ...csrfHeader() },
      body: JSON.stringify({
        tenantId,
        conversationId: cid,
        trackToken: tok,
        widgetToken: sessionTokenRef.current,
        visitorToken: visitorTokenRef.current || undefined,
        message: "",
        assistant: { continuation: { previousSteps }, snapshot, voiceMode },
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data?.error || "ادامه اقدام ناموفق بود.");
    if (data.assistantPolicy) applyAssistantPolicy(data.assistantPolicy);
    return data;
  }, [tenantId, initSession, applyAssistantPolicy]);

  const postPageSnapshot = useCallback(async (
    snapshot: AssistantDomSnapshot | null,
    voiceMode: boolean,
    toolCallId?: string,
  ): Promise<any> => {
    if (!sessionTokenRef.current) await initSession();
    const cid = conversationRef.current.id;
    const tok = conversationRef.current.token;
    if (!cid || !tok) throw new Error("گفتگو یافت نشد.");
    const res = await fetch("/api/chat", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json", ...csrfHeader() },
      body: JSON.stringify({
        tenantId,
        conversationId: cid,
        trackToken: tok,
        widgetToken: sessionTokenRef.current,
        visitorToken: visitorTokenRef.current || undefined,
        message: "",
        assistant: {
          snapshot,
          toolResult: { name: "request_visible_page", toolCallId: toolCallId || "" },
          voiceMode,
        },
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data?.error || "بررسی صفحه ناموفق بود.");
    if (data.assistantPolicy) applyAssistantPolicy(data.assistantPolicy);
    return data;
  }, [tenantId, initSession, applyAssistantPolicy]);

  const handleAssistantActionLoop = useCallback(async (
    firstPayload: any,
    optimistic: WidgetMsg | null,
    streamingId: string,
    voiceMode: boolean,
  ) => {
    let payload = firstPayload;
    const steps: AssistantStepResult[] = [];
    const undoStack: Array<() => Promise<void>> = [];
    let finalText = "";
    let spokenReply = "";
    let spokenLanguage = "";
    const syncConversation = (data: any) => {
      if (data?.conversationId) { setConversationId(data.conversationId); conversationRef.current.id = data.conversationId; }
      if (data?.trackToken) { setTrackToken(data.trackToken); conversationRef.current.token = data.trackToken; }
      if (data?.conversationId && data?.trackToken) {
        persistConversation(data.conversationId, data.trackToken);
        void loadConversations();
      }
    };
    const combinedUndo = () => {
      if (!undoStack.length) return undefined;
      return async () => {
        for (const u of [...undoStack].reverse()) {
          try { await u(); } catch {}
        }
      };
    };
    setMessages((m) => m.filter((x) => x.id !== streamingId));
    syncConversation(payload);
    try {
      while (true) {
        if (payload.assistantPolicy) applyAssistantPolicy(payload.assistantPolicy);
        const action: AssistantActionPlan | null = payload.assistantAction || null;
        const reply = typeof payload.reply === "string" ? payload.reply.trim() : "";
        const summary = typeof payload.summary === "string" ? payload.summary.trim() : "";
        const lang = typeof payload.replyLanguage === "string" ? payload.replyLanguage.trim() : "";
        if (!action) {
          finalText = reply || summary || "انجام شد.";
          spokenReply = reply;
          spokenLanguage = lang;
          break;
        }
        if (action.requiresConfirmation) {
          const confirmMessage = action.confirmationMessage || `تأیید اقدام: ${action.summary}`;
          if (voiceMode) {
            stopSpeaking();
            speakReply(confirmMessage, lang || undefined, "");
          }
          const confirmed = await askConfirmation(confirmMessage);
          if (voiceMode) stopSpeaking();
          if (!confirmed) {
            finalText = `اقدام لغو شد: ${action.summary}`;
            showNotice({ message: finalText, tone: "info" });
            break;
          }
          if (voiceMode) setPhase("thinking");
        }
        setBusyLabel("در حال اجرای اقدام…");
        const outcome = await executeAssistantAction(action);
        steps.push({
          summary: outcome.summary || action.summary,
          ok: outcome.ok,
          ...(outcome.error ? { error: outcome.error.slice(0, 500) } : {}),
          ...(outcome.output ? { output: outcome.output.slice(0, 500) } : {}),
        });
        if (outcome.ok && outcome.undo) undoStack.push(outcome.undo);
        const undo = combinedUndo();
        const maxTurns = Math.max(1, assistantPolicyRef.current.maxActionsPerTurn || 4);
        if (outcome.ok && action.done !== false) {
          const noticeSummary = summary || outcome.summary || action.summary;
          showNotice({ message: noticeSummary, tone: "action", canUndo: !!undo, undo });
          finalText = reply || noticeSummary || "انجام شد.";
          spokenReply = reply;
          spokenLanguage = lang;
          break;
        }
        if (!outcome.ok && steps.length >= maxTurns) {
          finalText = `اقدام کامل نشد: ${outcome.error || "خطای نامشخص"}`;
          showNotice({ message: finalText, tone: "error", canUndo: !!undo, undo });
          break;
        }
        if (steps.length >= maxTurns) {
          const fallbackSummary = summary || action.summary || "اقدام انجام شد.";
          showNotice({
            message: fallbackSummary,
            tone: outcome.ok ? "action" : "error",
            canUndo: outcome.ok && !!undo,
            undo: outcome.ok ? undo : undefined,
          });
          finalText = reply || fallbackSummary;
          spokenReply = reply;
          spokenLanguage = lang;
          break;
        }
        setBusyLabel("در حال بررسی صفحه…");
        const snapshot = await requestAssistantSnapshot();
        payload = await postAssistantContinuation(steps, snapshot, voiceMode);
        syncConversation(payload);
      }
      setBusyLabel("");
      let finalAnswer = finalText || "انجام شد.";
      try {
        const committed = await commitAssistantText(finalAnswer);
        finalAnswer = committed.answer;
        syncConversation({ conversationId: committed.conversationId, trackToken: committed.trackToken });
      } catch (e) {
        toast.error(e instanceof Error ? e.message : "ذخیره پاسخ ناموفق بود.");
      }
      emitAvatarCue({ text: finalAnswer.slice(0, 900), mood: "happy" });
      setMessages((m) => [
        ...m.filter((x) => x.id !== streamingId),
        { id: `action-reply-${Date.now()}`, role: "assistant", content: finalAnswer, createdAt: new Date().toISOString() },
      ]);
      if (voiceMode && assistantPolicyRef.current.voiceReadAloudEnabled && spokenReply) {
        speakReply(spokenReply, spokenLanguage || undefined);
      }
      const latestCid = conversationRef.current.id;
      const latestTok = conversationRef.current.token;
      if (latestCid && latestTok) {
        setTimeout(() => {
          if (conversationRef.current.id === latestCid) void loadHistory(latestCid, latestTok);
        }, 350);
      }
      setShowFeedback(true);
      setHandoff(false);
    } catch (e) {
      const message = e instanceof Error ? e.message : "اقدام ناموفق بود.";
      const undo = combinedUndo();
      showNotice({ message, tone: "error", canUndo: !!undo, undo });
      setMessages((m) => m.filter((x) => x.id !== streamingId && x.id !== optimistic?.id));
      if (voiceMode) {
        stopSpeaking();
        speakReply("نتوانستم این اقدام را کامل کنم.", dictationLanguage, "");
      } else {
        toast.error(message);
      }
    } finally {
      setPhase("idle");
      setBusyLabel("");
    }
  }, [
    applyAssistantPolicy, askConfirmation, commitAssistantText, dictationLanguage, executeAssistantAction,
    loadConversations, loadHistory, postAssistantContinuation, requestAssistantSnapshot, setPhase, showNotice,
    speakReply, stopSpeaking, emitAvatarCue,
  ]);

  const finishReply = useCallback(async (initialReply: ChatResponse, optimistic: WidgetMsg | null, streamingId: string, voiceMode = false) => {
    let reply = initialReply;
    let extra = reply as ChatResponse & AssistantActionEnvelope;
    if (extra.assistantPolicy) applyAssistantPolicy(extra.assistantPolicy);

    // Native tool-call routing: the model asked for the visible page DOM.
    if (extra.assistantToolCall?.name === "request_visible_page" && !disablePageContext) {
      const cid0 = reply.conversationId;
      const tok0 = reply.trackToken || conversationRef.current.token || "";
      if (cid0) { setConversationId(cid0); conversationRef.current.id = cid0; }
      if (tok0) { setTrackToken(tok0); conversationRef.current.token = tok0; }
      if (cid0 && tok0) {
        persistConversation(cid0, tok0);
        void loadConversations();
      }
      setBusyLabel("در حال بررسی صفحه…");
      try {
        const snapshot = await requestAssistantSnapshot();
        const toolReply = await postPageSnapshot(snapshot, voiceMode, extra.assistantToolCall.id);
        setBusyLabel("");
        if (toolReply?.assistantPolicy) applyAssistantPolicy(toolReply.assistantPolicy);
        if (toolReply?.assistantAction && !disablePageContext) {
          await handleAssistantActionLoop(toolReply, optimistic, streamingId, voiceMode);
          return;
        }
        reply = toolReply as ChatResponse;
        extra = reply as ChatResponse & AssistantActionEnvelope;
      } catch (e) {
        setBusyLabel("");
        throw e;
      }
    }

    if (extra.assistantAction && !disablePageContext) {
      await handleAssistantActionLoop(extra, optimistic, streamingId, voiceMode);
      return;
    }
    const newCid = reply.conversationId;
    const newTok = reply.trackToken || conversationRef.current.token || "";
    if (newCid) { setConversationId(newCid); conversationRef.current.id = newCid; }
    if (newTok) { setTrackToken(newTok); conversationRef.current.token = newTok; }
    if (newCid && newTok) {
      persistConversation(newCid, newTok);
      void loadConversations();
    }
    const replyText = typeof reply.reply === "string" ? reply.reply : "";
    const finalMsg: WidgetMsg | null = replyText
      ? {
          id: `reply-${Date.now()}`,
          role: "assistant",
          content: replyText,
          confidence: reply.confidence,
          sources: reply.sources,
          actions: Array.isArray(reply.actions) && reply.actions.length ? reply.actions : undefined,
          createdAt: new Date().toISOString(),
        }
      : null;
    setMessages((m) => {
      const withoutStreaming = m.filter((x) => x.id !== streamingId);
      if (finalMsg) {
        const msg = finalMsg;
        if (withoutStreaming.some((x) => x.id === msg.id)) return withoutStreaming;
        if (optimistic && !withoutStreaming.some((x) => x.id === optimistic.id)) return [...withoutStreaming, msg];
        // If streaming bubble existed, replace its content in place to avoid duplicate assistant bubble
        if (m.some((x) => x.id === streamingId)) {
          return m.map((x) => x.id === streamingId ? msg : x);
        }
        return [...withoutStreaming, msg];
      }
      // Operator handoff: message is queued for the operator, no AI bubble.
      if (optimistic && !withoutStreaming.some((x) => x.id === optimistic.id)) {
        return [...withoutStreaming, optimistic];
      }
      return withoutStreaming;
    });
    setHandoff(!!reply.handoff && handoffEnabledRef.current);
    if (reply.leadCaptured) toast.success("اطلاعات شما ثبت شد، به‌زودی تماس می‌گیریم.");
    if (reply.bookingCreated) toast.success(`${reply.bookingCreated.label} شما ثبت شد ✓`);
    if (newCid && newTok) setTimeout(() => {
      if (conversationRef.current.id === newCid) loadHistory(newCid, newTok);
    }, 350);
    setShowFeedback(true);
    const avatarCue: AvatarCue = {};
    if (replyText) avatarCue.text = replyText.slice(0, 900);
    if (extra.assistantAvatar?.action) avatarCue.action = extra.assistantAvatar.action;
    if (extra.assistantAvatar?.mood) avatarCue.mood = extra.assistantAvatar.mood;
    else if (reply.handoff) avatarCue.mood = "sad";
    if (avatarCue.text || avatarCue.action || avatarCue.mood) emitAvatarCue(avatarCue);
    if (voiceMode && replyText && !reply.handoff && assistantPolicyRef.current.voiceReadAloudEnabled) {
      speakReply(replyText, extra.replyLanguage || undefined, "خواندن پاسخ با صدای بلند در این مرورگر در دسترس نیست.");
    }
  }, [loadHistory, loadConversations, applyAssistantPolicy, disablePageContext, handleAssistantActionLoop, requestAssistantSnapshot, postPageSnapshot, speakReply, emitAvatarCue, setBusyLabel]);

  const startNewChat = useCallback(() => {
    if (loadingRef.current) return;
    try { localStorage.removeItem(storageKey(tenantId)); } catch {}
    conversationRef.current = { id: null, token: null };
    lastSigRef.current = "";
    lastScrollSigRef.current = "";
    ratedRef.current = false;
    stickRef.current = true;
    autoScrollRef.current = "instant";
    setConversationId(null); setTrackToken(null); setMessages([]);
    setHandoff(false); setRated(false); setShowFeedback(false); setInput(""); setShowJump(false);
    setHistoryOpen(false);
    setConversationLoading(false);
    setAssistantNotice(null);
    setPendingConfirmation(null);
    setHfTranscript("");
    setPhase("idle");
    stopSpeaking();
    // Refresh session quietly so new FAQ buttons / start flow become visible.
    void initSession();
  }, [tenantId, initSession, setPhase, stopSpeaking]);

  const openConversation = useCallback(async (conv: WidgetConversation) => {
    if (loadingRef.current) return;
    setHistoryOpen(false);
    if (conversationRef.current.id === conv.id) return;
    const token = conv.trackToken || "";
    if (!token) {
      toast.error("این گفتگو قابل بازیابی نیست");
      return;
    }
    conversationRef.current = { id: conv.id, token };
    setConversationId(conv.id);
    setTrackToken(token);
    persistConversation(conv.id, token);
    lastSigRef.current = "";
    lastScrollSigRef.current = "";
    ratedRef.current = false;
    stickRef.current = true;
    autoScrollRef.current = "instant";
    setRated(false);
    setShowFeedback(false);
    setShowJump(false);
    setHandoff(!!handoffEnabledRef.current && conv.status === "handoff");
    setMessages([]);
    setConversationLoading(true);
    try {
      await loadHistory(conv.id, token, { initial: true });
    } finally {
      setConversationLoading(false);
    }
  }, [loadHistory]);

  const sendText = useCallback(async (raw: string, opts: { voice?: boolean } = {}) => {
    const text = raw.trim();
    if (!text || loadingRef.current || conversationLoading || activeRunRef.current) return;
    const voiceMode = !!opts.voice;
    voiceTurnRef.current = voiceMode;
    activeRunRef.current = true;
    setInput("");
    const optimistic: WidgetMsg = { id: `local-${Date.now()}`, role: "user", content: text, createdAt: new Date().toISOString() };
    const streamingId = `stream-${Date.now()}`;
    stickRef.current = true;
    autoScrollRef.current = "smooth";
    setShowJump(false);
    setMessages((m) => [...m, optimistic]);
    setBusy(true);
    if (voiceMode) setPhase("thinking");
    const clientMessageId = typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
    const cid = conversationRef.current.id;
    const tok = conversationRef.current.token;
    if (!sessionTokenRef.current) await initSession();
    const pageContext = await getPageContext().catch(() => null);
    const activePolicy = assistantPolicyRef.current;
    const assistantActive = !disablePageContext && (activePolicy.actionsEnabled || activePolicy.voiceInputEnabled || activePolicy.voiceReadAloudEnabled);
    let assistantPayload: Record<string, unknown> | undefined;
    if (assistantActive) {
      // No DOM snapshot is captured initially. The model decides via the
      // request_visible_page tool call whether it needs the visible page DOM.
      assistantPayload = { voiceMode };
    }

    const cleanupFailure = (msg: string) => {
      setInput((prev) => (prev ? prev : text));
      setMessages((m) => m.filter((x) => x.id !== optimistic.id && x.id !== streamingId));
      if (voiceMode) {
        setPhase("idle");
        showNotice({ message: msg, tone: "error" });
      }
      toast.error(msg);
    };

    try {
      const openStream = async () => {
        const res = await fetch("/api/chat/stream", {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json", ...csrfHeader() },
          body: JSON.stringify({
            tenantId, conversationId: cid, trackToken: tok, message: text, clientMessageId,
            widgetToken: sessionTokenRef.current, visitorToken: visitorTokenRef.current || undefined,
            ...(pageContext ? { pageContext } : {}),
            ...(assistantPayload ? { assistant: assistantPayload } : {}),
          }),
        });
        return res;
      };
      let res = await openStream();
      if (res.status === 401) {
        const d = await res.clone().json().catch(() => ({}));
        if (d?.code === "WIDGET_TOKEN_INVALID") {
          await initSession();
          res = await openStream();
        }
      }
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        const msg = res.status === 503
          ? (d?.error || "سرویس پاسخ‌گویی هوشمند موقتاً در دسترس نیست. لطفاً کمی بعد دوباره تلاش کنید.")
          : (d?.error || "ارسال پیام ناموفق بود. لطفاً دوباره تلاش کنید.");
        cleanupFailure(msg);
        return;
      }

      const contentType = res.headers.get("content-type") || "";
      if (!contentType.includes("text/event-stream")) {
        // Defensive fallback for JSON response
        const reply: ChatResponse & AssistantActionEnvelope = await res.json();
        await finishReply(reply, optimistic, streamingId, voiceMode);
        return;
      }

      const reader = res.body?.getReader();
      if (!reader) { cleanupFailure("ارسال پیام ناموفق بود. لطفاً دوباره تلاش کنید."); return; }
      const decoder = new TextDecoder();
      let buffer = "";
      let streamStarted = false;
      let finished = false;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        let sep: number;
        while ((sep = buffer.indexOf("\n\n")) >= 0) {
          const block = buffer.slice(0, sep);
          buffer = buffer.slice(sep + 2);
          let eventName = "message";
          let dataStr = "";
          for (const line of block.split("\n")) {
            if (line.startsWith("event:")) eventName = line.slice(6).trim();
            else if (line.startsWith("data:")) dataStr += line.slice(5).trim();
          }
          if (!dataStr) continue;
          let payload: any;
          try { payload = JSON.parse(dataStr); } catch { continue; }
          if (eventName === "delta") {
            if (!streamStarted) {
              streamStarted = true;
              setMessages((m) => [...m, { id: streamingId, role: "assistant", content: "", createdAt: new Date().toISOString() }]);
            }
            setMessages((m) => m.map((x) => x.id === streamingId ? { ...x, content: x.content + String(payload.text || "") } : x));
          } else if (eventName === "meta") {
            if (payload.conversationId) { setConversationId(payload.conversationId); conversationRef.current.id = payload.conversationId; }
            if (payload.trackToken) { setTrackToken(payload.trackToken); conversationRef.current.token = payload.trackToken; }
            if (payload.conversationId && payload.trackToken) persistConversation(payload.conversationId, payload.trackToken);
            if (payload.handoff !== undefined) setHandoff(!!payload.handoff && handoffEnabledRef.current);
            if (payload.assistantPolicy) applyAssistantPolicy(payload.assistantPolicy);
          } else if (eventName === "done") {
            finished = true;
            await finishReply(payload, optimistic, streamingId, voiceMode);
          } else if (eventName === "error") {
            const msg = payload?.status === 503
              ? (payload?.body?.error || "سرویس پاسخ‌گویی هوشمند موقتاً در دسترس نیست. لطفاً کمی بعد دوباره تلاش کنید.")
              : (payload?.body?.error || "ارسال پیام ناموفق بود. لطفاً دوباره تلاش کنید.");
            cleanupFailure(msg);
            return;
          }
        }
      }
      if (!finished) cleanupFailure("پاسخ ناقص دریافت شد. لطفاً دوباره تلاش کنید.");
    } catch {
      cleanupFailure("ارتباط با سرور برقرار نشد. لطفاً دوباره تلاش کنید.");
    } finally {
      activeRunRef.current = false;
      setBusy(false);
      setBusyLabel("");
      if (hfPhaseRef.current === "thinking" || hfPhaseRef.current === "transcribing") setPhase("idle");
    }
  }, [tenantId, initSession, getPageContext, finishReply, setBusy, conversationLoading, applyAssistantPolicy, disablePageContext, requestAssistantSnapshot, setPhase, showNotice]);

  const sendAction = useCallback(async (action: ChatAction) => {
    if (loadingRef.current || conversationLoading) return;
    if (action.kind === "handoff" && !handoffEnabledRef.current) return;
    if (action.kind === "send") {
      await sendText(action.sendText || action.label);
      return;
    }
    const label = action.kind === "handoff" ? "درخواست اتصال به اپراتور" : action.label;
    const optimistic: WidgetMsg = { id: `local-${Date.now()}`, role: "user", content: label, createdAt: new Date().toISOString() };
    setInput("");
    stickRef.current = true;
    autoScrollRef.current = "smooth";
    setShowJump(false);
    setMessages((m) => [...m, optimistic]);
    setBusy(true);
    const clientMessageId = typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
    const cid = conversationRef.current.id;
    const tok = conversationRef.current.token;
    if (!sessionTokenRef.current) await initSession();

    const cleanupFailure = (msg: string) => {
      setMessages((m) => m.filter((x) => x.id !== optimistic.id));
      toast.error(msg);
    };

    try {
      const postAction = async () => fetch("/api/chat", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json", ...csrfHeader() },
        body: JSON.stringify({
          tenantId,
          conversationId: cid,
          trackToken: tok,
          widgetToken: sessionTokenRef.current,
          visitorToken: visitorTokenRef.current || undefined,
          clientMessageId,
          action: { kind: action.kind, flowId: action.flowId, nodeId: action.nodeId, optionId: action.optionId, faqId: action.faqId },
        }),
      });
      let res = await postAction();
      if (res.status === 401) {
        const d = await res.clone().json().catch(() => ({}));
        if (d?.code === "WIDGET_TOKEN_INVALID") {
          await initSession();
          res = await postAction();
        }
      }
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        cleanupFailure(d?.error || "ارسال پیام ناموفق بود. لطفاً دوباره تلاش کنید.");
        return;
      }
      const reply: ChatResponse = await res.json();
      await finishReply(reply, optimistic, "");
    } catch {
      cleanupFailure("ارتباط با سرور برقرار نشد. لطفاً دوباره تلاش کنید.");
    } finally {
      setBusy(false);
    }
  }, [tenantId, initSession, finishReply, sendText, setBusy, conversationLoading]);

  const handleAction = useCallback((action: ChatAction) => {
    if (action.kind === "send") void sendText(action.sendText || action.label);
    else void sendAction(action);
  }, [sendAction, sendText]);

  const send = useCallback(() => sendText(input), [input, sendText]);

  const submitFeedback = async (rating: number) => {
    if (!conversationId || !trackToken) return;
    try {
      await api("/api/chat/feedback", { method: "POST", body: JSON.stringify({ tenantId, conversationId, trackToken, rating }) });
      setRated(true);
      ratedRef.current = true;
      setShowFeedback(false);
      toast.success("ممنون از بازخورد شما!");
    } catch { toast.error("ثبت بازخورد ناموفق بود"); }
  };

  const onFilePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    e.target.value = "";
    if (f.size > 2 * 1024 * 1024) { toast.error("حداکثر حجم فایل ۲ مگابایت"); return; }
    const name = f.name.toLowerCase();
    if (name.endsWith(".txt") || name.endsWith(".csv") || name.endsWith(".json")) {
      try {
        const text = await f.text();
        setInput((prev) => (prev + (prev ? "\n" : "") + text.slice(0, 2000)).slice(0, 2000));
        toast.success(`محتوای ${f.name} به پیام افزوده شد`);
      } catch { toast.error("خواندن فایل ممکن نشد"); }
    } else toast.error("در این بخش فقط فایل‌های متنی (txt/csv/json) پذیرفته می‌شوند");
  };

  const toggleVoice = () => {
    setVoiceError(null);
    if (inputDictation.listening) { inputDictation.stop(); return; }
    if (!inputDictation.supported) {
      setVoiceError("دیکته مرورگر در این مرورگر پشتیبانی نمی‌شود. برای گفتگوی صوتی، دکمه شناور را نگه دارید یا از Chrome/Edge استفاده کنید.");
      return;
    }
    inputDictation.start();
  };

  // ── Push-to-talk (host loader gesture / floating button hold / parent bridge) ──
  const sendTextAutoRef = useRef<(text: string, opts?: { voice?: boolean }) => void>(() => {});
  useEffect(() => {
    sendTextAutoRef.current = (text, opts) => { void sendText(text, opts); };
  }, [sendText]);

  const clearPttStopWatchdog = useCallback(() => {
    if (pttStopWatchdogRef.current !== null) {
      window.clearTimeout(pttStopWatchdogRef.current);
      pttStopWatchdogRef.current = null;
    }
  }, []);

  const handlePttFinal = useCallback((text: string) => {
    clearPttStopWatchdog();
    pttHeldRef.current = false;
    const clean = text.trim();
    setPhase("idle");
    if (!clean) {
      setHfTranscript("");
      showNotice({ message: "صدایی تشخیص داده نشد. دکمه را نگه دارید، صحبت کنید و رها کنید.", tone: "error" });
      return;
    }
    if (loadingRef.current || activeRunRef.current) {
      setHfTranscript(clean);
      showNotice({ message: "لطفاً تا پایان پاسخ فعلی صبر کنید.", tone: "info" });
      return;
    }
    setHfTranscript(clean);
    sendTextAutoRef.current(clean, { voice: true });
  }, [setPhase, showNotice, clearPttStopWatchdog]);

  const handlePttError = useCallback((message: string) => {
    clearPttStopWatchdog();
    pttHeldRef.current = false;
    pttModeRef.current = "idle";
    setPhase("idle");
    setHfTranscript("");
    showNotice({ message, tone: "error" });
  }, [setPhase, showNotice, clearPttStopWatchdog]);

  useEffect(() => {
    pttFinalRef.current = handlePttFinal;
    pttErrorRef.current = handlePttError;
  }, [handlePttFinal, handlePttError]);

  const transcribeRecording = useCallback(async (blob: Blob, durationSec: number) => {
    setPhase("transcribing");
    try {
      if (!sessionTokenRef.current) await initSession();
      const doPost = async () => {
        const fd = new FormData();
        const ext = blob.type.includes("mp4") ? "m4a" : blob.type.includes("ogg") ? "ogg" : "webm";
        fd.append("audio", blob, `voice.${ext}`);
        fd.append("tenantId", tenantId);
        fd.append("widgetToken", sessionTokenRef.current);
        if (visitorTokenRef.current) fd.append("visitorToken", visitorTokenRef.current);
        fd.append("durationSec", String(Math.max(1, Math.round(durationSec))));
        const controller = new AbortController();
        const timer = window.setTimeout(() => controller.abort(), 20000);
        try {
          return await fetch("/api/widget/transcribe", { method: "POST", credentials: "include", body: fd, signal: controller.signal });
        } finally {
          window.clearTimeout(timer);
        }
      };
      let res = await doPost();
      if (res.status === 401) {
        const d = await res.clone().json().catch(() => ({}));
        if (d?.code === "WIDGET_TOKEN_INVALID") {
          await initSession();
          res = await doPost();
        }
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || "تبدیل گفتار به متن ناموفق بود.");
      const text = typeof data.text === "string" ? data.text.trim() : "";
      if (!text) throw new Error("صدایی تشخیص داده نشد.");
      setHfTranscript(text);
      handlePttFinal(text);
    } catch (e) {
      handlePttError(e instanceof Error ? e.message : "تبدیل گفتار به متن ناموفق بود.");
    }
  }, [handlePttError, handlePttFinal, initSession, tenantId, setPhase]);

  const startPttDictation = pttDictation.start;
  const stopPttDictation = pttDictation.stop;
  const cancelPttDictation = pttDictation.cancel;
  const pttDictationSupported = pttDictation.supported;

  const startPtt = useCallback(() => {
    clearPttStopWatchdog();
    if (hfPhaseRef.current === "recording" || hfPhaseRef.current === "transcribing") return;
    if (activeRunRef.current || confirmResolverRef.current) {
      showNotice({ message: "لطفاً تا پایان پاسخ فعلی صبر کنید.", tone: "info" });
      return;
    }
    const policy = assistantPolicyRef.current;
    if (!policy.voiceInputEnabled) {
      setPhase("idle");
      showNotice({ message: "گفتار صوتی برای این ویجت فعال نیست. مالک کسب‌وکار می‌تواند آن را در تنظیمات ویجت روشن کند.", tone: "error" });
      return;
    }
    if (hfPhaseRef.current === "speaking") stopSpeaking();
    dismissNotice();
    setHfTranscript("");
    setVoiceError(null);
    pttHeldRef.current = true;
    pttDiscardRef.current = false;
    setPhase("recording");
    if (serverSttRef.current) {
      pttModeRef.current = "server";
      void (async () => {
        try {
          if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
            throw new Error("ضبط صدا در این مرورگر پشتیبانی نمی‌شود.");
          }
          const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
          if (!pttHeldRef.current || pttDiscardRef.current) {
            stream.getTracks().forEach((t) => t.stop());
            if (!pttDiscardRef.current) {
              pttHeldRef.current = false;
              pttModeRef.current = "idle";
              setPhase("idle");
              showNotice({ message: "میکروفون آماده است؛ دوباره دکمه را نگه دارید و صحبت کنید.", tone: "info" });
            }
            return;
          }
          pttStreamRef.current = stream;
          const recorder = new MediaRecorder(stream);
          pttRecorderRef.current = recorder;
          pttChunksRef.current = [];
          pttStartedAtRef.current = Date.now();
          recorder.ondataavailable = (ev) => { if (ev.data.size > 0) pttChunksRef.current.push(ev.data); };
          recorder.onstop = () => {
            stream.getTracks().forEach((t) => t.stop());
            if (pttStreamRef.current === stream) pttStreamRef.current = null;
            if (pttRecorderRef.current === recorder) pttRecorderRef.current = null;
            const discarded = pttDiscardRef.current;
            pttDiscardRef.current = false;
            const chunks = pttChunksRef.current;
            pttChunksRef.current = [];
            if (discarded) {
              setPhase("idle");
              setHfTranscript("");
              return;
            }
            const blob = new Blob(chunks, { type: recorder.mimeType || "audio/webm" });
            if (blob.size < 400) {
              handlePttError("ضبط صدا بسیار کوتاه بود. دکمه را نگه دارید و صحبت کنید.");
              return;
            }
            void transcribeRecording(blob, (Date.now() - pttStartedAtRef.current) / 1000);
          };
          recorder.start();
        } catch (e) {
          pttHeldRef.current = false;
          pttModeRef.current = "idle";
          if (pttDiscardRef.current) { pttDiscardRef.current = false; return; }
          handlePttError(e instanceof Error ? e.message : "دسترسی میکروفون رد شد یا در دسترس نیست.");
        }
      })();
      return;
    }
    if (pttDictationSupported) {
      pttModeRef.current = "dictation";
      startPttDictation();
      return;
    }
    pttHeldRef.current = false;
    pttModeRef.current = "idle";
    setPhase("idle");
    showNotice({ message: "ورودی صوتی در دسترس نیست: ارائه‌دهنده تبدیل گفتار به متن پیکربندی نشده و این مرورگر دیکته ندارد.", tone: "error" });
  }, [dismissNotice, handlePttError, pttDictationSupported, setPhase, showNotice, startPttDictation, stopSpeaking, transcribeRecording, clearPttStopWatchdog]);

  const stopPtt = useCallback(() => {
    const mode = pttModeRef.current;
    pttModeRef.current = "idle";
    pttHeldRef.current = false;
    if (mode === "dictation") {
      setPhase("transcribing");
      stopPttDictation();
      clearPttStopWatchdog();
      pttStopWatchdogRef.current = window.setTimeout(() => {
        pttStopWatchdogRef.current = null;
        if (hfPhaseRef.current === "transcribing") {
          setPhase("idle");
          setHfTranscript("");
          showNotice({ message: "تبدیل گفتار طول کشید؛ دوباره نگه دارید و صحبت کنید.", tone: "info" });
        }
      }, 5000);
      return;
    }
    if (mode === "server") {
      const rec = pttRecorderRef.current;
      if (rec && rec.state !== "inactive") {
        try { rec.stop(); } catch { setPhase("idle"); }
      } else if (hfPhaseRef.current === "recording") {
        setPhase("idle");
      }
      return;
    }
  }, [setPhase, stopPttDictation, clearPttStopWatchdog, showNotice]);

  const cancelPtt = useCallback(() => {
    clearPttStopWatchdog();
    const mode = pttModeRef.current;
    pttModeRef.current = "idle";
    pttHeldRef.current = false;
    if (mode === "dictation") {
      cancelPttDictation();
      setHfTranscript("");
      setPhase("idle");
      return;
    }
    if (mode === "server") {
      pttDiscardRef.current = true;
      const rec = pttRecorderRef.current;
      if (rec && rec.state !== "inactive") {
        try { rec.stop(); } catch { /* ignore */ }
      } else {
        setPhase("idle");
        setHfTranscript("");
      }
      return;
    }
    setPhase("idle");
  }, [cancelPttDictation, setPhase, clearPttStopWatchdog]);

  // Turning voice input/read-aloud off (admin refresh, plan change, etc.) must
  // never leave a hold session or speaking state hanging.
  useEffect(() => {
    if (!assistantPolicy.voiceInputEnabled) {
      if (hfPhaseRef.current === "recording" || hfPhaseRef.current === "transcribing") cancelPtt();
      if (hfPhaseRef.current === "speaking" || !assistantPolicy.voiceReadAloudEnabled) {
        if (hfPhaseRef.current === "speaking") stopSpeaking();
      }
      if (!loadingRef.current && hfPhaseRef.current === "thinking") setPhase("idle");
    } else if (!assistantPolicy.voiceReadAloudEnabled && hfPhaseRef.current === "speaking") {
      stopSpeaking();
    }
  }, [assistantPolicy.voiceInputEnabled, assistantPolicy.voiceReadAloudEnabled, cancelPtt, stopSpeaking, setPhase]);

  useEffect(() => {
    return () => {
      clearPttStopWatchdog();
      try { window.speechSynthesis?.cancel(); } catch {}
      const rec = pttRecorderRef.current;
      if (rec && rec.state !== "inactive") { try { rec.stop(); } catch {} }
      try { pttStreamRef.current?.getTracks().forEach((t) => t.stop()); } catch {}
      try { inputDictation.cancel(); } catch {}
      try { pttDictation.cancel(); } catch {}
      const resolver = confirmResolverRef.current;
      confirmResolverRef.current = null;
      resolver?.(false);
    };
  }, [clearPttStopWatchdog]);

  // Keep the parent-message handler pointing at the latest closures.
  useEffect(() => {
    parentHandlersRef.current.message = (ev: MessageEvent) => {
      const data = ev.data;
      if (!data || typeof data !== "object") return;
      switch (data.type) {
        case "assistant:ptt-start": startPtt(); break;
        case "assistant:ptt-stop": stopPtt(); break;
        case "assistant:ptt-cancel": cancelPtt(); break;
        case "assistant:confirm-action": resolveConfirmation(true); break;
        case "assistant:cancel-action": resolveConfirmation(false); break;
        case "assistant:undo": void handleUndoNotice(); break;
        case "assistant:dismiss-notice": dismissNotice(); break;
        case "assistant:stop-speaking": stopSpeaking(); break;
        case "assistant:identity":
          if (typeof data.identityToken === "string" || data.identityChecked === true) {
            const token = typeof data.identityToken === "string" ? data.identityToken : "";
            const checked = data.identityChecked === true;
            void applyIdentityUpdate(token, checked);
          }
          break;
        default: break;
      }
    };
  }, [startPtt, stopPtt, cancelPtt, resolveConfirmation, handleUndoNotice, dismissNotice, stopSpeaking, applyIdentityUpdate]);

  const clearFabHold = () => {
    if (fabHoldTimerRef.current !== null) {
      window.clearTimeout(fabHoldTimerRef.current);
      fabHoldTimerRef.current = null;
    }
  };

  const onFabPointerDown = (e: ReactPointerEvent<HTMLButtonElement>) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch {}
    fabSuppressClickRef.current = true;
    clearFabHold();
    unlockSpeechSynthesis();
    if (directAvatarRef.current) {
      directAvatarRef.current.unlockAudio();
      directAvatarRef.current.wake(true);
    }
    fabPointerRef.current = { id: e.pointerId, x: e.clientX, y: e.clientY, holding: false, cancel: false, dragging: false };
    const pointerId = e.pointerId;
    fabHoldTimerRef.current = window.setTimeout(() => {
      fabHoldTimerRef.current = null;
      const pointer = fabPointerRef.current;
      if (!pointer || pointer.id !== pointerId || pointer.cancel || pointer.dragging) return;
      if (hfPhaseRef.current === "recording" || hfPhaseRef.current === "transcribing") return;
      pointer.holding = true;
      fabSuppressClickRef.current = true;
      startPtt();
    }, HOLD_TO_TALK_MS);
  };

  const onFabPointerMove = (e: ReactPointerEvent<HTMLButtonElement>) => {
    const pointer = fabPointerRef.current;
    if (!pointer || pointer.id !== e.pointerId) return;
    const dist = Math.hypot(e.clientX - pointer.x, e.clientY - pointer.y);
    const canDrag = !open && !!directAvatarRef.current && !!session?.widgetSettings?.avatar?.interactions?.drag;
    if (!pointer.holding && !pointer.dragging && !pointer.cancel && canDrag && dist > 8) {
      clearFabHold();
      pointer.dragging = true;
      pointer.holding = false;
      if (directAvatarRef.current) {
        directAvatarRef.current.startDrag(pointer.x, pointer.y);
        directAvatarRef.current.moveDrag(e.clientX, e.clientY);
      }
      return;
    }
    if (pointer.dragging) {
      if (directAvatarRef.current) directAvatarRef.current.moveDrag(e.clientX, e.clientY);
      return;
    }
    if (pointer.cancel) return;
    if (!pointer.holding && directAvatarRef.current && dist > 90) {
      pointer.cancel = true;
      clearFabHold();
      return;
    }
    if (!pointer.holding || dist <= 90) return;
    pointer.cancel = true;
    pointer.holding = false;
    clearFabHold();
    cancelPtt();
  };

  const onFabPointerUp = (e: ReactPointerEvent<HTMLButtonElement>) => {
    const pointer = fabPointerRef.current;
    fabPointerRef.current = null;
    clearFabHold();
    if (!pointer || pointer.id !== e.pointerId) return;
    window.setTimeout(() => { if (!fabPointerRef.current) fabSuppressClickRef.current = false; }, 400);
    if (pointer.dragging) {
      if (directAvatarRef.current) directAvatarRef.current.endDrag();
      return;
    }
    if (pointer.holding) {
      if (!pointer.cancel) stopPtt();
      return;
    }
    if (pointer.cancel) return;
    if (directAvatarRef.current && open) { directAvatarRef.current.poke(); return; }
    if (hfPhaseRef.current === "speaking") { stopSpeaking(); return; }
    setOpen(true);
  };

  const onFabPointerCancel = (e: ReactPointerEvent<HTMLButtonElement>) => {
    const pointer = fabPointerRef.current;
    fabPointerRef.current = null;
    clearFabHold();
    window.setTimeout(() => { if (!fabPointerRef.current) fabSuppressClickRef.current = false; }, 400);
    if (!pointer || pointer.id !== e.pointerId) return;
    if (pointer.dragging) {
      if (directAvatarRef.current) directAvatarRef.current.cancelDrag();
      return;
    }
    if (pointer.holding) cancelPtt();
  };

  const onFabClick = () => {
    if (fabSuppressClickRef.current) { fabSuppressClickRef.current = false; return; }
    if (directAvatarRef.current && open) { directAvatarRef.current.poke(); return; }
    if (hfPhaseRef.current === "speaking") { stopSpeaking(); return; }
    setOpen(true);
  };

  const accentSource = accentColor || session?.widgetSettings?.accentColor || session?.tenant?.accentColor || "";
  const rawAccent = accentSource || "#10b981";
  const accent = /^#[0-9a-fA-F]{3,8}$/.test(rawAccent) ? rawAccent : "#10b981";
  const skeletonAccent = /^#[0-9a-fA-F]{3,8}$/.test(accentSource) ? accentSource : undefined;
  const agentName = session?.agent?.name || "منشی هوشمند";
  const greeting = session?.agent?.greetingMessage || "سلام! چطور می‌توانم کمکتان کنم؟";
  const solidAccent = accessibleAccent(accent);
  const tenantName = session?.tenant?.name || "";
  const isBotler = session?.tenant?.slug === BOTLER_TENANT_SLUG;
  const headerTitle = buildWidgetTitle(agentName, tenantName, isBotler);
  const settings = session?.widgetSettings;
  // Direct (non-embedded) widget must mirror the configured corner; customer
  // sites get this from the loader, Botler's own pages render this component.
  const widgetSide: "left" | "right" = settings?.position === "right" ? "right" : "left";
  const widgetSideClass = widgetSide === "right" ? "right-5" : "left-5";
  const launcherStyle: LauncherStyle = !inIframe && settings?.launcherStyle && ["classic", "round", "logo", "mascot"].includes(settings.launcherStyle)
    ? settings.launcherStyle
    : "classic";
  const isMascotLauncher = !inIframe && launcherStyle === "mascot" && !!settings?.avatar;
  const logoSrc = settings?.logoUrl || session?.tenant?.logoUrl || "";
  const launcherSize = normalizeLauncherSize(settings?.launcherSize);
  const fabScale = launcherSize / 100;
  const mascotPx = launcherMascotPx(settings?.avatar?.size, launcherSize);
  const roundPx = scaledLauncherPx(56, launcherSize, 24);
  const logoPx = roundPx;
  const roundIconPx = scaledLauncherPx(20, launcherSize, 10);
  const roundBigIconPx = scaledLauncherPx(28, launcherSize, 12);
  const logoInnerPx = scaledLauncherPx(48, launcherSize, 20);
  const logoBotPx = scaledLauncherPx(40, launcherSize, 16);

  // Direct (non-embedded) widget: mount the same avatar runtime used by the
  // host-page loader on Botler's own pages and previews.
  useEffect(() => {
    if (inIframe || !isMascotLauncher || !settings?.avatar || !fabRef.current) return;
    const av = settings.avatar;
    const inter = av.interactions;
    const anchor = fabRef.current;
    const ctrl = mountAvatar({
      mode: "fixed",
      host: document.body,
      anchorEl: anchor,
      character: av.character,
      palette: av.palette,
      customColor: av.customColor,
      name: agentName,
      size: mascotPx,
      position: widgetSide,
      showShadow: av.shadow !== false,
      language: session?.tenant?.language || "fa",
      interactions: inter,
      actions: Array.isArray(inter.actions) ? inter.actions : undefined,
      chatterCooldownMs: Math.max(15000, Math.min(600000, Math.round((settings.aiChatterCooldownSec || 90) * 1000))),
      bubbleBaseTimeoutMs: settings.bubbleBaseTimeoutMs,
      bubbleSmartTimeout: settings.bubbleSmartTimeout !== false,
    });
    directAvatarRef.current = ctrl;
    if (hfPhaseRef.current !== "idle") ctrl.setPhase(hfPhaseRef.current);
    let chatterCancelled = false;
    const customChatterActive = !!settings.aiChatterCustomEnabled && !!String(settings.aiChatterCustomPrompt || "").trim();
    if (settings.aiChatterEnabled && settings.avatar.interactions.idleChatter && (settings.aiChatterFunny || settings.aiChatterInformative || customChatterActive)) {
      fetch("/api/widget/chatter", {
        method: "POST",
        credentials: "omit",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tenantId,
          identityToken: identityRef.current.token || "",
          identityChecked: identityRef.current.checked === true,
        }),
      })
        .then((r) => (r.ok ? r.json() : null))
        .then((data: any) => {
          if (chatterCancelled || !data || data.enabled !== true || !Array.isArray(data.lines)) return;
          const lines = data.lines
            .map((x: any) => (typeof x === "string" ? x : x && typeof x.text === "string" ? x.text : ""))
            .filter(Boolean)
            .slice(0, 40);
          ctrl.setChatterLines(lines);
        })
        .catch(() => {});
    }
    const onCue = (ev: Event) => {
      const cue = (ev as CustomEvent).detail as AvatarCue | undefined;
      if (!cue) return;
      if (cue.text) ctrl.speak(cue.text.slice(0, 900));
      if (cue.mood) ctrl.setMood(cue.mood, 6500);
      if (cue.action) ctrl.playAction(cue.action);
    };
    window.addEventListener("botler:avatar-cue", onCue);
    return () => {
      chatterCancelled = true;
      window.removeEventListener("botler:avatar-cue", onCue);
      try { ctrl.destroy(); } catch {}
      if (directAvatarRef.current === ctrl) directAvatarRef.current = null;
    };
  }, [inIframe, isMascotLauncher, widgetSide, settings?.avatar, settings?.aiChatterEnabled, settings?.aiChatterCooldownSec, settings?.aiChatterCustomEnabled, settings?.aiChatterCustomPrompt, settings?.bubbleBaseTimeoutMs, settings?.bubbleSmartTimeout, session?.tenant?.language, agentName, tenantId, mascotPx]);

  useEffect(() => {
    if (directAvatarRef.current) directAvatarRef.current.setPhase(hfPhase === "transcribing" ? "thinking" : hfPhase);
  }, [hfPhase]);

  useEffect(() => {
    const ctrl = directAvatarRef.current;
    if (!ctrl) return;
    if (!isMascotLauncher) {
      ctrl.setOpen(open);
      return;
    }
    if (!open) {
      ctrl.setOpen(false);
      ctrl.setPerch(null);
      return;
    }
    const el = mascotPanelRef.current;
    if (!el) return;
    const baseHeight = el.style.height;
    const baseBottom = el.style.bottom;
    let raf1 = 0;
    let raf2 = 0;
    let raf3 = 0;
    let settleTimer = 0;
    const applyViewport = () => {
      const panel = mascotPanelRef.current;
      if (!panel) return;
      const vv = window.visualViewport;
      const layoutH = window.innerHeight || document.documentElement.clientHeight || 0;
      const active = document.activeElement as HTMLElement | null;
      const editableFocused = !!active && panel.contains(active) && (active.tagName === "INPUT" || active.tagName === "TEXTAREA" || active.isContentEditable === true);
      const vvH = vv && typeof vv.height === "number" && vv.height > 0 ? vv.height : 0;
      const offsetTop = vv && typeof vv.offsetTop === "number" ? vv.offsetTop : 0;
      const gap = vvH ? Math.max(0, layoutH - (offsetTop + vvH)) : 0;
      const keyboard = !!vvH && (editableFocused || gap > 120 || vvH < layoutH - 120);
      if (!keyboard || !vvH) {
        panel.style.height = baseHeight;
        panel.style.bottom = baseBottom;
        return;
      }
      panel.style.bottom = gap > 0 ? `${14 + Math.round(gap)}px` : "calc(14px + env(safe-area-inset-bottom, 0px))";
      const maxH = Math.max(220, Math.round(vvH - (mascotPx * 0.89 + 28)));
      panel.style.height = `min(600px, ${maxH}px)`;
    };
    const placePerch = () => {
      applyViewport();
      const panel = mascotPanelRef.current;
      if (!panel) return;
      ctrl.resize();
      const r = panel.getBoundingClientRect();
      if (r.width < 10 || r.height < 10) return;
      const vw = window.innerWidth;
      const x = Math.max(4, Math.min(r.left + 20, vw - mascotPx - 4));
      // Negative y is intentional: a very short visible viewport (landscape
      // keyboard) pushes the panel top above the screen and the mascot must
      // follow it off-screen instead of being clamped mid-page.
      const y = Math.round(r.top - mascotPx * 0.89);
      ctrl.setPerch({ x: Math.round(x), y });
      ctrl.setOpen(true);
      if (!mascotGreetedRef.current) {
        mascotGreetedRef.current = true;
        ctrl.hello();
      }
    };
    const schedule = (settle: boolean) => {
      if (!raf3) {
        raf3 = window.requestAnimationFrame(() => {
          raf3 = 0;
          if (mascotPanelRef.current) placePerch();
        });
      }
      if (settle) {
        if (settleTimer) window.clearTimeout(settleTimer);
        settleTimer = window.setTimeout(() => {
          settleTimer = 0;
          if (mascotPanelRef.current) placePerch();
        }, 220);
      }
    };
    const onViewport = () => schedule(true);
    const onFocus = () => schedule(true);
    raf1 = window.requestAnimationFrame(() => { raf2 = window.requestAnimationFrame(placePerch); });
    window.addEventListener("resize", onViewport);
    document.addEventListener("focusin", onFocus);
    document.addEventListener("focusout", onFocus);
    const vv = window.visualViewport;
    if (vv && typeof vv.addEventListener === "function") {
      vv.addEventListener("resize", onViewport);
      vv.addEventListener("scroll", onFocus);
    }
    return () => {
      window.cancelAnimationFrame(raf1);
      window.cancelAnimationFrame(raf2);
      if (raf3) window.cancelAnimationFrame(raf3);
      if (settleTimer) window.clearTimeout(settleTimer);
      window.removeEventListener("resize", onViewport);
      document.removeEventListener("focusin", onFocus);
      document.removeEventListener("focusout", onFocus);
      if (vv && typeof vv.removeEventListener === "function") {
        vv.removeEventListener("resize", onViewport);
        vv.removeEventListener("scroll", onFocus);
      }
      el.style.height = baseHeight;
      el.style.bottom = baseBottom;
    };
  }, [open, isMascotLauncher, mascotPx, settings?.avatar]);

  const quickQuestions = useMemo(() => {
    if (settings?.quickQuestions?.length) return settings.quickQuestions;
    if (isBotler) return ["باتلر چیه؟", "پلن‌ها و قیمت‌ها", "چطور منشی بسازم؟", "اتصال به سایت"];
    return [];
  }, [settings?.quickQuestions, isBotler]);
  const startFlow = session?.startFlow || null;
  const faqButtons = session?.faqButtons || [];
  const assistantCount = messages.filter((m) => m.role === "assistant").length;
  const glassActionClass = "text-[12px] font-medium px-3.5 py-2 rounded-xl border border-primary/20 bg-background/80 backdrop-blur-sm shadow-sm hover:bg-accent hover:border-primary/40 active:scale-[0.98] transition text-foreground";
  const renderActionButtons = (actions: ChatAction[], keyPrefix: string) => {
    const visibleActions = operatorHandoffEnabled ? actions : actions.filter((action) => action.kind !== "handoff");
    if (!visibleActions.length) return null;
    return (
      <div className="flex flex-wrap gap-2 mt-2 justify-end" role="group" aria-label="گزینه‌های پاسخ">
        {visibleActions.map((action) => (
          <button
            key={`${keyPrefix}:${action.id}`}
            type="button"
            onClick={() => handleAction(action)}
            disabled={loading || conversationLoading}
            className={`${glassActionClass} disabled:opacity-50`}
          >
            {action.label}
          </button>
        ))}
      </div>
    );
  };

  const closeWidget = () => {
    if (variant === "floating") setOpen(false);
    if (inIframe) {
      try { window.parent.postMessage({ type: "ai-receptionist:close" }, "*"); } catch {}
    }
  };

  // Floating chatbox acts as a modal while the panel is open (in-page only;
  // embedded iframe widgets cannot dim their host page). The scrim blocks
  // clicks on the page behind it and Escape closes the panel.
  const scrimActive = variant === "floating" && open && !inIframe;
  useEffect(() => {
    if (!scrimActive) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !e.defaultPrevented) closeWidget();
    };
    window.addEventListener("keydown", onKeyDown);
    const prevOverflow = document.body.style.overflow;
    const prevPaddingRight = document.body.style.paddingRight;
    const scrollbarWidth = window.innerWidth - document.documentElement.clientWidth;
    document.body.style.overflow = "hidden";
    if (scrollbarWidth > 0) document.body.style.paddingRight = `${scrollbarWidth}px`;
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = prevOverflow;
      document.body.style.paddingRight = prevPaddingRight;
    };
  }, [scrimActive]);

  const panel = !session && !sessionError ? (
    <WidgetChatSkeleton accent={skeletonAccent} />
  ) : (
    <div dir="rtl" data-botler-widget="1" className="relative flex flex-col h-full bg-card rounded-2xl overflow-hidden shadow-2xl border" style={{ ["--w-accent" as any]: accent }}>
      {/* Header */}
      <div className="px-4 py-3 flex items-center justify-between text-white shrink-0" style={{ background: `linear-gradient(135deg, ${solidAccent}, ${accent})` }}>
        <div className="flex items-center gap-3 min-w-0">
          {settings?.launcherStyle === "mascot" ? (
            <div className="relative shrink-0">
              <div className="flex size-10 items-center justify-center overflow-hidden rounded-full border-2 border-white/30 bg-white/15">
                {logoSrc ? (
                  <img src={logoSrc} alt="" className="size-full object-cover" />
                ) : (
                  <AvatarPortrait avatar={{ character: settings?.avatar?.character || "pip", palette: settings?.avatar?.palette, customColor: settings?.avatar?.customColor }} size={40} />
                )}
              </div>
              <span className="absolute -bottom-0.5 -left-0.5 size-3.5 rounded-full bg-emerald-400 border-2 border-white" />
            </div>
          ) : (
            <div className="relative shrink-0">
              <Avatar className="size-10 border-2 border-white/30">
                {logoSrc ? (
                  <img src={logoSrc} alt="" className="size-full object-cover" />
                ) : (
                  <AvatarFallback className="bg-white/20 text-white"><Sparkles className="size-5" /></AvatarFallback>
                )}
              </Avatar>
              <span className="absolute -bottom-0.5 -left-0.5 size-3.5 rounded-full bg-emerald-400 border-2 border-white" />
            </div>
          )}
          <div className="min-w-0">
            <div className="font-bold text-sm leading-tight truncate">{headerTitle}</div>
            <div className="text-[11px] text-white/85 flex items-center gap-1"><Wifi className="size-3" /> آنلاین · پاسخ خودکار</div>
          </div>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => setHistoryOpen((v) => !v)}
            aria-label="گفتگوهای قبلی"
            aria-expanded={historyOpen}
            title="گفتگوهای قبلی"
            className={`p-1.5 rounded-lg transition ${historyOpen ? "bg-white/20" : "hover:bg-white/15"}`}
          >
            <History className="size-5" />
          </button>
          {(variant === "floating" || inIframe) && (
            <button onClick={closeWidget} aria-label="بستن گفتگو" className="p-1.5 rounded-lg hover:bg-white/15 transition shrink-0">
              <X className="size-5" />
            </button>
          )}
        </div>
      </div>

      {historyOpen && (
        <div className="absolute inset-x-0 top-16 bottom-0 z-20 flex flex-col bg-card">
          <div className="flex items-center justify-between gap-2 border-b px-3 py-2.5 shrink-0">
            <button
              type="button"
              onClick={() => setHistoryOpen(false)}
              className="flex items-center gap-1 rounded-lg px-2 py-1.5 text-[11px] font-medium hover:bg-accent transition"
              aria-label="بازگشت به گفتگو"
            >
              <ArrowRight className="size-4" /> بازگشت
            </button>
            <div className="text-xs font-semibold">گفتگوهای قبلی</div>
            <button
              type="button"
              onClick={startNewChat}
              disabled={loading || conversationLoading}
              className="flex items-center gap-1 rounded-lg px-2 py-1.5 text-[11px] font-medium text-primary hover:bg-accent transition disabled:opacity-50"
            >
              <Plus className="size-3.5" /> گفتگوی جدید
            </button>
          </div>
          <div className="flex-1 min-h-0 overflow-y-auto p-2.5 space-y-2 bg-muted/20">
            {historyLoading && conversations.length === 0 && (
              <div className="space-y-2" aria-label="در حال بارگذاری گفتگوها">
                {[0, 1, 2].map((i) => (
                  <div key={i} className="rounded-xl border bg-background p-3 animate-pulse">
                    <div className="h-3 w-2/3 rounded bg-muted" />
                    <div className="mt-2 h-2 w-1/3 rounded bg-muted" />
                  </div>
                ))}
              </div>
            )}
            {historyError && !historyLoading && (
              <div className="rounded-xl border border-rose-500/30 bg-rose-500/5 p-3 text-center text-xs text-rose-700">
                <p>{historyError}</p>
                <button
                  type="button"
                  onClick={() => void loadConversations()}
                  className="mt-2 rounded-lg border px-3 py-1.5 text-[11px] font-medium hover:bg-accent"
                >
                  تلاش مجدد
                </button>
              </div>
            )}
            {!historyLoading && !historyError && conversations.length === 0 && (
              <div className="px-4 py-10 text-center">
                <MessageSquare className="mx-auto size-8 text-muted-foreground/50" />
                <p className="mt-2 text-xs font-medium">هنوز گفتگوی قبلی ندارید</p>
                <p className="mt-1 text-[11px] leading-5 text-muted-foreground">
                  گفتگوهای شما پس از ارسال اولین پیام در این فهرست ذخیره می‌شوند.
                </p>
              </div>
            )}
            {conversations.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => void openConversation(c)}
                disabled={loading || conversationLoading}
                className={`w-full rounded-xl border p-2.5 text-start transition hover:border-primary/40 hover:bg-accent/60 disabled:opacity-50 ${
                  c.id === conversationId ? "border-primary/50 bg-primary/5" : "bg-background"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="text-xs font-medium leading-5 line-clamp-2 break-words">{c.title || "گفتگو"}</span>
                  {c.id === conversationId && (
                    <span className="shrink-0 rounded-full bg-primary/10 px-1.5 py-0.5 text-[10px] text-primary">فعلی</span>
                  )}
                </div>
                <div className="mt-1.5 flex items-center justify-between gap-2 text-[10px] text-muted-foreground">
                  <span>{formatConversationDate(c.updatedAt || c.createdAt)}</span>
                  <span className="flex items-center gap-1.5">
                    {c.status === "handoff" && <span className="text-amber-700">نیازمند اپراتور</span>}
                    {c.status === "closed" && <span>بسته شده</span>}
                    {c.messageCount > 0 && <span>{toFa(c.messageCount)} پیام</span>}
                  </span>
                </div>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Messages */}
      <div className="relative flex-1 min-h-0 overflow-hidden">
      <div ref={scrollRef} onScroll={onMessagesScroll} className="h-full overflow-y-auto px-3 py-4 space-y-3 bg-muted/30">
        {sessionError && (
          <div className="mx-auto max-w-[92%] text-center text-xs bg-rose-500/10 text-rose-800 border border-rose-500/30 rounded-xl px-3 py-2.5">
            <AlertCircle className="size-4 inline ml-1" /> {sessionError}
          </div>
        )}
        {messages.length === 0 && !sessionError && !conversationLoading && (
          <>
            <div className="flex justify-end">
              <div className="max-w-[86%] px-3.5 py-2.5 rounded-2xl rounded-tl-sm text-sm leading-6 text-white" style={{ background: solidAccent }}>
                <MarkdownMessage content={greeting} inverted />
              </div>
            </div>
            {startFlow && (
              <div className="flex justify-end">
                <div className="max-w-[92%]">
                  <div className="px-3.5 py-2.5 rounded-2xl rounded-tl-sm text-sm leading-6 text-white" style={{ background: solidAccent }}>
                    <MarkdownMessage content={startFlow.message} inverted />
                  </div>
                  {renderActionButtons(startFlow.actions, "start")}
                </div>
              </div>
            )}
            {faqButtons.length > 0 && (
              <div className="flex justify-end">
                <div className="max-w-[94%]">
                  {startFlow && <div className="text-[10px] text-muted-foreground mb-1 text-left">سوالات پرتکرار</div>}
                  <div className="flex flex-wrap gap-2 justify-end" role="group" aria-label="سوالات متداول">
                    {faqButtons.map((f) => {
                      const action: ChatAction = { id: `faq:${f.id}`, label: f.question, kind: "faq", faqId: f.id };
                      return (
                        <button key={f.id} type="button" onClick={() => handleAction(action)} disabled={loading || conversationLoading} className={`${glassActionClass} disabled:opacity-50`}>
                          {action.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}
          </>
        )}
        {conversationLoading && (
          <div className="space-y-3" role="status" aria-label="در حال بارگذاری گفتگو">
            <div className="flex justify-end">
              <span className="block h-16 w-[78%] rounded-2xl rounded-tl-sm bg-muted animate-pulse motion-reduce:animate-none" />
            </div>
            <div className="flex justify-start">
              <span className="block h-11 w-[58%] rounded-2xl rounded-tr-sm bg-muted/80 animate-pulse motion-reduce:animate-none" style={{ animationDelay: "120ms" }} />
            </div>
            <div className="flex justify-end">
              <span className="block h-14 w-[66%] rounded-2xl rounded-tl-sm bg-muted animate-pulse motion-reduce:animate-none" style={{ animationDelay: "240ms" }} />
            </div>
            <span className="sr-only">در حال بارگذاری گفتگو…</span>
          </div>
        )}
        {messages.map((m, idx) => (
          <div key={m.id} className={`flex ${m.role === "user" ? "justify-start" : "justify-end"}`}>
            <div className="max-w-[86%]">
              {m.role === "operator" && (
                <div className="text-[10px] text-amber-700 mb-1 flex items-center gap-1 justify-end"><Headphones className="size-3" /> پشتیبانی (اپراتور)</div>
              )}
              <div
                className={`px-3.5 py-2.5 rounded-2xl text-sm leading-6 ${
                  m.role === "user" ? "bg-background border rounded-tr-sm" :
                  m.role === "operator" ? "bg-amber-500/10 border border-amber-500/30 text-foreground rounded-tl-sm" :
                  "text-white rounded-tl-sm"
                }`}
                style={m.role === "assistant" ? { background: solidAccent } : {}}
              >
                {m.role === "user"
                  ? <p className="whitespace-pre-wrap break-words">{m.content}</p>
                  : <MarkdownMessage content={m.content} inverted={m.role === "assistant"} />}
              </div>
              {m.role === "assistant" && (m.confidence !== undefined || (m.sources && m.sources.length > 0)) && (
                <div className="flex flex-wrap items-center gap-1.5 mt-1.5 px-1 justify-end">
                  {m.confidence !== undefined && m.confidence > 0 && (
                    <Badge variant="outline" className={`text-[10px] gap-1 ${m.confidence > 0.6 ? "border-emerald-500/30 text-emerald-700" : "border-amber-500/30 text-amber-700"}`}>
                      <ShieldCheck className="size-2.5" /> اعتماد {toFa(Math.round((m.confidence || 0) * 100))}٪
                    </Badge>
                  )}
                  {m.sources && m.sources.slice(0, 2).map((s, j) => (
                    <Badge key={j} variant="outline" className="text-[10px] gap-1 border-primary/30 text-primary">
                      <FileText className="size-2.5" /> {(s.title || "منبع").slice(0, 24)}
                    </Badge>
                  ))}
                </div>
              )}
              {m.role === "assistant" && idx === messages.length - 1 && !loading && m.actions?.length ? renderActionButtons(m.actions, m.id) : null}
            </div>
          </div>
        ))}

        {loading && (
          <div className="flex justify-end">
            <div className="px-4 py-3 rounded-2xl rounded-tl-sm text-white flex items-center gap-1" style={{ background: solidAccent }}>
              <span className="size-2 rounded-full bg-white animate-bounce" />
              <span className="size-2 rounded-full bg-white animate-bounce" style={{ animationDelay: "120ms" }} />
              <span className="size-2 rounded-full bg-white animate-bounce" style={{ animationDelay: "240ms" }} />
            </div>
          </div>
        )}

        {/* Always directly below the last message, inside the scrollable chat */}
        <div className={`grid ${operatorHandoffEnabled ? "grid-cols-2" : "grid-cols-1"} gap-2 pt-1`}>
          <button
            type="button"
            onClick={startNewChat}
            disabled={loading || conversationLoading}
            className="flex items-center justify-center gap-1.5 rounded-xl border border-primary/20 bg-background/80 backdrop-blur-sm px-3 py-2 text-[11px] font-medium shadow-sm hover:bg-accent hover:border-primary/40 transition disabled:opacity-50"
          >
            <Plus className="size-3.5" /> گفتگوی جدید
          </button>
          {operatorHandoffEnabled && (
            <button
              type="button"
              onClick={() => handleAction({ id: "operator", label: "اتصال به اپراتور", kind: "handoff" })}
              disabled={loading || conversationLoading || handoff}
              className="flex items-center justify-center gap-1.5 rounded-xl border border-primary/20 bg-background/80 backdrop-blur-sm px-3 py-2 text-[11px] font-medium shadow-sm hover:bg-accent hover:border-primary/40 transition disabled:opacity-50"
            >
              <Headphones className="size-3.5" /> {handoff ? "متصل به اپراتور" : "اتصال به اپراتور"}
            </button>
          )}
        </div>

        {operatorHandoffEnabled && handoff && (
          <div className="flex justify-center">
            <div className="flex items-center gap-2 text-xs bg-amber-500/10 text-amber-800 border border-amber-500/30 rounded-full px-3 py-1.5">
              <AlertCircle className="size-3.5" /> گفتگو به اپراتور انسانی منتقل شد؛ پاسخ اپراتور همین‌جا نمایش داده می‌شود.
            </div>
          </div>
        )}

        {showFeedback && !rated && conversationId && assistantCount > 0 && !loading && (
          <div className="rounded-xl border bg-background p-2.5 text-center">
            <div className="text-[11px] text-muted-foreground mb-1.5">تجربه‌تان از این گفتگو چطور بود؟</div>
            <div className="flex items-center justify-center gap-1">
              {FEEDBACK_FACES.map((face) => (
                <button
                  key={face.rating}
                  type="button"
                  onClick={() => submitFeedback(face.rating)}
                  aria-label={`${face.label} — ${face.rating} از ۵`}
                  title={face.label}
                  className="group flex flex-col items-center gap-0.5 rounded-xl px-2 py-1 hover:bg-accent transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60"
                >
                  <span className="text-[22px] leading-none transition-transform group-hover:scale-125 group-active:scale-95" aria-hidden="true">{face.emoji}</span>
                  <span className="text-[9px] text-muted-foreground opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 transition-opacity">{face.label}</span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
      {showJump && messages.length > 0 && (
        <button
          type="button"
          onClick={jumpToLatest}
          className="absolute bottom-3 left-1/2 -translate-x-1/2 z-10 flex items-center gap-1 rounded-full border bg-background/95 backdrop-blur px-3 py-1.5 text-[11px] shadow-md hover:bg-accent"
        >
          <ArrowDown className="size-3.5" /> جدیدترین پیام‌ها
        </button>
      )}
      </div>

      {/* Quick questions */}
      {messages.length === 0 && session && quickQuestions.length > 0 && !conversationLoading && (
        <div className="px-3 pb-2 flex flex-wrap gap-1.5 shrink-0">
          {quickQuestions.map((q) => (
            <button key={q} onClick={() => sendText(q)} disabled={loading || conversationLoading} className={`${glassActionClass} text-[11px] px-3 py-1.5 rounded-full disabled:opacity-50`}>{q}</button>
          ))}
        </div>
      )}

      {/* Page assistant status: voice phase, confirmation, notices */}
      {(hfPhase !== "idle" || assistantNotice || pendingConfirmation || voiceError || (listening && inputDictation.supported)) && (
        <div className="px-3 pb-2 space-y-2 shrink-0">
          {hfPhase !== "idle" && (
            <div className="flex items-center gap-2 rounded-xl border bg-background/90 px-3 py-2 text-[11px]" role="status" aria-live="polite">
              {hfPhase === "recording" ? <Mic className="size-3.5 text-red-600 animate-pulse" /> : hfPhase === "speaking" ? <Volume2 className="size-3.5 text-primary" /> : <Loader2 className="size-3.5 animate-spin text-primary" />}
              <span className="min-w-0 flex-1 leading-5">
                {hfPhase === "recording" && <><strong>در حال شنیدن…</strong> برای ارسال رها کنید · برای لغو دور شوید{hfTranscript ? ` — «${hfTranscript}»` : ""}</>}
                {hfPhase === "transcribing" && <>در حال تبدیل صدا به متن…</>}
                {hfPhase === "thinking" && <>{busyLabel || "در حال فکر کردن…"}{hfTranscript ? ` — «${hfTranscript}»` : ""}</>}
                {hfPhase === "speaking" && <>در حال خواندن پاسخ…</>}
              </span>
              {hfPhase === "speaking" && (
                <button type="button" onClick={stopSpeaking} className="rounded-lg border px-2 py-1 text-[10px] font-medium" aria-label="توقف خواندن">توقف</button>
              )}
            </div>
          )}
          {pendingConfirmation && (
            <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs space-y-2">
              <p className="font-semibold flex items-center gap-1.5"><AlertTriangle className="size-3.5 text-amber-700" /> تأیید لازم است</p>
              <p className="leading-5">{pendingConfirmation.message}</p>
              <div className="flex gap-2">
                <Button size="sm" onClick={() => resolveConfirmation(true)}>اجرای اقدام</Button>
                <Button size="sm" variant="outline" onClick={() => resolveConfirmation(false)}>انصراف</Button>
              </div>
            </div>
          )}
          {assistantNotice && (
            <div className={`flex items-start gap-2 rounded-xl border px-3 py-2 text-[11px] leading-5 ${assistantNotice.tone === "error" ? "border-rose-500/30 bg-rose-500/5" : assistantNotice.tone === "action" ? "border-emerald-500/30 bg-emerald-500/5" : "bg-muted/40"}`} role="status">
              {assistantNotice.tone === "action" ? <Check className="size-3.5 shrink-0 mt-0.5 text-emerald-700" /> : assistantNotice.tone === "error" ? <AlertTriangle className="size-3.5 shrink-0 mt-0.5 text-rose-700" /> : null}
              <span className="min-w-0 flex-1 break-words">{assistantNotice.message}</span>
              {assistantNotice.canUndo && assistantNotice.undo && (
                <button type="button" onClick={() => void handleUndoNotice()} className="shrink-0 rounded-md border bg-background px-2 py-1 text-[10px] font-medium flex items-center gap-1"><Undo2 className="size-3" /> برگرداندن</button>
              )}
              <button type="button" onClick={dismissNotice} aria-label="بستن پیام" className="shrink-0 text-muted-foreground hover:text-foreground">×</button>
            </div>
          )}
          {listening && inputDictation.supported && (
            <p className="text-[10px] text-muted-foreground leading-5">دیکته مرورگر فعال است — صدا توسط سرویس گفتار مرورگر پردازش می‌شود، نه باتلر. زبان: <span dir="ltr">{dictationLanguage}</span></p>
          )}
          {voiceError && <div role="alert" className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[11px] leading-5">{voiceError}</div>}
        </div>
      )}

      {/* Input */}
      <div className="border-t p-2.5 bg-card shrink-0" style={{ paddingBottom: "calc(10px + env(safe-area-inset-bottom, 0px))" }}>
        <div className="flex items-end gap-1.5">
          <input ref={fileInputRef} type="file" className="hidden" accept=".txt,.csv,.json" onChange={onFilePick} />
          <button className="p-2 rounded-lg hover:bg-accent text-muted-foreground" title="پیوست فایل" onClick={() => fileInputRef.current?.click()}>
            <Paperclip className="size-4" />
          </button>
          <button className={`p-2 rounded-lg hover:bg-accent ${listening ? "text-red-500 bg-red-500/10" : "text-muted-foreground"}`} title={listening ? "توقف ضبط" : "ورودی صوتی"} onClick={toggleVoice} aria-label="ورودی صوتی">
            {listening ? <MicOff className="size-4 animate-pulse" /> : <Mic className="size-4" />}
          </button>
          <Textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } }}
            placeholder="پیام خود را بنویسید…"
            rows={1}
            className="resize-none min-h-[40px] max-h-24 text-sm"
            disabled={loading || conversationLoading}
          />
          <Button size="icon" onClick={send} disabled={loading || conversationLoading || !input.trim()} style={{ background: solidAccent }} className="shrink-0" aria-label="ارسال">
            <Send className="size-4" />
          </Button>
        </div>
        <div className="flex items-center justify-between mt-1.5 px-1 gap-2">
          <a
            href={getSiteUrl()}
            target="_blank"
            rel="noopener noreferrer"
            className="text-[10px] text-muted-foreground hover:text-primary hover:underline flex items-center gap-1 shrink-0 transition-colors"
            title="ساخته شده توسط تیم باتلر"
          >
            <Bot className="size-3" /> <span dir="ltr">Created by Botler Team</span>
          </a>
          <div className="flex items-center gap-2 min-w-0 justify-end">
            {trackToken && (
              <button
                onClick={async () => { try { await navigator.clipboard.writeText(trackToken); toast.success("کد پیگیری کپی شد"); } catch { toast.error("کپی ممکن نشد"); } }}
                className="text-[10px] text-muted-foreground hover:text-foreground flex items-center gap-1 min-w-0"
                title="برای پیگیری درخواست، کد پیگیری و شماره تلفن خود را در صفحه پیگیری وارد کنید"
              >
                کد پیگیری: <span className="font-mono truncate max-w-[110px]" dir="ltr">{trackToken}</span>
              </button>
            )}
            {messages.some((m) => m.role === "operator") && <span className="text-[10px] text-amber-700 flex items-center gap-1 shrink-0"><Headphones className="size-3" /> پاسخ اپراتور</span>}
          </div>
        </div>
      </div>
    </div>
  );

  const fabAriaLabel = hfPhase === "speaking"
    ? "توقف خواندن پاسخ"
    : launcherStyle === "mascot"
      ? "گفتگو با منشی — بزنید، یا برای صحبت نگه دارید"
      : "گفتگو با منشی — بزنید برای باز کردن، نگه دارید و صحبت کنید";

  if (variant === "panel") return <div className="h-full w-full min-h-0">{panel}</div>;

  // Render the floating launcher only after the initial widget session arrives,
  // otherwise the default classic/left fallback flashes before the configured
  // style and corner are applied.
  if (!session && !sessionError) return null;

  return (
    <>
      {scrimActive && (
        <div
          data-botler-scrim="1"
          aria-hidden="true"
          onClick={closeWidget}
          className="fixed inset-0 z-[60] bg-slate-950/38 backdrop-blur-[4px] motion-safe:animate-in motion-safe:fade-in motion-safe:duration-200 dark:bg-black/55"
        />
      )}
      {open && (
        <div
          ref={mascotPanelRef}
          data-botler-widget="1"
          role="dialog"
          aria-modal={scrimActive ? "true" : undefined}
          aria-label={headerTitle}
          className={`fixed bottom-5 ${widgetSideClass} z-[70] w-[calc(100vw-2.5rem)] max-w-sm h-[min(600px,80dvh)] shadow-2xl`}
          style={isMascotLauncher
            ? { bottom: "calc(14px + env(safe-area-inset-bottom, 0px))", height: `min(600px, calc(100svh - ${Math.ceil(mascotPx * 0.89) + 28}px))` }
            : { paddingBottom: "env(safe-area-inset-bottom, 0px)" }}
        >
          {panel}
        </div>
      )}
      {(!open || isMascotLauncher) && (
        <>
          {!open && (hfPhase !== "idle" || assistantNotice || pendingConfirmation) && (
            <div
              data-botler-widget="1"
              className={`fixed bottom-20 ${widgetSideClass} z-[70] w-[min(22rem,calc(100vw-2.5rem))] rounded-2xl border bg-background p-3 text-xs shadow-2xl space-y-2`}
              style={isMascotLauncher ? { bottom: mascotPx + 30 } : undefined}
              role="status"
              aria-live="polite"
            >
              {hfPhase !== "idle" && (
                <div className="flex items-center gap-2">
                  {hfPhase === "recording" ? <Mic className="size-3.5 text-red-600 animate-pulse" /> : hfPhase === "speaking" ? <Volume2 className="size-3.5 text-primary" /> : <Loader2 className="size-3.5 animate-spin text-primary" />}
                  <span className="min-w-0 flex-1">
                    {hfPhase === "recording" && <><strong>در حال شنیدن…</strong> برای ارسال رها کنید · برای لغو دور شوید{hfTranscript ? ` — «${hfTranscript}»` : ""}</>}
                    {hfPhase === "transcribing" && <>در حال تبدیل صدا به متن…</>}
                    {hfPhase === "thinking" && <>{busyLabel || "در حال فکر کردن…"}{hfTranscript ? ` — «${hfTranscript}»` : ""}</>}
                    {hfPhase === "speaking" && <>در حال خواندن پاسخ…</>}
                  </span>
                </div>
              )}
              {pendingConfirmation && (
                <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-2.5 space-y-2">
                  <p className="font-semibold text-[11px]">تأیید لازم است</p>
                  <p className="text-[11px] leading-5">{pendingConfirmation.message}</p>
                  <div className="flex gap-2">
                    <Button size="sm" onClick={() => resolveConfirmation(true)}>اجرای اقدام</Button>
                    <Button size="sm" variant="outline" onClick={() => resolveConfirmation(false)}>انصراف</Button>
                  </div>
                </div>
              )}
              {assistantNotice && (
                <div className="flex items-start gap-2 rounded-xl border px-2.5 py-2 text-[11px] leading-5">
                  <span className="min-w-0 flex-1 break-words">{assistantNotice.message}</span>
                  {assistantNotice.canUndo && assistantNotice.undo && (
                    <button type="button" onClick={() => void handleUndoNotice()} className="shrink-0 rounded-md border px-2 py-1 text-[10px] font-medium flex items-center gap-1"><Undo2 className="size-3" /> برگرداندن</button>
                  )}
                  <button type="button" onClick={dismissNotice} aria-label="بستن پیام" className="shrink-0 text-muted-foreground">×</button>
                </div>
              )}
            </div>
          )}
          {isMascotLauncher ? (
            <button
              ref={fabRef}
              data-botler-widget="1"
              onPointerDown={onFabPointerDown}
              onPointerMove={onFabPointerMove}
              onPointerUp={onFabPointerUp}
              onPointerCancel={onFabPointerCancel}
              onContextMenu={(e) => e.preventDefault()}
              onClick={onFabClick}
              aria-label={fabAriaLabel}
              aria-expanded={open}
              className={`fixed bottom-5 ${widgetSideClass} z-[70] touch-none select-none rounded-full border-0 bg-transparent p-0 shadow-none outline-none focus-visible:ring-4 focus-visible:ring-primary/40`}
            />
          ) : launcherStyle === "round" ? (
            <button
              data-botler-widget="1"
              onPointerDown={onFabPointerDown}
              onPointerMove={onFabPointerMove}
              onPointerUp={onFabPointerUp}
              onPointerCancel={onFabPointerCancel}
              onContextMenu={(e) => e.preventDefault()}
              onClick={onFabClick}
              aria-label={fabAriaLabel}
              className={`fixed bottom-5 ${widgetSideClass} z-[70] flex touch-none select-none items-center justify-center rounded-full p-0 text-white shadow-2xl hover:scale-105 transition`}
              style={{ background: hfPhase === "recording" ? "#dc2626" : accent, marginBottom: "env(safe-area-inset-bottom, 0px)", width: roundPx, height: roundPx }}
            >
              {hfPhase === "recording" ? <Mic className="animate-pulse" style={{ width: roundIconPx, height: roundIconPx }} /> : hfPhase === "transcribing" || hfPhase === "thinking" ? <Loader2 className="animate-spin" style={{ width: roundIconPx, height: roundIconPx }} /> : hfPhase === "speaking" ? <Volume2 style={{ width: roundIconPx, height: roundIconPx }} /> : logoSrc ? (
                <img src={logoSrc} alt="" className="rounded-full object-cover" style={{ width: roundPx, height: roundPx }} />
              ) : (
                <MessageSquare style={{ width: roundIconPx, height: roundIconPx }} />
              )}
            </button>
          ) : launcherStyle === "logo" ? (
            <button
              data-botler-widget="1"
              onPointerDown={onFabPointerDown}
              onPointerMove={onFabPointerMove}
              onPointerUp={onFabPointerUp}
              onPointerCancel={onFabPointerCancel}
              onContextMenu={(e) => e.preventDefault()}
              onClick={onFabClick}
              aria-label={fabAriaLabel}
              className={`fixed bottom-5 ${widgetSideClass} z-[70] flex touch-none select-none items-center justify-center rounded-2xl bg-transparent p-0 shadow-none hover:scale-105 transition`}
              style={{ marginBottom: "env(safe-area-inset-bottom, 0px)", width: logoPx, height: logoPx }}
            >
              {hfPhase === "recording" ? (
                <span className="flex items-center justify-center rounded-full bg-red-600 text-white shadow-lg" style={{ width: logoInnerPx, height: logoInnerPx }}><Mic className="animate-pulse" style={{ width: roundIconPx, height: roundIconPx }} /></span>
              ) : hfPhase === "transcribing" || hfPhase === "thinking" ? (
                <Loader2 className="animate-spin text-primary" style={{ width: roundBigIconPx, height: roundBigIconPx }} />
              ) : hfPhase === "speaking" ? (
                <Volume2 className="text-primary drop-shadow-lg" style={{ width: roundBigIconPx, height: roundBigIconPx }} />
              ) : logoSrc ? (
                <img src={logoSrc} alt="" className="rounded-2xl object-contain drop-shadow-xl" style={{ width: logoInnerPx, height: logoInnerPx }} />
              ) : (
                <Bot className="text-foreground drop-shadow-xl" style={{ width: logoBotPx, height: logoBotPx }} />
              )}
            </button>
          ) : (
            <button
              data-botler-widget="1"
              onPointerDown={onFabPointerDown}
              onPointerMove={onFabPointerMove}
              onPointerUp={onFabPointerUp}
              onPointerCancel={onFabPointerCancel}
              onContextMenu={(e) => e.preventDefault()}
              onClick={onFabClick}
              aria-label={fabAriaLabel}
              className={`fixed bottom-5 ${widgetSideClass} z-[70] flex touch-none select-none items-center rounded-full text-white shadow-2xl hover:scale-105 transition`}
              style={{
                background: hfPhase === "recording" ? "#dc2626" : accent,
                marginBottom: "env(safe-area-inset-bottom, 0px)",
                gap: Math.max(4, Math.round(8 * fabScale)),
                padding: `${Math.max(6, Math.round(12 * fabScale))}px ${Math.max(8, Math.round(12 * fabScale))}px ${Math.max(6, Math.round(12 * fabScale))}px ${Math.max(10, Math.round(16 * fabScale))}px`,
                fontSize: `${Math.max(10, Math.round(14 * fabScale))}px`,
              }}
            >
              {hfPhase === "recording" ? <Mic className="animate-pulse" style={{ width: roundIconPx, height: roundIconPx }} /> : hfPhase === "transcribing" || hfPhase === "thinking" ? <Loader2 className="animate-spin" style={{ width: roundIconPx, height: roundIconPx }} /> : hfPhase === "speaking" ? <Volume2 style={{ width: roundIconPx, height: roundIconPx }} /> : <MessageSquare style={{ width: roundIconPx, height: roundIconPx }} />}
              <span className="font-medium">{isBotler ? "گفتگو با منشی باتلر" : "گفتگو با منشی"}</span>
            </button>
          )}
        </>
      )}
    </>
  );
}
