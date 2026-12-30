// Small, dependency-free color helpers shared by the avatar renderer, the
// dashboard and the widget runtime. Job mascots derive all of their body tones
// from one theme color, so a custom color can recolor the whole character while
// keeping the original outlines, highlights and shading depth.

export function normalizeAvatarHexColor(value: unknown): string {
  if (typeof value !== "string") return "";
  const v = value.trim().toLowerCase();
  if (/^#[0-9a-f]{6}$/.test(v)) return v;
  if (/^#[0-9a-f]{3}$/.test(v)) return `#${v[1]}${v[1]}${v[2]}${v[2]}${v[3]}${v[3]}`;
  return "";
}

function parseHex(hex: string): [number, number, number] {
  return [
    parseInt(hex.slice(1, 3), 16),
    parseInt(hex.slice(3, 5), 16),
    parseInt(hex.slice(5, 7), 16),
  ];
}

function toHexByte(n: number): string {
  return Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, "0");
}

/** Mix two hex colors in sRGB. `t` = 0 returns `a`, `t` = 1 returns `b`. */
export function mixAvatarHex(a: string, b: string, t: number): string {
  const aa = normalizeAvatarHexColor(a) || "#000000";
  const bb = normalizeAvatarHexColor(b) || "#ffffff";
  const [ar, ag, ab] = parseHex(aa);
  const [br, bg, bb2] = parseHex(bb);
  const k = Math.max(0, Math.min(1, t));
  return `#${toHexByte(ar + (br - ar) * k)}${toHexByte(ag + (bg - ag) * k)}${toHexByte(ab + (bb2 - ab) * k)}`;
}

function hueToRgb(p: number, q: number, t: number): number {
  let x = t;
  if (x < 0) x += 1;
  if (x > 1) x -= 1;
  if (x < 1 / 6) return p + (q - p) * 6 * x;
  if (x < 1 / 2) return q;
  if (x < 2 / 3) return p + (q - p) * (2 / 3 - x) * 6;
  return p;
}

/** HSL (h in degrees, s/l in 0..100) to lowercase #rrggbb. */
export function hslToHex(h: number, s: number, l: number): string {
  const hh = ((h % 360) + 360) % 360 / 360;
  const ss = Math.max(0, Math.min(100, s)) / 100;
  const ll = Math.max(0, Math.min(100, l)) / 100;
  if (ss === 0) {
    const v = toHexByte(ll * 255);
    return `#${v}${v}${v}`;
  }
  const q = ll < 0.5 ? ll * (1 + ss) : ll + ss - ll * ss;
  const p = 2 * ll - q;
  const r = hueToRgb(p, q, hh + 1 / 3);
  const g = hueToRgb(p, q, hh);
  const b = hueToRgb(p, q, hh - 1 / 3);
  return `#${toHexByte(r * 255)}${toHexByte(g * 255)}${toHexByte(b * 255)}`;
}

/** Default body color shown in the dashboard / color input for a job mascot. */
export function jobMascotBaseColor(hue: number): string {
  return hslToHex(hue, 76, 72);
}

export interface JobMascotTones {
  light: string;
  mid: string;
  dark: string;
  paw: string;
  line: string;
  bodyMid: string;
  inner: string;
  ear: string;
  cheek: string;
}

/**
 * All hue-dependent job-mascot colors. Without a custom color the original
 * fixed-hue HSL palette is preserved byte-for-byte; with one, every surface is
 * derived from that color so the mascot stays cohesive.
 */
export function jobMascotTones(hue: number, customColor?: string): JobMascotTones {
  const custom = normalizeAvatarHexColor(customColor);
  if (!custom) {
    return {
      light: `hsl(${hue},92%,85%)`,
      mid: `hsl(${hue},76%,72%)`,
      dark: `hsl(${hue},58%,57%)`,
      paw: `hsl(${hue} 72% 80%)`,
      line: `hsl(${hue} 42% 36%)`,
      bodyMid: `hsl(${hue} 76% 72%)`,
      inner: `hsl(${hue} 85% 86%)`,
      ear: `hsl(${hue} 66% 68%)`,
      cheek: `hsl(${hue} 95% 62%)`,
    };
  }
  return {
    light: mixAvatarHex(custom, "#ffffff", 0.45),
    mid: custom,
    dark: mixAvatarHex(custom, "#000000", 0.22),
    paw: mixAvatarHex(custom, "#ffffff", 0.28),
    line: mixAvatarHex(custom, "#000000", 0.55),
    bodyMid: custom,
    inner: mixAvatarHex(custom, "#ffffff", 0.55),
    ear: mixAvatarHex(custom, "#000000", 0.1),
    cheek: mixAvatarHex(custom, "#ff5c8a", 0.35),
  };
}
