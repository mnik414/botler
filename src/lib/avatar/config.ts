// Shared avatar configuration: pure data and normalizers used by the server,
// the dashboard and the standalone widget runtime (no DOM / Node-only imports).
import { JOB_MASCOTS, JOB_MASCOT_CATEGORIES } from "./mascots";
import { hslToHex, jobMascotBaseColor, mixAvatarHex, normalizeAvatarHexColor } from "./color";

export const LAUNCHER_STYLES = ["classic", "round", "logo", "mascot"] as const;
export type LauncherStyle = (typeof LAUNCHER_STYLES)[number];

export type AvatarCharacterId = string;

export const AVATAR_ACTION_IDS = ["dance", "jump", "spin", "wave", "sing", "walk", "hide", "cookie", "nap"] as const;
export type AvatarActionId = (typeof AVATAR_ACTION_IDS)[number];

export const AVATAR_MOOD_IDS = ["happy", "love", "curious", "surprised", "sad", "grumpy", "sleepy", "dizzy"] as const;
export type AvatarMood = (typeof AVATAR_MOOD_IDS)[number];

export const AVATAR_PRESET_IDS = ["calm", "playful", "freedom", "custom"] as const;
export type AvatarPreset = (typeof AVATAR_PRESET_IDS)[number];

export const AVATAR_ROAM_IDS = ["dock", "near", "page"] as const;
export type AvatarRoam = (typeof AVATAR_ROAM_IDS)[number];

export const AVATAR_IDLE_IDS = ["off", "subtle", "lively"] as const;
export type AvatarIdle = (typeof AVATAR_IDLE_IDS)[number];

export const AVATAR_CORNER_IDS = ["bottom-left", "bottom-right", "top-left", "top-right"] as const;
export type AvatarCorner = (typeof AVATAR_CORNER_IDS)[number];

export const AVATAR_SIZE_IDS = ["sm", "md", "lg"] as const;
export type AvatarSize = (typeof AVATAR_SIZE_IDS)[number];

export const AVATAR_SIZE_PX: Record<AvatarSize, number> = { sm: 92, md: 116, lg: 140 };

// Universal FAB size multiplier (percent) applied to every launcher style:
// classic pill, round button, fixed logo and mascot.
export const LAUNCHER_SIZE_MIN = 50;
export const LAUNCHER_SIZE_MAX = 150;
export const LAUNCHER_SIZE_DEFAULT = 100;

export function normalizeLauncherSize(value: unknown, fallback = LAUNCHER_SIZE_DEFAULT): number {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(LAUNCHER_SIZE_MIN, Math.min(LAUNCHER_SIZE_MAX, Math.round(n)));
}

export function launcherScale(value: unknown): number {
  return normalizeLauncherSize(value) / 100;
}

export function scaledLauncherPx(base: number, value: unknown, min = 1): number {
  return Math.max(min, Math.round(base * launcherScale(value)));
}

export function launcherMascotPx(size: AvatarSize | undefined, launcherSize: unknown, mobile = false): number {
  return Math.max(48, scaledLauncherPx(avatarSizePx(size || "md", mobile), launcherSize));
}

export interface AvatarPaletteDef {
  id: string;
  label: string;
  labelFa: string;
  body: string;
  accent: string;
}

export interface AvatarCharacterDef {
  id: AvatarCharacterId;
  name: string;
  labelFa: string;
  job: string;
  tagline: string;
  taglineFa: string;
  kit: string;
  hue: number;
  category: string;
  categoryFa: string;
  categoryId: string;
  kind: "funny" | "job";
  palettes: AvatarPaletteDef[];
}

export interface AvatarCategoryDef {
  id: string;
  label: string;
  labelFa: string;
}

export const FUNNY_AVATAR_CATEGORY: AvatarCategoryDef = { id: "funny", label: "Funny", labelFa: "بامزه · Funny" };
export const AVATAR_CATEGORIES: AvatarCategoryDef[] = [FUNNY_AVATAR_CATEGORY, ...JOB_MASCOT_CATEGORIES];

