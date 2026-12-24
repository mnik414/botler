"use client";
import { useEffect, useRef, useState, useCallback, useMemo } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import {
  MessageSquare, X, Send, Sparkles, FileText, Mic, Paperclip,
  ShieldCheck, AlertCircle, Bot, Wifi, Star, Headphones, Plus, ArrowDown,
  History, ArrowRight, Loader2,
} from "lucide-react";
import { api, csrfHeader, type ChatResponse } from "@/lib/api-client";
import type { ChatAction, ChatFaqButton, ChatStartFlow } from "@/lib/flow-definition";
import { MarkdownMessage } from "@/components/widget/markdown-message";
import { BOTLER_TENANT_SLUG } from "@/lib/botler";
import { buildWidgetTitle } from "@/lib/widget-title";
import { toFa } from "@/lib/format";
import { toast } from "sonner";

interface FloatingWidgetProps {
  tenantId: string;
  initialOpen?: boolean;
  variant?: "floating" | "panel";
  accentColor?: string;
  businessName?: string;
  disablePageContext?: boolean;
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
  tenant: { id: string; slug: string; name: string; accentColor: string; logoUrl?: string };
  agent: { name: string; greetingMessage: string };
  widgetSettings: { position: "left" | "right"; bubbleText: string; logoUrl: string; showSources: boolean; showConfidence: boolean; quickQuestions: string[]; greeting: string; accentColor: string; pageContextEnabled?: boolean };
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

function storageKey(tenantId: string) { return `butler:conv:${tenantId}`; }
function visitorStorageKey(tenantId: string) { return `butler:visitor:${tenantId}`; }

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
  opts: { visitorToken?: string; challenge?: string; nonce?: string } = {}
): Promise<WidgetSessionResult> {
  const body: Record<string, any> = { tenantId };
  if (opts.visitorToken) body.visitorToken = opts.visitorToken;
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
  const [listening, setListening] = useState(false);
  const [rated, setRated] = useState(false);
  const [inIframe, setInIframe] = useState(false);
  const [showFeedback, setShowFeedback] = useState(false);
  const [showJump, setShowJump] = useState(false);
  const [conversations, setConversations] = useState<WidgetConversation[]>([]);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [conversationLoading, setConversationLoading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const recognitionRef = useRef<any>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const sessionTokenRef = useRef<string>("");
  const visitorTokenRef = useRef<string>("");
  const initPromiseRef = useRef<Promise<WidgetSessionInfo | null> | null>(null);
  const conversationRef = useRef<{ id: string | null; token: string | null }>({ id: null, token: null });
  const pageContextEnabledRef = useRef(false);
  const loadingRef = useRef(false);
  const ratedRef = useRef(false);
  const stickRef = useRef(true);
  const autoScrollRef = useRef<"instant" | "smooth" | null>("instant");
  const lastSigRef = useRef("");
  const lastScrollSigRef = useRef("");
  const setBusy = useCallback((v: boolean) => { loadingRef.current = v; setLoading(v); }, []);

  useEffect(() => { setInIframe(typeof window !== "undefined" && window.parent !== window); }, []);

  useEffect(() => {
    pageContextEnabledRef.current = !!session?.widgetSettings?.pageContextEnabled;
  }, [session?.widgetSettings?.pageContextEnabled]);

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
      let r = await fetchWidgetSession(tenantId, { visitorToken });
      if (!r.ok && r.code === "POW_REQUIRED" && r.challenge) {
        const nonce = await solvePow(r.challenge, Number(r.difficulty || 3));
        r = await fetchWidgetSession(tenantId, { visitorToken, challenge: r.challenge, nonce });
      }
      if (!r.ok) {
        setSessionError(r.error);
        return null;
      }
      setSession(r.data);
      setSessionError(null);
      sessionTokenRef.current = r.data.token;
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
  }, [tenantId]);

  const loadHistory = useCallback(async (cid: string, tok: string, opts?: { initial?: boolean }) => {
    try {
      const res = await fetch(`/api/chat/history?tenantId=${encodeURIComponent(tenantId)}&conversationId=${encodeURIComponent(cid)}&trackToken=${encodeURIComponent(tok)}`, { credentials: "include", headers: csrfHeader() });
      if (conversationRef.current.id !== cid) return; // stale poll after "new chat"
      if (!res.ok) {
        if (res.status === 404) {
          try { localStorage.removeItem(storageKey(tenantId)); } catch {}
          setConversationId(null); setTrackToken(null); setMessages([]);
          conversationRef.current = { id: null, token: null };
          lastSigRef.current = "";
        }
        return;
      }
      const data = await res.json();
      if (conversationRef.current.id !== cid) return;
      setHandoff(data.status === "handoff");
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
    } catch {}
  }, [tenantId]);

  const loadConversations = useCallback(async () => {
    setHistoryLoading(true);
    setHistoryError(null);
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
      if (Array.isArray(data.conversations)) {
        setConversations(
          data.conversations
            .map((c: any) => ({
              id: String(c?.id || ""),
              trackToken: String(c?.trackToken || ""),
              title: String(c?.title || "گفتگو"),
              status: String(c?.status || "ai"),
              messageCount: Number(c?.messageCount || 0),
              createdAt: typeof c?.createdAt === "string" ? c.createdAt : undefined,
              updatedAt: typeof c?.updatedAt === "string" ? c.updatedAt : undefined,
            }))
            .filter((c: WidgetConversation) => !!c.id && !!c.trackToken)
        );
      }
    } catch (e: any) {
      setHistoryError(e?.message || "دریافت گفتگوها ناموفق بود");
    } finally {
      setHistoryLoading(false);
    }
  }, [tenantId, initSession]);

  useEffect(() => {
    if (!historyOpen) return;
    void loadConversations();
  }, [historyOpen, loadConversations]);

  // Initial boot + restore persisted conversation (runs once per tenant).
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
    recognitionRef.current?.stop?.();
    (async () => {
      await initSession();
      if (!mounted) return;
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
              await loadHistory(parsed.conversationId, parsed.trackToken, { initial: true });
            } finally {
              if (mounted) setConversationLoading(false);
            }
          }
        }
      } catch {}
    })();
    return () => {
      mounted = false;
      recognitionRef.current?.stop?.();
    };
  }, [tenantId, initSession, loadHistory]);

  // Smart auto-scroll: initial/restored history jumps instantly; sending a
  // message scrolls smoothly; streaming pins only when already at bottom.
  useEffect(() => {
    if (!open) { recognitionRef.current?.stop?.(); setListening(false); return; }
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

  const persistConversation = (cid: string, tok: string) => {
    try { localStorage.setItem(storageKey(tenantId), JSON.stringify({ conversationId: cid, trackToken: tok })); } catch {}
  };

  const finishReply = useCallback(async (reply: ChatResponse, optimistic: WidgetMsg | null, streamingId: string) => {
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
    setHandoff(!!reply.handoff);
    if (reply.leadCaptured) toast.success("اطلاعات شما ثبت شد، به‌زودی تماس می‌گیریم.");
    if (reply.bookingCreated) toast.success(`${reply.bookingCreated.label} شما ثبت شد ✓`);
    if (newCid && newTok) setTimeout(() => {
      if (conversationRef.current.id === newCid) loadHistory(newCid, newTok);
    }, 350);
    setShowFeedback(true);
  }, [loadHistory, loadConversations]);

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
    // Refresh session quietly so new FAQ buttons / start flow become visible.
    void initSession();
  }, [tenantId, initSession]);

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
    setHandoff(conv.status === "handoff");
    setMessages([]);
    setConversationLoading(true);
    try {
      await loadHistory(conv.id, token, { initial: true });
    } finally {
      setConversationLoading(false);
    }
  }, [loadHistory]);

  const sendText = useCallback(async (raw: string) => {
    const text = raw.trim();
    if (!text || loadingRef.current || conversationLoading) return;
    setInput("");
    const optimistic: WidgetMsg = { id: `local-${Date.now()}`, role: "user", content: text, createdAt: new Date().toISOString() };
    const streamingId = `stream-${Date.now()}`;
    stickRef.current = true;
    autoScrollRef.current = "smooth";
    setShowJump(false);
    setMessages((m) => [...m, optimistic]);
    setBusy(true);
    const clientMessageId = typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
    const cid = conversationRef.current.id;
    const tok = conversationRef.current.token;
    if (!sessionTokenRef.current) await initSession();
    const pageContext = await getPageContext().catch(() => null);

    const cleanupFailure = (msg: string) => {
      setInput((prev) => (prev ? prev : text));
      setMessages((m) => m.filter((x) => x.id !== optimistic.id && x.id !== streamingId));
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
        const reply: ChatResponse = await res.json();
        await finishReply(reply, optimistic, streamingId);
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
            if (payload.handoff !== undefined) setHandoff(!!payload.handoff);
          } else if (eventName === "done") {
            finished = true;
            await finishReply(payload, optimistic, streamingId);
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
      setBusy(false);
    }
  }, [tenantId, initSession, getPageContext, finishReply, setBusy, conversationLoading]);

  const sendAction = useCallback(async (action: ChatAction) => {
    if (loadingRef.current || conversationLoading) return;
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
    if (listening) { recognitionRef.current?.stop(); setListening(false); return; }
    const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SR) { toast.error("مرورگر شما از ورودی صوتی پشتیبانی نمی‌کند"); return; }
    const rec = new SR();
    rec.lang = "fa-IR"; rec.interimResults = true; rec.continuous = false;
    rec.onresult = (ev: any) => {
      let txt = "";
      for (let i = 0; i < ev.results.length; i++) txt += ev.results[i][0].transcript;
      setInput(txt);
    };
    rec.onend = () => setListening(false);
    rec.onerror = () => { setListening(false); toast.error("خطا در تشخیص صدا"); };
    recognitionRef.current = rec;
    rec.start();
    setListening(true);
  };

  const rawAccent = accentColor || session?.widgetSettings?.accentColor || session?.tenant?.accentColor || "#10b981";
  const accent = /^#[0-9a-fA-F]{3,8}$/.test(rawAccent) ? rawAccent : "#10b981";
  const agentName = session?.agent?.name || "منشی هوشمند";
  const greeting = session?.agent?.greetingMessage || "سلام! چطور می‌توانم کمکتان کنم؟";
  const solidAccent = accessibleAccent(accent);
  const tenantName = session?.tenant?.name || "";
  const isBotler = session?.tenant?.slug === BOTLER_TENANT_SLUG;
  const headerTitle = buildWidgetTitle(agentName, tenantName, isBotler);
  const settings = session?.widgetSettings;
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
    if (!actions.length) return null;
    return (
      <div className="flex flex-wrap gap-2 mt-2 justify-end" role="group" aria-label="گزینه‌های پاسخ">
        {actions.map((action) => (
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

  const panel = (
    <div dir="rtl" data-botler-widget="1" className="relative flex flex-col h-full bg-card rounded-2xl overflow-hidden shadow-2xl border" style={{ ["--w-accent" as any]: accent }}>
      {/* Header */}
      <div className="px-4 py-3 flex items-center justify-between text-white shrink-0" style={{ background: `linear-gradient(135deg, ${solidAccent}, ${accent})` }}>
        <div className="flex items-center gap-3 min-w-0">
          <div className="relative shrink-0">
            <Avatar className="size-10 border-2 border-white/30">
              {settings?.logoUrl || session?.tenant?.logoUrl ? (
                <img src={settings?.logoUrl || session?.tenant?.logoUrl} alt="" className="size-full object-cover" />
              ) : (
                <AvatarFallback className="bg-white/20 text-white"><Sparkles className="size-5" /></AvatarFallback>
              )}
            </Avatar>
            <span className="absolute -bottom-0.5 -left-0.5 size-3.5 rounded-full bg-emerald-400 border-2 border-white" />
          </div>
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
      <div className="relative flex-1 min-h-0">
      <div ref={scrollRef} onScroll={onMessagesScroll} className="h-full overflow-y-auto px-3 py-4 space-y-3 bg-muted/30" style={{ minHeight: 200 }}>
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
          <div className="flex justify-end">
            <div className="flex items-center gap-2 px-3.5 py-2.5 rounded-2xl rounded-tl-sm text-xs text-white" style={{ background: solidAccent }}>
              <Loader2 className="size-3.5 animate-spin" /> در حال بارگذاری گفتگو…
            </div>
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
        <div className="grid grid-cols-2 gap-2 pt-1">
          <button
            type="button"
            onClick={startNewChat}
            disabled={loading || conversationLoading}
            className="flex items-center justify-center gap-1.5 rounded-xl border border-primary/20 bg-background/80 backdrop-blur-sm px-3 py-2 text-[11px] font-medium shadow-sm hover:bg-accent hover:border-primary/40 transition disabled:opacity-50"
          >
            <Plus className="size-3.5" /> گفتگوی جدید
          </button>
          <button
            type="button"
            onClick={() => handleAction({ id: "operator", label: "اتصال به اپراتور", kind: "handoff" })}
            disabled={loading || conversationLoading || handoff}
            className="flex items-center justify-center gap-1.5 rounded-xl border border-primary/20 bg-background/80 backdrop-blur-sm px-3 py-2 text-[11px] font-medium shadow-sm hover:bg-accent hover:border-primary/40 transition disabled:opacity-50"
          >
            <Headphones className="size-3.5" /> {handoff ? "متصل به اپراتور" : "اتصال به اپراتور"}
          </button>
        </div>

        {handoff && (
          <div className="flex justify-center">
            <div className="flex items-center gap-2 text-xs bg-amber-500/10 text-amber-800 border border-amber-500/30 rounded-full px-3 py-1.5">
              <AlertCircle className="size-3.5" /> گفتگو به اپراتور انسانی منتقل شد؛ پاسخ اپراتور همین‌جا نمایش داده می‌شود.
            </div>
          </div>
        )}

        {showFeedback && !rated && conversationId && assistantCount > 0 && !loading && (
          <div className="rounded-xl border bg-background p-2.5 text-center">
            <div className="text-[11px] text-muted-foreground mb-1.5">پاسخ‌گویی چطور بود؟</div>
            <div className="flex items-center justify-center gap-1">
              {[1, 2, 3, 4, 5].map((n) => (
                <button key={n} onClick={() => submitFeedback(n)} aria-label={`امتیاز ${n}`} className="p-1.5 rounded-lg hover:bg-accent text-amber-500 transition">
                  <Star className="size-5" />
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

      {/* Input */}
      <div className="border-t p-2.5 bg-card shrink-0" style={{ paddingBottom: "calc(10px + env(safe-area-inset-bottom, 0px))" }}>
        <div className="flex items-end gap-1.5">
          <input ref={fileInputRef} type="file" className="hidden" accept=".txt,.csv,.json" onChange={onFilePick} />
          <button className="p-2 rounded-lg hover:bg-accent text-muted-foreground" title="پیوست فایل" onClick={() => fileInputRef.current?.click()}>
            <Paperclip className="size-4" />
          </button>
          <button className={`p-2 rounded-lg hover:bg-accent ${listening ? "text-red-500 bg-red-500/10" : "text-muted-foreground"}`} title="ورودی صوتی" onClick={toggleVoice}>
            <Mic className={`size-4 ${listening ? "animate-pulse" : ""}`} />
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
            href={(process.env.NEXT_PUBLIC_SITE_URL || process.env.NEXT_PUBLIC_BASE_URL || (typeof window !== "undefined" ? window.location.origin : "https://botler.help")).replace(/\/$/, "")}
            target="_blank"
            rel="noopener noreferrer"
            className="text-[10px] text-muted-foreground hover:text-primary hover:underline flex items-center gap-1 shrink-0 transition-colors"
            title="ساخت منشی هوشمند با باتلر"
          >
            <Bot className="size-3" /> پاسخگوی هوشمند باتلر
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

  if (variant === "panel") return <div className="h-full w-full min-h-0">{panel}</div>;

  return (
    <>
      {open && (
        <div data-botler-widget="1" className="fixed bottom-5 left-5 z-50 w-[calc(100vw-2.5rem)] max-w-sm h-[min(600px,80dvh)] shadow-2xl" style={{ paddingBottom: "env(safe-area-inset-bottom, 0px)" }}>
          {panel}
        </div>
      )}
      {!open && (
        <button
          data-botler-widget="1"
          onClick={() => setOpen(true)}
          className="fixed bottom-5 left-5 z-50 flex items-center gap-2 rounded-full text-white pl-4 pr-3 py-3 shadow-2xl hover:scale-105 transition"
          style={{ background: accent, marginBottom: "env(safe-area-inset-bottom, 0px)" }}
        >
          <MessageSquare className="size-5" />
          <span className="text-sm font-medium">{isBotler ? "گفتگو با منشی باتلر" : "گفتگو با منشی"}</span>
        </button>
      )}
    </>
  );
}
