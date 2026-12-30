"use client";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  Plus, Trash2, Save, Loader2, ArrowUp, ArrowDown, MessageSquare, HelpCircle,
  Send, Headphones, Power, Pencil, GitBranch, Sparkles,
} from "lucide-react";
import { api } from "@/lib/api-client";
import {
  validateFlowDefinition, travelRoleTemplate,
  type FlowDefinition, type FlowNode, type FlowOption, type FlowOptionAction,
} from "@/lib/flow-definition";
import { toast } from "sonner";
import { SectionCard, LoadingBlock, ErrorBlock, EmptyState, useAsync } from "./shared";

interface FlowRow {
  id: string;
  name: string;
  isActive: boolean;
  definition: FlowDefinition | null;
  nodesJson?: string;
  updatedAt?: string;
}
interface FaqRow { id: string; title: string; question: string; isPinned: boolean; pinOrder: number }

interface FlowDraft {
  id?: string;
  name: string;
  isActive: boolean;
  definition: FlowDefinition;
}

function randomId(prefix: string): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 8)}`;
}

function blankDefinition(): FlowDefinition {
  return {
    startNodeId: "start",
    nodes: [{ id: "start", message: "برای شروع بگویید چطور می‌توانم کمکتان کنم؟", options: [] }],
  };
}

const ACTION_LABEL: Record<FlowOptionAction, string> = {
  next: "نمایش مرحله بعد",
  send: "ارسال به هوش مصنوعی",
  faq: "نمایش پاسخ سوال متداول",
  handoff: "انتقال به اپراتور",
};

export function FlowsTab({ tenantId }: { tenantId: string }) {
  const { data, loading, error, reload } = useAsync<{ flows: FlowRow[]; faqs: FaqRow[] }>(
    () => api(`/api/flows?tenantId=${tenantId}`),
    [tenantId]
  );
  const [faqIds, setFaqIds] = React.useState<string[]>([]);
  const [faqTouched, setFaqTouched] = React.useState(false);
  const [savingFaq, setSavingFaq] = React.useState(false);
  const [draft, setDraft] = React.useState<FlowDraft | null>(null);
  const [saving, setSaving] = React.useState(false);
  const [busyFlowId, setBusyFlowId] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!data?.faqs || faqTouched) return;
    setFaqIds(data.faqs.filter((f) => f.isPinned).sort((a, b) => a.pinOrder - b.pinOrder).map((f) => f.id));
  }, [data?.faqs, faqTouched]);

  if (loading) return <LoadingBlock lines={4} />;
  if (error || !data) return <ErrorBlock message={error || undefined} onRetry={reload} />;

  const faqs = data.faqs;
  const faqById = new Map(faqs.map((f) => [f.id, f]));
  const flows = data.flows;

  /* ───────── FAQ start buttons ───────── */
  const toggleFaq = (id: string) => {
    setFaqTouched(true);
    setFaqIds((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= 8) { toast.error("حداکثر ۸ دکمه سوال متداول در شروع گفتگو مجاز است"); return prev; }
      return [...prev, id];
    });
  };
  const moveFaq = (index: number, dir: -1 | 1) => {
    setFaqTouched(true);
    setFaqIds((prev) => {
      const next = [...prev];
      const target = index + dir;
      if (target < 0 || target >= next.length) return prev;
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  };
  const saveFaqButtons = async () => {
    setSavingFaq(true);
    try {
      await api("/api/flows/faq-buttons", { method: "PATCH", body: JSON.stringify({ tenantId, faqIds }) });
      toast.success("دکمه‌های سوالات متداول ذخیره شد.");
      setFaqTouched(false);
      reload();
    } catch (e: any) { toast.error(e.message || "خطا در ذخیره"); } finally { setSavingFaq(false); }
  };

  /* ───────── Flow editor ───────── */
  const openNewFlow = () => setDraft({ name: "مسیر گفتگوی جدید", isActive: false, definition: blankDefinition() });
  const openEditFlow = (flow: FlowRow) => {
    const definition = flow.definition ? JSON.parse(JSON.stringify(flow.definition)) : blankDefinition();
    setDraft({ id: flow.id, name: flow.name || "مسیر گفتگو", isActive: flow.isActive, definition });
  };
  const loadTemplate = () => {
    if (!draft) return;
    setDraft({ ...draft, name: draft.name || "مسیر مسافر و راننده", definition: travelRoleTemplate() });
    toast.success("الگوی مسافر/راننده بارگذاری شد؛ می‌توانید همه متن‌ها را ویرایش کنید.");
  };

  const updateDraft = (patch: Partial<FlowDraft>) => setDraft((d) => (d ? { ...d, ...patch } : d));
  const updateDefinition = (fn: (def: FlowDefinition) => FlowDefinition) =>
    setDraft((d) => (d ? { ...d, definition: fn(d.definition) } : d));
  const updateNode = (nodeId: string, patch: Partial<FlowNode>) =>
    updateDefinition((def) => ({ ...def, nodes: def.nodes.map((n) => (n.id === nodeId ? { ...n, ...patch } : n)) }));
  const addNode = () => {
    const id = randomId("node");
    updateDefinition((def) => ({ ...def, nodes: [...def.nodes, { id, message: "", options: [] }] }));
  };
  const removeNode = (nodeId: string) => {
    updateDefinition((def) => {
      if (def.nodes.length <= 1) return def;
      const nodes = def.nodes.filter((n) => n.id !== nodeId);
      const startNodeId = def.startNodeId === nodeId ? nodes[0].id : def.startNodeId;
      return { ...def, startNodeId, nodes };
    });
  };
  const addOption = (nodeId: string) => {
    const opt: FlowOption = { id: randomId("opt"), label: "", action: "send", message: "" };
    updateDefinition((def) => ({
      ...def,
      nodes: def.nodes.map((n) => (n.id === nodeId ? { ...n, options: [...n.options, opt].slice(0, 8) } : n)),
    }));
  };
  const updateOption = (nodeId: string, optId: string, patch: Partial<FlowOption>) =>
    updateDefinition((def) => ({
      ...def,
      nodes: def.nodes.map((n) =>
        n.id === nodeId
          ? { ...n, options: n.options.map((o) => (o.id === optId ? { ...o, ...patch } : o)) }
          : n
      ),
    }));
  const removeOption = (nodeId: string, optId: string) =>
    updateDefinition((def) => ({
      ...def,
      nodes: def.nodes.map((n) => (n.id === nodeId ? { ...n, options: n.options.filter((o) => o.id !== optId) } : n)),
    }));

  const setOptionAction = (nodeId: string, opt: FlowOption, action: FlowOptionAction) => {
    const patch: Partial<FlowOption> = { action, nextNodeId: undefined, faqId: undefined, message: undefined };
    if (action === "next") {
      const first = draft?.definition.nodes.find((n) => n.id !== nodeId) || draft?.definition.nodes[0];
      patch.nextNodeId = first?.id;
    } else if (action === "faq") {
      patch.faqId = faqs[0]?.id;
    } else if (action === "send") {
      patch.message = opt.message || opt.label;
    } else if (action === "handoff") {
      patch.message = opt.message || "";
    }
    updateOption(nodeId, opt.id, patch);
  };

  const saveDraft = async () => {
    if (!draft) return;
    if (!draft.name.trim()) { toast.error("نام مسیر گفتگو الزامی است"); return; }
    const validated = validateFlowDefinition(draft.definition);
    if (!validated.ok) { toast.error(validated.error); return; }
    setSaving(true);
    try {
      const body = { tenantId, name: draft.name.trim(), definition: validated.definition, isActive: draft.isActive };
      if (draft.id) await api(`/api/flows/${draft.id}`, { method: "PATCH", body: JSON.stringify(body) });
      else await api("/api/flows", { method: "POST", body: JSON.stringify(body) });
      toast.success(draft.isActive ? "مسیر گفتگو ذخیره و به‌عنوان مسیر شروع فعال شد." : "مسیر گفتگو ذخیره شد.");
      setDraft(null);
      reload();
    } catch (e: any) { toast.error(e.message || "خطا در ذخیره مسیر گفتگو"); } finally { setSaving(false); }
  };

  const toggleActive = async (flow: FlowRow) => {
    setBusyFlowId(flow.id);
    try {
      await api(`/api/flows/${flow.id}`, { method: "PATCH", body: JSON.stringify({ tenantId, isActive: !flow.isActive }) });
      toast.success(!flow.isActive ? "این مسیر به‌عنوان مسیر شروع فعال شد." : "مسیر شروع غیرفعال شد.");
      reload();
    } catch (e: any) { toast.error(e.message || "خطا"); } finally { setBusyFlowId(null); }
  };

  const deleteFlow = async (flow: FlowRow) => {
    if (!window.confirm(`مسیر «${flow.name || "بدون نام"}» حذف شود؟`)) return;
    setBusyFlowId(flow.id);
    try {
      await api(`/api/flows/${flow.id}?tenantId=${tenantId}`, { method: "DELETE" });
      toast.success("مسیر گفتگو حذف شد.");
      if (draft?.id === flow.id) setDraft(null);
      reload();
    } catch (e: any) { toast.error(e.message || "خطا"); } finally { setBusyFlowId(null); }
  };

  return (
    <div className="space-y-5">
      <SectionCard
        title="دکمه‌های سوالات متداول در شروع گفتگو"
        description="سوالات متداول انتخاب‌شده به‌صورت دکمه‌های شیشه‌ای زیر پیام خوش‌آمد در ابتدای هر گفتگوی جدید نمایش داده می‌شوند."
        action={
          <Button size="sm" onClick={saveFaqButtons} disabled={savingFaq || !faqTouched} className="gap-1.5">
            {savingFaq ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />} ذخیره دکمه‌ها
          </Button>
        }
      >
        {faqs.length === 0 ? (
          <div className="rounded-lg border border-dashed p-4 text-xs text-muted-foreground leading-6">
            هنوز سوال متداولی در پایگاه دانش ندارید. از تب «پایگاه دانش» یک منبع از نوع «سوال متداول» اضافه کنید تا اینجا قابل انتخاب باشد.
          </div>
        ) : (
          <div className="space-y-2">
            <div className="text-[11px] text-muted-foreground">
              اگر هیچ سوالی را انتخاب نکنید، به‌صورت خودکار ۳ سوال آخر به‌عنوان دکمه شروع نمایش داده می‌شوند. ترتیب انتخاب‌شده همان ترتیب نمایش است.
            </div>
            {faqIds.length > 0 && (
              <div className="rounded-lg border bg-muted/20 p-3">
                <div className="text-xs font-medium mb-2">دکمه‌های فعال (به ترتیب نمایش)</div>
                <div className="flex flex-wrap gap-2">
                  {faqIds.map((id, idx) => {
                    const f = faqById.get(id);
                    return (
                      <div key={id} className="flex items-center gap-1 rounded-full border bg-background pl-2 pr-1 py-1 text-xs">
                        <span className="max-w-[180px] truncate">{f?.question || f?.title || id}</span>
                        <button type="button" onClick={() => moveFaq(idx, -1)} disabled={idx === 0} aria-label="انتقال به بالا" className="p-0.5 rounded hover:bg-accent disabled:opacity-30"><ArrowUp className="size-3" /></button>
                        <button type="button" onClick={() => moveFaq(idx, 1)} disabled={idx === faqIds.length - 1} aria-label="انتقال به پایین" className="p-0.5 rounded hover:bg-accent disabled:opacity-30"><ArrowDown className="size-3" /></button>
                        <button type="button" onClick={() => toggleFaq(id)} aria-label="حذف دکمه" className="p-0.5 rounded hover:bg-accent text-destructive"><Trash2 className="size-3" /></button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
            <div className="grid gap-2">
              {faqs.map((f) => {
                const selected = faqIds.includes(f.id);
                return (
                  <label key={f.id} className={`flex items-center justify-between gap-3 rounded-lg border p-2.5 text-xs cursor-pointer transition ${selected ? "border-primary/50 bg-primary/5" : "hover:bg-accent/50"}`}>
                    <span className="flex items-center gap-2 min-w-0">
                      <input type="checkbox" checked={selected} onChange={() => toggleFaq(f.id)} className="size-4 accent-primary" />
                      <HelpCircle className="size-3.5 text-muted-foreground shrink-0" />
                      <span className="truncate">{f.question || f.title}</span>
                    </span>
                    {selected && <Badge variant="outline" className="text-[10px] shrink-0">دکمه شروع</Badge>}
                  </label>
                );
              })}
            </div>
          </div>
        )}
      </SectionCard>

      <SectionCard
        title="مسیر گفتگو (الگوریتم چندگزینه‌ای)"
        description="برای شروع گفتگو یک درخت تصمیم تعریف کنید؛ هر دکمه می‌تواند به مرحله بعد برود، سوال متداول را نشان دهد، سوال را به هوش مصنوعی بفرستد یا به اپراتور وصل کند."
        action={
          <div className="flex items-center gap-2 flex-wrap">
            <Button size="sm" variant="outline" className="gap-1.5 flex-1 sm:flex-none" onClick={() => setDraft({ name: "مسیر مسافر و راننده", isActive: false, definition: travelRoleTemplate() })}>
              <Sparkles className="size-4" /> الگوی مسافر/راننده
            </Button>
            <Button size="sm" className="gap-1.5 flex-1 sm:flex-none" onClick={openNewFlow}><Plus className="size-4" /> مسیر جدید</Button>
          </div>
        }
      >
        {flows.length === 0 ? (
          <EmptyState icon={GitBranch} title="هنوز مسیر گفتگویی تعریف نشده است" description="یک مسیر جدید بسازید یا از الگوی آماده مسافر/راننده شروع کنید. فقط یک مسیر می‌تواند هم‌زمان به‌عنوان «مسیر شروع» فعال باشد." />
        ) : (
          <div className="space-y-2">
            {flows.map((flow) => (
              <div key={flow.id} className="flex flex-col gap-3 rounded-lg border p-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 text-sm font-medium flex-wrap">
                    <span className="truncate">{flow.name || "مسیر گفتگو"}</span>
                    {flow.isActive && <Badge className="text-[10px] bg-emerald-500/15 text-emerald-800">مسیر شروع فعال</Badge>}
                    <Badge variant="outline" className="text-[10px]">{flow.definition?.nodes?.length || 0} مرحله</Badge>
                  </div>
                  <div className="text-[11px] text-muted-foreground mt-1 line-clamp-2">
                    شروع: {flow.definition?.nodes?.find((n) => n.id === flow.definition?.startNodeId)?.message || "—"}
                  </div>
                </div>
                <div className="flex items-center gap-1.5 flex-wrap w-full sm:w-auto sm:shrink-0">
                  <Button size="sm" variant="outline" className="gap-1 flex-1 sm:flex-none" onClick={() => toggleActive(flow)} disabled={busyFlowId === flow.id}>
                    {busyFlowId === flow.id ? <Loader2 className="size-3.5 animate-spin" /> : <Power className="size-3.5" />} {flow.isActive ? "غیرفعال‌سازی" : "فعال‌سازی"}
                  </Button>
                  <Button size="sm" variant="outline" className="gap-1 flex-1 sm:flex-none" onClick={() => openEditFlow(flow)}>
                    <Pencil className="size-3.5" /> ویرایش
                  </Button>
                  <Button size="icon" variant="ghost" className="size-8 text-destructive shrink-0" onClick={() => deleteFlow(flow)} aria-label="حذف مسیر">
                    <Trash2 className="size-4" />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </SectionCard>

      {draft && (
        <SectionCard
          title={draft.id ? "ویرایش مسیر گفتگو" : "ساخت مسیر گفتگوی جدید"}
          description="مرحله‌ها را از بالا به پایین بسازید. تغییرات فقط پس از ذخیره اعمال می‌شوند."
          action={
            <div className="flex items-center gap-2 flex-wrap">
              <Button size="sm" variant="outline" onClick={() => setDraft(null)} disabled={saving}>انصراف</Button>
              <Button size="sm" onClick={saveDraft} disabled={saving} className="gap-1.5">
                {saving ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />} ذخیره مسیر
              </Button>
            </div>
          }
        >
          <div className="space-y-4">
            <div className="grid sm:grid-cols-[1fr_auto] gap-3 items-end">
              <div className="space-y-1.5">
                <Label htmlFor="flow-name">نام مسیر</Label>
                <Input id="flow-name" value={draft.name} onChange={(e) => updateDraft({ name: e.target.value })} maxLength={120} placeholder="مثلاً مسافر یا راننده" />
              </div>
              <div className="flex items-center gap-2 rounded-lg border p-2.5">
                <Switch checked={draft.isActive} onCheckedChange={(v) => updateDraft({ isActive: v })} />
                <span className="text-xs">فعال به‌عنوان مسیر شروع</span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button type="button" size="sm" variant="outline" className="gap-1.5" onClick={loadTemplate}>
                <Sparkles className="size-3.5" /> بارگذاری الگوی مسافر/راننده
              </Button>
              <Button type="button" size="sm" variant="outline" className="gap-1.5" onClick={addNode}>
                <Plus className="size-3.5" /> افزودن مرحله
              </Button>
            </div>

            <div className="space-y-3">
              {draft.definition.nodes.map((node, nodeIdx) => {
                const isStart = draft.definition.startNodeId === node.id;
                return (
                  <div key={node.id} className={`rounded-xl border p-3 space-y-3 ${isStart ? "border-primary/40 bg-primary/[0.03]" : ""}`}>
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <div className="flex items-center gap-2 text-xs font-semibold">
                        <MessageSquare className="size-3.5 text-primary" />
                        مرحله {nodeIdx + 1}
                        {isStart ? <Badge className="text-[10px] bg-primary/15 text-primary">شروع</Badge> : (
                          <button type="button" onClick={() => updateDefinition((def) => ({ ...def, startNodeId: node.id }))} className="text-[10px] text-muted-foreground hover:text-primary underline">تعیین به‌عنوان شروع</button>
                        )}
                      </div>
                      <Button type="button" size="icon" variant="ghost" className="size-7 text-destructive" onClick={() => removeNode(node.id)} disabled={draft.definition.nodes.length <= 1} aria-label="حذف مرحله">
                        <Trash2 className="size-3.5" />
                      </Button>
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor={`flow-msg-${node.id}`} className="text-xs">پیام منشی در این مرحله</Label>
                      <Textarea
                        id={`flow-msg-${node.id}`}
                        rows={2}
                        value={node.message}
                        onChange={(e) => updateNode(node.id, { message: e.target.value })}
                        placeholder="مثلاً: برای راهنمایی سریع‌تر بگویید مسافر هستید یا راننده؟"
                      />
                    </div>
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] text-muted-foreground">دکمه‌های این مرحله ({node.options.length} از ۸)</span>
                        <Button type="button" size="sm" variant="outline" className="h-7 text-[11px] gap-1" onClick={() => addOption(node.id)} disabled={node.options.length >= 8}>
                          <Plus className="size-3" /> افزودن دکمه
                        </Button>
                      </div>
                      {node.options.length === 0 && (
                        <div className="text-[11px] text-muted-foreground rounded-lg border border-dashed p-2.5">این مرحله فقط پیام نمایش می‌دهد و دکمه‌ای ندارد.</div>
                      )}
                      {node.options.map((opt) => (
                        <div key={opt.id} className="rounded-lg border bg-background p-2.5 space-y-2">
                          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                            <Input
                              value={opt.label}
                              onChange={(e) => updateOption(node.id, opt.id, { label: e.target.value })}
                              placeholder="متن دکمه، مثلاً: مسافر هستم"
                              className="h-8 text-xs flex-1 min-w-0"
                              maxLength={120}
                            />
                            <div className="flex items-center gap-2">
                              <Select value={opt.action} onValueChange={(v) => setOptionAction(node.id, opt, v as FlowOptionAction)}>
                                <SelectTrigger className="h-8 text-xs flex-1 sm:flex-none sm:w-[170px] shrink-0"><SelectValue /></SelectTrigger>
                                <SelectContent>
                                  {(Object.keys(ACTION_LABEL) as FlowOptionAction[]).map((a) => (
                                    <SelectItem key={a} value={a} disabled={a === "faq" && faqs.length === 0}>{ACTION_LABEL[a]}</SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                              <Button type="button" size="icon" variant="ghost" className="size-8 text-destructive shrink-0" onClick={() => removeOption(node.id, opt.id)} aria-label="حذف دکمه">
                                <Trash2 className="size-3.5" />
                              </Button>
                            </div>
                          </div>
                          {opt.action === "next" && (
                            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                              <span className="text-[11px] text-muted-foreground shrink-0">مرحله بعدی:</span>
                              <Select value={opt.nextNodeId || ""} onValueChange={(v) => updateOption(node.id, opt.id, { nextNodeId: v })}>
                                <SelectTrigger className="h-8 text-xs w-full sm:w-auto"><SelectValue placeholder="انتخاب مرحله" /></SelectTrigger>
                                <SelectContent>
                                  {draft.definition.nodes.map((n, i) => (
                                    <SelectItem key={n.id} value={n.id}>مرحله {i + 1}: {(n.message || "بدون پیام").slice(0, 40)}</SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                            </div>
                          )}
                          {opt.action === "send" && (
                            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                              <span className="text-[11px] text-muted-foreground shrink-0 flex items-center gap-1"><Send className="size-3" /> پیام ارسالی به هوش مصنوعی:</span>
                              <Input
                                value={opt.message || ""}
                                onChange={(e) => updateOption(node.id, opt.id, { message: e.target.value })}
                                placeholder={opt.label || "متن پیام"}
                                className="h-8 text-xs flex-1 min-w-0"
                                maxLength={500}
                              />
                            </div>
                          )}
                          {opt.action === "faq" && (
                            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                              <span className="text-[11px] text-muted-foreground shrink-0 flex items-center gap-1"><HelpCircle className="size-3" /> سوال متداول:</span>
                              <Select value={opt.faqId || ""} onValueChange={(v) => updateOption(node.id, opt.id, { faqId: v })}>
                                <SelectTrigger className="h-8 text-xs w-full sm:w-auto"><SelectValue placeholder="انتخاب سوال" /></SelectTrigger>
                                <SelectContent>
                                  {faqs.map((f) => <SelectItem key={f.id} value={f.id}>{(f.question || f.title).slice(0, 60)}</SelectItem>)}
                                </SelectContent>
                              </Select>
                            </div>
                          )}
                          {opt.action === "handoff" && (
                            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                              <span className="text-[11px] text-muted-foreground shrink-0 flex items-center gap-1"><Headphones className="size-3" /> پیام انتقال:</span>
                              <Input
                                value={opt.message || ""}
                                onChange={(e) => updateOption(node.id, opt.id, { message: e.target.value })}
                                placeholder="درخواست شما ثبت شد؛ همکاران ما به‌زودی پاسخ می‌دهند."
                                className="h-8 text-xs flex-1 min-w-0"
                                maxLength={500}
                              />
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </SectionCard>
      )}
    </div>
  );
}