// The original four Botler mascots, restored exactly as they first were.
const FUNNY_CHARACTERS: AvatarCharacterDef[] = [
  {
    id: "pip", name: "Pip", labelFa: "پیپ", job: "Funny Buddy",
    tagline: "Round, floppy-eared and full of feelings.",
    taglineFa: "گرد، گوش‌آویزان و پر از حس و حال",
    kit: "Lavender blob · floppy ears · full of feelings",
    hue: 260, category: FUNNY_AVATAR_CATEGORY.label, categoryFa: FUNNY_AVATAR_CATEGORY.labelFa, categoryId: "funny",
    kind: "funny",
    palettes: [
      { id: "lavender", label: "Lavender", labelFa: "یاسی", body: "#b7a4ff", accent: "#ff8fbe" },
      { id: "sky", label: "Sky", labelFa: "آبی آسمانی", body: "#7fc8f8", accent: "#ffd36e" },
      { id: "mint", label: "Mint", labelFa: "نعنایی", body: "#8fe0c0", accent: "#ff9ccf" },
      { id: "peach", label: "Peach", labelFa: "هلویی", body: "#ffb08f", accent: "#ffd66b" },
      { id: "midnight", label: "Midnight", labelFa: "بنفش شب", body: "#6d6ad8", accent: "#ff8fc7" },
    ],
  },
  {
    id: "mochi", name: "Mochi", labelFa: "موچی", job: "Funny Kitty",
    tagline: "A soft kitty with a curly tail and big opinions.",
    taglineFa: "بچه‌گربه نرم با دُم فرفری و کلی نظر",
    kit: "Soft kitty · curly tail · big opinions",
    hue: 30, category: FUNNY_AVATAR_CATEGORY.label, categoryFa: FUNNY_AVATAR_CATEGORY.labelFa, categoryId: "funny",
    kind: "funny",
    palettes: [
      { id: "cream", label: "Cream", labelFa: "کرم", body: "#ffe3b3", accent: "#ff9cb8" },
      { id: "mocha", label: "Mocha", labelFa: "موکا", body: "#c99a7a", accent: "#ffd2a8" },
      { id: "rose", label: "Rose", labelFa: "صورتی", body: "#ffb7c9", accent: "#ffe08a" },
      { id: "fog", label: "Fog", labelFa: "خاکستری", body: "#c3c9dd", accent: "#ffb4d1" },
      { id: "matcha", label: "Matcha", labelFa: "ماچا", body: "#b9d9a0", accent: "#ffcf87" },
    ],
  },
  {
    id: "bolt", name: "Bolt", labelFa: "بولت", job: "Funny Robot",
    tagline: "A pocket-sized robot with a bouncy antenna.",
    taglineFa: "ربات کوچولوی جیبی با آنتن فنری",
    kit: "Pocket robot · bouncy antenna · bright eyes",
    hue: 200, category: FUNNY_AVATAR_CATEGORY.label, categoryFa: FUNNY_AVATAR_CATEGORY.labelFa, categoryId: "funny",
    kind: "funny",
    palettes: [
      { id: "aqua", label: "Aqua", labelFa: "فیروزه‌ای", body: "#7cccf0", accent: "#ffd166" },
      { id: "mint", label: "Mint", labelFa: "نعنایی", body: "#84deb4", accent: "#ff8fa3" },
      { id: "coral", label: "Coral", labelFa: "مرجانی", body: "#ff9b85", accent: "#ffe27a" },
      { id: "violet", label: "Violet", labelFa: "بنفش", body: "#aa9bff", accent: "#7ef0ff" },
      { id: "steel", label: "Steel", labelFa: "فولادی", body: "#b8c2d6", accent: "#ffcc66" },
    ],
  },
  {
    id: "sprout", name: "Sprout", labelFa: "اسپروت", job: "Funny Dino",
    tagline: "A peppy little dino with wobbly back spikes.",
    taglineFa: "دایناسور کوچولوی شیطون با خارهای لرزان",
    kit: "Peppy dino · wobbly back spikes · springy tail",
    hue: 140, category: FUNNY_AVATAR_CATEGORY.label, categoryFa: FUNNY_AVATAR_CATEGORY.labelFa, categoryId: "funny",
    kind: "funny",
    palettes: [
      { id: "mint", label: "Mint", labelFa: "نعنایی", body: "#8fdcb8", accent: "#ffcf6e" },
      { id: "lime", label: "Lime", labelFa: "لیمویی", body: "#b6da79", accent: "#ff9c7a" },
      { id: "sky", label: "Sky", labelFa: "آبی", body: "#8ecdf2", accent: "#ffd27a" },
      { id: "coral", label: "Coral", labelFa: "مرجانی", body: "#ffab93", accent: "#ffd86b" },
      { id: "sand", label: "Sand", labelFa: "شنی", body: "#e7c78f", accent: "#ff9f7a" },
    ],
  },
];

