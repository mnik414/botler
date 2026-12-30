"use client";

import * as React from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Sparkles, Play, Palette, Volume2, Move, MessageCircle, Moon, Bot, RotateCcw, Eye, EyeOff, Search } from "lucide-react";
import {
  AVATAR_ACTION_IDS,
  AVATAR_ACTION_META,
  AVATAR_CATEGORIES,
  AVATAR_CHARACTERS,
  AVATAR_GALLERY_ITEMS,
  AVATAR_IDLE_IDS,
  AVATAR_PRESET_IDS,
  AVATAR_PRESET_META,
  AVATAR_ROAM_IDS,
  avatarDisplayName,
  avatarPresetSettings,
  getAvatarColors,
  getCharacterDef,
  normalizeHexColor,
  normalizeLauncherSize,
  sanitizeAvatarName,
  type AvatarActionId,
  type AvatarIdle,
  type AvatarInteractions,
  type AvatarPreset,
  type AvatarRoam,
  type AvatarSettings,
  type LauncherStyle,
} from "@/lib/avatar/config";
import { mountAvatar, type AvatarController } from "@/lib/avatar/engine";
import { AvatarPortrait } from "@/components/widget/avatar-portrait";
import { MascotGlyph } from "@/components/widget/mascot-glyph";

const ROAM_LABELS: Record<AvatarRoam, string> = { dock: "همین گوشه", near: "حوالی گوشه", page: "کل صفحه" };
const IDLE_LABELS: Record<AvatarIdle, string> = { off: "خاموش", subtle: "ملایم", lively: "پرانرژی" };

const STYLE_OPTIONS: Array<{ id: LauncherStyle; label: string; desc: string }> = [
  { id: "classic", label: "قرص کلاسیک", desc: "همان دکمه فعلی با آیکون و متن" },
  { id: "round", label: "دکمه گرد", desc: "دایره تمیز با نشان باتلر یا لوگو" },
  { id: "logo", label: "لوگوی ثابت", desc: "فقط لوگو یا نشان، بدون زمینه" },
  { id: "mascot", label: "ماسکوت زنده", desc: "۴ شخصیت بامزه + ۱۰۰ ماسکوت شغلی با چهره و حرکت طبیعی" },
];

