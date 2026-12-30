// Shared rig profile data for the 100 job mascots. Used by the SVG generator
// (Node/browser) and the avatar runtime engine so the appearance and animation
// stay in lock-step.

export type JobEyeKind = "round" | "arc" | "shut" | "sleepy" | "heart" | "spiral" | "star" | "wink";

export interface JobBaseFace {
  eye: JobEyeKind;
  eyeSize: number;
  browO: number;
  browA: number;
  browY: number;
  browR: number;
  mouth: { o: number; s: number; w: number; r: number };
  mouthStyle: string;
}

const EYE_STYLE_MAP: Record<string, Partial<JobBaseFace> & { eye: JobEyeKind }> = {
  open: { eye: "round", eyeSize: 1 },
  wide: { eye: "round", eyeSize: 1.13 },
  side: { eye: "round", eyeSize: 1, browO: 0.85, browA: -3, browY: -1, browR: -7 },
  bold: { eye: "round", eyeSize: 0.94, browO: 0.9, browA: 14, browY: 4, browR: 0 },
  soft: { eye: "round", eyeSize: 1, browO: 0.7, browA: -3, browY: -1, browR: -3 },
  happy: { eye: "arc", eyeSize: 1 },
  calm: { eye: "shut", eyeSize: 1 },
  wink: { eye: "wink", eyeSize: 1 },
  sleepy: { eye: "sleepy", eyeSize: 1 },
  star: { eye: "star", eyeSize: 1 },
};

const MOUTH_STYLE_MAP: Record<string, { o: number; s: number; w: number; r: number }> = {
  open: { o: 0.44, s: 0.58, w: 17, r: 0.18 },
  smile: { o: 0.05, s: 0.62, w: 19, r: 0.03 },
  grin: { o: 0.34, s: 0.62, w: 21, r: 0.06 },
  o: { o: 0.38, s: 0.26, w: 10, r: 0.85 },
  sing: { o: 0.54, s: 0.34, w: 11, r: 0.72 },
  flat: { o: 0.0, s: 0.0, w: 18, r: 0 },
  smirk: { o: 0.03, s: 0.4, w: 16, r: 0.02 },
  tongue: { o: 0.32, s: 0.42, w: 17, r: 0.08 },
  cat: { o: 0.18, s: 0.25, w: 17, r: 0.2 },
  buck: { o: 0.38, s: 0.45, w: 16, r: 0.05 },
};

export function jobBaseFace(eyeStyle: unknown, mouthStyle: unknown): JobBaseFace {
  const eyeKey = typeof eyeStyle === "string" && EYE_STYLE_MAP[eyeStyle] ? eyeStyle : "open";
  const mouthKey = typeof mouthStyle === "string" && MOUTH_STYLE_MAP[mouthStyle] ? mouthStyle : "open";
  const ep = EYE_STYLE_MAP[eyeKey];
  const mp = MOUTH_STYLE_MAP[mouthKey];
  return {
    eye: ep.eye,
    eyeSize: ep.eyeSize ?? 1,
    browO: ep.browO ?? 0,
    browA: ep.browA ?? 0,
    browY: ep.browY ?? 0,
    browR: ep.browR ?? 0,
    mouth: { ...mp },
    mouthStyle: mouthKey,
  };
}

export interface MouthPathGeometry {
  d: string;
  y: number;
  top: number;
  bot: number;
  teethW: number;
  teethY: number;
  tongueY: number;
  tongueRx: number;
  tongueRy: number;
}

/** Local mouth path centered on x=0 (placed inside translate(120 144)). */
export function jobMouthGeometry(o: number, s: number, w: number, r: number): MouthPathGeometry {
  const y = -3 - s * 2 - r * o * 2;
  const a = -w;
  const b = w;
  const c = s * 13;
  const top = y + c * (1 - r * o) - o * r * 20;
  const bot = y + c + o * 40;
  const d = `M${a.toFixed(2)} ${y.toFixed(2)}C${a.toFixed(2)} ${top.toFixed(2)} ${b.toFixed(2)} ${top.toFixed(2)} ${b.toFixed(2)} ${y.toFixed(2)}C${b.toFixed(2)} ${bot.toFixed(2)} ${a.toFixed(2)} ${bot.toFixed(2)} ${a.toFixed(2)} ${y.toFixed(2)}Z`;
  const centerTop = y + 0.75 * (top - y);
  const centerBot = y + 0.75 * (bot - y);
  return {
    d,
    y,
    top,
    bot,
    teethW: Math.max(8, w * 1.56),
    teethY: centerTop - 1.5,
    tongueY: centerBot - 2,
    tongueRx: Math.max(6, Math.min(13, w * 0.55)),
    tongueRy: Math.max(3, Math.min(10, 3 + o * 9)),
  };
}