const CHARACTER_DEFS: Record<string, AvatarCharacterDef> = {};
for (const def of FUNNY_CHARACTERS) CHARACTER_DEFS[def.id] = def;
for (const m of JOB_MASCOTS) {
  CHARACTER_DEFS[m.id] = {
    id: m.id,
    name: m.name,
    labelFa: m.name,
    job: m.job,
    tagline: m.tagline,
    taglineFa: m.tagline,
    kit: m.kit,
    hue: m.hue,
    category: m.category,
    categoryFa: m.categoryFa,
    categoryId: m.categoryId,
    kind: "job",
    palettes: [],
  };
}
export const AVATAR_CHARACTERS: Record<AvatarCharacterId, AvatarCharacterDef> = CHARACTER_DEFS;
export const AVATAR_CHARACTER_IDS: AvatarCharacterId[] = [...FUNNY_CHARACTERS.map((c) => c.id), ...JOB_MASCOTS.map((m) => m.id)];
export const AVATAR_GALLERY_ITEMS: AvatarCharacterDef[] = AVATAR_CHARACTER_IDS.map((id) => CHARACTER_DEFS[id]);

const AVATAR_NAME_MAX = 60;

export function sanitizeAvatarName(value: unknown): string {
  if (typeof value !== "string") return "";
  return value
    .replace(/[\u0000-\u001f\u007f<>]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, AVATAR_NAME_MAX);
}

export function resolveAvatarCharacterId(value: unknown): AvatarCharacterId | null {
  if (typeof value !== "string") return null;
  if (CHARACTER_DEFS[value]) return value;
  return null;
}

export function normalizeAvatarCharacterId(value: unknown, fallback: AvatarCharacterId = "pip"): AvatarCharacterId {
  return resolveAvatarCharacterId(value) || (CHARACTER_DEFS[fallback] ? fallback : "pip");
}

export function getCharacterDef(id: unknown): AvatarCharacterDef {
  const resolved = resolveAvatarCharacterId(id) || "pip";
  return CHARACTER_DEFS[resolved] || CHARACTER_DEFS.pip;
}


export function normalizeHexColor(value: unknown): string {
  return normalizeAvatarHexColor(value);
}

export function getPalette(character: AvatarCharacterId, palette: unknown): AvatarPaletteDef {
  const def = getCharacterDef(character);
  if (!def.palettes.length) return { id: "default", label: "Default", labelFa: "پیش‌فرض", body: "#b7a4ff", accent: "#ff8fbe" };
  return def.palettes.find((p) => p.id === palette) || def.palettes[0];
}

export function getAvatarColors(character: AvatarCharacterId, palette: string, customColor?: string): { body: string; accent: string } {
  const def = getCharacterDef(character);
  if (def.kind === "job") {
    const base = jobMascotBaseColor(def.hue);
    const custom = palette === "custom" ? normalizeHexColor(customColor) : "";
    const body = custom || base;
    const accent = custom ? mixAvatarHex(custom, "#ff5c8a", 0.35) : hslToHex(def.hue, 95, 62);
    return { body, accent };
  }
  const base = getPalette(character, palette);
  if (palette === "custom") {
    const custom = normalizeHexColor(customColor);
    return { body: custom || def.palettes[0].body, accent: base.accent };
  }
  return { body: base.body, accent: base.accent };
}

export function defaultMascotName(id: unknown): string {
  return getCharacterDef(id).name;
}

/** Custom mascot name when set, otherwise the character's built-in name. */
export function avatarDisplayName(avatar: Pick<AvatarSettings, "character" | "name"> | null | undefined): string {
  const custom = sanitizeAvatarName(avatar?.name);
  return custom || getCharacterDef(avatar?.character).name;
}

/**
 * Effective public assistant/mascot name.
 * The mascot's own name (default or custom) is used while the mascot launcher
 * is active. With a custom name saved, legacy mascot tenants that never set a
 * name keep their existing assistant name so their branding is not overwritten.
 */
