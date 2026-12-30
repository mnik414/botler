// Botler avatar runtime: a tiny spring-physics SVG character controller.
// Shared by the widget loader (bundled into widget-avatar-<hash>.js) and the
// dashboard/chat React previews. No framework dependencies, no eval.

import {
  AVATAR_ACTION_IDS,
  AVATAR_CHARACTERS,
  AVATAR_MOOD_IDS,
  normalizeAvatarCharacterId,
  normalizeHexColor,
  AVATAR_SIZE_PX,
  defaultInteractions,
  getCharacterDef,
  AVATAR_CORNER_IDS,
  type AvatarActionId,
  type AvatarCharacterId,
  type AvatarCorner,
  type AvatarIdle,
  type AvatarInteractions,
  type AvatarMood,
  type AvatarRoam,
} from "./config";
import { buildCharacterSvg, RIG_INFO } from "./characters";
import { jobMouthGeometry } from "./rig-profile";

export type AvatarPhase = "idle" | "recording" | "transcribing" | "thinking" | "speaking" | (string & {});

export interface AvatarMountOptions {
  mode?: "fixed" | "stage" | "portrait";
  host: HTMLElement | ShadowRoot;
  anchorEl?: HTMLElement;
  character?: AvatarCharacterId;
  palette?: string;
  customColor?: string;
  size?: number;
  position?: "left" | "right";
  corner?: AvatarCorner;
  marginX?: number;
  marginY?: number;
  point?: { x: number; y: number } | null;
  language?: string;
  // Optional mascot/assistant display name used for personalised greetings.
  name?: string;
  sound?: boolean;
  volume?: number;
  interactions?: Partial<AvatarInteractions>;
  actions?: AvatarActionId[];
  // AI-generated site-aware chatter lines; when present they replace the
  // built-in static mutter pool (with cooldown control).
  chatterLines?: string[];
  chatterCooldownMs?: number;
  // Admin-controlled speech-bubble timing. When smart mode is on, reading
  // time scales with the bubble text length on top of the base timeout.
  bubbleBaseTimeoutMs?: number;
  bubbleSmartTimeout?: boolean;
  showShadow?: boolean;
  reducedMotion?: boolean;
  entrance?: boolean;
  onAction?: (action: AvatarActionId) => void;
  onPoke?: (count: number) => void;
}

export interface AvatarController {
  setPhase(phase: AvatarPhase): void;
  setMood(mood: AvatarMood, holdMs?: number): void;
  setOpen(open: boolean): void;
  setHidden(hidden: boolean): void;
  wake(force?: boolean): void;
  poke(): void;
  playAction(action: AvatarActionId): boolean;
  speak(text: string): void;
  say(text: string, ms?: number): void;
  setChatterLines(lines: string[]): void;
  unlockAudio(): void;
  startDrag(clientX: number, clientY: number): void;
  moveDrag(clientX: number, clientY: number): void;
  endDrag(): void;
  cancelDrag(): void;
  goHome(): void;
  setCorner(corner: AvatarCorner, opts?: { instant?: boolean }): void;
  setMargins(margins: { x?: number; y?: number } | null, opts?: { instant?: boolean }): void;
  setDock(point: { x: number; y: number } | null, opts?: { instant?: boolean }): void;
  setPerch(point: { x: number; y: number } | null): void;
  hello(): void;
  resize(): void;
  getState(): { x: number; y: number; size: number; mode: string; mood: AvatarMood; asleep: boolean; dragging: boolean; actionBusy: boolean };
  destroy(): void;
}

interface FaceParams {
  eye: string;
  open: number;
  size: number;
  s: number;
  w: number;
  o: number;
  r: number;
  browA: number;
  browY: number;
  browO: number;
  browR: number;
  cheek: number;
  ear: number;
  tilt: number;
  lookX: number;
  lookY: number;
}

const BASE: FaceParams = {
  eye: "round", open: 1, size: 1, s: 1, w: 17, o: 0, r: 0,
  browA: 0, browY: 0, browO: 0, browR: 0, cheek: 0.8, ear: 0, tilt: 0, lookX: 0, lookY: 0,
};

const MOODS: Record<AvatarMood, { f: Partial<FaceParams> }> = {
  happy: { f: { o: 0.12 } },
  love: { f: { eye: "heart", o: 0.4, w: 19, cheek: 1.2, ear: 5 } },
  curious: { f: { size: 1.12, s: 0.3, w: 10, browO: 1, browR: -10, browY: -3, tilt: 9, ear: -6 } },
  surprised: { f: { size: 1.3, s: 0, w: 10, o: 0.62, r: 1, browO: 1, browY: -12, ear: -14 } },
  sad: { f: { size: 1.05, s: -0.9, w: 13, browO: 1, browA: -20, browY: 2, cheek: 0.4, ear: 32, tilt: -5 } },
  grumpy: { f: { open: 0.66, s: -0.65, w: 14, browO: 1, browA: 22, browY: 9, cheek: 1, ear: 20 } },
  sleepy: { f: { eye: "shut", s: 0.3, w: 8, o: 0.12, r: 1, cheek: 0.6, ear: 24, tilt: 6 } },
  dizzy: { f: { eye: "spiral", s: -0.2, w: 15, o: 0.3, ear: 14 } },
};

const MOUTH_SHAPES: Array<[RegExp, { o: number; w: number; r: number }]> = [
  [/[a]/, { o: 0.85, w: 18, r: 0.2 }],
  [/[e]/, { o: 0.5, w: 20, r: 0 }],
  [/[iy]/, { o: 0.36, w: 21, r: 0 }],
  [/[o]/, { o: 0.78, w: 12, r: 1 }],
  [/[uwq]/, { o: 0.4, w: 8, r: 1 }],
  [/[mbp]/, { o: 0, w: 15, r: 0 }],
  [/[fv]/, { o: 0.14, w: 15, r: 0 }],
  [/[ltdnszrcgkjxh]/, { o: 0.27, w: 17, r: 0.1 }],
];

interface JobRigProfile {
  eye: string;
  face: FaceParams;
  hands: "separate" | "both";
  handL: { x: number; y: number };
  handR: { x: number; y: number };
  handLFree: boolean;
  handRFree: boolean;
  footL: { x: number; y: number };
  footR: { x: number; y: number };
}

function parseJobPoint(raw: string | null | undefined, fallback: [number, number]): { x: number; y: number } {
  const parts = String(raw || "").trim().split(/\s+/).map(Number);
  if (parts.length >= 2 && Number.isFinite(parts[0]) && Number.isFinite(parts[1])) return { x: parts[0], y: parts[1] };
  return { x: fallback[0], y: fallback[1] };
}
function parseJobNumber(raw: string | null | undefined, fallback: number): number {
  const n = Number(raw);
  return Number.isFinite(n) ? n : fallback;
}
function readJobProfile(svg: SVGElement | null): JobRigProfile | null {
  if (!svg) return null;
  const ds = svg.dataset;
  if (ds.rig !== "job") return null;
  const eye = ds.eye || "round";
  const face: FaceParams = {
    ...BASE,
    eye,
    open: 1,
    size: parseJobNumber(ds.eyeSize, 1),
    o: parseJobNumber(ds.mouthO, BASE.o),
    s: parseJobNumber(ds.mouthS, BASE.s),
    w: parseJobNumber(ds.mouthW, BASE.w),
    r: parseJobNumber(ds.mouthR, BASE.r),
    browO: parseJobNumber(ds.browO, 0),
    browA: parseJobNumber(ds.browA, 0),
    browY: parseJobNumber(ds.browY, 0),
    browR: parseJobNumber(ds.browR, 0),
    cheek: 0.85,
    ear: 0,
    tilt: 0,
    lookX: 0,
    lookY: 0,
  };
  return {
    eye,
    face,
    hands: ds.hands === "both" ? "both" : "separate",
    handL: parseJobPoint(ds.handL, [44, 180]),
    handR: parseJobPoint(ds.handR, [196, 180]),
    handLFree: ds.handLFree !== "0",
    handRFree: ds.handRFree !== "0",
    footL: parseJobPoint(ds.footL, [92, 213]),
    footR: parseJobPoint(ds.footR, [148, 213]),
  };
}

function makeJobMoodTargets(base: FaceParams): Record<AvatarMood, Partial<FaceParams>> {
  const closedBase = base.eye === "shut" || base.eye === "arc" || base.eye === "wink" || base.eye === "sleepy";
  return {
    happy: base.s < 0.2 ? { s: 0.32 } : {},
    love: { eye: "heart", o: Math.max(base.o, 0.45), s: Math.max(0.45, base.s), w: Math.max(12, base.w + 1), cheek: 1.2, ear: 5, browO: 0 },
    curious: { eye: closedBase ? "round" : base.eye, size: base.size * 1.1, s: Math.max(0.2, base.s * 0.55), w: Math.max(12, base.w * 0.8), browO: 1, browA: -4, browY: -3, browR: -10, ear: -6, tilt: 8 },
    surprised: { eye: "round", size: base.size * 1.22, s: 0.1, w: Math.max(10, Math.min(16, base.w * 0.6)), o: 0.82, r: 0.6, browO: 1, browA: 0, browY: -10, browR: 0, ear: -12, tilt: 0 },
    sad: { eye: "round", size: base.size * 1.04, s: -0.75, o: 0.12, w: 15, r: 0.15, browO: 1, browA: -20, browY: 2, browR: 0, cheek: 0.45, ear: 24, tilt: -4 },
    grumpy: { eye: "round", size: base.size * 0.95, s: -0.55, o: 0.09, w: 17, r: 0.2, browO: 1, browA: 22, browY: 8, browR: 0, cheek: 0.95, ear: 14, tilt: -3 },
    sleepy: { eye: "shut", s: 0.15, o: 0.16, w: 10, r: 0.5, cheek: 0.6, browO: 0, ear: 20, tilt: 6 },
    dizzy: { eye: "spiral", s: 0.1, o: 0.3, w: 16, r: 0.15, cheek: 0.78, browO: 0.35, browA: 4, browY: 0, browR: 10, ear: 14, tilt: 6 },
  };
}

const SHAPES: Record<string, string> = {
  heart: '<path d="M0 12C-20 0 -13 -14 -5 -11C-1 -10 0 -6 0 -6C0 -6 1 -10 5 -11C13 -14 20 0 0 12Z" fill="#f0316f"/>',
  note: '<path d="M-3 9V-11L9 -14V5" fill="none" stroke="#2a1b4a" stroke-width="3.5"/><ellipse cx="-7" cy="9" rx="5" ry="4" fill="#2a1b4a"/><ellipse cx="5" cy="6" rx="5" ry="4" fill="#2a1b4a"/>',
  z: '<path d="M-7 -8H7L-7 8H7" fill="none" stroke="#7c6cc2" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>',
  star: '<path d="M0 -12L3.5 -3.5L12 0L3.5 3.5L0 12L-3.5 3.5L-12 0L-3.5 -3.5Z" fill="#ffd65c"/>',
  crumb: '<circle r="4" fill="#b06a34"/>',
  tear: '<path d="M0 -9C6 0 7 9 0 9C-7 9 -6 0 0 -9Z" fill="#3f8de0"/>',
  cookie: '<circle r="19" fill="#d8914f"/><circle r="19" fill="none" stroke="#b06a34" stroke-width="3"/><g fill="#5b2d18"><circle cx="-7" cy="-6" r="3.5"/><circle cx="6" cy="-8" r="3"/><circle cx="8" cy="5" r="3.8"/><circle cx="-4" cy="8" r="3.2"/></g>',
};

const LINES = {
  fa: {
    mutter: ["وقت میان‌وعده‌ست؟", "چه روز قشنگی برای یه گفتگوی خوب!", "پیش من بیا!", "لا لا لا. دارم کار می‌کنم.", "چه گوشه دنجی!"],
    pokes: ["باز هم بزن!", "های! اینجا داره قلقلک می‌شه.", "این انگشت شماست؟"],
    grumpy: "پنج بار زدی! خیلی زیاده!",
    again: ["دوباره! دوباره!", "پرواز کردم! کوتاه بود ولی خوب بود.", "فرودم چطور بود؟"],
    ride: "قطار نگه دار! می‌خوام پیاده شم.",
    boo: "بوو! از اولش هم من بودم.",
    cheer: "آفرین!",
    hello: "سلام! من اینجام!",
  },
  en: {
    mutter: ["Snack time yet?", "What a nice day for a chat!", "Psst. Come say hi.", "La la la. Being a button.", "What a nice corner."],
    pokes: ["Boop received.", "Hey! That tickles.", "Yes, this is my nose. Probably."],
    grumpy: "Five boops! That is a lot of boops.",
    again: ["Again! Again!", "I can fly! Briefly.", "Did I stick the landing?"],
    ride: "Please stop the ride. I want my feet back.",
    boo: "Boo! It was me all along.",
    cheer: "Nice!",
    hello: "Hi there!",
  },
};

// Speech-bubble timing is controlled by the business admin: a base timeout
// plus optional "smart" reading time that scales with text length.
export const BUBBLE_BASE_TIMEOUT_MIN_MS = 1000;
export const BUBBLE_BASE_TIMEOUT_MAX_MS = 30000;
export const BUBBLE_BASE_TIMEOUT_DEFAULT_MS = 3000;
export const BUBBLE_SMART_MS_PER_CHAR = 60;
export const BUBBLE_DURATION_MAX_MS = 60000;

export function bubbleDurationMs(text: string, opts: { baseMs?: number; smart?: boolean } = {}): number {
  const chars = Array.from(String(text || "").trim()).length;
  const rawBase = Number(opts.baseMs);
  const base = Number.isFinite(rawBase)
    ? Math.max(BUBBLE_BASE_TIMEOUT_MIN_MS, Math.min(BUBBLE_BASE_TIMEOUT_MAX_MS, Math.round(rawBase)))
    : BUBBLE_BASE_TIMEOUT_DEFAULT_MS;
  if (opts.smart === false) return base;
  return Math.min(BUBBLE_DURATION_MAX_MS, base + chars * BUBBLE_SMART_MS_PER_CHAR);
}