export function LauncherStylePicker({ value, onChange }: { value: LauncherStyle; onChange: (v: LauncherStyle) => void }) {
  return (
    <div className="grid sm:grid-cols-2 xl:grid-cols-4 gap-3" role="radiogroup" aria-label="استایل دکمه شناور">
      {STYLE_OPTIONS.map((opt) => {
        const active = value === opt.id;
        return (
          <button
            key={opt.id}
            type="button"
            role="radio"
            aria-checked={active}
            data-launcher-style={opt.id}
            onClick={() => onChange(opt.id)}
            className={`text-right rounded-2xl border p-3.5 transition flex gap-3 items-start ${active ? "border-primary bg-primary/5 shadow-sm ring-2 ring-primary/20" : "hover:border-primary/40 hover:bg-muted/30"}`}
          >
            <StyleGlyph style={opt.id} active={active} />
            <span className="min-w-0">
              <span className="block text-sm font-semibold">{opt.label}</span>
              <span className="block text-[11px] leading-5 text-muted-foreground mt-0.5">{opt.desc}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
}

function StyleGlyph({ style, active }: { style: LauncherStyle; active: boolean }) {
  const base = "size-12 rounded-2xl flex items-center justify-center shrink-0 border";
  if (style === "mascot") {
    return (
      <span className={`${base} ${active ? "border-primary/30 bg-white" : "border-border bg-muted/40"}`}>
        <AvatarPortrait avatar={{ character: "pip", palette: "lavender", customColor: "#b7a4ff" }} size={40} />
      </span>
    );
  }
  if (style === "round") {
    return (
      <span className={`${base} ${active ? "border-primary/30 bg-white" : "border-border bg-muted/40"}`}>
        <span className="size-9 rounded-full bg-primary text-primary-foreground flex items-center justify-center shadow-sm"><Sparkles className="size-4" /></span>
      </span>
    );
  }
  if (style === "logo") {
    return (
      <span className={`${base} ${active ? "border-primary/30 bg-white" : "border-border bg-muted/40"}`}>
        <Bot className="size-7 text-foreground" />
      </span>
    );
  }
  return (
    <span className={`${base} ${active ? "border-primary/30 bg-white" : "border-border bg-muted/40"}`}>
      <span className="h-7 rounded-full bg-primary text-primary-foreground px-2 flex items-center gap-1 shadow-sm"><MessageCircle className="size-3" /><span className="w-4 h-1 rounded bg-primary-foreground/70" /></span>
    </span>
  );
}

function ActionChip({ enabled, onClick, children }: { enabled: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded-full border px-3 py-1.5 text-xs font-medium transition inline-flex items-center gap-1.5 ${enabled ? "border-primary/40 bg-primary/10 text-primary" : "text-muted-foreground hover:bg-muted/40 opacity-70"}`}
    >
      {children}
    </button>
  );
}

function Segmented<T extends string>({ value, options, labels, onChange, ariaLabel }: { value: T; options: readonly T[]; labels: Record<T, string>; onChange: (v: T) => void; ariaLabel: string }) {
  return (
    <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label={ariaLabel}>
      {options.map((opt) => (
        <button
          key={opt}
          type="button"
          role="radio"
          aria-checked={value === opt}
          onClick={() => onChange(opt)}
          className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition ${value === opt ? "border-primary bg-primary text-primary-foreground" : "hover:bg-muted/50"}`}
        >
          {labels[opt]}
        </button>
      ))}
    </div>
  );
}

export function AvatarSettingsPanel({ avatar, onChange, launcherSize = 100 }: { avatar: AvatarSettings; onChange: (next: AvatarSettings) => void; launcherSize?: number }) {
  const stageRef = React.useRef<HTMLDivElement>(null);
  const fabRef = React.useRef<HTMLButtonElement>(null);
  const ctrlRef = React.useRef<AvatarController | null>(null);
  const pointerRef = React.useRef<{ id: number; x: number; y: number; dragging: boolean; holding: boolean } | null>(null);
  const holdTimerRef = React.useRef<number | null>(null);
  const [stageNote, setStageNote] = React.useState("بزن یا نگه دار (نمایشی)");
  const [query, setQuery] = React.useState("");
  const character = AVATAR_CHARACTERS[avatar.character] || getCharacterDef(avatar.character);
  const [categoryId, setCategoryId] = React.useState<string>(character.categoryId);
  const displayName = avatarDisplayName(avatar);
  const activeColors = getAvatarColors(avatar.character, avatar.palette, avatar.customColor);
  // Keep the gallery in sync when the saved character loads asynchronously or
  // the business switches tenants while the panel is mounted.
  React.useEffect(() => {
    setCategoryId(getCharacterDef(avatar.character).categoryId);
  }, [avatar.character]);
  const visibleMascots = React.useMemo(() => {
    const q = query.trim().toLowerCase();
    return AVATAR_GALLERY_ITEMS.filter((m) => {
      const matchesQuery = !q || `${m.name} ${m.job} ${m.kit} ${m.tagline} ${m.category} ${m.categoryFa}`.toLowerCase().includes(q);
      const matchesCategory = !!q || categoryId === "all" || m.categoryId === categoryId;
      return matchesQuery && matchesCategory;
    });
  }, [query, categoryId]);

  const updateInteractions = React.useCallback((patch: Partial<AvatarInteractions>) => {
    onChange({
      ...avatar,
      preset: "custom",
      interactions: { ...avatar.interactions, ...patch, actions: patch.actions ? [...patch.actions] : [...avatar.interactions.actions] },
    });
  }, [avatar, onChange]);

  const chooseCharacter = (id: AvatarSettings["character"]) => {
    const oldDef = getCharacterDef(avatar.character);
    const def = getCharacterDef(id);
    const currentName = sanitizeAvatarName(avatar.name);
    // Keep an explicitly chosen custom name; otherwise follow the new mascot's
    // own built-in name so the AI and widget immediately know who it is.
    const nextName = !currentName || currentName === oldDef.name ? def.name : avatar.name;
    const storedColor = normalizeHexColor(avatar.customColor);
    const palette = def.kind === "job"
      ? (avatar.palette === "custom" && storedColor ? "custom" : "default")
      : (avatar.palette === "custom" || def.palettes.some((p) => p.id === avatar.palette) ? avatar.palette : def.palettes[0].id);
    const fallbackColor = def.kind === "job"
      ? getAvatarColors(def.id, "default").body
      : (def.palettes[0]?.body || "#b7a4ff");
    const keepCustom = avatar.palette === "custom" && !!storedColor;
    const nextCustom = def.kind === "job" && !keepCustom ? fallbackColor : (storedColor || fallbackColor);
    onChange({ ...avatar, character: def.id, name: nextName, palette, customColor: nextCustom });
    setCategoryId(def.categoryId);
  };

  const choosePreset = (preset: AvatarPreset) => {
    onChange(avatarPresetSettings(preset, avatar));
  };

  const toggleAction = (action: AvatarActionId) => {
    const has = avatar.interactions.actions.includes(action);
    const next = AVATAR_ACTION_IDS.filter((a) => (has ? a !== action : avatar.interactions.actions.includes(a) || a === action));
    updateInteractions({ actions: [...next] });
  };

  // ── interactive preview controller ──────────────────────────────────────
  React.useEffect(() => {
    if (!stageRef.current || !fabRef.current) return;
    const c = mountAvatar({
      mode: "stage",
      host: stageRef.current,
      anchorEl: fabRef.current,
      character: avatar.character,
      palette: avatar.palette,
      customColor: avatar.customColor,
      name: displayName,
      size: Math.max(48, Math.round(104 * normalizeLauncherSize(launcherSize) / 100)),
      position: "left",
      showShadow: avatar.shadow !== false,
      language: "fa",
      interactions: avatar.interactions,
      actions: avatar.interactions.actions,
    });
    ctrlRef.current = c;
    return () => {
      c.destroy();
      ctrlRef.current = null;
      pointerRef.current = null;
      if (holdTimerRef.current !== null) { window.clearTimeout(holdTimerRef.current); holdTimerRef.current = null; }
    };
  }, [avatar.character, avatar.palette, avatar.customColor, avatar.preset, avatar.shadow, avatar.interactions, avatar.size, launcherSize]);

  const clearHold = () => {
    if (holdTimerRef.current !== null) {
      window.clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
  };

  const onPreviewPointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    const c = ctrlRef.current;
    if (!c) return;
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch {}
    c.unlockAudio();
    c.wake(true);
    clearHold();
    pointerRef.current = { id: e.pointerId, x: e.clientX, y: e.clientY, dragging: false, holding: false };
    const pid = e.pointerId;
    holdTimerRef.current = window.setTimeout(() => {
      holdTimerRef.current = null;
      const p = pointerRef.current;
      if (!p || p.id !== pid || p.dragging) return;
      p.holding = true;
      c.setPhase("recording");
      setStageNote("در حال شنیدن… (نمایشی؛ در ویجت واقعی ضبط شروع می‌شود)");
    }, 420);
  };

  const onPreviewPointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    const p = pointerRef.current;
    const c = ctrlRef.current;
    if (!p || !c || p.id !== e.pointerId) return;
    const dist = Math.hypot(e.clientX - p.x, e.clientY - p.y);
    if (!p.holding && !p.dragging && avatar.interactions.drag && dist > 8) {
      clearHold();
      p.dragging = true;
      c.startDrag(p.x, p.y);
      c.moveDrag(e.clientX, e.clientY);
      return;
    }
    if (p.dragging) c.moveDrag(e.clientX, e.clientY);
  };

  const onPreviewPointerUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    const p = pointerRef.current;
    const c = ctrlRef.current;
    pointerRef.current = null;
    clearHold();
    if (!p || !c || p.id !== e.pointerId) return;
    if (p.dragging) { c.endDrag(); setStageNote("بزن یا نگه دار (نمایشی)"); return; }
    if (p.holding) {
      c.setPhase("idle");
      setStageNote("رها شد؛ در ویجت واقعی پیام ارسال می‌شود");
      window.setTimeout(() => setStageNote("بزن یا نگه دار (نمایشی)"), 2200);
      return;
    }
    c.poke();
    setStageNote("بوپ! برای ضبط، نگه دار");
  };

  const onPreviewPointerCancel = (e: React.PointerEvent<HTMLButtonElement>) => {
    const p = pointerRef.current;
    const c = ctrlRef.current;
    pointerRef.current = null;
    clearHold();
    if (!p || !c || p.id !== e.pointerId) return;
    if (p.dragging) c.cancelDrag();
    else if (p.holding) c.setPhase("idle");
    setStageNote("بزن یا نگه دار (نمایشی)");
  };

  const tryAction = (action: AvatarActionId) => {
    const c = ctrlRef.current;
    if (!c) return;
    c.unlockAudio();
    c.playAction(action);
  };

  const enabledActions = avatar.interactions.actions;

  return (
    <div className="space-y-6">
      <div className="grid xl:grid-cols-[minmax(0,1fr)_340px] gap-6">
        <div className="space-y-6 min-w-0">
          {/* Character gallery + custom name */}
          <div className="space-y-4">
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-semibold"><Sparkles className="size-4 text-primary" /> انتخاب ماسکوت</div>
                <span className="text-[11px] text-muted-foreground">۴ شخصیت بامزه + ۱۰۰ ماسکوت شغلی</span>
              </div>
              <div className="relative">
                <Search className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="جستجو در نام ماسکوت، شغل، دسته یا وسیله..."
                  aria-label="جستجوی ماسکوت"
                  className="pr-9"
                />
              </div>
              <div className="flex gap-1.5 overflow-x-auto pb-1 scroll-area" role="tablist" aria-label="دسته‌بندی ماسکوت‌ها">
                <button
                  type="button"
                  role="tab"
                  aria-selected={categoryId === "all" && !query.trim()}
                  onClick={() => setCategoryId("all")}
                  className={`shrink-0 rounded-full border px-3 py-1.5 text-[11px] font-medium transition ${categoryId === "all" && !query.trim() ? "border-primary bg-primary text-primary-foreground" : "hover:bg-muted/50"}`}
                >
                  همه {AVATAR_GALLERY_ITEMS.length.toLocaleString("fa-IR")}
                </button>
                {AVATAR_CATEGORIES.map((cat) => {
                  const active = categoryId === cat.id && !query.trim();
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => { setQuery(""); setCategoryId(cat.id); }}
                      className={`shrink-0 rounded-full border px-3 py-1.5 text-[11px] font-medium transition ${active ? "border-primary bg-primary text-primary-foreground" : "hover:bg-muted/50"}`}
                    >
                      {cat.labelFa}
                    </button>
                  );
                })}
              </div>
              <div className="max-h-[430px] overflow-y-auto rounded-2xl border bg-muted/20 p-2 scroll-area" data-avatar-gallery>
                {visibleMascots.length ? (
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2" role="radiogroup" aria-label="ماسکوت‌ها">
                    {visibleMascots.map((m) => {
                      const active = avatar.character === m.id;
                      return (
                        <button
                          key={m.id}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          data-avatar-character={m.id}
                          onClick={() => chooseCharacter(m.id)}
                          title={`${m.name} — ${m.job}`}
                          className={`rounded-xl border p-2 text-center transition ${active ? "border-primary bg-primary/5 ring-2 ring-primary/20" : "bg-background/60 hover:border-primary/40 hover:bg-muted/40"}`}
                        >
                          <span className="mx-auto flex size-[68px] items-center justify-center rounded-xl bg-gradient-to-b from-white to-muted/50 dark:from-slate-800 dark:to-slate-900">
                            <MascotGlyph character={m.id} palette={m.id === avatar.character ? avatar.palette : (m.palettes[0]?.id || "default")} customColor={m.id === avatar.character ? avatar.customColor : (m.palettes[0]?.body || "")} size={62} />
                          </span>
                          <span className="mt-1 block truncate text-xs font-semibold" dir="ltr">{m.name}</span>
                          <span className="mt-0.5 block truncate text-[10px] leading-4 text-muted-foreground" dir="ltr">{m.job}</span>
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <div className="grid place-items-center px-4 py-10 text-center text-xs text-muted-foreground">
                    ماسکوت دیگری با این جستجو پیدا نشد. یک عبارت دیگر امتحان کنید.
                  </div>
                )}
              </div>
            </div>

            <div className="space-y-3 rounded-2xl border bg-background/60 p-3.5">
              <div className="flex items-start gap-3 min-w-0">
                <span className="flex size-[62px] shrink-0 items-center justify-center rounded-2xl bg-gradient-to-b from-white to-muted/60 dark:from-slate-800 dark:to-slate-900">
                  <MascotGlyph character={avatar.character} palette={avatar.palette} customColor={avatar.customColor} size={56} />
                </span>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                    <span className="text-sm font-semibold" dir="ltr">{character.name}</span>
                    <span className="text-[11px] text-muted-foreground" dir="ltr">· {character.job}</span>
                  </div>
                  <div className="mt-0.5 text-[11px] leading-5 text-muted-foreground">«{character.tagline}»</div>
                  <div className="mt-0.5 text-[10px] leading-4 text-muted-foreground" dir="ltr">{character.kit}</div>
                </div>
              </div>
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <Label htmlFor="avatar-name" className="text-xs font-semibold">نام ماسکوت</Label>
                  {sanitizeAvatarName(avatar.name) && sanitizeAvatarName(avatar.name) !== character.name && (
                    <button
                      type="button"
                      onClick={() => onChange({ ...avatar, name: character.name })}
                      className="text-[11px] text-primary hover:underline"
                    >
                      بازگشت به نام پیش‌فرض «{character.name}»
                    </button>
                  )}
                </div>
                <Input
                  id="avatar-name"
                  value={avatar.name}
                  maxLength={60}
                  onChange={(e) => onChange({ ...avatar, name: sanitizeAvatarName(e.target.value) })}
                  placeholder={`نام پیش‌فرض: ${character.name}`}
                  aria-label="نام ماسکوت"
                  data-avatar-name-input
                />
                <p className="text-[11px] leading-5 text-muted-foreground">
                  ماسکوت با همین نام معرفی می‌شود و در پاسخ به «اسمت چیه؟»، پیام خوش‌آمد و گفتار هوشمند ویجت از آن استفاده می‌کند. نام فعلی: <strong>{displayName}</strong>
                </p>
              </div>
            </div>
          </div>

          <div className="space-y-3">
            <div className="flex items-center gap-2 text-sm font-semibold"><Palette className="size-4 text-primary" /> رنگ کاراکتر</div>
            <div className="flex flex-wrap gap-2 items-center">
              {character.kind === "job" && (() => {
                const baseColors = getAvatarColors(character.id, "default");
                const active = avatar.palette !== "custom";
                return (
                  <button
                    type="button"
                    title={`رنگ اصلی — ${baseColors.body}`}
                    aria-label={`رنگ اصلی ${baseColors.body}`}
                    aria-pressed={active}
                    onClick={() => onChange({ ...avatar, palette: "default" })}
                    className={`relative size-10 rounded-full border-2 transition hover:scale-105 ${active ? "border-foreground scale-110 shadow-sm" : "border-white/70 shadow-sm"}`}
                    style={{ background: `linear-gradient(135deg, ${baseColors.body}, ${baseColors.accent})` }}
                  >
                    {active && <span className="absolute -bottom-1 -left-1 size-3.5 rounded-full border-2 border-background bg-primary" />}
                  </button>
                );
              })()}
              {character.palettes.map((p) => {
                const active = avatar.palette === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    title={`${p.labelFa} — ${p.body}`}
                    aria-label={`رنگ ${p.labelFa}`}
                    aria-pressed={active}
                    onClick={() => onChange({ ...avatar, palette: p.id })}
                    className={`relative size-10 rounded-full border-2 transition hover:scale-105 ${active ? "border-foreground scale-110 shadow-sm" : "border-white/70 shadow-sm"}`}
                    style={{ background: `linear-gradient(135deg, ${p.body}, ${p.accent})` }}
                  >
                    {active && <span className="absolute -bottom-1 -left-1 size-3.5 rounded-full border-2 border-background bg-primary" />}
                  </button>
                );
              })}
              <div
                className={`h-10 rounded-full border px-3 text-xs font-medium inline-flex items-center gap-2 transition ${avatar.palette === "custom" ? "border-foreground bg-muted/50" : "hover:bg-muted/40"}`}
              >
                <button
                  type="button"
                  aria-pressed={avatar.palette === "custom"}
                  onClick={() => onChange({ ...avatar, palette: "custom", customColor: normalizeHexColor(avatar.customColor) || activeColors.body })}
                  className="inline-flex items-center gap-2"
                >
                  <span className="size-5 rounded-full border" style={{ background: normalizeHexColor(avatar.customColor) || activeColors.body }} />
                  رنگ دلخواه
                </button>
                <input
                  type="color"
                  aria-label="انتخاب رنگ دلخواه کاراکتر"
                  value={normalizeHexColor(avatar.customColor) || activeColors.body}
                  onChange={(e) => onChange({ ...avatar, palette: "custom", customColor: e.target.value })}
                  className="size-6 cursor-pointer rounded border-0 bg-transparent p-0"
                />
              </div>
              <span className="text-[11px] text-muted-foreground ms-auto" dir="ltr">{activeColors.body}</span>
            </div>
          </div>

          {/* Presets */}
          <div className="space-y-3">
            <div className="flex items-center gap-2 text-sm font-semibold"><Sparkles className="size-4 text-primary" /> میزان شیطونی و آزادی</div>
            <div className="grid sm:grid-cols-2 gap-2.5">
              {AVATAR_PRESET_IDS.map((p) => {
                const meta = AVATAR_PRESET_META[p];
                const active = avatar.preset === p;
                return (
                  <button
                    key={p}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    data-avatar-preset={p}
                    onClick={() => choosePreset(p)}
                    className={`text-right rounded-xl border p-3 transition ${active ? "border-primary bg-primary/5 ring-2 ring-primary/20" : "hover:border-primary/40 hover:bg-muted/30"}`}
                  >
                    <span className="text-sm font-semibold">{meta.labelFa} <span className="text-[10px] font-normal text-muted-foreground" dir="ltr">{meta.label}</span></span>
                    <span className="mt-1 block text-[11px] leading-5 text-muted-foreground">{meta.descriptionFa}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex items-start justify-between gap-3 rounded-2xl border p-3.5">
            <div className="flex items-start gap-3 min-w-0">
              <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted">
                {avatar.shadow !== false ? <Eye className="size-4 text-primary" /> : <EyeOff className="size-4 text-muted-foreground" />}
              </span>
              <div className="min-w-0">
                <div className="text-sm font-medium">سایه زیر کاراکتر</div>
                <div className="mt-0.5 text-[11px] leading-5 text-muted-foreground">
                  سایه بیضی زیر کاراکتر را نشان بده یا کاملاً مخفی کن. در هر دو حالت، حباب گفتگو با حرکت کاراکتر هماهنگ می‌ماند.
                </div>
              </div>
            </div>
            <Switch
              checked={avatar.shadow !== false}
              onCheckedChange={(v) => onChange({ ...avatar, shadow: v })}
              aria-label="نمایش سایه زیر کاراکتر"
              data-avatar-shadow={avatar.shadow !== false ? "on" : "off"}
            />
          </div>

          {/* Custom interactions */}
          <div className="space-y-4 rounded-2xl border p-4">
            <div className="flex items-center justify-between gap-2">
              <div className="text-sm font-semibold">تنظیمات دقیق رفتار</div>
              <span className="text-[11px] text-muted-foreground">هر تغییر، حالت را روی «سفارشی» می‌گذارد</span>
            </div>
            <div className="grid md:grid-cols-2 gap-x-6 gap-y-3">
              <ToggleRow icon={<Move className="size-4" />} title="کشیدن و پرت‌کردن" desc="گرفتن کاراکتر و رها کردنش با فنر و بازگشت به خانه" checked={avatar.interactions.drag} onChange={(v) => updateInteractions({ drag: v })} />
              <ToggleRow icon={<Sparkles className="size-4" />} title="واکنش به بزن‌زدن" desc="بوپ، چشمک و دلخوری بعد از پنج ضربه پشت‌سرهم" checked={avatar.interactions.poke} onChange={(v) => updateInteractions({ poke: v })} />
              <ToggleRow icon={<MessageCircle className="size-4" />} title="وراجی گاه‌به‌گاه" desc="حباب‌های کوتاه و بی‌صدا وقتی مشغول نیست" checked={avatar.interactions.idleChatter} onChange={(v) => updateInteractions({ idleChatter: v })} />
              <ToggleRow icon={<Moon className="size-4" />} title="چرت بعد از بی‌تحرکی" desc="بعد از مدت تعیین‌شده چشم‌ها را می‌بندد و با حرکت بیدار می‌شود" checked={avatar.interactions.nap} onChange={(v) => updateInteractions({ nap: v })} />
              <ToggleRow icon={<Volume2 className="size-4" />} title="افکت‌های صوتی" desc="بوق و جیغ‌های شیطون؛ فقط بعد از اولین لمس، و هیچ‌وقت در حالت آرام" checked={avatar.interactions.sound} onChange={(v) => updateInteractions({ sound: v })} />
              <ToggleRow icon={<Bot className="size-4" />} title="اجرای دستورهای گفتگو" desc="اگر کاربر گفت «برقص» یا «کلوچه بده»، دستیار همان کار را از کاراکتر بخواهد" checked={avatar.interactions.aiActions} onChange={(v) => updateInteractions({ aiActions: v })} />
            </div>

            <div className="grid sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label className="text-xs">محدوده گشت‌زدن</Label>
                <Segmented value={avatar.interactions.roam} options={AVATAR_ROAM_IDS} labels={ROAM_LABELS} onChange={(v) => updateInteractions({ roam: v })} ariaLabel="محدوده گشت‌زدن" />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">انرژی بازی‌های خودکار</Label>
                <Segmented value={avatar.interactions.idle} options={AVATAR_IDLE_IDS} labels={IDLE_LABELS} onChange={(v) => updateInteractions({ idle: v })} ariaLabel="انرژی بازی‌های خودکار" />
              </div>
            </div>

            <div className="grid sm:grid-cols-2 gap-4 items-end">
              <div className="space-y-1.5">
                <Label htmlFor="avatar-volume" className="text-xs flex items-center gap-1.5"><Volume2 className="size-3.5" /> بلندی صدای افکت‌ها ({avatar.interactions.volume}٪)</Label>
                <input
                  id="avatar-volume"
                  type="range"
                  min={0}
                  max={100}
                  step={5}
                  value={avatar.interactions.volume}
                  onChange={(e) => updateInteractions({ volume: Number(e.target.value) })}
                  className="w-full accent-primary"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="avatar-nap" className="text-xs">چرت بعد از چند ثانیه بی‌تحرکی؟</Label>
                <input
                  id="avatar-nap"
                  type="number"
                  min={10}
                  max={600}
                  step={5}
                  disabled={!avatar.interactions.nap}
                  value={avatar.interactions.napAfterSec}
                  onChange={(e) => updateInteractions({ napAfterSec: Math.max(10, Math.min(600, Number(e.target.value) || 30)) })}
                  className="h-9 w-28 rounded-md border bg-background px-2 text-sm disabled:opacity-50"
                />
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <Label className="text-xs">کارهایی که کاراکتر بلد است</Label>
                <span className="text-[11px] text-muted-foreground">{enabledActions.length} از {AVATAR_ACTION_IDS.length} فعال</span>
              </div>
              <div className="flex flex-wrap gap-2">
                {AVATAR_ACTION_IDS.map((a) => {
                  const on = enabledActions.includes(a);
                  return (
                    <ActionChip key={a} enabled={on} onClick={() => toggleAction(a)}>
                      {on ? "✓" : "＋"} {AVATAR_ACTION_META[a].labelFa}
                    </ActionChip>
                  );
                })}
              </div>
              {!avatar.interactions.aiActions && (
                <p className="text-[11px] text-muted-foreground">اجرای دستورهای گفتگویی خاموش است؛ این کارها فقط در پیش‌نمایش و بازی‌های خودکار در دسترس‌اند.</p>
              )}
            </div>
            {avatar.preset !== "custom" && (
              <button type="button" onClick={() => onChange({ ...avatar, preset: "custom", interactions: { ...avatar.interactions, actions: [...avatar.interactions.actions] } })} className="text-[11px] text-primary hover:underline inline-flex items-center gap-1">
                <RotateCcw className="size-3" /> کپی این پیش‌تنظیم برای ویرایش دستی
              </button>
            )}
          </div>
        </div>

        {/* Live preview */}
        <div className="space-y-3">
          <div className="text-sm font-semibold flex items-center gap-2"><Play className="size-4 text-primary" /> پیش‌نمایش زنده و تعاملی</div>
          <div className="rounded-[1.8rem] border bg-gradient-to-b from-sky-50 via-violet-50 to-amber-50 p-2 shadow-inner dark:from-slate-900 dark:via-slate-900 dark:to-slate-800">
            <div ref={stageRef} className="relative h-[330px] w-full overflow-hidden rounded-[1.4rem]">
              <div className="pointer-events-none absolute right-3 top-3 rounded-full border border-white/70 bg-white/80 px-2.5 py-1 text-[10px] font-medium text-slate-600 shadow-sm backdrop-blur dark:border-slate-700 dark:bg-slate-900/80 dark:text-slate-300">
                {stageNote}
              </div>
              <div className="pointer-events-none absolute bottom-4 right-4 w-[180px] rounded-2xl border border-white/80 bg-white/85 p-3 shadow-xl backdrop-blur dark:border-slate-700 dark:bg-slate-900/85">
                <div className="flex items-center gap-2">
                  <span className="size-6 rounded-full bg-primary/15 flex items-center justify-center"><Sparkles className="size-3.5 text-primary" /></span>
                  <div className="space-y-1 flex-1">
                    <div className="h-1.5 w-16 rounded bg-slate-300/80 dark:bg-slate-600" />
                    <div className="h-1.5 w-10 rounded bg-slate-200 dark:bg-slate-700" />
                  </div>
                </div>
                <div className="mt-2.5 space-y-1.5">
                  <div className="h-5 w-4/5 rounded-lg bg-slate-200/80 dark:bg-slate-700" />
                  <div className="ms-auto h-5 w-3/5 rounded-lg bg-primary/20" />
                </div>
              </div>
              <button
                ref={fabRef}
                type="button"
                aria-label="پیش‌نمایش تعاملی کاراکتر"
                onPointerDown={onPreviewPointerDown}
                onPointerMove={onPreviewPointerMove}
                onPointerUp={onPreviewPointerUp}
                onPointerCancel={onPreviewPointerCancel}
                onContextMenu={(e) => e.preventDefault()}
                className="!absolute rounded-full border-0 bg-transparent p-0 shadow-none outline-none focus-visible:ring-4 focus-visible:ring-primary/40"
              />
            </div>
          </div>
          <p className="text-[11px] leading-5 text-muted-foreground">
            بزن تا بوپ شود، نگه دار تا حالت ضبط را ببینی، و اگر «کشیدن و پرت‌کردن» روشن است بکشش و رها کن. نگه‌داشتن در ویجت واقعی ضبط صدا را شروع می‌کند.
          </p>
          <div className="space-y-2">
            <div className="text-xs font-medium text-muted-foreground">امتحان کارها روی همین پیش‌نمایش:</div>
            <div className="flex flex-wrap gap-2">
              {AVATAR_ACTION_IDS.map((a) => {
                const allowed = enabledActions.includes(a);
                return (
                  <Button
                    key={a}
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={!allowed}
                    data-preview-action={a}
                    onClick={() => tryAction(a)}
                    className="h-7 rounded-full px-3 text-[11px]"
                  >
                    {AVATAR_ACTION_META[a].labelFa}
                  </Button>
                );
              })}
            </div>
            {AVATAR_ACTION_IDS.some((a) => !enabledActions.includes(a)) && (
              <p className="text-[11px] text-muted-foreground">کارهای غیرفعال حتی با درخواست کاربر هم اجرا نمی‌شوند.</p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function ToggleRow({ icon, title, desc, checked, onChange }: { icon: React.ReactNode; title: string; desc: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="flex items-start justify-between gap-3">
      <div className="min-w-0">
        <div className="text-xs font-medium flex items-center gap-1.5">{icon} {title}</div>
        <div className="text-[11px] leading-5 text-muted-foreground mt-0.5">{desc}</div>
      </div>
      <Switch checked={checked} onCheckedChange={onChange} aria-label={title} />
    </div>
  );
}