export function effectiveAssistantName(
  agentName: string | null | undefined,
  settings: { launcherStyle?: string | null; avatar?: Pick<AvatarSettings, "character" | "name"> | null } | null | undefined,
): string {
  const fallback = String(agentName || "").trim() || "منشی هوشمند";
  if (settings?.launcherStyle !== "mascot") return fallback;
  const custom = sanitizeAvatarName(settings.avatar?.name);
  if (custom) return custom;
  return fallback;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Keep the greeting consistent when the mascot has been renamed. Only touches
 * greetings that reference the old/generic assistant name; custom greetings
 * without a name are preserved verbatim.
 */
export function resolveAssistantGreeting(
  rawGreeting: string | null | undefined,
  opts: { oldName?: string | null; newName?: string | null; businessName?: string | null },
): string {
  const greeting = String(rawGreeting || "").trim();
  const oldName = String(opts.oldName || "").trim();
  const newName = String(opts.newName || "").trim();
  const business = String(opts.businessName || "").trim();
  if (!newName || !oldName || oldName === newName) return greeting;
  if (!greeting) return `سلام! من ${newName} هستم. چطور می‌توانم کمکتان کنم؟`;

  // Handle the long generic phrases before replacing the short old name, so
  // "منشی هوشمند کسب‌وکار شما" does not become "آرزو کسب‌وکار شما".
  const genericReplacements: Array<[RegExp, string]> = [];
  if (business) {
    const b = escapeRegExp(business);
    genericReplacements.push([new RegExp(`منشی\\s+هوشمند\\s+${b}`, "g"), newName]);
    genericReplacements.push([new RegExp(`منشی\\s+${b}`, "g"), newName]);
  }
  genericReplacements.push([/منشی\s+هوشمند\s+کسب‌وکار\s+شما/g, newName]);
  genericReplacements.push([/منشی\s+هوشمند/g, newName]);
  let out = greeting;
  for (const [re, replacement] of genericReplacements) out = out.replace(re, replacement);
  if (out === greeting && oldName && greeting.includes(oldName)) return greeting.split(oldName).join(newName);
  return out;
}

export const AVATAR_ACTION_META: Record<AvatarActionId, { label: string; labelFa: string; promptFa: string }> = {
  dance: { label: "Dance", labelFa: "رقص", promptFa: "برقص" },
  jump: { label: "Jump", labelFa: "پرش", promptFa: "بپر" },
  spin: { label: "Spin", labelFa: "چرخیدن", promptFa: "بچرخ" },
  wave: { label: "Wave", labelFa: "دست‌تکان‌دادن", promptFa: "دست تکون بده" },
  sing: { label: "Sing", labelFa: "آواز", promptFa: "آواز بخون" },
  walk: { label: "Walk", labelFa: "قدم‌زدن", promptFa: "قدم بزن" },
  hide: { label: "Hide", labelFa: "قایم‌شدن", promptFa: "قایم شو" },
  cookie: { label: "Cookie", labelFa: "کلوچه", promptFa: "کلوچه بده" },
  nap: { label: "Nap", labelFa: "چرت", promptFa: "چرت بزن" },
};

export const AVATAR_PRESET_META: Record<AvatarPreset, { label: string; labelFa: string; descriptionFa: string }> = {
  calm: { label: "Calm", labelFa: "آرام", descriptionFa: "کنار گوشه می‌ماند؛ فقط نفس می‌کشد، پلک می‌زند و به گفتگو واکنش نشان می‌دهد." },
  playful: { label: "Playful", labelFa: "بازیگوش", descriptionFa: "شیرین‌کاری‌های سرجایش، کشیدن و پرت‌کردن با بازگشت به خانه، صدا و شیطنت‌های گاه‌به‌گاه." },
  freedom: { label: "Full freedom", labelFa: "آزادِ کامل", descriptionFa: "همه کارها، گشت‌زدن در صفحه، بازی خودکار، صدا و اجرای درخواست‌های گفتگویی." },
  custom: { label: "Custom", labelFa: "سفارشی", descriptionFa: "خودت تعیین کن چه کارهایی انجام دهد و تا کجا آزاد باشد." },
};

export interface AvatarInteractions {
  drag: boolean;
  poke: boolean;
  roam: AvatarRoam;
  idle: AvatarIdle;
  idleChatter: boolean;
  nap: boolean;
  napAfterSec: number;
  sound: boolean;
  volume: number; // 0..100
  aiActions: boolean;
  actions: AvatarActionId[];
}

export interface AvatarSettings {
  character: AvatarCharacterId;
  // Custom display name chosen by the business owner. Empty means the mascot's
  // built-in name (e.g. "Pip", "Choux") is used.
  name: string;
  palette: string;
  customColor: string;
  size: AvatarSize;
  preset: AvatarPreset;
  // Whether the soft elliptical floor shadow is rendered under the mascot.
  shadow: boolean;
  interactions: AvatarInteractions;
}

const ALL_ACTIONS: AvatarActionId[] = [...AVATAR_ACTION_IDS];

const PRESET_INTERACTIONS: Record<Exclude<AvatarPreset, "custom">, AvatarInteractions> = {
  calm: {
    drag: false,
    poke: false,
    roam: "dock",
    idle: "subtle",
    idleChatter: false,
    nap: true,
    napAfterSec: 45,
    sound: false,
    volume: 35,
    aiActions: true,
    actions: [...ALL_ACTIONS],
  },
  playful: {
    drag: true,
    poke: true,
    roam: "near",
    idle: "lively",
    idleChatter: true,
    nap: true,
    napAfterSec: 30,
    sound: true,
    volume: 45,
    aiActions: true,
    actions: [...ALL_ACTIONS],
  },
  freedom: {
    drag: true,
    poke: true,
    roam: "page",
    idle: "lively",
    idleChatter: true,
    nap: true,
    napAfterSec: 45,
    sound: true,
    volume: 60,
    aiActions: true,
    actions: [...ALL_ACTIONS],
  },
};

function cloneInteractions(i: AvatarInteractions): AvatarInteractions {
  return { ...i, actions: [...i.actions] };
}

export function cloneAvatarSettings(a: AvatarSettings): AvatarSettings {
  return { ...a, interactions: cloneInteractions(a.interactions) };
}

function clampNumber(value: unknown, min: number, max: number, fallback: number): number {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n)));
}