const CSS = `
.bav-bound{box-sizing:border-box;margin:0;padding:0;border:0;background:none;overflow:visible;-webkit-tap-highlight-color:transparent;user-select:none;-webkit-user-select:none;touch-action:none;cursor:grab}
.bav-bound.bav-held{cursor:grabbing}
.bav-bound .bav-rig{width:100%;height:100%;transform-origin:50% 92%;will-change:transform}
.bav-bound .bav-svg{display:block;width:100%;height:100%;overflow:visible;transform-origin:50% 56%;will-change:transform;pointer-events:none}
.bav-bound .bav-aura{position:absolute;inset:-9%;border-radius:50%;pointer-events:none;opacity:0;box-shadow:none;transition:opacity .18s,box-shadow .18s}
.bav-bound.recording .bav-aura{opacity:1;box-shadow:0 0 0 4px rgba(240,49,111,.34),0 0 0 10px rgba(240,49,111,.12);animation:bav-pulse 1.08s ease-in-out infinite}
.bav-bound.speaking .bav-aura{opacity:.75;box-shadow:0 0 22px 5px rgba(124,207,240,.38);animation:bav-glow 1.6s ease-in-out infinite}
.bav-bound.bav-busy .bav-aura{opacity:.65;box-shadow:0 0 20px 5px rgba(255,214,92,.44)}
@keyframes bav-pulse{0%,100%{transform:scale(.98);opacity:1}50%{transform:scale(1.045);opacity:.55}}
@keyframes bav-glow{0%,100%{opacity:.45}50%{opacity:.85}}
.bav-root{position:absolute;inset:0;pointer-events:none;overflow:visible;z-index:1}
.bav-root.bav-fixed{position:fixed;inset:0;z-index:2147482990}
.bav-root.bav-fixed .bav-ground{position:fixed}
.bav-bound.perch .bav-ground{opacity:0!important}
.bav-ground{position:absolute;left:0;top:0;width:100px;height:16px;border-radius:50%;background:radial-gradient(closest-side,rgba(30,14,60,.42),transparent);will-change:transform,opacity;pointer-events:none}
.bav-fx{position:absolute;inset:0;overflow:visible}
.bav-particle{position:absolute;left:0;top:0;overflow:visible;pointer-events:none;will-change:transform,opacity}
.bav-say{position:absolute;left:0;top:0;z-index:2;width:max-content;max-width:min(270px,calc(100% - 24px));background:#fff;color:#2a1b4a;border-radius:20px;padding:10px 15px;font-size:15px;line-height:1.38;font-weight:700;pointer-events:none;opacity:0;transition:opacity .18s;filter:drop-shadow(0 8px 18px rgba(30,14,60,.22));will-change:transform}
.bav-say.bav-say-anchored{position:fixed}
.bav-say.on{opacity:1;pointer-events:auto;cursor:pointer;-webkit-tap-highlight-color:transparent}
.bav-say:after{content:"";position:absolute;left:var(--tail,50%);bottom:-6px;width:16px;height:16px;margin-left:-8px;background:inherit;border-radius:4px;transform:rotate(45deg);z-index:-1}
.bav-say.bav-say-below:after{bottom:auto;top:-6px}
.bav-portrait{display:block;position:relative;pointer-events:none;overflow:visible}
.bav-portrait .bav-rig{width:100%;height:100%;transform-origin:50% 92%}
.bav-portrait .bav-svg{display:block;width:100%;height:100%;overflow:visible;transform-origin:50% 56%}
@media (prefers-reduced-motion:reduce){.bav-bound .bav-aura{animation:none!important}}
`;

let uid = 0;

function rnd(a: number, b: number): number {
  return a + Math.random() * (b - a);
}
function pick<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}
function clamp(v: number, a: number, b: number): number {
  return Math.max(a, Math.min(b, v));
}
function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}
function wait(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}
function makeSet(initial: string[]): Set<string> {
  return new Set(initial);
}
function isValidCorner(v: unknown): v is AvatarCorner {
  return typeof v === "string" && (AVATAR_CORNER_IDS as readonly string[]).includes(v);
}

function ensureStyles(target: Node): void {
  if (!target) return;
  const container = target as ParentNode;
  if (typeof container.querySelector === "function" && container.querySelector("style[data-botler-avatar]")) return;
  const doc = target.ownerDocument || (target as Document);
  const style = doc.createElement("style");
  style.setAttribute("data-botler-avatar", "1");
  style.textContent = CSS;
  if ((target as any).nodeType === 11) (target as ShadowRoot).appendChild(style);
  else doc.head.appendChild(style);
}

interface RigRefs {
  svg: SVGSVGElement | null;
  staticRig: boolean;
  jobRig: boolean;
  face: SVGElement;
  shine: SVGElement;
  cheeks: SVGElement;
  earL: SVGElement;
  earR: SVGElement;
  tail: SVGElement | null;
  antenna: SVGElement | null;
  spikes: SVGElement | null;
  eyes: Array<{ g: SVGElement; round: SVGElement; arc: SVGElement; shut: SVGElement; sleepy: SVGElement | null; heart: SVGElement; spiral: SVGElement; star: SVGElement | null }>;
  bL: SVGElement;
  bR: SVGElement;
  mClip: SVGElement;
  mFill: SVGElement;
  mLine: SVGElement;
  teeth: SVGElement;
  tongue: SVGElement;
  pL: SVGElement | null;
  pR: SVGElement | null;
  handL: SVGElement | null;
  handR: SVGElement | null;
  handsBoth: SVGElement | null;
  footL: SVGElement | null;
  footR: SVGElement | null;
  armLOut: SVGElement | null;
  armLIn: SVGElement | null;
  armROut: SVGElement | null;
  armRIn: SVGElement | null;
  headgear: SVGElement | null;
}

function collectRefs(root: ParentNode): RigRefs {
  const q = (sel: string) => root.querySelector(sel) as SVGElement;
  const qn = (sel: string) => root.querySelector(sel) as SVGElement | null;
  const svg = root.querySelector(".bav-svg") as SVGSVGElement | null;
  if (!root.querySelector(".bav-face")) {
    // Static fallback SVG: outer .bav-rig animation, speech bubbles, physics
    // and particles still work; the per-part face rig is skipped.
    return { svg, staticRig: true, jobRig: false } as RigRefs;
  }
  const jobRig = svg?.getAttribute("data-rig") === "job";
  const eyeParts = (el: Element) => ({
    g: el as SVGElement,
    round: el.querySelector(".bav-round") as SVGElement,
    arc: el.querySelector(".bav-arc") as SVGElement,
    shut: el.querySelector(".bav-shut") as SVGElement,
    sleepy: el.querySelector(".bav-sleepy") as SVGElement | null,
    heart: el.querySelector(".bav-heart") as SVGElement,
    spiral: el.querySelector(".bav-spiral") as SVGElement,
    star: el.querySelector(".bav-star") as SVGElement | null,
  });
  return {
    svg,
    staticRig: false,
    jobRig,
    face: q(".bav-face"), shine: q(".bav-shine"), cheeks: q(".bav-cheeks"),
    earL: q(".bav-earL"), earR: q(".bav-earR"),
    tail: qn(".bav-tail"),
    antenna: qn(".bav-antenna"),
    spikes: qn(".bav-spikes"),
    eyes: [eyeParts(root.querySelector(".bav-eL") as Element), eyeParts(root.querySelector(".bav-eR") as Element)],
    bL: q(".bav-bL"), bR: q(".bav-bR"),
    mClip: q(".bav-mClip"), mFill: q(".bav-mFill"), mLine: q(".bav-mLine"),
    teeth: q(".bav-teeth"), tongue: q(".bav-tongue"),
    pL: qn(".bav-pawL"), pR: qn(".bav-pawR"),
    handL: qn(".bav-handL"), handR: qn(".bav-handR"), handsBoth: qn(".bav-hands-both"),
    footL: qn(".bav-footL"), footR: qn(".bav-footR"),
    armLOut: qn(".bav-armL-out"), armLIn: qn(".bav-armL-in"),
    armROut: qn(".bav-armR-out"), armRIn: qn(".bav-armR-in"),
    headgear: qn(".bav-headgear"),
  };
}

function morphShapes(word: string): Array<{ o: number; w: number; r: number }> {
  const out: Array<{ o: number; w: number; r: number }> = [];
  for (const ch of word.toLowerCase()) {
    const m = MOUTH_SHAPES.find((x) => x[0].test(ch));
    if (m && out[out.length - 1] !== m[1]) out.push(m[1]);
  }
  return out.length ? out : [MOUTH_SHAPES[0][1], MOUTH_SHAPES[7][1]];
}

interface TalkPlan {
  start: number;
  dur: number;
  segments: Array<{ at: number; dur: number; shapes: Array<{ o: number; w: number; r: number }> }>;
}

