"use client";
import * as React from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { MessagesSquare, Search, Bot, User, Headphones, Send, Loader2, FileText, ShieldCheck, UserPlus, CheckCircle2, XCircle, RefreshCw, ChevronRight } from "lucide-react";
import { api, type Conversation } from "@/lib/api-client";
import { toFa, timeAgo, CONVO_STATUS } from "@/lib/format";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { SectionCard, LoadingBlock, ErrorBlock, EmptyState, useAsync } from "./shared";

interface ExtendedMessage {
  id: string; role: string; content: string; confidence?: number; sources?: any[];
  createdAt?: string; deliveryStatus?: string; deliveryError?: string; channelPlatform?: string;
}

export function ConversationsTab({ tenantId }: { tenantId: string }) {
  const { data, loading, error, reload } = useAsync<Conversation[]>(() => api(`/api/conversations?tenantId=${tenantId}`), [tenantId]);
  const [selectedId, setSelectedId] = React.useState<string | null>(null);
  const [mobileDetail, setMobileDetail] = React.useState(false);
  const [filter, setFilter] = React.useState("all");
  const [search, setSearch] = React.useState("");
  const containerRef = React.useRef<HTMLDivElement>(null);
  const [availableHeight, setAvailableHeight] = React.useState<number | null>(null);

  // Size the chat workspace to the remaining viewport even when banners or the
  // payment alert appear above it, so the composer stays reachable on phones.
  React.useEffect(() => {
    if (loading) return;
    const update = () => {
      const el = containerRef.current;
      if (!el) return;
      const docTop = el.getBoundingClientRect().top + window.scrollY;
      const viewportH = window.visualViewport?.height || window.innerHeight;
      const next = Math.max(180, Math.floor(viewportH - docTop - 12));
      setAvailableHeight((prev) => (prev === next ? prev : next));
    };
    update();
    const ro = new ResizeObserver(update);
    if (document.body) ro.observe(document.body);
    window.addEventListener("resize", update);
    window.visualViewport?.addEventListener("resize", update);
    const t = window.setTimeout(update, 350);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", update);
      window.visualViewport?.removeEventListener("resize", update);
      window.clearTimeout(t);
    };
  }, [loading]);

  // Live refresh so new handoffs/unread badges appear.
  React.useEffect(() => {
    const t = setInterval(reload, 4000);
    return () => clearInterval(t);
  }, [reload]);

  const convos = React.useMemo(
    () => (data || []).filter((c) => {
      if (filter !== "all" && c.status !== filter) return false;
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        if (!`${c.endUserName} ${c.endUserPhone}`.toLowerCase().includes(q)) return false;
      }
      return true;
    }),
    [data, filter, search]
  );
  React.useEffect(() => {
    if (convos.length === 0) {
      if (selectedId) {
        setSelectedId(null);
        setMobileDetail(false);
      }
      return;
    }
    if (!selectedId || !convos.some((c) => c.id === selectedId)) {
      setSelectedId(convos[0].id);
    }
  }, [selectedId, convos]);

  if (loading) return <LoadingBlock lines={4} />;
  if (error || !data) return <ErrorBlock message={error || undefined} onRetry={reload} />;
  const selected = convos.find((c) => c.id === selectedId) || null;
  const showDetailOnMobile = !!selected && mobileDetail;

  return (
    <div
      ref={containerRef}
      style={availableHeight ? { height: availableHeight } : undefined}
      className="grid lg:grid-cols-[320px_1fr] gap-3 sm:gap-4 h-[calc(100dvh-8.5rem)] min-h-[180px] lg:h-[calc(100dvh-9rem)] lg:min-h-[460px]"
    >
      <SectionCard
        title="گفتگوها"
        bodyClassName="p-0 flex flex-col flex-1 min-h-0"
        className={cn("flex flex-col overflow-hidden min-h-0", showDetailOnMobile && "hidden lg:flex")}
        action={<Button variant="ghost" size="icon" className="size-8" onClick={reload} title="به‌روزرسانی" aria-label="به‌روزرسانی فهرست گفتگوها"><RefreshCw className="size-3.5" /></Button>}
      >
        <div className="p-2.5 sm:p-3 border-b space-y-2">
          <div className="relative">
            <Search className="size-4 absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="جستجوی نام یا تلفن…" className="pr-8 h-9 text-sm" />
          </div>
          <Select value={filter} onValueChange={setFilter}>
            <SelectTrigger className="w-full h-9 text-sm"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">همه وضعیت‌ها</SelectItem>
              <SelectItem value="ai">پاسخ هوش مصنوعی</SelectItem>
              <SelectItem value="handoff">انتقال به اپراتور</SelectItem>
              <SelectItem value="closed">بسته شده</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div tabIndex={0} aria-label="فهرست گفتگوها" className="flex-1 min-h-0 overflow-y-auto scroll-area">
          {convos.length === 0 ? (
            <EmptyState icon={MessagesSquare} title="گفتگویی یافت نشد" description="فیلتر یا جستجوی خود را تغییر دهید." illustration="/illustrations/empty-conversations.svg" />
          ) : convos.map((c) => {
            const st = CONVO_STATUS[c.status] || CONVO_STATUS.ai;
            const active = selectedId === c.id;
            const unread = (c as any).operatorUnread || 0;
            return (
              <button
                key={c.id}
                onClick={() => { setSelectedId(c.id); setMobileDetail(true); }}
                className={`flex items-start gap-3 w-full p-3 border-b text-right transition ${active ? "bg-primary/5 border-r-2 border-r-primary" : "hover:bg-accent"}`}
              >
                <Avatar className="size-9 mt-0.5 shrink-0"><AvatarFallback className="bg-muted text-muted-foreground text-xs">{(c.endUserName || "م").charAt(0)}</AvatarFallback></Avatar>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium text-sm truncate flex items-center gap-1.5 min-w-0">{c.endUserName || "مهمان"}{unread > 0 && <span className="inline-flex items-center justify-center min-w-4 h-4 px-1 rounded-full bg-rose-500 text-white text-[9px] shrink-0">{toFa(unread)}</span>}</span>
                    <span className="text-[10px] text-muted-foreground shrink-0">{timeAgo(c.updatedAt)}</span>
                  </div>
                  <div className="flex items-center gap-1.5 mt-0.5 flex-wrap">
                    <Badge variant="outline" className={`text-[9px] px-1.5 py-0 ${st.color}`}>{st.label}</Badge>
                    <span className="text-[10px] text-muted-foreground">{c.channel}</span>
                    <span className="text-[10px] text-muted-foreground">· {toFa(c.messageCount)} پیام</span>
                    {c.leadCaptured && <UserPlus className="size-3 text-emerald-700" />}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </SectionCard>

      <div className={cn("min-h-0 min-w-0 flex-col", showDetailOnMobile ? "flex" : "hidden lg:flex")}>
        {selected ? (
          <ConversationDetail
            key={selected.id}
            conversation={selected}
            onReply={reload}
            onBack={() => setMobileDetail(false)}
          />
        ) : (
          <Card className="h-full grid place-items-center gap-0 py-0"><CardContent className="p-4"><EmptyState icon={MessagesSquare} title="یک گفتگو انتخاب کنید" description="برای مشاهده پیام‌ها، یک گفتگو از فهرست انتخاب کنید." /></CardContent></Card>
        )}
      </div>
    </div>
  );
}

function ConversationDetail({ conversation, onReply, onBack }: { conversation: Conversation; onReply: () => void; onBack: () => void }) {
  const tenantId = conversation.tenantId;
  const { data: messages, loading, error, reload } = useAsync<ExtendedMessage[]>(
    () => api(`/api/conversations/${conversation.id}/messages?tenantId=${tenantId}`),
    [conversation.id, tenantId]
  );
  const [reply, setReply] = React.useState("");
  const [sending, setSending] = React.useState(false);
  const [retrying, setRetrying] = React.useState<string | null>(null);
  const [resolving, setResolving] = React.useState(false);
  const [showJump, setShowJump] = React.useState(false);
  const scrollRef = React.useRef<HTMLDivElement>(null);
  const stickRef = React.useRef(true);
  const initialScrollRef = React.useRef(true);
  const lastSigRef = React.useRef("");
  const st = CONVO_STATUS[conversation.status] || CONVO_STATUS.ai;

  // Poll messages for live incoming customer messages.
  React.useEffect(() => {
    const t = setInterval(reload, 5000);
    return () => clearInterval(t);
  }, [reload]);
  React.useEffect(() => {
    const list = messages || [];
    const sig = list.map((m) => `${m.id}:${m.content.length}:${m.deliveryStatus || ""}`).join("|");
    if (sig === lastSigRef.current) return;
    lastSigRef.current = sig;
    const el = scrollRef.current;
    if (!el || list.length === 0) return;
    if (initialScrollRef.current) {
      el.scrollTop = el.scrollHeight;
      initialScrollRef.current = false;
      stickRef.current = true;
      return;
    }
    if (stickRef.current) {
      el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
    } else {
      setShowJump(true);
    }
  }, [messages]);
  React.useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      if (stickRef.current) el.scrollTop = el.scrollHeight;
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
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

  const sendReply = async () => {
    const text = reply.trim();
    if (!text || sending) return;
    setSending(true);
    try {
      const msg = await api<ExtendedMessage>("/api/conversations", { method: "POST", body: JSON.stringify({ conversationId: conversation.id, content: text, tenantId }) });
      setReply("");
      if (msg.deliveryStatus === "delivered") toast.success(conversation.channel === "widget" ? "پاسخ ارسال شد و در ویجت نمایش داده می‌شود." : "پاسخ با موفقیت به کانال ارسال شد.");
      else toast.error(`ارسال ناموفق: ${msg.deliveryError || "خطای کانال"}`);
      reload(); onReply();
    } catch (e: any) { toast.error(e.message || "خطا در ارسال"); } finally { setSending(false); }
  };

  const retry = async (m: ExtendedMessage) => {
    setRetrying(m.id);
    try {
      const updated = await api<ExtendedMessage>(`/api/conversations/${conversation.id}/messages/${m.id}/retry`, { method: "POST", body: JSON.stringify({ tenantId }) });
      if (updated.deliveryStatus === "delivered") toast.success("پیام با موفقیت ارسال شد."); else toast.error(updated.deliveryError || "ارسال مجدد ناموفق بود");
      reload();
    } catch (e: any) { toast.error(e.message || "خطا"); } finally { setRetrying(null); }
  };

  const setStatus = async (status: string) => {
    setResolving(true);
    try {
      await api(`/api/conversations/${conversation.id}`, { method: "PATCH", body: JSON.stringify({ tenantId, status }) });
      toast.success(status === "closed" ? "گفتگو بسته شد." : status === "ai" ? "گفتگو به منشی هوشمند بازگردانده شد." : "وضعیت به‌روزرسانی شد.");
      onReply(); reload();
    } catch (e: any) { toast.error(e.message || "خطا"); } finally { setResolving(false); }
  };

  return (
    <Card className="h-full min-h-0 flex flex-col overflow-hidden gap-0 py-0">
      <div className="px-3 py-2.5 sm:px-4 sm:py-3 border-b space-y-2.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <Button
            variant="ghost"
            size="icon"
            className="lg:hidden size-9 shrink-0 -mr-1"
            onClick={onBack}
            aria-label="بازگشت به فهرست گفتگوها"
          >
            <ChevronRight className="size-5" />
          </Button>
          <Avatar className="size-9 sm:size-10 shrink-0"><AvatarFallback className="bg-primary/15 text-primary text-sm font-bold">{(conversation.endUserName || "م").charAt(0)}</AvatarFallback></Avatar>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 min-w-0">
              <div className="font-semibold text-sm sm:text-base truncate">{conversation.endUserName || "مهمان"}</div>
              <Badge variant="outline" className={`shrink-0 text-[10px] ${st.color}`}>{st.label}</Badge>
            </div>
            <div className="text-[11px] text-muted-foreground flex items-center gap-1.5 flex-wrap mt-0.5">
              <span>{conversation.channel}</span><span>·</span><span dir="ltr">{conversation.endUserPhone || "بدون شماره"}</span><span>·</span><span>{toFa(conversation.messageCount)} پیام</span>
            </div>
          </div>
        </div>
        {conversation.status === "handoff" && (
          <div className="flex items-center gap-2 flex-wrap">
            <Button size="sm" variant="outline" className="h-8 text-xs flex-1 sm:flex-none" disabled={resolving} onClick={() => setStatus("ai")}>بازگشت به منشی</Button>
            <Button size="sm" disabled={resolving} className="h-8 text-xs gap-1 flex-1 sm:flex-none" onClick={() => setStatus("closed")}><CheckCircle2 className="size-3.5" /> حل شد</Button>
          </div>
        )}
        {conversation.status !== "handoff" && conversation.status !== "closed" && (
          <Button size="sm" variant="outline" className="h-8 text-xs w-full sm:w-auto" disabled={resolving} onClick={() => setStatus("handoff")}>ارجاع دستی به اپراتور</Button>
        )}
        {conversation.status === "closed" && (
          <Button size="sm" variant="outline" className="h-8 text-xs w-full sm:w-auto" disabled={resolving} onClick={() => setStatus("ai")}>بازگشایی</Button>
        )}
      </div>

      <div className="relative flex-1 min-h-0">
        <div ref={scrollRef} onScroll={onMessagesScroll} tabIndex={0} aria-label="پیام‌های گفتگو" className="h-full overflow-y-auto scroll-area p-3 sm:p-4 space-y-3 bg-muted/20">
          {loading ? <div className="space-y-3"><LoadingBlock lines={4} /></div> : error ? <ErrorBlock message={error} onRetry={reload} /> : (messages || []).length === 0 ? (
            <EmptyState icon={MessagesSquare} title="پیامی وجود ندارد" />
          ) : (messages || []).map((m) => (
            <div key={m.id} className="space-y-1">
              <MessageBubble m={m} />
              {m.role === "operator" && m.deliveryStatus === "failed" && (
                <div className="flex flex-wrap items-center justify-end gap-2 text-[10px] text-rose-700">
                  <XCircle className="size-3 shrink-0" /> <span className="break-words">ارسال ناموفق: {m.deliveryError || "خطای کانال"}</span>
                  <Button size="sm" variant="outline" className="h-6 text-[10px] gap-1" disabled={retrying === m.id} onClick={() => retry(m)}>
                    {retrying === m.id ? <Loader2 className="size-3 animate-spin" /> : <RefreshCw className="size-3" />} ارسال مجدد
                  </Button>
                </div>
              )}
            </div>
          ))}
        </div>
        {showJump && (
          <button
            onClick={jumpToLatest}
            className="absolute bottom-3 left-1/2 -translate-x-1/2 rounded-full border bg-background/95 backdrop-blur px-3 py-1.5 text-[11px] shadow-md hover:bg-accent"
          >
            جدیدترین پیام‌ها ↓
          </button>
        )}
      </div>

      <div className="border-t p-2.5 sm:p-3 bg-card">
        <div className="hidden sm:flex text-[11px] text-muted-foreground mb-2 items-center gap-1">
          <Headphones className="size-3.5 shrink-0" /> پاسخ اپراتور در ویجت از طریق تاریخچه سرور به بازدیدکننده نمایش داده می‌شود و برای کانال‌های پیام‌رسان از طریق API همان پلتفرم ارسال می‌شود.
        </div>
        <div className="flex items-end gap-2">
          <Textarea value={reply} onChange={(e) => setReply(e.target.value)} rows={2} placeholder="پاسخ اپراتور…" className="resize-none text-sm min-w-0 flex-1 max-h-32" onKeyDown={(e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) sendReply(); }} />
          <Button onClick={sendReply} disabled={sending || !reply.trim()} aria-label="ارسال پاسخ" className="gap-1.5 shrink-0 h-10 px-3 sm:px-4">
            {sending ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />} <span className="hidden sm:inline">ارسال</span>
          </Button>
        </div>
      </div>
    </Card>
  );
}

function MessageBubble({ m }: { m: ExtendedMessage }) {
  const isUser = m.role === "user";
  const isOperator = m.role === "operator";
  const isAssistant = m.role === "assistant";
  const Icon = isUser ? User : isOperator ? Headphones : Bot;
  const bgClass = isUser ? "bg-background border" : isOperator ? "bg-amber-500/10 border border-amber-500/30" : "bg-primary text-primary-foreground";
  return (
    <div className={`flex gap-2 ${isUser ? "flex-row-reverse" : "flex-row"}`}>
      <Avatar className="size-6 sm:size-7 shrink-0 mt-0.5"><AvatarFallback className={`text-[10px] ${isUser ? "bg-muted text-muted-foreground" : isOperator ? "bg-amber-500/20 text-amber-800" : "bg-primary/15 text-primary"}`}><Icon className="size-3.5" /></AvatarFallback></Avatar>
      <div className={`max-w-[88%] sm:max-w-[78%] min-w-0 flex flex-col ${isUser ? "items-end" : "items-start"}`}>
        <div className={`px-3 sm:px-3.5 py-2 rounded-2xl text-[13px] sm:text-sm leading-6 ${bgClass} ${isUser ? "rounded-tr-sm" : "rounded-tl-sm"}`}>
          <p className="whitespace-pre-wrap break-words">{m.content}</p>
        </div>
        {isOperator && (
          <div className={`text-[10px] mt-1 px-1 flex items-center gap-1 ${m.deliveryStatus === "delivered" ? "text-emerald-700" : "text-rose-700"}`}>
            {m.deliveryStatus === "delivered" ? <><CheckCircle2 className="size-3" /> تحویل‌شده به مشتری</> : <><XCircle className="size-3" /> تحویل ناموفق</>}
          </div>
        )}
        {isAssistant && ((m.confidence !== undefined && m.confidence > 0) || (m.sources && m.sources.length > 0)) && (
          <div className="flex flex-wrap items-center gap-1 mt-1 px-1">
            {m.confidence !== undefined && m.confidence > 0 && <Badge variant="outline" className={`text-[10px] gap-0.5 ${m.confidence > 0.6 ? "border-emerald-500/30 text-emerald-700" : "border-amber-500/30 text-amber-700"}`}><ShieldCheck className="size-2.5" /> {toFa(Math.round(m.confidence * 100))}٪</Badge>}
            {(m.sources || []).slice(0, 2).map((s, j) => <Badge key={j} variant="outline" className="text-[10px] gap-0.5 border-primary/30 text-primary"><FileText className="size-2.5" /> {String(s.title || "منبع").slice(0, 20)}</Badge>)}
          </div>
        )}
        {m.createdAt && <div className="text-[10px] text-muted-foreground mt-0.5 px-1">{timeAgo(m.createdAt)}</div>}
      </div>
    </div>
  );
}