function normalizeActions(value: unknown, fallback: AvatarActionId[]): AvatarActionId[] {
  if (!Array.isArray(value)) return [...fallback];
  const out: AvatarActionId[] = [];
  for (const a of value) {
    if ((AVATAR_ACTION_IDS as readonly string[]).includes(a) && !out.includes(a as AvatarActionId)) out.push(a as AvatarActionId);
  }
  return out;
}

function presetBase(preset: AvatarPreset, fallbackPreset: AvatarPreset): AvatarInteractions {
  if (preset === "custom") {
    return PRESET_INTERACTIONS[fallbackPreset === "custom" ? "playful" : fallbackPreset];
  }
  return PRESET_INTERACTIONS[preset];
}

export function defaultInteractions(): AvatarInteractions {
  return cloneInteractions(PRESET_INTERACTIONS.playful);
}

export function avatarPresetSettings(preset: AvatarPreset, base?: AvatarSettings): AvatarSettings {
  const cur = base ? cloneAvatarSettings(base) : defaultAvatarSettings();
  const inter = preset === "custom" ? cloneInteractions(cur.interactions) : cloneInteractions(PRESET_INTERACTIONS[preset]);
  return {
    character: cur.character,
    name: cur.name,
    palette: cur.palette,
    customColor: cur.customColor,
    size: cur.size,
    preset,
    shadow: cur.shadow,
    interactions: inter,
  };
}