function makeTalkPlan(text: string, now: number, maxMs = 9000): TalkPlan | null {
  const clean = String(text || "").replace(/[*_`#>\[\](){}|]/g, " ").replace(/\s+/g, " ").trim();
  if (!clean) return null;
  const words = clean.split(" ").slice(0, 42);
  const segments: TalkPlan["segments"] = [];
  let at = 0;
  for (const w of words) {
    const dur = clamp(105 + Math.min(w.length, 14) * 24, 90, 240);
    segments.push({ at, dur: Math.min(dur, 220), shapes: morphShapes(w) });
    at += dur + 24;
    if (at > maxMs) break;
  }
  return { start: now, dur: Math.min(at, maxMs), segments };
}

export function mountAvatar(options: AvatarMountOptions): AvatarController {
  const mode = options.mode || "fixed";
  const host = options.host;
  const anchorEl = options.anchorEl || null;
  const isPortrait = mode === "portrait";
  const isFixed = mode === "fixed";
  const interactive = !isPortrait;

  const character = normalizeAvatarCharacterId(options.character) as AvatarCharacterId;
  const charDef = getCharacterDef(character);
  const requestedCustom = normalizeHexColor(options.customColor);
  const palette = charDef.kind === "job"
    ? (options.palette === "custom" && requestedCustom ? "custom" : "default")
    : charDef.palettes.length
      ? (typeof options.palette === "string" && (options.palette === "custom" || charDef.palettes.some((p) => p.id === options.palette))
          ? options.palette
          : charDef.palettes[0].id)
      : "default";
  const customColor = charDef.kind === "job" ? (palette === "custom" ? requestedCustom : "") : options.customColor;
  const mascotName = String(options.name || "").trim().slice(0, 60);
  const size = Math.max(48, Math.round(options.size || AVATAR_SIZE_PX.md));
  const initialCorner: AvatarCorner = isValidCorner(options.corner)
    ? options.corner
    : options.position === "right" ? "bottom-right" : "bottom-left";
  let corner: AvatarCorner = initialCorner;
  let dockPoint: { x: number; y: number } | null = options.point && Number.isFinite(options.point.x) && Number.isFinite(options.point.y) ? { x: options.point.x, y: options.point.y } : null;
  let perchPoint: { x: number; y: number } | null = null;
  let side: "left" | "right" = corner.endsWith("right") ? "right" : "left";
  let dockTop = corner.startsWith("top");
  const lang = String(options.language || "fa").toLowerCase().startsWith("fa") ? "fa" : "en";
  const lines = LINES[lang];
  const helloText = mascotName
    ? (lang === "fa" ? `سلام! من ${mascotName} هستم!` : `Hi! I'm ${mascotName}!`)
    : lines.hello;

  const inter: AvatarInteractions = { ...defaultInteractions(), ...(options.interactions || {}) };
  if (Array.isArray(options.actions)) {
    inter.actions = options.actions.filter((a, i, arr) => (AVATAR_ACTION_IDS as readonly string[]).includes(a) && arr.indexOf(a) === i);
  } else if (options.interactions && Array.isArray(options.interactions.actions)) {
    inter.actions = options.interactions.actions.filter((a, i, arr) => (AVATAR_ACTION_IDS as readonly string[]).includes(a) && arr.indexOf(a) === i);
  }
  const soundEnabled = options.sound !== undefined ? !!options.sound : !!inter.sound;
  const volume = clamp(options.volume !== undefined ? options.volume : inter.volume / 100, 0, 1);
  const roarMode: AvatarRoam = inter.roam;
  const idleMode: AvatarIdle = inter.idle;
  const canDrag = interactive && inter.drag;
  const allowNap = interactive && inter.nap;
  const allowChatter = interactive && inter.idleChatter;
  const bubbleBaseMs = Number.isFinite(Number(options.bubbleBaseTimeoutMs))
    ? Math.max(BUBBLE_BASE_TIMEOUT_MIN_MS, Math.min(BUBBLE_BASE_TIMEOUT_MAX_MS, Math.round(Number(options.bubbleBaseTimeoutMs))))
    : BUBBLE_BASE_TIMEOUT_DEFAULT_MS;
  const bubbleSmart = options.bubbleSmartTimeout !== false;
  const allowEntrance = options.entrance !== false;
  const showShadow = options.showShadow !== false;
  const actionAllow = makeSet(inter.actions);

  let reduced = options.reducedMotion;
  if (reduced === undefined) {
    try { reduced = window.matchMedia("(prefers-reduced-motion:reduce)").matches; } catch { reduced = false; }
  }

  // ── DOM ────────────────────────────────────────────────────────────────
  const doc = (host as Node).ownerDocument || document;
  ensureStyles(host);
  const prefix = `bav${++uid}`;
  const svgMarkup = buildCharacterSvg(character, palette, customColor, prefix);
  let anchor: HTMLElement;
  let root: HTMLDivElement | null = null;
  let fxNode: HTMLDivElement | null = null;
  let ground: HTMLDivElement | null = null;
  let sayEl: HTMLDivElement | null = null;
  let refs: RigRefs;

  if (isPortrait) {
    const holder = host as HTMLElement;
    const span = doc.createElement("span");
    span.className = "bav-portrait";
    span.style.width = `${size}px`;
    span.style.height = `${size}px`;
    span.setAttribute("aria-hidden", "true");
    span.innerHTML = `<div class="bav-rig">${svgMarkup}</div>`;
    if (options.showShadow === false) span.querySelectorAll(".mascot-ground").forEach((el) => el.setAttribute("display", "none"));
    holder.appendChild(span);
    anchor = span;
    refs = collectRefs(anchor);
  } else {
    if (!anchorEl) throw new Error("BotlerAvatar: anchorEl is required");
    anchor = anchorEl;
    anchor.classList.add("bav-bound");
    anchor.style.position = isFixed ? "fixed" : "absolute";
    anchor.style.left = "0";
    anchor.style.top = "0";
    anchor.style.right = "auto";
    anchor.style.bottom = "auto";
    anchor.style.width = `${size}px`;
    anchor.style.height = `${size}px`;
    anchor.innerHTML = `<span class="bav-aura" aria-hidden="true"></span><div class="bav-rig">${svgMarkup}</div>`;
    if (!showShadow) anchor.querySelectorAll(".mascot-ground").forEach((el) => el.setAttribute("display", "none"));
    refs = collectRefs(anchor);
    root = doc.createElement("div");
    root.className = `bav-root${isFixed ? " bav-fixed" : " bav-contained"}`;
    root.setAttribute("aria-hidden", "true");
    root.setAttribute("dir", "ltr");
    ground = doc.createElement("div");
    ground.className = "bav-ground";
    fxNode = doc.createElement("div");
    fxNode.className = "bav-fx";
    sayEl = doc.createElement("div");
    sayEl.className = "bav-say";
    sayEl.setAttribute("dir", lang === "fa" ? "rtl" : "ltr");
    // Clicking/tapping the visible speech bubble dismisses it immediately,
    // without letting the event trigger the page or launcher underneath.
    sayEl.addEventListener("pointerdown", (ev) => { ev.stopPropagation(); });
    sayEl.addEventListener("pointerup", (ev) => { ev.stopPropagation(); });
    sayEl.addEventListener("click", (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      clearTimer(sayTimer);
      sayTimer = 0;
      if (sayEl) sayEl.classList.remove("on");
    });
    root.appendChild(ground);
    root.appendChild(sayEl);
    root.appendChild(fxNode);
    host.appendChild(root);
    ground.style.width = `${size}px`;
    ground.style.height = `${Math.max(10, Math.round(size * 0.14))}px`;
    if (!showShadow) ground.style.display = "none";
  }

  const jobRig = refs.jobRig;
  const jobProfile = jobRig ? readJobProfile(refs.svg) : null;
  const baseFace: FaceParams = jobProfile ? { ...jobProfile.face } : { ...BASE };
  const jobMoods = jobProfile ? makeJobMoodTargets(baseFace) : null;
  const rigInfo = RIG_INFO[character] || { earPivots: [[68, 70], [172, 70]] as [[number, number], [number, number]] };

  // ── geometry / state ───────────────────────────────────────────────────
  let bounds = { w: 0, h: 0 };
  const initialMarginX = isFixed && Number.isFinite(Number(options.marginX)) ? clamp(Math.round(Number(options.marginX)), 0, 600) : (isFixed ? 18 : 14);
  const initialMarginY = isFixed && Number.isFinite(Number(options.marginY)) ? clamp(Math.round(Number(options.marginY)), 0, 800) : null;
  let sideInset = initialMarginX;
  let topInset = initialMarginY ?? (isFixed ? 18 : 14);
  let bottomInset = initialMarginY ?? (isFixed ? 16 : 12);
  let pos = { x: 0, y: 0 };
  let vel = { x: 0, y: 0 };
  let mode2: "rest" | "hop" | "drag" | "fly" = "rest";
  let spot: "home" | "free" = "home";
  let hop: { x0: number; y0: number; x: number; y: number; h: number; dur: number; p: number; sp: number; done: (ok: boolean) => void } | null = null;
  let drag: { targetX: number; targetY: number; lx: number; ly: number; lt: number; vx: number; vy: number; dir: number; flips: number[] } | null = null;
  let act = 0;
  let busyAction = false;
  let isOpen = false;
  let hidden = false;
  let destroyed = false;
  let dynamicChatter: string[] = [];
  let chatterQueue: string[] = [];
  let chatterCooldownMs = 0;
  let lastChatterAt = 0;
  let lastChatterText = "";
  let chatterTimer = 0;
  let chatterPrimed = false;
  chatterCooldownMs = Math.max(0, Math.min(600_000, Number(options.chatterCooldownMs) || 0));
  dynamicChatter = sanitizeChatterLines(options.chatterLines);
  chatterQueue = [...dynamicChatter];

  let sq = 0;
  let sqv = 0;
  let tilt = 0;
  let tiltv = 0;
  let spin = 0;
  let off = 0;
  let pawY = 0;

  let mood: AvatarMood = "happy";
  let moodTimer = 0;
  let F: FaceParams = { ...baseFace };
  let blinkAt = 2;
  let blinkT = 0;
  let stareBlinkDelay = 0;
  let stareBlinkT = 0;
  let winkT = 0;
  let twitch = 0;
  let twitchSide = 0;
  let glance = { x: 0, y: 0 };
  let glanceAt = 0;
  let mouse = { x: 0, y: 0, t: -99999 };
  let focusTarget: { x: number; y: number } | null = null;
  let waving = 0;
  let dancing = false;
  let chewing = 0;
  let thinking = false;
  let recording = false;
  let phaseTalking = false;
  let asleep = false;
  let orderedNap = false;
  let sleptAt = 0;
  let talkPlan: TalkPlan | null = null;
  let lastInteraction = Date.now();
  let last = 0;
  let currentAction: AvatarActionId | null = null;
  let jobHandLX = jobProfile ? jobProfile.handL.x : 44;
  let jobHandLY = jobProfile ? jobProfile.handL.y : 180;
  let jobHandRX = jobProfile ? jobProfile.handR.x : 196;
  let jobHandRY = jobProfile ? jobProfile.handR.y : 180;
  let jobHandLRot = 0, jobHandRRot = 0;
  let jobFootLX = 0, jobFootLY = 0, jobFootLRot = 0;
  let jobFootRX = 0, jobFootRY = 0, jobFootRRot = 0;
  let jobBothX = 0, jobBothY = 0, jobBothRot = 0;

  let audioCtx: AudioContext | null = null;
  let audioUnlocked = false;

  let homeTimer = 0;
  let sayTimer = 0;
  let idleTimer = 0;
  let introTimer = 0;
  let entranceMode = false;
  let raf = 0;
  let resizeObs: ResizeObserver | null = null;
  let cleanupFns: Array<() => void> = [];
  let bottomAnchor = false;

  const floor = () => Math.max(bottomInset, bounds.h - size - bottomInset);
  // The shadow keeps its own fixed ground plane. Unlike the mascot anchor it
  // must not switch between CSS bottom anchoring and translated coordinates
  // when a hop/jump releases the anchor, otherwise it drops to the viewport
  // edge mid-air. CSS bottom also tracks the safe-area inset on mobile.
  function syncGroundBase() {
    if (!ground) return;
    const bottom = Math.max(0, bottomInset - 3);
    ground.style.top = "auto";
    ground.style.bottom = isFixed ? `calc(${bottom}px + env(safe-area-inset-bottom,0px))` : `${bottom}px`;
  }
  syncGroundBase();
  function clampDock(p: { x: number; y: number }) {
    return {
      x: clamp(p.x, 0, Math.max(0, bounds.w - size)),
      y: clamp(p.y, 0, Math.max(0, bounds.h - size)),
    };
  }
  function syncSide() {
    if (perchPoint) side = perchPoint.x + size / 2 < bounds.w / 2 ? "left" : "right";
    else if (dockPoint) side = dockPoint.x + size / 2 < bounds.w / 2 ? "left" : "right";
    else side = corner.endsWith("right") ? "right" : "left";
    dockTop = !dockPoint && !perchPoint && corner.startsWith("top");
  }
  function cornerHome() {
    return {
      x: side === "right" ? Math.max(sideInset, bounds.w - size - sideInset) : sideInset,
      y: dockTop ? topInset : floor(),
    };
  }
  const homeSpot = () => {
    // A chat perch is owned by the host panel: keep its exact layout-viewport
    // Y even when it is negative (the panel top can slide above a tiny visible
    // viewport while a mobile keyboard is open). Never clamp it into the
    // middle of the screen.
    if (perchPoint) return { x: clamp(perchPoint.x, 0, Math.max(0, bounds.w - size)), y: perchPoint.y };
    if (dockPoint) return clampDock(dockPoint);
    return cornerHome();
  };
  function isBottomDockTarget() {
    if (!isFixed || isPortrait) return false;
    // Perched mascots are placed with a direct transform in panel coordinates
    // so keyboard-driven visual viewport changes cannot desync them from the
    // panel's top edge through CSS bottom anchoring.
    if (perchPoint) return false;
    if (dockPoint) return false;
    return !dockTop;
  }
  function computeBottomOffset() {
    if (!perchPoint && !dockPoint) return bottomInset;
    const hsp = homeSpot();
    return Math.max(0, Math.round(bounds.h - (hsp.y + size)));
  }
  function syncPhysicalPos() {
    if (!bottomAnchor || !anchor) return;
    try {
      const r = anchor.getBoundingClientRect();
      const p = toLocal(r.left, r.top);
      pos.x = p.x;
      pos.y = p.y;
    } catch { /* ignore */ }
  }
  // Bottom-docked FABs use native `position: fixed; bottom` so mobile browser
  // toolbars (URL bar / bottom nav hiding on scroll) move the FAB with the
  // visible page border instead of leaving a gap or chasing resize events.
  function activateBottomAnchor() {
    if (!isFixed || isPortrait || !anchor || bottomAnchor) return;
    const off = computeBottomOffset();
    bottomAnchor = true;
    anchor.style.top = "auto";
    anchor.style.bottom = `calc(${off}px + env(safe-area-inset-bottom,0px))`;
    // Drop the old Y translation BEFORE measuring. Leaving it in place while
    // reading getBoundingClientRect() double-counts the previous top offset,
    // corrupting pos.y and making the shadow disappear after a jump/resize.
    anchor.style.transform = `translate3d(${pos.x.toFixed(2)}px,0,0)`;
    syncPhysicalPos();
  }
  function releaseBottomAnchor() {
    if (!bottomAnchor) return;
    syncPhysicalPos();
    bottomAnchor = false;
    if (anchor) {
      anchor.style.bottom = "auto";
      anchor.style.top = "0";
      anchor.style.transform = `translate3d(${pos.x.toFixed(2)}px,${pos.y.toFixed(2)}px,0)`;
    }
  }
  const ease = (dt: number, k: number) => 1 - Math.exp(-dt * k);
  const nowMs = () => (typeof performance !== "undefined" ? performance.now() : Date.now());

  function setTimer(fn: () => void, ms: number): number {
    return window.setTimeout(fn, ms);
  }
  function clearTimer(id: number) {
    if (id) window.clearTimeout(id);
  }

  // ── sound ──────────────────────────────────────────────────────────────
  function audio(): AudioContext | null {
    try {
      const Ctor = (window as any).AudioContext || (window as any).webkitAudioContext;
      if (!Ctor) return null;
      if (!audioCtx) audioCtx = new Ctor();
      if (audioCtx && audioCtx.state === "suspended") void audioCtx.resume();
      return audioCtx;
    } catch { return null; }
  }
  function blip(freq: number, dur = 0.1, opts: { type?: OscillatorType; vol?: number; to?: number; at?: number } = {}) {
    if (!soundEnabled || reduced || volume <= 0 || !audioUnlocked) return;
    const a = audio();
    if (!a) return;
    try {
      const t = a.currentTime + (opts.at || 0);
      const o = a.createOscillator();
      const g = a.createGain();
      o.type = opts.type || "triangle";
      o.frequency.setValueAtTime(freq, t);
      o.frequency.exponentialRampToValueAtTime(Math.max(20, opts.to || freq), t + dur);
      const peak = Math.max(0.0001, (opts.vol ?? 0.12) * volume);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(peak, t + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g).connect(a.destination);
      o.start(t);
      o.stop(t + dur + 0.03);
    } catch { /* audio is optional */ }
  }
  function boing() {
    blip(240, 0.16, { to: 560, vol: 0.075, type: "sine" });
  }

  // ── geometry / layout ──────────────────────────────────────────────────
  function readBounds(): boolean {
    if (isPortrait) return false;
    const oldW = bounds.w;
    const oldH = bounds.h;
    if (isFixed) {
      const rawW = window.innerWidth || doc.documentElement.clientWidth || 0;
      // Mobile browser chrome (URL/navigation bars) changes the visible
      // viewport height; use visualViewport so the ground plane stays in sync
      // even when window.innerHeight lags behind on some browsers.
      const vv = (window as any).visualViewport;
      const vvH = vv && typeof vv.height === "number" && Number.isFinite(vv.height) && vv.height > 0 ? vv.height : 0;
      const rawH = vvH || window.innerHeight || doc.documentElement.clientHeight || 0;
      bounds = { w: rawW, h: rawH };
    } else {
      const el = host as HTMLElement;
      bounds = { w: el.clientWidth || 0, h: el.clientHeight || 0 };
    }
    return bounds.w !== oldW || bounds.h !== oldH;
  }
  function toLocal(clientX: number, clientY: number) {
    if (isFixed) return { x: clientX, y: clientY };
    const rect = (host as HTMLElement).getBoundingClientRect();
    return { x: clientX - rect.left, y: clientY - rect.top };
  }

  // ── mood / phase ───────────────────────────────────────────────────────
  function moodActive() {
    return recording || thinking || !!talkPlan || phaseTalking || chewing > 0 || busyAction;
  }
  function setMood(next: AvatarMood, holdMs = 9000) {
    if (!(AVATAR_MOOD_IDS as readonly string[]).includes(next)) return;
    clearTimer(moodTimer);
    moodTimer = 0;
    if (next !== "happy" && next !== "sleepy" && holdMs > 0) {
      const back = () => {
        if (moodActive() || asleep) { moodTimer = setTimer(back, 1500); return; }
        setMood("happy");
      };
      moodTimer = setTimer(back, holdMs);
    }
    if (mood === next) return;
    mood = next;
    if (next === "love" && root && !reduced) puff("heart", 3);
  }
  function wake(force = true) {
    lastInteraction = Date.now();
    if (!asleep) return;
    if (!force && Date.now() - sleptAt < (orderedNap ? 7000 : 900)) return;
    asleep = false;
    orderedNap = false;
    if (currentAction === "nap") currentAction = null;
    clearTimer(moodTimer);
    setMood("surprised", 3200);
    if (!reduced) {
      // A guaranteed comedic blink right in the middle of the wide-eyed stare.
      stareBlinkDelay = 1.25;
      stareBlinkT = 0;
      blinkT = 0;
      blinkAt = Math.max(blinkAt, 2.6);
    }
    if (mode2 === "rest" && spot === "home" && !reduced) {
      sqv += 3;
      void hopInPlace(44, 0.42);
    }
  }
  function sleep(byOrder = false) {
    if (asleep || isPortrait) return;
    asleep = true;
    orderedNap = byOrder;
    sleptAt = Date.now();
    dancing = false;
    waving = 0;
    chewing = 0;
    talkPlan = null;
    stareBlinkDelay = 0;
    stareBlinkT = 0;
    clearTimer(moodTimer);
    moodTimer = 0;
    mood = "sleepy";
    currentAction = null;
    if (sayEl) sayEl.classList.remove("on");
  }

  // ── speech bubble ──────────────────────────────────────────────────────
  function say(text: string, _ms = 2000) {
    if (!sayEl || isPortrait || !text) return;
    if (isFixed && (isOpen || hidden)) return;
    const visibleText = String(text).slice(0, 160);
    sayEl.textContent = visibleText;
    sayEl.classList.add("on");
    placeSay();
    clearTimer(sayTimer);
    const duration = bubbleDurationMs(visibleText, { baseMs: bubbleBaseMs, smart: bubbleSmart });
    sayTimer = setTimer(() => { if (sayEl) sayEl.classList.remove("on"); }, duration);
  }
  function sayLocal(text: string, ms = 2000) {
    say(text, ms);
  }
  function sanitizeChatterLines(input: unknown): string[] {
    if (!Array.isArray(input)) return [];
    const out: string[] = [];
    const seen = new Set<string>();
    for (const item of input) {
      if (typeof item !== "string") continue;
      const text = item.replace(/\s+/g, " ").trim().slice(0, 160);
      if (!text || seen.has(text)) continue;
      seen.add(text);
      out.push(text);
      if (out.length >= 40) break;
    }
    return out;
  }
  function shuffledLines(lines: string[]): string[] {
    const out = [...lines];
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  }
  function nextChatterLine(): string | null {
    if (!dynamicChatter.length) return null;
    if (chatterCooldownMs > 0 && Date.now() - lastChatterAt < chatterCooldownMs) return null;
    if (!chatterQueue.length) {
      chatterQueue = shuffledLines(dynamicChatter);
      if (chatterQueue.length > 1 && chatterQueue[0] === lastChatterText) chatterQueue.push(chatterQueue.shift() as string);
    }
    const text = chatterQueue.shift() || "";
    if (!text) return null;
    lastChatterAt = Date.now();
    lastChatterText = text;
    return text;
  }
  // Dynamic AI chatter replaces the static mutter pool entirely; cooldown
  // simply skips the bubble so the character never becomes noisy.
  function sayChatter(ms: number): boolean {
    if (!allowChatter) return false;
    if (!dynamicChatter.length) { sayLocal(pick(lines.mutter), ms); return true; }
    const text = nextChatterLine();
    if (!text) return false;
    sayLocal(text, ms);
    return true;
  }

  // ── particles ──────────────────────────────────────────────────────────
  function shapeEl(kind: string, x: number, y: number): SVGElement | null {
    if (!fxNode || !SHAPES[kind]) return null;
    const s = doc.createElementNS("http://www.w3.org/2000/svg", "svg");
    s.setAttribute("width", "1");
    s.setAttribute("height", "1");
    s.setAttribute("class", "bav-particle");
    s.style.left = `${x}px`;
    s.style.top = `${y}px`;
    s.innerHTML = SHAPES[kind];
    fxNode.appendChild(s);
    return s;
  }
  function puff(kind: string, count = 1) {
    if (reduced || !fxNode || isPortrait || count <= 0) return;
    if (isFixed && hidden) return;
    for (let i = 0; i < count; i++) {
      const down = kind === "tear" || kind === "crumb";
      const sx = pos.x + size * (kind === "tear" ? pick([0.3, 0.7]) : rnd(0.2, 0.8));
      const sy = pos.y + size * (down ? 0.62 : rnd(0.05, 0.3));
      const s = shapeEl(kind, sx, sy);
      if (!s) continue;
      const dx = kind === "tear" ? rnd(-8, 8) : rnd(-46, 46);
      const dy = down ? rnd(35, 70) : rnd(-105, -60);
      const r = kind === "tear" ? 0 : rnd(-35, 35);
      try {
        const anim = s.animate(
          [
            { transform: "scale(0) rotate(0deg)", opacity: 1 },
            { transform: `translate(${dx * 0.5}px,${dy * 0.5}px) scale(1) rotate(${r / 2}deg)`, opacity: 1, offset: 0.4 },
            { transform: `translate(${dx}px,${dy}px) scale(.8) rotate(${r}deg)`, opacity: 0 },
          ],
          { duration: rnd(900, 1500), easing: "ease-out" }
        );
        anim.onfinish = () => s.remove();
        anim.oncancel = () => s.remove();
      } catch { s.remove(); }
    }
  }
  let puffAt = 0;
  function ambientParticles(now: number) {
    if (reduced || !fxNode || now - puffAt < 850) return;
    puffAt = now;
    if (asleep || mood === "sleepy") puff("z");
    else if (mood === "love" && !recording) puff("heart");
    else if (mood === "sad" && !recording) puff("tear");
    else if (mood === "dizzy") puff("star");
    if (dancing) puff("note");
  }

  // ── movement ───────────────────────────────────────────────────────────
  function cancelHop() {
    if (hop) {
      const d = hop.done;
      hop = null;
      d(false);
    }
  }
  function hopTo(x: number, y: number, h = 70, dur = 0.5, sp = 0): Promise<boolean> {
    if (isPortrait || destroyed) return Promise.resolve(false);
    releaseBottomAnchor();
    if (hop) cancelHop();
    return new Promise((resolve) => {
      mode2 = "hop";
      sqv -= 4;
      hop = { x0: pos.x, y0: pos.y, x, y, h: reduced ? 0 : h, dur: reduced ? 0.01 : dur, p: 0, sp: reduced ? 0 : sp, done: resolve };
      if (h > 30) boing();
    });
  }
  async function travel(x: number, y: number, me: number): Promise<boolean> {
    const n = clamp(Math.round(Math.hypot(x - pos.x, y - pos.y) / 170), 1, 7);
    const x0 = pos.x;
    const y0 = pos.y;
    for (let i = 1; i <= n; i++) {
      if (me !== act || destroyed) return false;
      if (!(await hopTo(x0 + (x - x0) * (i / n), y0 + (y - y0) * (i / n), 46, 0.34))) return false;
    }
    return me === act && !destroyed;
  }
  function hopInPlace(h = 60, dur = 0.5, sp = 0): Promise<boolean> {
    if (spot === "free" || mode2 === "drag" || mode2 === "fly") return hopTo(pos.x, floor(), h, dur, sp);
    const hsp = homeSpot();
    return hopTo(hsp.x, hsp.y, h, dur, sp);
  }
  async function goHome(me: number): Promise<boolean> {
    if (isPortrait) return false;
    const hsp = homeSpot();
    const dist = Math.hypot(hsp.x - pos.x, hsp.y - pos.y);
    if (dist < 1) {
      if (me === act) { spot = "home"; pos.x = hsp.x; pos.y = hsp.y; }
      return me === act;
    }
    // Docking moves (opening/closing the chat, smart-placement relocation)
    // are one continuous arc — never a chain of short hops.
    const lift = hsp.y < pos.y - 20 ? 110 : 70;
    const dur = clamp(0.5 + dist / 2400, 0.54, 0.9);
    if (await hopTo(hsp.x, hsp.y, lift, dur)) {
      if (me === act) { spot = "home"; pos.x = hsp.x; pos.y = hsp.y; }
      return me === act;
    }
    return false;
  }
  function laterHome(ms = 3800) {
    clearTimer(homeTimer);
    homeTimer = setTimer(() => {
      if (destroyed || mode2 !== "rest" || spot !== "free" || drag || busyAction || asleep) return;
      const me = ++act;
      void goHome(me);
    }, reduced ? ms * 0.4 : ms);
  }
  function stopIdleActions() {
    dancing = false;
    waving = 0;
    chewing = 0;
    talkPlan = null;
    currentAction = null;
  }
  function interrupt() {
    act++;
    cancelHop();
    stareBlinkDelay = 0;
    stareBlinkT = 0;
    stopIdleActions();
    focusTarget = null;
    busyAction = false;
    releaseBottomAnchor();
    if (anchor) anchor.classList.remove("bav-busy");
  }
  function homeNow() {
    releaseBottomAnchor();
    const hsp = homeSpot();
    pos.x = hsp.x;
    pos.y = hsp.y;
    vel = { x: 0, y: 0 };
    spot = "home";
  }

  // ── drag ───────────────────────────────────────────────────────────────
  // Store pointer offset separately to keep the drag shape simple.
  let dragOffset: { x: number; y: number } | null = null;
  function beginDrag(clientX: number, clientY: number) {
    if (!canDrag || isPortrait || destroyed || (isOpen && !!perchPoint)) return;
    wake(true);
    interrupt();
    releaseBottomAnchor();
    clearTimer(homeTimer);
    const p = toLocal(clientX, clientY);
    dragOffset = { x: p.x - pos.x, y: p.y - pos.y };
    drag = { targetX: pos.x, targetY: pos.y, lx: p.x, ly: p.y, lt: nowMs(), vx: 0, vy: 0, dir: 0, flips: [] };
    mode2 = "drag";
    spot = "free";
    spin = 0;
    anchor.classList.add("bav-held");
    blip(500, 0.12, { to: 800, vol: 0.06 });
  }
  function moveDrag(clientX: number, clientY: number) {
    if (!drag || !dragOffset) return;
    const p = toLocal(clientX, clientY);
    const now = nowMs();
    const dx = p.x - drag.lx;
    const dy = p.y - drag.ly;
    const dt = Math.max(0.004, (now - drag.lt) / 1000);
    drag.vx += (dx / dt - drag.vx) * 0.45;
    drag.vy += (dy / dt - drag.vy) * 0.45;
    // Fast side-to-side shaking while holding the character makes it dizzy,
    // matching the reference gesture: 6 direction flips within 1.1 seconds.
    if (Math.abs(dx) > 3) {
      const dir = dx > 0 ? 1 : -1;
      if (dir !== drag.dir) {
        if (drag.dir !== 0) drag.flips.push(now);
        drag.dir = dir;
        drag.flips = drag.flips.filter((ts) => now - ts < 1100);
        if (drag.flips.length >= 6 && mood !== "dizzy") {
          setMood("dizzy", 7000);
          if (!reduced) puff("star", 5);
        }
      }
    }
    drag.lx = p.x;
    drag.ly = p.y;
    drag.lt = now;
    drag.targetX = p.x - dragOffset.x;
    drag.targetY = p.y - dragOffset.y;
    lastInteraction = Date.now();
  }
  function endDrag() {
    if (!drag) return;
    const d = drag;
    drag = null;
    dragOffset = null;
    anchor.classList.remove("bav-held");
    if (mode2 !== "drag") return;
    if (nowMs() - d.lt > 150) { d.vx = 0; d.vy = 0; }
    vel = { x: clamp(d.vx, -2600, 2600), y: clamp(d.vy, -2400, 2400) };
    mode2 = "fly";
    if (Math.hypot(vel.x, vel.y) > 750) {
      blip(300, 0.35, { to: 1100, vol: 0.06, type: "sine" });
      if (!reduced) puff("star", 3);
    }
  }
  function cancelDrag() {
    if (!drag) return;
    drag = null;
    dragOffset = null;
    anchor.classList.remove("bav-held");
    if (mode2 === "drag") { mode2 = "rest"; pos.x = clamp(pos.x, 0, Math.max(0, bounds.w - size)); pos.y = floor(); }
    laterHome(3000);
  }
  function landed() {
    if (entranceMode) {
      entranceMode = false;
      setMood("happy");
      waving = 2.4;
      sayLocal(helloText, 2200);
      laterHome(900);
      return;
    }
    if (mood === "dizzy") sayLocal(lines.ride, 2600);
    else {
      if (!reduced) puff("star", 4);
      setMood("happy");
      if (Math.random() < 0.65) sayLocal(pick(lines.again), 2200);
    }
    laterHome();
  }

  // ── actions ────────────────────────────────────────────────────────────
  function setRecordingVisual(on: boolean) {
    recording = on;
    if (anchor) anchor.classList.toggle("recording", on);
    if (on) {
      talkPlan = null;
      wake(true);
    }
  }
  function setPhase(phase: AvatarPhase) {
    if (isPortrait) {
      recording = phase === "recording";
      thinking = phase === "transcribing" || phase === "thinking";
      phaseTalking = phase === "speaking";
      if (phase !== "idle") { asleep = false; }
      return;
    }
    if (phase === "recording") setRecordingVisual(true);
    else setRecordingVisual(false);
    if (anchor) anchor.classList.toggle("speaking", phase === "speaking");
    thinking = phase === "transcribing" || phase === "thinking";
    phaseTalking = phase === "speaking";
    if (phase !== "idle") {
      wake(true);
      lastInteraction = Date.now();
    }
    if (phase === "thinking" || phase === "transcribing") {
      talkPlan = null;
      if (!asleep) setMood("curious", 0);
    } else if (phase === "speaking") {
      if (mood === "sleepy") setMood("happy");
    } else if (phase === "idle" && !busyAction && !asleep && (mood === "curious" || mood === "surprised") && !talkPlan) {
      const t = setTimer(() => { if (!moodActive() && !asleep && (mood === "curious" || mood === "surprised")) setMood("happy"); }, 900);
      moodTimer = t;
    }
  }
  function speak(text: string) {
    if (isPortrait) return;
    const plan = makeTalkPlan(text, nowMs());
    if (!plan) return;
    wake(true);
    talkPlan = plan;
    lastInteraction = Date.now();
    if (mood === "sleepy" || mood === "sad") setMood("happy", 0);
  }
  function unlockAudio() {
    audioUnlocked = true;
    if (
      soundEnabled && !reduced && volume > 0) {
      try {
        const a = audio();
        if (a && a.state === "suspended") void a.resume();
      } catch { /* ignore */ }
    }
  }
  function poke() {
    if (isPortrait) return;
    wake(true);
    lastInteraction = Date.now();
    unlockAudio();
    sqv += 4.5;
    boing();
    if (waving > 0 || busyAction || recording) return;
    if (!inter.poke) { winkT = 0.3; return; }
    const n = Date.now();
    pokeTimes = pokeTimes.filter((t) => n - t < 2600);
    pokeTimes.push(n);
    if (pokeTimes.length >= 5) {
      pokeTimes = [];
      setMood("grumpy", 6000);
      sayLocal(lines.grumpy, 2300);
      if (options.onPoke) options.onPoke(5);
      return;
    }
    winkT = 0.36;
    if (Math.random() < 0.34) sayLocal(pick(lines.pokes), 1500);
    if (options.onPoke) options.onPoke(pokeTimes.length);
  }
  let pokeTimes: number[] = [];

  async function playAction(action: AvatarActionId): Promise<boolean> {
    if (isPortrait || destroyed || mode2 === "drag") return false;
    if (!(AVATAR_ACTION_IDS as readonly string[]).includes(action)) return false;
    if (!actionAllow.has(action)) return false;
    wake(true);
    lastInteraction = Date.now();
    unlockAudio();
    interrupt();
    currentAction = action;
    const me = ++act;
    busyAction = true;
    if (anchor) anchor.classList.add("bav-busy");
    if (options.onAction) { try { options.onAction(action); } catch { /* ignore */ } }
    let ok = true;
    try {
      if (action === "dance") {
        setMood("happy", 0);
        const cols: AvatarMood[] = ["love", "curious", "surprised", "happy"];
        const bass = [110, 110, 165, 131];
        dancing = true;
        for (let i = 0; i < 8 && me === act && !destroyed; i++) {
          blip(130, 0.13, { to: 42, vol: 0.22, type: "sine" });
          blip(bass[i % 4], 0.2, { vol: 0.08, at: 0.2 });
          if (i % 2) blip(pick([523, 659, 784]), 0.12, { vol: 0.05, at: 0.1 });
          if (i % 4 === 3) setMood(cols[(i / 4) | 0] || "happy", 1200);
          await wait(reduced ? 150 : 420);
        }
        if (me === act) { dancing = false; setMood("happy"); if (!reduced) puff("star", 4); }
      } else if (action === "jump") {
        setMood("happy", 0);
        for (const h of [80, 135, Math.min(210, bounds.h * 0.35)]) {
          if (me !== act || destroyed) { ok = false; break; }
          if (!(await hopInPlace(h, 0.38 + h / 650))) { ok = false; break; }
        }
        if (ok && me === act && !reduced) puff("star", 5);
      } else if (action === "spin") {
        setMood("surprised", 0);
        if (!(await hopInPlace(Math.min(130, bounds.h * 0.25), 0.9, 720))) ok = false;
        if (ok && me === act) { setMood("dizzy", 4200); if (!reduced) puff("star", 4); }
      } else if (action === "wave") {
        setMood("happy", 0);
        waving = 2.3;
        sayLocal(lines.hello, 2000);
        await wait(reduced ? 500 : 2300);
      } else if (action === "sing") {
        setMood("love", 0);
        const notes = [262, 262, 392, 392, 440, 440, 392, 349];
        const words = ["la", "la", "laa", "la", "la", "laa", "la", "laaa"];
        const segments: TalkPlan["segments"] = [];
        let at = 0;
        for (let i = 0; i < notes.length; i++) {
          const dur = i === 5 || i === 7 ? 520 : 330;
          segments.push({ at, dur: dur * (reduced ? 0.3 : 0.92), shapes: morphShapes(words[i]) });
          at += dur * (reduced ? 0.35 : 1);
        }
        talkPlan = { start: nowMs(), dur: at, segments };
        for (let i = 0; i < notes.length && me === act && !destroyed; i++) {
          const long = i === 5 || i === 7;
          blip(notes[i] * 2, (long ? 0.5 : 0.31), { vol: 0.1 });
          blip(notes[i] * 2.01, (long ? 0.5 : 0.31), { type: "sine", vol: 0.06 });
          if (i % 2 === 0 && !reduced) puff("note", 1);
          await wait((long ? 520 : 330) * (reduced ? 0.35 : 1));
        }
      } else if (action === "walk") {
        setMood("curious", 0);
        await wait(reduced ? 80 : 500);
        if (me !== act || destroyed) ok = false;
        else {
          const hsp = homeSpot();
          let span = roarMode === "page" ? bounds.w * 0.42 : Math.min(bounds.w * 0.24, 180);
          if (isOpen) span = Math.min(span, 80);
          span = Math.max(0, Math.min(span, side === "left" ? bounds.w - size - sideInset - hsp.x : hsp.x - sideInset));
          if (span > 24) {
            spot = "free";
            const targetX = hsp.x + (side === "left" ? span : -span);
            ok = await travel(targetX, homeSpot().y, me);
            if (ok) { spot = "free"; winkT = 0.55; await wait(reduced ? 150 : 700); if (me === act) ok = await goHome(me); }
          } else {
            ok = await hopInPlace(50, 0.45);
          }
        }
        if (ok && me === act) setMood("happy");
      } else if (action === "hide") {
        setMood("curious", 0);
        if (me !== act) ok = false;
        else {
          spot = "free";
          const hspHide = homeSpot();
          const hideUp = hspHide.y + size / 2 < bounds.h / 2;
          const hideY = hideUp ? -size * 1.4 : bounds.h + size * 0.55;
          ok = await hopTo(pos.x, hideY, 0, 0.3);
          if (ok && me === act) {
            await wait(reduced ? 160 : 650);
            if (me !== act) ok = false;
            else {
              pos.x = clamp(hspHide.x + rnd(-24, 24), 0, Math.max(0, bounds.w - size));
              pos.y = hideY;
              setMood("surprised", 0);
              ok = await hopTo(pos.x, hspHide.y, hideUp ? 110 : 170, 0.7);
              if (ok && me === act) {
                spot = "home";
                if (!reduced) puff("star", 5);
                sayLocal(lines.boo, 2200);
                boing();
                await wait(reduced ? 350 : 1200);
              }
            }
          }
        }
      } else if (action === "cookie") {
        setMood("surprised", 0);
        const cxp = clamp(pos.x + size * 0.5 + rnd(20, 60), size * 0.4, bounds.w - size * 0.4);
        const cyp = (dockPoint || perchPoint ? homeSpot().y : dockTop ? Math.min(bounds.h - size, topInset) : floor()) + size * 0.62;
        const startY = cyp - Math.min(bounds.h - 60, 280);
        if (root && fxNode) {
          const cookie = shapeEl("cookie", cxp, startY);
          if (cookie) {
            focusTarget = { x: cxp, y: cyp };
            if (!reduced) {
              try {
                await cookie.animate(
                  [{ transform: "translateY(0) rotate(0deg)" }, { transform: `translateY(${cyp - startY}px) rotate(300deg)` }],
                  { duration: 650, easing: "cubic-bezier(.5,0,.9,.6)" }
                ).finished;
              } catch { await wait(300); }
            } else { await wait(120); }
            cookie.remove();
            focusTarget = null;
            if (me !== act || destroyed) ok = false;
            else {
              chewing = 1.4;
              setMood("love", 4400);
              for (let i = 0; i < 5 && me === act && !destroyed; i++) {
                if (!reduced) puff("crumb", 2);
                blip(rnd(120, 200), 0.06, { type: "square", vol: 0.045 });
                await wait(reduced ? 120 : 250);
              }
              if (me === act) { chewing = 0; await wait(reduced ? 150 : 450); }
            }
          }
        }
      } else if (action === "nap") {
        currentAction = null;
        sleep(true);
        await wait(reduced ? 100 : 350);
        if (me === act) {
          busyAction = false;
          if (anchor) anchor.classList.remove("bav-busy");
        }
        return true;
      }
    } catch { ok = false; }
    if (me === act) {
      currentAction = null;
      busyAction = false;
      if (anchor) anchor.classList.remove("bav-busy");
      if (action !== "nap" && !asleep) {
        if (mood === "surprised" || mood === "curious") setMood("happy", 800);
      }
      if (spot === "free" && mode2 === "rest" && !drag) laterHome(3600);
    }
    return ok && me === act && !destroyed;
  }

  // ── idle autonomy ──────────────────────────────────────────────────────
  function scheduleIdle() {
    clearTimer(idleTimer);
    idleTimer = 0;
    if (destroyed || isPortrait || idleMode === "off") return;
    const delay = idleMode === "subtle" ? rnd(11000, 17000) : rnd(6000, 11000);
    idleTimer = setTimer(() => {
      idleTimer = 0;
      runIdleTick();
      scheduleIdle();
    }, delay);
  }
  function runIdleTick() {
    if (destroyed || isPortrait || asleep || recording || thinking || phaseTalking || talkPlan || busyAction || drag || mode2 !== "rest" || spot !== "home" || isFixed && hidden) return;
    if (isFixed && isOpen) return;
    if (inter.nap && Date.now() - lastInteraction > inter.napAfterSec * 1000) { sleep(false); return; }
    if (reduced) { winkT = 0.32; return; }
    const lively = idleMode === "lively";
    const r = Math.random();
    if (r < 0.22) winkT = 0.38;
    else if (r < 0.4) void hopInPlace(34, 0.34);
    else if (r < 0.52) { twitch = 26; twitchSide = Math.random() < 0.5 ? 0 : 1; }
    else if (lively && r < 0.62) void hopInPlace(70, 0.62, 360);
    else if (lively && r < 0.74 && allowChatter) sayChatter(2100);
    else if (lively && r < 0.9 && roarMode !== "dock" && !isOpen) roamSomewhere();
  }
  function roamSomewhere() {
    if (isPortrait || busyAction || asleep || isOpen || roarMode === "dock" || mode2 !== "rest" || spot !== "home") return;
    const me = ++act;
    const hsp = homeSpot();
    // Roam away from the docking edge; for an arbitrary point, allow both
    // horizontal directions within the viewport.
    const away = dockPoint || perchPoint
      ? (side === "left" ? bounds.w - size - hsp.x : hsp.x)
      : (side === "left" ? bounds.w - size - sideInset - hsp.x : hsp.x - sideInset);
    const maxSpan = Math.max(0, Math.min(away, roarMode === "page" ? bounds.w : 190));
    if (maxSpan < 24) return;
    const span = rnd(Math.min(42, maxSpan), maxSpan);
    const dir = side === "left" ? 1 : -1;
    const targetX = clamp(hsp.x + dir * span, dockPoint || perchPoint ? 0 : sideInset, Math.max(dockPoint || perchPoint ? 0 : sideInset, bounds.w - size - (dockPoint || perchPoint ? 0 : sideInset)));
    busyAction = true;
    if (anchor) anchor.classList.add("bav-busy");
    void (async () => {
      spot = "free";
      let ok = await travel(targetX, dockPoint || perchPoint ? hsp.y : dockTop ? topInset : floor(), me);
      if (ok && me === act) { await wait(reduced ? 80 : 900); if (me === act) { winkT = 0.45; await wait(reduced ? 50 : 350); ok = await goHome(me); } }
      if (me === act) {
        busyAction = false;
        if (anchor) anchor.classList.remove("bav-busy");
        if (!ok) { spot = "home"; }
      }
    })();
  }

  // ── draw ───────────────────────────────────────────────────────────────
  function talkMouth(now: number, t: number): { o: number; w: number; r: number } | null {
    if (talkPlan) {
      const elapsed = now - talkPlan.start;
      if (elapsed > talkPlan.dur) { talkPlan = null; }
      else {
        let seg = talkPlan.segments[0];
        for (const s of talkPlan.segments) { if (s.at <= elapsed) seg = s; else break; }
        const local = clamp((elapsed - seg.at) / Math.max(1, seg.dur), 0, 0.999);
        const sh = seg.shapes[Math.min(seg.shapes.length - 1, Math.floor(local * seg.shapes.length))];
        if (sh) return sh;
      }
    }
    if (phaseTalking) {
      const wave = Math.sin(t * 17.2) * 0.5 + 0.5;
      return { o: 0.12 + wave * 0.55, w: 14 + Math.sin(t * 9.1) * 3.5, r: wave > 0.68 ? 0.45 : 0.08 };
    }
    return null;
  }

  function drawJobRig(t: number, dt: number) {
    if (!jobProfile) return;
    const n = (v: number) => v.toFixed(2);
    refs.face.setAttribute("transform", `translate(${n(F.lookX * 4.5)} ${n(F.lookY * 3.5)})`);
    if (refs.shine) refs.shine.setAttribute("transform", `translate(${n(-F.lookX * 2.5)} ${n(-F.lookY * 1.5)})`);
    refs.earL.setAttribute("transform", `rotate(${n(-F.ear + (twitch && twitchSide === 0 ? twitch : 0))} 68 70)`);
    refs.earR.setAttribute("transform", `rotate(${n(F.ear - (twitch && twitchSide === 1 ? twitch : 0))} 172 70)`);
    refs.cheeks.setAttribute("opacity", n(clamp(F.cheek, 0, 1)));

    const kinds = ["round", "arc", "shut", "sleepy", "heart", "spiral", "star"] as const;
    refs.eyes.forEach((e, i) => {
      const open = i === 1 && winkT > 0 ? 0 : F.open;
      let kind = F.eye;
      if (kind === "wink") kind = i === 0 ? "round" : "arc";
      if (kind === "round" && open < 0.16) kind = winkT > 0 && i === 1 ? "arc" : "shut";
      if (winkT > 0 && i === 1 && (F.eye === "round" || F.eye === "wink")) kind = "arc";
      for (const k of kinds) {
        const el = e[k];
        if (el) el.style.display = k === kind ? "" : "none";
      }
      e.g.setAttribute("transform", `translate(${n((i === 0 ? 94 : 146) + F.lookX * 2.6)} ${n(118 + F.lookY * 2.2)})`);
      if (kind === "round") {
        e.round.setAttribute("transform", `scale(${n(F.size)} ${n(F.size * Math.max(0.05, open))})`);
      } else if (kind === "spiral" && e.spiral) {
        e.spiral.setAttribute("transform", `rotate(${n(reduced ? 20 : t * 260 * (i ? -1 : 1))})`);
      } else if (kind === "heart") {
        e.heart.setAttribute("transform", `scale(${n(1.02 + Math.sin(t * 7) * 0.1)})`);
      } else if (kind === "star" && e.star) {
        e.star.setAttribute("transform", `scale(${n(1.02 + Math.sin(t * 6 + i) * 0.06)})`);
      }
    });

    refs.bL.setAttribute("transform", `translate(94 ${n(94 + F.browY)}) rotate(${n(F.browA)})`);
    refs.bR.setAttribute("transform", `translate(146 ${n(94 + F.browY + F.browR)}) rotate(${n(-F.browA)})`);
    refs.bL.style.opacity = n(clamp(F.browO, 0, 1));
    refs.bR.style.opacity = n(clamp(F.browO, 0, 1));

    const mg = jobMouthGeometry(F.o, F.s, F.w, F.r);
    refs.mClip.setAttribute("d", mg.d);
    refs.mFill.setAttribute("d", mg.d);
    refs.mLine.setAttribute("d", mg.d);
    refs.teeth.setAttribute("x", (-mg.teethW / 2).toFixed(2));
    refs.teeth.setAttribute("width", mg.teethW.toFixed(2));
    refs.teeth.setAttribute("y", mg.teethY.toFixed(2));
    refs.teeth.style.opacity = F.o > 0.2 && F.r < 0.5 ? "1" : "0";
    refs.tongue.setAttribute("cx", "0");
    refs.tongue.setAttribute("cy", mg.tongueY.toFixed(2));
    refs.tongue.setAttribute("rx", mg.tongueRx.toFixed(2));
    refs.tongue.setAttribute("ry", mg.tongueRy.toFixed(2));
    refs.tongue.style.opacity = F.o > 0.16 ? "1" : "0";
    if (refs.headgear) {
      refs.headgear.setAttribute("transform", `translate(${n(-F.lookX * 1.2)} ${n(-F.lookY * 0.8)}) rotate(${n(-F.tilt * 0.12)} 120 76)`);
    }

    const prof = jobProfile;
    let handL = { x: prof.handL.x + Math.sin(t * 1.7) * 1.8, y: prof.handL.y + Math.sin(t * 2.1) * 1.4 };
    let handR = { x: prof.handR.x + Math.sin(t * 1.9 + 1) * 1.6, y: prof.handR.y + Math.sin(t * 2.3) * 1.2 };
    let rotL = Math.sin(t * 1.5) * 3;
    let rotR = Math.sin(t * 1.6 + 1) * 3;
    let footL = { x: 0, y: 0, r: 0 };
    let footR = { x: 0, y: 0, r: 0 };
    let both = { x: 0, y: 0, r: 0 };
    const waveSide: "L" | "R" = prof.handLFree || !prof.handRFree ? "L" : "R";
    const isDragFly = mode2 === "drag" || mode2 === "fly";
    const isDance = dancing || currentAction === "dance";
    const isJump = currentAction === "jump";
    const isSpin = currentAction === "spin";
    const isWalk = currentAction === "walk";
    const isHide = currentAction === "hide";
    const isSing = currentAction === "sing";
    const isCookie = currentAction === "cookie";
    const talking = !!talkPlan || phaseTalking;
    const beat = t * 8.7;
    const s1 = Math.sin(beat), s2 = Math.sin(beat * 2);

    if (asleep) {
      handL = { x: prof.handL.x + 5, y: prof.handL.y + 10 };
      handR = { x: prof.handR.x - 5, y: prof.handR.y + 10 };
      rotL = 14; rotR = -14;
      both = { x: 0, y: 4, r: 0 };
    } else if (isDragFly) {
      handL = { x: 24 + Math.sin(t * 8) * 4, y: 150 + Math.cos(t * 8) * 4 };
      handR = { x: 216 + Math.cos(t * 8) * 4, y: 150 + Math.sin(t * 8) * 4 };
      rotL = -18; rotR = 18;
      both = { x: 0, y: -4, r: Math.sin(t * 10) * 3 };
      footL = { x: 2, y: -6, r: -10 }; footR = { x: -2, y: -6, r: 10 };
    } else if (isDance) {
      const tl = (s1 + 1) / 2;
      handL = { x: lerp(prof.handL.x - 2, 26, tl), y: lerp(prof.handL.y - 2, 102, tl) - Math.abs(s2) * 3 };
      handR = { x: lerp(prof.handR.x + 2, 214, 1 - tl), y: lerp(prof.handR.y - 2, 106, 1 - tl) - Math.abs(s2) * 3 };
      rotL = s1 * 20; rotR = -s1 * 20;
      footL = { x: 0, y: -Math.max(0, s1) * 6, r: Math.max(0, s1) * 12 };
      footR = { x: 0, y: -Math.max(0, -s1) * 6, r: -Math.max(0, -s1) * 12 };
      both = { x: 0, y: -Math.abs(s1) * 5, r: s1 * 4 };
    } else if (waving > 0) {
      if (waveSide === "L") {
        handL = { x: 24 + Math.sin(t * 13) * 11, y: 96 + Math.sin(t * 6.5) * 3 };
        rotL = Math.sin(t * 13) * 24 - 8;
      } else {
        handR = { x: 216 - Math.sin(t * 13) * 11, y: 96 + Math.sin(t * 6.5) * 3 };
        rotR = -(Math.sin(t * 13) * 24 - 8);
      }
      both = { x: 0, y: Math.sin(t * 13) * 1.5, r: Math.sin(t * 13) * 2 };
    } else if (isJump) {
      const jp = hop ? Math.sin(hop.p * Math.PI) : 0.65;
      handL = { x: lerp(prof.handL.x - 2, 26, jp), y: lerp(prof.handL.y - 2, 104, jp) };
      handR = { x: lerp(prof.handR.x + 2, 214, jp), y: lerp(prof.handR.y - 2, 104, jp) };
      rotL = -jp * 15; rotR = jp * 15;
      footL = { x: 3 * jp, y: -6 * jp, r: -13 * jp };
      footR = { x: -3 * jp, y: -6 * jp, r: 13 * jp };
      both = { x: 0, y: -jp * 7, r: jp * 2 };
    } else if (isSpin) {
      handL = { x: 22, y: 138 };
      handR = { x: 218, y: 138 };
      rotL = -12; rotR = 12;
      both = { x: 0, y: -4, r: 0 };
      footL = { x: 2, y: -5, r: -10 }; footR = { x: -2, y: -5, r: 10 };
    } else if (isWalk) {
      const step = Math.sin(t * 11);
      handL = { x: prof.handL.x + step * 10, y: prof.handL.y - Math.max(0, step) * 7 };
      handR = { x: prof.handR.x - step * 8, y: prof.handR.y - Math.max(0, -step) * 6 };
      rotL = step * 10; rotR = -step * 8;
      footL = { x: step * 4, y: -Math.max(0, step) * 6, r: step * 12 };
      footR = { x: -step * 4, y: -Math.max(0, -step) * 6, r: -step * 12 };
      both = { x: step * 2, y: -Math.abs(step) * 3, r: step * 2 };
    } else if (isHide) {
      handL = { x: prof.handL.x + 4, y: prof.handL.y - 8 };
      handR = { x: prof.handR.x - 4, y: prof.handR.y - 8 };
      both = { x: 0, y: 3, r: 0 };
      footL = { x: 0, y: -2, r: 0 }; footR = { x: 0, y: -2, r: 0 };
    } else if (isCookie && chewing > 0) {
      handL = { x: 84 + Math.sin(t * 13) * 2, y: 146 };
      rotL = 18;
      both = { x: 0, y: Math.sin(t * 24) * 2, r: 0 };
    } else if (isSing) {
      handL = { x: 38 + Math.sin(t * 5) * 9, y: 132 + Math.sin(t * 4) * 8 };
      rotL = Math.sin(t * 5) * 14;
      handR = { x: prof.handR.x + Math.sin(t * 5) * 4, y: prof.handR.y - 10 + Math.sin(t * 3) * 3 };
      rotR = Math.sin(t * 5 + 1) * 10;
      footL = { x: 0, y: -Math.max(0, Math.sin(t * 6)) * 3, r: Math.max(0, Math.sin(t * 6)) * 6 };
      footR = { x: 0, y: -Math.max(0, -Math.sin(t * 6)) * 3, r: -Math.max(0, -Math.sin(t * 6)) * 6 };
      both = { x: Math.sin(t * 5) * 2, y: -Math.abs(Math.sin(t * 4)) * 4, r: Math.sin(t * 4) * 3 };
    } else if (talking) {
      handL = { x: prof.handL.x + 4, y: prof.handL.y - 22 + Math.sin(t * 5) * 6 };
      rotL = Math.sin(t * 5) * 10;
      both = { x: 0, y: Math.sin(t * 4) * 1.5, r: Math.sin(t * 4.2) * 2 };
    }

    const jdt = Math.min(0.05, Math.max(0.001, dt || 0.016));
    jobFootLX += (footL.x - jobFootLX) * ease(jdt, 16);
    jobFootLY += (footL.y - jobFootLY) * ease(jdt, 16);
    jobFootLRot += (footL.r - jobFootLRot) * ease(jdt, 16);
    jobFootRX += (footR.x - jobFootRX) * ease(jdt, 16);
    jobFootRY += (footR.y - jobFootRY) * ease(jdt, 16);
    jobFootRRot += (footR.r - jobFootRRot) * ease(jdt, 16);
    if (refs.footL) refs.footL.setAttribute("transform", `translate(${n(jobFootLX)} ${n(jobFootLY)}) rotate(${n(jobFootLRot)} ${n(prof.footL.x)} ${n(prof.footL.y)})`);
    if (refs.footR) refs.footR.setAttribute("transform", `translate(${n(jobFootRX)} ${n(jobFootRY)}) rotate(${n(jobFootRRot)} ${n(prof.footR.x)} ${n(prof.footR.y)})`);

    if (prof.hands === "separate") {
      jobHandLX += (handL.x - jobHandLX) * ease(jdt, 16);
      jobHandLY += (handL.y - jobHandLY) * ease(jdt, 16);
      jobHandRX += (handR.x - jobHandRX) * ease(jdt, 16);
      jobHandRY += (handR.y - jobHandRY) * ease(jdt, 16);
      jobHandLRot += (rotL - jobHandLRot) * ease(jdt, 15);
      jobHandRRot += (rotR - jobHandRRot) * ease(jdt, 15);
      if (refs.handL) {
        const dx = jobHandLX - prof.handL.x, dy = jobHandLY - prof.handL.y;
        refs.handL.setAttribute("transform", `translate(${n(dx)} ${n(dy)}) rotate(${n(jobHandLRot)} ${n(prof.handL.x)} ${n(prof.handL.y)})`);
      }
      if (refs.handR) {
        const dx = jobHandRX - prof.handR.x, dy = jobHandRY - prof.handR.y;
        refs.handR.setAttribute("transform", `translate(${n(dx)} ${n(dy)}) rotate(${n(jobHandRRot)} ${n(prof.handR.x)} ${n(prof.handR.y)})`);
      }
      const armD = (sx: number, sy: number, hx: number, hy: number, side: "L" | "R") => {
        const dx = hx - sx, dy = hy - sy, len = Math.hypot(dx, dy) || 1;
        let px = -dy / len, py = dx / len;
        if ((side === "L" && px > 0) || (side === "R" && px < 0)) { px = -px; py = -py; }
        const cx = (sx + hx) / 2 + px * 8, cy = (sy + hy) / 2 + py * 8;
        return `M${n(sx)} ${n(sy)} Q${n(cx)} ${n(cy)} ${n(hx)} ${n(hy)}`;
      };
      const dL = armD(60, 166, jobHandLX, jobHandLY, "L");
      const dR = armD(180, 166, jobHandRX, jobHandRY, "R");
      if (refs.armLOut) refs.armLOut.setAttribute("d", dL);
      if (refs.armLIn) refs.armLIn.setAttribute("d", dL);
      if (refs.armROut) refs.armROut.setAttribute("d", dR);
      if (refs.armRIn) refs.armRIn.setAttribute("d", dR);
    } else if (refs.handsBoth) {
      jobBothX += (both.x - jobBothX) * ease(jdt, 14);
      jobBothY += (both.y - jobBothY) * ease(jdt, 14);
      jobBothRot += (both.r - jobBothRot) * ease(jdt, 14);
      refs.handsBoth.setAttribute("transform", `translate(${n(jobBothX)} ${n(jobBothY)}) rotate(${n(jobBothRot)} 120 192)`);
    }
  }

  function drawRig(now: number, t: number, dt: number) {
    if (refs.staticRig) return;
    if (refs.jobRig) { drawJobRig(t, dt); return; }
    const n = (v: number) => v.toFixed(2);
    refs.face.setAttribute("transform", `translate(${n(F.lookX * 11)} ${n(F.lookY * 8)})`);
    refs.shine.setAttribute("transform", `translate(${n(-F.lookX * 4)} 0) rotate(-9 84 60)`);
    const piv = rigInfo.earPivots;
    refs.earL.setAttribute("transform", `rotate(${n(-F.ear + (twitch && twitchSide === 0 ? twitch : 0))} ${piv[0][0]} ${piv[0][1]})`);
    refs.earR.setAttribute("transform", `rotate(${n(F.ear - (twitch && twitchSide === 1 ? twitch : 0))} ${piv[1][0]} ${piv[1][1]})`);
    if (refs.tail && rigInfo.tailPivot) {
      const p = rigInfo.tailPivot;
      const wag = reduced ? 0 : Math.sin(t * (dancing ? 9 : 2.5)) * (dancing ? 11 : 5) + clamp(tilt * 0.25, -8, 8) - F.lookX * 3;
      refs.tail.setAttribute("transform", `rotate(${n(wag)} ${p[0]} ${p[1]})`);
    }
    if (refs.antenna && rigInfo.antennaPivot) {
      const p = rigInfo.antennaPivot;
      const sway = (reduced ? 0 : Math.sin(t * (dancing ? 8 : 3.1)) * (dancing ? 16 : 5) - tilt * 0.55 - clamp(vel.y * 0.012, -25, 25));
      refs.antenna.setAttribute("transform", `rotate(${n(sway)} ${p[0]} ${p[1]})`);
    }
    if (refs.spikes && rigInfo.spikePivot) {
      const p = rigInfo.spikePivot;
      const wig = (reduced ? 0 : Math.sin(t * (dancing ? 9 : 2.8 + 0.4) * 1.0) * (dancing ? 4 : 1.6) + clamp(tilt * 0.12, -4, 4));
      refs.spikes.setAttribute("transform", `rotate(${n(wig)} ${p[0]} ${p[1]})`);
    }
    refs.cheeks.setAttribute("opacity", n(clamp(F.cheek, 0, 1)));

    refs.eyes.forEach((e, i) => {
      const open = i === 1 && winkT > 0 ? 0 : F.open;
      let kind = F.eye;
      if (kind === "wink") kind = i === 0 ? "round" : "arc";
      if (kind === "round" && open < 0.16) kind = winkT > 0 && i === 1 ? "arc" : "shut";
      const kinds: Array<"round" | "arc" | "shut" | "heart" | "spiral" | "star"> = ["round", "arc", "shut", "heart", "spiral", "star"];
      for (const k of kinds) { const el = e[k]; if (el) el.style.display = k === kind ? "" : "none"; }
      e.g.setAttribute("transform", `translate(${n((i ? 133 : 67) + F.lookX * 3)} ${n(112 + F.lookY * 3)})`);
      if (kind === "round") e.round.setAttribute("transform", `scale(${n(F.size)} ${n(F.size * open)})`);
      if (kind === "spiral") e.spiral.setAttribute("transform", `rotate(${n(reduced ? 20 : t * 260 * (i ? -1 : 1))})`);
      if (kind === "heart") e.heart.setAttribute("transform", `scale(${n(1.02 + Math.sin(t * 7) * 0.1)})`);
      if (kind === "star" && e.star) e.star.setAttribute("transform", `scale(${n(1.02 + Math.sin(t * 6 + i) * 0.06)})`);
    });

    refs.bL.setAttribute("transform", `translate(67 ${n(84 + F.browY)}) rotate(${n(F.browA)})`);
    refs.bR.setAttribute("transform", `translate(133 ${n(84 + F.browY + F.browR)}) rotate(${n(-F.browA)})`);
    refs.bL.style.opacity = n(F.browO);
    refs.bR.style.opacity = n(F.browO);

    const y = 139 - F.s * 2 - F.r * F.o * 2;
    const a = 100 - F.w;
    const b = 100 + F.w;
    const c = F.s * 13;
    const top = y + c * (1 - F.r * F.o) - F.o * F.r * 20;
    const bot = y + c + F.o * 40;
    const d = `M${n(a)} ${n(y)}C${n(a)} ${n(top)} ${n(b)} ${n(top)} ${n(b)} ${n(y)}C${n(b)} ${n(bot)} ${n(a)} ${n(bot)} ${n(a)} ${n(y)}Z`;
    refs.mClip.setAttribute("d", d);
    refs.mFill.setAttribute("d", d);
    refs.mLine.setAttribute("d", d);
    refs.teeth.setAttribute("y", n(y + (top - y) * 0.75 - 2));
    refs.teeth.style.opacity = F.o > 0.3 && F.r < 0.5 ? "1" : "0";
    refs.tongue.setAttribute("cy", n(y + (bot - y) * 0.75 + 3));
    refs.tongue.style.opacity = F.o > 0.15 ? "1" : "0";
  }

  // ── live overlays (shadow + speech bubble) ─────────────────────────────
  function readAnchorBox() {
    if (anchor && typeof anchor.getBoundingClientRect === "function") {
      try {
        const r = anchor.getBoundingClientRect();
        if (r.width > 0 && r.height > 0) {
          const p = toLocal(r.left, r.top);
          return { x: p.x, y: p.y, w: r.width, h: r.height };
        }
      } catch { /* ignore */ }
    }
    return { x: pos.x, y: pos.y, w: size, h: size };
  }
  function placeShadow() {
    if (!ground || !showShadow) return;
    const box = readAnchorBox();
    // While bottom-anchored the mascot is resting on its floor; any old
    // physics coordinate is irrelevant and must never hide the shadow.
    const h = bottomAnchor ? 0 : clamp((floor() - pos.y - off) / 260, 0, 1);
    ground.style.transform = `translate3d(${box.x.toFixed(2)}px,0,0) scale(${(1 - h * 0.5).toFixed(3)})`;
    const hovering = !!(dockPoint && !perchPoint && homeSpot().y < floor() - 48);
    const belowFloor = !bottomAnchor && pos.y > floor() + 8;
    const aboveViewport = isFixed && !bottomAnchor && pos.y + size <= 0;
    const hiddenByState = perchPoint || dockTop || hovering || (isFixed && hidden) || belowFloor || aboveViewport;
    ground.style.opacity = hiddenByState ? "0" : String(clamp(1 - h * 0.8, 0, 1));
  }
  function placeSay() {
    if (!sayEl || !sayEl.classList.contains("on")) return;
    const bw = sayEl.offsetWidth;
    const bh = sayEl.offsetHeight;
    if (!bw || !bh) return;
    const box = readAnchorBox();
    const cx = box.x + box.w / 2;
    const gap = 12;
    const margin = 12;
    const maxX = Math.max(margin, bounds.w - bw - margin);
    const bx = clamp(cx - bw / 2, margin, maxX);
    const spaceAbove = box.y - gap - margin;
    const tail = clamp(cx - bx, 22, Math.max(22, bw - 22));
    // While resting on the bottom anchor, the mascot moves via CSS `bottom`
    // (including browser toolbar hide/show during scroll). Position the bubble
    // with the exact same CSS bottom + safe-area formula so both move in the
    // same compositor frame instead of the bubble lagging behind a JS frame.
    if (isFixed && bottomAnchor && !isOpen && spaceAbove >= bh) {
      const off = computeBottomOffset();
      sayEl.classList.add("bav-say-anchored");
      sayEl.classList.remove("bav-say-below");
      sayEl.style.top = "auto";
      sayEl.style.bottom = `calc(${Math.max(0, off) + size + gap}px + env(safe-area-inset-bottom,0px))`;
      sayEl.style.transform = `translate3d(${bx.toFixed(1)}px,0,0)`;
      sayEl.style.setProperty("--tail", `${tail.toFixed(1)}px`);
      return;
    }
    sayEl.classList.remove("bav-say-anchored");
    sayEl.style.top = "0";
    sayEl.style.bottom = "auto";
    const spaceBelow = bounds.h - (box.y + box.h) - gap - margin;
    const preferBelow = dockTop || !!(dockPoint && !perchPoint && homeSpot().y < size + 24);
    const below = preferBelow || (spaceAbove < bh && (spaceBelow >= bh || spaceBelow > spaceAbove));
    const rawY = below ? box.y + box.h + gap : box.y - bh - gap;
    const maxY = Math.max(margin, bounds.h - bh - margin);
    const by = clamp(rawY, margin, maxY);
    sayEl.classList.toggle("bav-say-below", below);
    sayEl.style.transform = `translate3d(${bx.toFixed(1)}px,${by.toFixed(1)}px,0)`;
    sayEl.style.setProperty("--tail", `${tail.toFixed(1)}px`);
  }

  // ── frame loop ─────────────────────────────────────────────────────────
  function frame(now: number) {
    if (destroyed) return;
    raf = window.requestAnimationFrame(frame);
    const dt = Math.min(0.034, Math.max(0.001, (now - last) / 1000));
    const t = now / 1000;
    last = now;
    const e = (k: number) => ease(dt, k);
    let lean = 0;

    if (mode2 === "hop" && hop) {
      hop.p = Math.min(1, hop.p + dt / hop.dur);
      const p = hop.p;
      const px = pos.x;
      pos.x = hop.x0 + (hop.x - hop.x0) * p;
      pos.y = hop.y0 + (hop.y - hop.y0) * p - 4 * hop.h * p * (1 - p);
      spin = hop.sp * (p < 0.5 ? 2 * p * p : 1 - 2 * (1 - p) * (1 - p));
      lean = clamp(((pos.x - px) / dt) * 0.025, -16, 16);
      if (p >= 1) {
        const done = hop.done;
        hop = null;
        mode2 = "rest";
        spin = 0;
        sqv += 5;
        done(true);
      }
    } else if (mode2 === "drag" && drag) {
      const px = pos.x;
      pos.x += (drag.targetX - pos.x) * e(24);
      pos.y += (drag.targetY - pos.y) * e(24);
      lean = clamp(((pos.x - px) / dt) * 0.025, -38, 38);
    } else if (mode2 === "fly") {
      vel.y += 2700 * dt;
      pos.x += vel.x * dt;
      pos.y += vel.y * dt;
      spin += vel.x * 0.45 * dt;
      const maxX = Math.max(0, bounds.w - size);
      if (pos.x < 0 || pos.x > maxX) {
        pos.x = clamp(pos.x, 0, maxX);
        vel.x *= -0.65;
        tiltv += vel.x * 0.2;
        boing();
      }
      if (pos.y < -size * 1.5 && vel.y < 0) vel.y *= 0.8;
      if (pos.y > floor()) {
        pos.y = floor();
        sqv += clamp(vel.y * 0.005, 1, 8);
        if (Math.abs(vel.y) < 190) {
          mode2 = "rest";
          spot = "free";
          spin = 0;
          landed();
        } else {
          vel.y *= -0.52;
          vel.x *= 0.72;
          boing();
        }
      }
    } else if (!isPortrait) {
      if (spot === "home") {
        const hsp = homeSpot();
        pos.x += (hsp.x - pos.x) * e(18);
        pos.y += (hsp.y - pos.y) * e(18);
      } else if (!drag) {
        pos.x = clamp(pos.x, 0, Math.max(0, bounds.w - size));
        pos.y = floor();
      }
    }

    if (mode2 === "rest" && spin) spin *= 1 - e(12);
    sqv += (-sq * 420 - sqv * 15) * dt;
    sq += sqv * dt;

    // ── expression targets
    const T: FaceParams = jobRig && jobMoods
      ? { ...baseFace, ...jobMoods[mood] }
      : { ...BASE, ...MOODS[mood].f };
    if (now - glanceAt > 0) {
      glance = { x: rnd(-1, 1), y: rnd(-0.6, 0.6) };
      glanceAt = now + rnd(900, 2800);
    }
    let gx = glance.x;
    let gy = glance.y;
    let look: { x: number; y: number } | null = null;
    if (focusTarget) look = focusTarget;
    else if (!isPortrait && now - mouse.t < 3500) look = mouse;
    if (look) {
      gx = Math.tanh((look.x - (pos.x + size / 2)) / 260);
      gy = Math.tanh((look.y - (pos.y + size / 2)) / 260);
    }
    if (thinking) { gx = 0.6; gy = -0.9; T.s = 0.2; T.w = 9; T.browO = 1; T.browR = -9; }
    if (asleep) { gx = 0; gy = 0.35; }
    T.lookX = gx;
    T.lookY = gy;

    if (mode2 === "drag" || mode2 === "fly") {
      if (mood !== "dizzy") { T.size = 1.25; T.s = 0.3; T.o = 0.75; T.w = 13; T.r = 0.8; T.eye = "round"; }
      T.ear = -clamp(vel.y * 0.02, -30, 30);
    }
    if (recording) {
      T.ear = -10;
      T.size = 1.08;
      T.s = 0.32;
      T.w = 10;
      T.browO = 0.7;
      T.browY = -4;
      T.cheek = 1;
      T.tilt = 3;
      T.open = 1.04;
      T.eye = "round";
    }
    if (chewing > 0) {
      chewing -= dt;
      T.o = 0.28 + 0.28 * Math.sin(t * 26);
      T.w = 14;
      T.r = 0.3;
      T.eye = "arc";
    }
    if (dancing) T.eye = Math.sin(t * 3.1) > -0.2 ? "arc" : "round";
    if (asleep) { T.o = 0.13 + 0.1 * Math.sin(t * 1.8); T.eye = "shut"; T.s = 0.3; T.w = 8; T.r = 1; }
    if (waving > 0) { T.cheek = Math.max(T.cheek, 1); T.s = Math.max(T.s, 0.5); }

    if (stareBlinkDelay > 0) {
      stareBlinkDelay -= dt;
      if (stareBlinkDelay <= 0) {
        stareBlinkDelay = 0;
        if (!asleep && mood === "surprised" && !busyAction && !drag && !recording && !phaseTalking && !talkPlan && mode2 !== "drag") {
          stareBlinkT = 0.22;
          blinkT = 0;
          blinkAt = rnd(2.4, 4.2);
        }
      }
    }
    if (stareBlinkT > 0) {
      stareBlinkT -= dt;
      T.open = 0;
      T.eye = "round";
    } else {
      blinkAt -= dt;
      if (blinkAt < 0) {
        blinkAt = rnd(1.8, 5);
        blinkT = 0.13;
        if (Math.random() < 0.2) blinkAt = 0.28;
      }
      if (blinkT > 0) { blinkT -= dt; T.open = 0; }
    }
    if (winkT > 0) winkT -= dt;
    twitch *= Math.exp(-dt * 9);
    if (!asleep && !isPortrait && Math.random() < dt * 0.35) {
      twitch = rnd(14, 26);
      twitchSide = Math.random() < 0.5 ? 0 : 1;
    }

    const mouth = talkMouth(now, t);
    if (mouth && !asleep) {
      T.o = mouth.o * (reduced ? 0.6 : 1);
      T.w = mouth.w;
      T.r = mouth.r;
      T.s *= 0.6;
      T.cheek += 0.15;
      T.eye = mood === "love" ? "heart" : mood === "dizzy" ? "spiral" : "round";
    }
    // `phaseTalking` talking is a state: mouth override wins over idle chatter.
    for (const k of Object.keys(T) as Array<keyof FaceParams>) {
      if (k === "eye") { F.eye = T.eye; continue; }
      const target = T[k] as number;
      const cur = F[k] as number;
      const speed = k === "open" ? 45 : k === "o" || k === "w" || k === "r" || k === "s" ? 34 : k === "lookX" || k === "lookY" ? 9 : 11;
      (F[k] as number) = cur + (target - cur) * e(speed);
    }

    off = 0;
    let dTilt = 0;
    if (dancing && !reduced) {
      const b = t * Math.PI * 2;
      off = -Math.abs(Math.sin(b)) * size * 0.15;
      dTilt = Math.sin(b) * 15;
      sq += Math.cos(b * 2) * 0.012;
    }
    if ((phaseTalking || talkPlan) && !reduced) {
      off -= F.o * 3;
      dTilt += Math.sin(t * 4.2) * 2.5;
    }
    if (recording && !reduced) dTilt += Math.sin(t * 3.1) * 1.6;
    if (mode2 === "drag" || mode2 === "fly") dTilt = 0;
    if (mood === "dizzy" && !reduced) dTilt += Math.sin(t * 5) * 8;
    tiltv += ((F.tilt + lean + dTilt - tilt) * 190 - tiltv * 17) * dt;
    tilt += tiltv * dt;

    const breath = reduced ? 0 : Math.sin(t * (asleep ? 1.8 : 2.6)) * (asleep ? 0.03 : 0.014);
    const s = clamp(sq + breath, -0.35, 0.4);

    if (!isPortrait) {
      const shouldAnchor = isFixed && mode2 === "rest" && spot === "home" && !drag && !busyAction && !hop;
      if (shouldAnchor && !bottomAnchor && isBottomDockTarget()) activateBottomAnchor();
      else if (bottomAnchor && !shouldAnchor) releaseBottomAnchor();
      if (bottomAnchor) anchor.style.transform = `translate3d(${pos.x.toFixed(2)}px,0,0)`;
      else anchor.style.transform = `translate3d(${pos.x.toFixed(2)}px,${pos.y.toFixed(2)}px,0)`;
    }
    const rig = anchor.querySelector(".bav-rig") as HTMLElement | null;
    if (rig) rig.style.transform = `translateY(${off.toFixed(2)}px) rotate(${tilt.toFixed(2)}deg) scale(${(1 + s * 0.75).toFixed(3)},${(1 - s).toFixed(3)})`;
    if (refs.svg) refs.svg.style.transform = `rotate(${spin.toFixed(2)}deg)`;

    drawRig(now, t, dt);

    if (waving > 0) waving -= dt;
    const wv = waving > 0 ? 1 : 0;
    pawY += (wv - pawY) * e(14);
    if (!refs.staticRig && !refs.jobRig && refs.pR && refs.pL) {
      const pd = dancing ? Math.sin(t * Math.PI * 2) * 16 : 0;
      refs.pR.setAttribute("transform", `translate(${(140 + pawY * 48).toFixed(2)} ${(180 - pawY * 88 - Math.max(0, pd) * 2).toFixed(2)}) rotate(${(pawY * (Math.sin(t * 15) * 32 - 40)).toFixed(2)} 0 14)`);
      refs.pL.setAttribute("transform", `translate(60 ${(180 - Math.max(0, -pd) * 2).toFixed(2)})`);
    }

    if (!isPortrait) placeShadow();
    placeSay();

    if (!isPortrait) {
      ambientParticles(now);
      if (!asleep && allowNap && !isOpen && !busyAction && !recording && !thinking && !phaseTalking && !talkPlan && mode2 === "rest" && spot === "home" && Date.now() - lastInteraction > inter.napAfterSec * 1000) {
        sleep(false);
      }
    }
  }

  // ── listeners / boot ───────────────────────────────────────────────────
  function updateBounds(initial = false) {
    if (isPortrait) return;
    const old = bounds;
    const changed = readBounds();
    if (initial) {
      syncSide();
      homeNow();
      return;
    }
    if (old.w === 0 || old.h === 0) { syncSide(); homeNow(); return; }
    if (!changed) {
      if (bottomAnchor) syncPhysicalPos();
      return;
    }
    const deltaH = bounds.h - old.h;
    // Do not translate/clamp an active chat perch on viewport height changes:
    // the panel owner recomputes it from the real panel rect on every
    // visualViewport change. Clamping here used to pin the mascot to the top
    // while the keyboard opened and then leave it stranded mid-page after the
    // keyboard closed.
    if (bottomAnchor) releaseBottomAnchor();
    // If a hop/jump is heading for the old ground level, move its landing
    // target to the new floor while keeping the current on-screen position
    // continuous. Without this the mascot finishes the arc on the old floor
    // and snaps to the new ground only when the hop ends.
    if (hop && Math.abs(deltaH) > 0.01) {
      const oldFloor = Math.max(bottomInset, old.h - size - bottomInset);
      const newFloor = floor();
      const floorDelta = newFloor - oldFloor;
      if (Math.abs(floorDelta) > 0.01 && Math.abs(hop.y - oldFloor) <= 2) {
        const p = clamp(hop.p, 0, 0.999);
        const arc = 4 * hop.h * p * (1 - p);
        const newTargetY = hop.y + floorDelta;
        const newY0 = (pos.y + arc - newTargetY * p) / (1 - p);
        if (Number.isFinite(newY0)) {
          hop.y0 = newY0;
          hop.y = newTargetY;
        } else {
          hop.y = newTargetY;
        }
      }
    }
    syncSide();
    if (mode2 === "rest" && spot === "home") homeNow();
    else {
      pos.x = clamp(pos.x, 0, Math.max(0, bounds.w - size));
      if (mode2 === "rest") pos.y = dockPoint || perchPoint ? clamp(pos.y, 0, Math.max(0, bounds.h - size)) : floor();
    }
  }

  if (isPortrait) {
    homeNow();
  } else {
    updateBounds(true);
    const rsp = homeSpot();
    const startAtHome = reduced || idleMode !== "lively" || !isFixed;
    if (isFixed && !startAtHome && allowEntrance) {
      pos = { x: rsp.x, y: -size * 1.3 };
      mode2 = "fly";
      spot = "free";
      entranceMode = true;
      vel = { x: side === "left" ? 34 : -34, y: 0 };
      clearTimer(introTimer);
      introTimer = setTimer(() => {
        if (!destroyed && mode2 === "rest" && !isOpen && !busyAction && !recording) sayChatter(2200);
      }, 1700);
    } else {
      homeNow();
    }

    // Paint the very first frame at the real starting position (offscreen for
    // the entrance drop) and keep the ground shadow hidden until frame one.
    anchor.style.transform = `translate3d(${pos.x.toFixed(2)}px,${pos.y.toFixed(2)}px,0)`;
    const initialRig = anchor.querySelector(".bav-rig") as HTMLElement | null;
    if (initialRig) initialRig.style.transform = "translateY(0px) rotate(0deg) scale(1,1)";
    if (ground) ground.style.opacity = "0";

    const onResize = () => updateBounds(false);
    if (isFixed) {
      window.addEventListener("resize", onResize);
      cleanupFns.push(() => window.removeEventListener("resize", onResize));
      const vv = (window as any).visualViewport;
      if (vv && typeof vv.addEventListener === "function") {
        const onVisualResize = () => {
          if (destroyed) return;
          updateBounds(false);
        };
        vv.addEventListener("resize", onVisualResize);
        cleanupFns.push(() => vv.removeEventListener("resize", onVisualResize));
      }
    } else if (typeof ResizeObserver !== "undefined") {
      const hostEl = host as HTMLElement;
      resizeObs = new ResizeObserver(() => updateBounds(false));
      resizeObs.observe(hostEl);
      cleanupFns.push(() => { if (resizeObs) resizeObs.disconnect(); });
    }

    const setMouseFromEvent = (cx: number, cy: number) => {
      const p = toLocal(cx, cy);
      mouse.x = p.x;
      mouse.y = p.y;
      mouse.t = nowMs();
    };

    if (isFixed) {
      const onMove = (ev: PointerEvent) => {
        setMouseFromEvent(ev.clientX, ev.clientY);
        lastInteraction = Date.now();
        if (asleep) wake(false);
      };
      const onActivity = () => { lastInteraction = Date.now(); if (asleep) wake(false); };
      window.addEventListener("pointermove", onMove, { passive: true });
      window.addEventListener("pointerdown", onActivity, { passive: true });
      window.addEventListener("keydown", onActivity);
      window.addEventListener("wheel", onActivity, { passive: true });
      cleanupFns.push(() => window.removeEventListener("pointermove", onMove));
      cleanupFns.push(() => window.removeEventListener("pointerdown", onActivity));
      cleanupFns.push(() => window.removeEventListener("keydown", onActivity));
      cleanupFns.push(() => window.removeEventListener("wheel", onActivity));
    } else {
      const hostEl = host as HTMLElement;
      const onMove = (ev: PointerEvent) => {
        const local = toLocal(ev.clientX, ev.clientY);
        mouse.x = local.x;
        mouse.y = local.y;
        mouse.t = nowMs();
        lastInteraction = Date.now();
        if (asleep) wake(false);
      };
      const onLeave = () => { mouse.t = -99999; };
      const onDown = () => { lastInteraction = Date.now(); if (asleep) wake(false); };
      hostEl.addEventListener("pointermove", onMove);
      hostEl.addEventListener("pointerleave", onLeave);
      hostEl.addEventListener("pointerdown", onDown);
      cleanupFns.push(() => hostEl.removeEventListener("pointermove", onMove));
      cleanupFns.push(() => hostEl.removeEventListener("pointerleave", onLeave));
      cleanupFns.push(() => hostEl.removeEventListener("pointerdown", onDown));
    }
    scheduleIdle();
  }

  if (typeof window !== "undefined" && window.matchMedia) {
    try {
      const mq = window.matchMedia("(prefers-reduced-motion:reduce)");
      const onMq = () => { reduced = mq.matches; };
      if (typeof mq.addEventListener === "function") {
        mq.addEventListener("change", onMq);
        cleanupFns.push(() => mq.removeEventListener("change", onMq));
      }
    } catch { /* ignore */ }
  }

  function moveHomeSmooth() {
    if (isOpen && perchPoint) return;
    cancelHop();
    stopIdleActions();
    busyAction = false;
    if (anchor) anchor.classList.remove("bav-busy");
    const me = ++act;
    void goHome(me);
  }
  function setCorner(next: AvatarCorner, opts: { instant?: boolean } = {}) {
    if (!(AVATAR_CORNER_IDS as readonly string[]).includes(next)) return;
    if (isPortrait) return;
    const hadPoint = !!dockPoint;
    const changed = next !== corner || hadPoint;
    corner = next;
    dockPoint = null;
    syncSide();
    if (!changed || destroyed) return;
    if (mode2 === "drag") return;
    if (opts.instant) {
      interrupt();
      homeNow();
      return;
    }
    if (spot === "home" || isOpen) moveHomeSmooth();
  }
  function setMargins(next: { x?: number; y?: number } | null, opts: { instant?: boolean } = {}) {
    if (!isFixed || isPortrait || destroyed) return;
    const hasX = !!next && typeof next.x === "number" && Number.isFinite(next.x);
    const hasY = !!next && typeof next.y === "number" && Number.isFinite(next.y);
    const nx = hasX ? clamp(Math.round(next!.x!), 0, 600) : 18;
    const ny = hasY ? clamp(Math.round(next!.y!), 0, 800) : null;
    const nb = ny ?? 16;
    const nt = ny ?? 18;
    if (nx === sideInset && nb === bottomInset && nt === topInset) return;
    if (bottomAnchor) releaseBottomAnchor();
    sideInset = nx;
    bottomInset = nb;
    topInset = nt;
    syncGroundBase();
    syncSide();
    if (mode2 === "drag") return;
    if (opts.instant) {
      interrupt();
      homeNow();
      return;
    }
    if (spot === "home" && !isOpen) moveHomeSmooth();
  }
  function setDock(point: { x: number; y: number } | null, opts: { instant?: boolean } = {}) {
    if (isPortrait || destroyed) return;
    let next: { x: number; y: number } | null = null;
    if (point && Number.isFinite(point.x) && Number.isFinite(point.y)) next = clampDock({ x: Math.round(point.x), y: Math.round(point.y) });
    const same = (!next && !dockPoint) || (!!next && !!dockPoint && Math.abs(next.x - dockPoint.x) < 1 && Math.abs(next.y - dockPoint.y) < 1);
    dockPoint = next;
    syncSide();
    if (same || destroyed || isOpen && perchPoint) return;
    if (mode2 === "drag") return;
    if (opts.instant) {
      interrupt();
      homeNow();
      return;
    }
    if (spot === "home") moveHomeSmooth();
  }
  function setPerch(point: { x: number; y: number } | null) {
    if (isPortrait || destroyed) return;
    let next: { x: number; y: number } | null = null;
    if (point && Number.isFinite(point.x) && Number.isFinite(point.y)) {
      next = { x: clamp(Math.round(point.x), 0, Math.max(0, bounds.w - size)), y: Math.round(point.y) };
    }
    const same = (!next && !perchPoint) || (!!next && !!perchPoint && Math.abs(next.x - perchPoint.x) < 1 && Math.abs(next.y - perchPoint.y) < 1);
    perchPoint = next;
    if (anchor) anchor.classList.toggle("perch", !!perchPoint);
    syncSide();
    if (same || destroyed || !isOpen || mode2 === "drag") return;
    if (spot === "home") moveHomeSmooth();
    else if (!drag && !busyAction) {
      const me = ++act;
      void goHome(me);
    }
  }
  function hello() {
    if (isPortrait || destroyed) return;
    wake(true);
    setMood("happy", 0);
    waving = 2.4;
    if (!isOpen) {
      if (dynamicChatter.length) {
        const text = nextChatterLine();
        if (text) sayLocal(text, 2200);
      } else {
        sayLocal(helloText, 2200);
      }
    }
  }

  last = nowMs();
  raf = window.requestAnimationFrame(frame);

  return {
    setPhase,
    setMood,
    setOpen(open: boolean) {
      isOpen = !!open;
      if (isOpen) {
        clearTimer(idleTimer);
        idleTimer = 0;
        clearTimer(homeTimer);
        if (sayEl) sayEl.classList.remove("on");
        if (!isPortrait && !drag && !busyAction) {
          entranceMode = false;
          const hsp = homeSpot();
          if (Math.hypot(hsp.x - pos.x, hsp.y - pos.y) > 1) {
            cancelHop();
            const me = ++act;
            void goHome(me);
          }
        }
      } else {
        lastInteraction = Date.now();
        const hadPerch = !!perchPoint;
        if (perchPoint) {
          perchPoint = null;
          if (anchor) anchor.classList.remove("perch");
          syncSide();
        }
        if (hadPerch && !isPortrait && !drag && mode2 === "rest" && !busyAction) {
          const me = ++act;
          void goHome(me);
        }
        scheduleIdle();
      }
    },
    setHidden(v: boolean) {
      hidden = !!v;
      if (anchor) anchor.style.visibility = hidden ? "hidden" : "";
      if (ground) ground.style.opacity = hidden ? "0" : "";
    },
    wake,
    poke,
    playAction(action: AvatarActionId) {
      let accepted = false;
      if (interactive && !destroyed && (AVATAR_ACTION_IDS as readonly string[]).includes(action)) {
        // Explicit admin allow-list applies to every external trick request.
        if (actionAllow.has(action)) {
          accepted = true;
          void playAction(action);
        }
      }
      return accepted;
    },
    speak,
    say(text: string, ms?: number) { say(text, ms); },
    setChatterLines(input: string[]) {
      if (destroyed) return;
      dynamicChatter = sanitizeChatterLines(input);
      chatterQueue = [...dynamicChatter];
      lastChatterText = "";
      if (!dynamicChatter.length) {
        clearTimer(chatterTimer);
        chatterTimer = 0;
        return;
      }
      if (!chatterPrimed) {
        chatterPrimed = true;
        clearTimer(chatterTimer);
        chatterTimer = setTimer(() => {
          chatterTimer = 0;
          if (destroyed || isPortrait || asleep || recording || thinking || phaseTalking || talkPlan || busyAction || drag || mode2 !== "rest" || spot !== "home") return;
          if (isFixed && (hidden || isOpen)) return;
          sayChatter(2300);
        }, 3200);
      }
    },
    unlockAudio,
    startDrag: beginDrag,
    moveDrag,
    endDrag,
    cancelDrag,
    goHome() {
      if (isPortrait || destroyed || mode2 === "drag") return;
      wake(true);
      const me = ++act;
      void goHome(me);
    },
    setCorner,
    setMargins,
    setDock,
    setPerch,
    hello,
    resize() { updateBounds(false); },
    getState() {
      return { x: pos.x, y: pos.y, size, mode: mode2, mood, asleep, dragging: mode2 === "drag", actionBusy: busyAction };
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      cancelHop();
      window.cancelAnimationFrame(raf);
      clearTimer(homeTimer);
      clearTimer(sayTimer);
      clearTimer(idleTimer);
      clearTimer(introTimer);
      clearTimer(moodTimer);
      clearTimer(chatterTimer);
      for (const fn of cleanupFns) { try { fn(); } catch { /* ignore */ } }
      cleanupFns = [];
      if (resizeObs) { try { resizeObs.disconnect(); } catch { /* ignore */ } resizeObs = null; }
      if (mode === "portrait") {
        try { anchor.remove(); } catch { /* ignore */ }
      } else {
        try {
          if (root && root.parentNode) root.parentNode.removeChild(root);
          anchor.classList.remove("bav-bound", "bav-held", "bav-busy", "recording", "speaking", "perch");
          anchor.style.position = "";
          anchor.style.left = "";
          anchor.style.top = "";
          anchor.style.right = "";
          anchor.style.bottom = "";
          anchor.style.width = "";
          anchor.style.height = "";
          anchor.style.transform = "";
          if (anchorEl) anchor.innerHTML = "";
        } catch { /* ignore */ }
      }
      try { if (audioCtx && audioCtx.state !== "closed") void audioCtx.close(); } catch { /* ignore */ }
      audioCtx = null;
    },
  };
}

export function isValidAvatarCharacter(id: unknown): id is AvatarCharacterId {
  return typeof id === "string" && !!AVATAR_CHARACTERS[id];
}

export function avatarCharacterName(id: AvatarCharacterId): string {
  return getCharacterDef(id).name;
}