export function normalizeAvatarSettings(raw: any, base?: AvatarSettings): AvatarSettings {
  const fallback = base ? cloneAvatarSettings(base) : defaultAvatarSettingsRaw();
  const obj = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};

  const character = resolveAvatarCharacterId(obj.character) || fallback.character;
  const charDef = getCharacterDef(character);
  const name = typeof obj.name === "string" ? sanitizeAvatarName(obj.name) : fallback.name;
  const incomingCustom = normalizeHexColor(obj.customColor);
  const fallbackCustom = character === fallback.character ? normalizeHexColor(fallback.customColor) : "";
  let palette = fallback.palette;
  if (charDef.kind === "job") {
    // Job mascots have their built-in hue ("default") or any custom hex color.
    if (obj.palette === "custom") palette = "custom";
    else if (obj.palette === "default") palette = "default";
    else if (character === fallback.character && (fallback.palette === "custom" || fallback.palette === "default")) palette = fallback.palette;
    else palette = "default";
    if (palette === "custom" && !incomingCustom && !fallbackCustom) palette = "default";
  } else if (charDef.palettes.length) {
    if (obj.palette === "custom") palette = "custom";
    else if (typeof obj.palette === "string" && charDef.palettes.some((p) => p.id === obj.palette)) palette = obj.palette;
    else if (character !== fallback.character || !charDef.palettes.some((p) => p.id === fallback.palette)) palette = charDef.palettes[0].id;
  } else {
    palette = "default";
  }
  const customColor = incomingCustom
    || fallbackCustom
    || (charDef.kind === "job" ? jobMascotBaseColor(charDef.hue) : charDef.palettes[0]?.body)
    || "#b7a4ff";
  const size: AvatarSize = (AVATAR_SIZE_IDS as readonly string[]).includes(obj.size) ? (obj.size as AvatarSize) : fallback.size;
  const preset: AvatarPreset = (AVATAR_PRESET_IDS as readonly string[]).includes(obj.preset) ? (obj.preset as AvatarPreset) : fallback.preset;
  const shadow = typeof obj.shadow === "boolean" ? obj.shadow : fallback.shadow;

  const hasInteractions = obj.interactions && typeof obj.interactions === "object" && !Array.isArray(obj.interactions);
  let interBase: AvatarInteractions;
  if (hasInteractions) {
    if ((AVATAR_PRESET_IDS as readonly string[]).includes(obj.preset) && preset !== "custom" && preset !== fallback.preset) {
      interBase = cloneInteractions(PRESET_INTERACTIONS[preset]);
    } else {
      interBase = cloneInteractions(fallback.interactions);
    }
  } else if ((AVATAR_PRESET_IDS as readonly string[]).includes(obj.preset) && preset !== fallback.preset) {
    interBase = cloneInteractions(presetBase(preset, fallback.preset));
  } else {
    interBase = cloneInteractions(fallback.interactions);
  }

  const patch = hasInteractions ? obj.interactions : {};
  const interactions: AvatarInteractions = {
    drag: typeof patch.drag === "boolean" ? patch.drag : interBase.drag,
    poke: typeof patch.poke === "boolean" ? patch.poke : interBase.poke,
    roam: (AVATAR_ROAM_IDS as readonly string[]).includes(patch.roam) ? patch.roam : interBase.roam,
    idle: (AVATAR_IDLE_IDS as readonly string[]).includes(patch.idle) ? patch.idle : interBase.idle,
    idleChatter: typeof patch.idleChatter === "boolean" ? patch.idleChatter : interBase.idleChatter,
    nap: typeof patch.nap === "boolean" ? patch.nap : interBase.nap,
    napAfterSec: clampNumber(patch.napAfterSec, 10, 600, interBase.napAfterSec),
    sound: typeof patch.sound === "boolean" ? patch.sound : interBase.sound,
    volume: clampNumber(patch.volume, 0, 100, interBase.volume),
    aiActions: typeof patch.aiActions === "boolean" ? patch.aiActions : interBase.aiActions,
    actions: patch.actions !== undefined ? normalizeActions(patch.actions, interBase.actions) : [...interBase.actions],
  };

  return { character, name, palette, customColor, size, preset, shadow, interactions };
}

function defaultAvatarSettingsRaw(): AvatarSettings {
  const pal = AVATAR_CHARACTERS.pip.palettes[0];
  return {
    character: "pip",
    name: "",
    palette: pal.id,
    customColor: pal.body,
    size: "md",
    preset: "playful",
    shadow: true,
    interactions: cloneInteractions(PRESET_INTERACTIONS.playful),
  };
}

export function defaultAvatarSettings(): AvatarSettings {
  return defaultAvatarSettingsRaw();
}

export function avatarSizePx(size: AvatarSize, mobile = false): number {
  const base = AVATAR_SIZE_PX[size] || AVATAR_SIZE_PX.md;
  return mobile ? Math.round(base * 0.82) : base;
}
