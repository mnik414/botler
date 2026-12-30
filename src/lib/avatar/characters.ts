// Avatar SVG renderers:
// - the original four "Funny" characters keep their original dynamic rig
// - the 100 job mascots use the shared dynamic job rig in mascots.ts
// Pure string generation: runs in the browser, the widget runtime and tests.
import {
  getAvatarColors,
  getCharacterDef,
  normalizeAvatarCharacterId,
  normalizeHexColor,
  type AvatarCharacterId,
} from "./config";
import { buildJobMascotSvg } from "./mascots";

export interface CharacterRigInfo {
  earPivots: [[number, number], [number, number]];
  tailPivot?: [number, number];
  antennaPivot?: [number, number];
  spikePivot?: [number, number];
}

export const RIG_INFO: Record<string, CharacterRigInfo> = {
  pip: { earPivots: [[56, 80], [144, 80]] },
  mochi: { earPivots: [[64, 62], [136, 62]], tailPivot: [154, 150] },
  bolt: { earPivots: [[34, 100], [166, 100]], antennaPivot: [100, 42] },
  sprout: { earPivots: [[58, 62], [142, 62]], tailPivot: [150, 158], spikePivot: [100, 40] },
};

function clampByte(n: number): number {
  return Math.max(0, Math.min(255, Math.round(n)));
}

function parseHex(hex: string): [number, number, number] {
  const h = /^#([0-9a-f]{6})$/i.exec(hex || "");
  if (!h) return [183, 164, 255];
  return [parseInt(h[1].slice(0, 2), 16), parseInt(h[1].slice(2, 4), 16), parseInt(h[1].slice(4, 6), 16)];
}

function toHex(r: number, g: number, b: number): string {
  return `#${[r, g, b].map((v) => clampByte(v).toString(16).padStart(2, "0")).join("")}`;
}

function mix(a: string, b: string, amount: number): string {
  const x = parseHex(a);
  const y = parseHex(b);
  const t = Math.max(0, Math.min(1, amount));
  return toHex(x[0] + (y[0] - x[0]) * t, x[1] + (y[1] - x[1]) * t, x[2] + (y[2] - x[2]) * t);
}

function rgba(hex: string, alpha: number): string {
  const [r, g, b] = parseHex(hex);
  return `rgba(${r},${g},${b},${alpha})`;
}

interface Palette {
  body: string;
  accent: string;
  bodyLight: string;
  bodyMid: string;
  bodyDark: string;
  earTop: string;
  earBottom: string;
  cheek: string;
  panelTop: string;
  panelBottom: string;
  pawTop: string;
  pawBottom: string;
  eyeTop: string;
  eyeBottom: string;
  spikeTop: string;
  spikeBottom: string;
  edge: string;
}

function buildPalette(body: string, accent: string): Palette {
  return {
    body,
    accent,
    bodyLight: mix(body, "#ffffff", 0.62),
    bodyMid: mix(body, "#ffffff", 0.22),
    bodyDark: mix(body, "#2a1b4a", 0.34),
    earTop: mix(body, "#ffffff", 0.34),
    earBottom: mix(mix(body, accent, 0.22), "#2a1b4a", 0.22),
    cheek: accent,
    panelTop: mix(body, "#ffffff", 0.86),
    panelBottom: mix(body, "#ffffff", 0.66),
    pawTop: mix(body, "#ffffff", 0.4),
    pawBottom: mix(body, "#2a1b4a", 0.16),
    eyeTop: "#1f1235",
    eyeBottom: mix("#6b45b5", accent, 0.12),
    spikeTop: mix(accent, "#ffffff", 0.18),
    spikeBottom: mix(accent, "#2a1b4a", 0.12),
    edge: mix(body, "#2a1b4a", 0.24),
  };
}

function defs(p: string, c: Palette): string {
  return `<defs>
    <radialGradient id="${p}Body" cx=".36" cy=".2" r=".9"><stop offset="0" stop-color="${c.bodyLight}"/><stop offset=".32" stop-color="${c.bodyMid}"/><stop offset=".72" stop-color="${c.body}"/><stop offset="1" stop-color="${c.bodyDark}"/></radialGradient>
    <radialGradient id="${p}Rim" cx=".5" cy="1.02" r=".55"><stop offset="0" stop-color="${c.accent}" stop-opacity=".6"/><stop offset="1" stop-color="${c.accent}" stop-opacity="0"/></radialGradient>
    <linearGradient id="${p}Shine" x2="0" y2="1"><stop stop-color="#fff" stop-opacity=".8"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>
    <linearGradient id="${p}Ear" x2=".6" y2="1"><stop stop-color="${c.earTop}"/><stop offset="1" stop-color="${c.earBottom}"/></linearGradient>
    <linearGradient id="${p}Inner" x2=".4" y2="1"><stop stop-color="${mix(c.cheek, "#ffffff", 0.16)}"/><stop offset="1" stop-color="${mix(c.cheek, "#2a1b4a", 0.14)}"/></linearGradient>
    <linearGradient id="${p}Eye" x2="0" y2="1"><stop offset=".3" stop-color="${c.eyeTop}"/><stop offset="1" stop-color="${c.eyeBottom}"/></linearGradient>
    <radialGradient id="${p}Cheek"><stop stop-color="${c.cheek}" stop-opacity=".88"/><stop offset="1" stop-color="${c.cheek}" stop-opacity="0"/></radialGradient>
    <radialGradient id="${p}CheekInner"><stop stop-color="${mix(c.cheek, "#ffffff", 0.08)}"/><stop offset="1" stop-color="${mix(c.cheek, "#2a1b4a", 0.1)}"/></radialGradient>
    <radialGradient id="${p}Paw" cx=".4" cy=".2" r=".9"><stop stop-color="${c.pawTop}"/><stop offset="1" stop-color="${c.pawBottom}"/></radialGradient>
    <linearGradient id="${p}Panel" x2="0" y2="1"><stop stop-color="${c.panelTop}"/><stop offset="1" stop-color="${c.panelBottom}"/></linearGradient>
    <linearGradient id="${p}Spike" x2="0" y2="1"><stop stop-color="${c.spikeTop}"/><stop offset="1" stop-color="${c.spikeBottom}"/></linearGradient>
    <radialGradient id="${p}Accent" cx=".35" cy=".25" r=".9"><stop stop-color="${mix(c.accent, "#ffffff", 0.55)}"/><stop offset=".65" stop-color="${c.accent}"/><stop offset="1" stop-color="${mix(c.accent, "#2a1b4a", 0.22)}"/></radialGradient>
  </defs>`;
}

function eyeMarkup(p: string): string {
  return `<g class="bav-eye"><g class="bav-round"><ellipse rx="13" ry="17" fill="url(#${p}Eye)"/><circle cx="-4" cy="-7" r="5.2" fill="#fff"/><circle cx="5" cy="6" r="2.6" fill="#fff" opacity=".75"/></g><path class="bav-arc" d="M-13 5Q0 -15 13 5" style="display:none"/><path class="bav-shut" d="M-13 -1Q0 12 13 -1" style="display:none"/><path class="bav-heart" d="M0 16C-26 0 -17 -18 -7 -15C-2 -14 0 -9 0 -8C0 -9 2 -14 7 -15C17 -18 26 0 0 16Z" fill="#f0316f" style="display:none"/><path class="bav-spiral" d="M0 0C3 -4 7 0 4 4C0 9 -8 5 -7 -2C-6 -11 6 -13 11 -5C16 5 8 15 -2 14" style="display:none"/><path class="bav-star" d="M0 -16L4.5 -4.5L16 0L4.5 4.5L0 16L-4.5 4.5L-16 0L-4.5 -4.5Z" fill="#2a1b4a" style="display:none"/></g>`;
}

function faceMarkup(p: string): string {
  const eye = eyeMarkup(p);
  const mouthD = "M83 137C83 150 117 150 117 137C117 154.8 83 154.8 83 137Z";
  return `<g class="bav-face" fill="none" stroke="#2d1a45" stroke-width="6" stroke-linecap="round" stroke-linejoin="round" transform="translate(0 0)">
    <g class="bav-cheeks" stroke="none" opacity=".8"><ellipse cx="43" cy="136" rx="20" ry="13" fill="url(#${p}Cheek)"/><ellipse cx="157" cy="136" rx="20" ry="13" fill="url(#${p}Cheek)"/></g>
    <g class="bav-eL" transform="translate(67 112)">${eye}</g><g class="bav-eR" transform="translate(133 112)">${eye}</g>
    <path class="bav-bL" d="M-11 2Q0 -4 11 2" transform="translate(67 84)" style="opacity:0"/><path class="bav-bR" d="M-11 2Q0 -4 11 2" transform="translate(133 84)" style="opacity:0"/>
    <clipPath id="${p}Mouth"><path class="bav-mClip" d="${mouthD}"/></clipPath>
    <path class="bav-mFill" d="${mouthD}" fill="#4a1238" stroke="none"/>
    <g clip-path="url(#${p}Mouth)" stroke="none"><rect class="bav-teeth" x="70" y="146.75" width="60" height="9" rx="4" fill="#fff" style="opacity:0"/><ellipse class="bav-tongue" cx="100" cy="150.35" rx="13" ry="11" fill="#ff7597" style="opacity:0"/></g>
    <path class="bav-mLine" d="${mouthD}" stroke-width="5"/>
  </g>`;
}

function pawsMarkup(p: string): string {
  return `<ellipse class="bav-pawL" rx="16" ry="12.5" fill="url(#${p}Paw)" transform="translate(60 180)"/><ellipse class="bav-pawR" rx="16" ry="12.5" fill="url(#${p}Paw)" transform="translate(140 180)"/>`;
}

function shineMarkup(p: string): string {
  return `<ellipse class="bav-shine" cx="84" cy="60" rx="40" ry="16" fill="url(#${p}Shine)" transform="rotate(-9 84 60)"/>`;
}

function pipMarkup(p: string): string {
  const ear = `<path d="M44 90C22 54 26 16 42 11C62 7 88 32 98 56Z" fill="url(#${p}Ear)" stroke="${rgba("#2a1b4a", 0.12)}" stroke-width="2.5" stroke-linejoin="round"/><path d="M48 74C38 50 39 30 46 26C56 24 70 39 77 52Z" fill="url(#${p}Inner)" opacity=".85"/>`;
  return `<g class="bav-ear bav-earL">${ear}</g>
  <g class="bav-ear bav-earR"><path d="M156 90C178 54 174 16 158 11C138 7 112 32 102 56Z" fill="url(#${p}Ear)" stroke="${rgba("#2a1b4a", 0.12)}" stroke-width="2.5" stroke-linejoin="round"/><path d="M152 74C162 50 161 30 154 26C144 24 130 39 123 52Z" fill="url(#${p}Inner)" opacity=".85"/></g>
  <path d="M100 36C152 36 182 72 182 118C182 164 148 186 100 186C52 186 18 164 18 118C18 72 48 36 100 36Z" fill="url(#${p}Body)"/>
  <path d="M100 36C152 36 182 72 182 118C182 164 148 186 100 186C52 186 18 164 18 118C18 72 48 36 100 36Z" fill="url(#${p}Rim)"/>
  ${shineMarkup(p)}
  ${faceMarkup(p)}
  ${pawsMarkup(p)}`;
}

function mochiMarkup(p: string): string {
  return `<g class="bav-tail"><path d="M154 154C184 158 196 132 184 108C178 96 164 98 166 112C171 128 166 140 148 142Z" fill="url(#${p}Body)" stroke="${rgba("#2a1b4a", 0.14)}" stroke-width="3" stroke-linejoin="round"/></g>
  <g class="bav-ear bav-earL"><path d="M44 70C34 42 40 22 56 20C76 24 90 38 98 54Z" fill="url(#${p}Ear)" stroke="${rgba("#2a1b4a", 0.12)}" stroke-width="2.5" stroke-linejoin="round"/><path d="M54 57C49 41 52 31 60 30C71 33 80 42 85 52Z" fill="url(#${p}Inner)"/></g>
  <g class="bav-ear bav-earR"><path d="M156 70C166 42 160 22 144 20C124 24 110 38 102 54Z" fill="url(#${p}Ear)" stroke="${rgba("#2a1b4a", 0.12)}" stroke-width="2.5" stroke-linejoin="round"/><path d="M146 57C151 41 148 31 140 30C129 33 120 42 115 52Z" fill="url(#${p}Inner)"/></g>
  <path d="M100 40C154 40 180 74 180 118C180 162 148 186 100 186C52 186 20 162 20 118C20 74 46 40 100 40Z" fill="url(#${p}Body)"/>
  <path d="M100 40C154 40 180 74 180 118C180 162 148 186 100 186C52 186 20 162 20 118C20 74 46 40 100 40Z" fill="url(#${p}Rim)"/>
  <ellipse cx="100" cy="166" rx="45" ry="25" fill="url(#${p}Shine)" opacity=".26"/>
  ${shineMarkup(p)}
  <g fill="none" stroke="#2d1a45" stroke-width="2.4" stroke-linecap="round" opacity=".3"><path d="M28 127L5 123"/><path d="M30 136L7 139"/><path d="M172 127L195 123"/><path d="M170 136L193 139"/></g>
  ${faceMarkup(p)}
  ${pawsMarkup(p)}`;
}

function boltMarkup(p: string): string {
  return `<g class="bav-antenna"><path d="M100 44C99 34 102 26 101 18" stroke="url(#${p}Ear)" stroke-width="6" stroke-linecap="round" fill="none"/><circle cx="101" cy="14" r="8.5" fill="url(#${p}Accent)"/><circle cx="98.5" cy="11.5" r="2.6" fill="#fff" opacity=".8"/></g>
  <g class="bav-ear bav-earL"><circle cx="26" cy="104" r="18" fill="url(#${p}Ear)" stroke="${rgba("#2a1b4a", 0.14)}" stroke-width="2.5"/><circle cx="26" cy="104" r="8" fill="url(#${p}Accent)"/></g>
  <g class="bav-ear bav-earR"><circle cx="174" cy="104" r="18" fill="url(#${p}Ear)" stroke="${rgba("#2a1b4a", 0.14)}" stroke-width="2.5"/><circle cx="174" cy="104" r="8" fill="url(#${p}Accent)"/></g>
  <path d="M100 36C146 36 176 66 176 110C176 160 146 186 100 186C54 186 24 160 24 110C24 66 54 36 100 36Z" fill="url(#${p}Body)"/>
  <path d="M100 36C146 36 176 66 176 110C176 160 146 186 100 186C54 186 24 160 24 110C24 66 54 36 100 36Z" fill="url(#${p}Rim)"/>
  <rect class="bav-panel" x="27" y="72" width="146" height="102" rx="43" fill="url(#${p}Panel)" stroke="${rgba("#2a1b4a", 0.16)}" stroke-width="3"/>
  ${shineMarkup(p)}
  ${faceMarkup(p)}
  ${pawsMarkup(p)}`;
}

function sproutMarkup(p: string): string {
  return `<g class="bav-spikes"><path d="M56 50L44 20L78 34Z" fill="url(#${p}Spike)" stroke="${rgba("#2a1b4a", 0.14)}" stroke-width="2.5" stroke-linejoin="round"/><path d="M82 38L100 6L118 38Z" fill="url(#${p}Spike)" stroke="${rgba("#2a1b4a", 0.14)}" stroke-width="2.5" stroke-linejoin="round"/><path d="M144 50L156 20L122 34Z" fill="url(#${p}Spike)" stroke="${rgba("#2a1b4a", 0.14)}" stroke-width="2.5" stroke-linejoin="round"/></g>
  <g class="bav-tail"><path d="M150 142C184 140 198 162 194 184C178 178 166 174 150 176Z" fill="url(#${p}Body)" stroke="${rgba("#2a1b4a", 0.14)}" stroke-width="2.5" stroke-linejoin="round"/></g>
  <g class="bav-ear bav-earL"><path d="M50 73C34 54 32 34 46 28C62 29 80 42 92 58Z" fill="url(#${p}Ear)" stroke="${rgba("#2a1b4a", 0.12)}" stroke-width="2.5" stroke-linejoin="round"/><path d="M55 62C45 50 44 40 50 37C60 38 71 46 79 55Z" fill="url(#${p}Inner)" opacity=".85"/></g>
  <g class="bav-ear bav-earR"><path d="M150 73C166 54 168 34 154 28C138 29 120 42 108 58Z" fill="url(#${p}Ear)" stroke="${rgba("#2a1b4a", 0.12)}" stroke-width="2.5" stroke-linejoin="round"/><path d="M145 62C155 50 156 40 150 37C140 38 129 46 121 55Z" fill="url(#${p}Inner)" opacity=".85"/></g>
  <path d="M100 40C150 40 180 72 180 118C180 162 146 186 100 186C54 186 20 162 20 118C20 72 50 40 100 40Z" fill="url(#${p}Body)"/>
  <path d="M100 40C150 40 180 72 180 118C180 162 146 186 100 186C54 186 20 162 20 118C20 72 50 40 100 40Z" fill="url(#${p}Rim)"/>
  <ellipse cx="100" cy="167" rx="44" ry="24" fill="url(#${p}Shine)" opacity=".24"/>
  ${shineMarkup(p)}
  ${faceMarkup(p)}
  ${pawsMarkup(p)}`;
}

export function buildCharacterSvg(character: AvatarCharacterId, palette: string, customColor: string | undefined, prefix: string): string {
  const id = normalizeAvatarCharacterId(character);
  const def = getCharacterDef(id);
  if (def.kind === "job") {
    const custom = palette === "custom" ? normalizeHexColor(customColor) : "";
    return buildJobMascotSvg(id, prefix, custom ? { customColor: custom } : undefined);
  }
  const colors = getAvatarColors(id, palette, customColor);
  const c = buildPalette(colors.body, colors.accent);
  const svgPrefix = prefix || "bav";
  const inner = id === "pip" ? pipMarkup(svgPrefix) : id === "mochi" ? mochiMarkup(svgPrefix) : id === "bolt" ? boltMarkup(svgPrefix) : sproutMarkup(svgPrefix);
  return `<svg class="bav-svg" viewBox="0 0 200 200" width="100%" height="100%" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">${defs(svgPrefix, c)}${inner}</svg>`;
}

export function characterSvgForDisplay(character: AvatarCharacterId, prefix = "m"): string {
  return buildCharacterSvg(character, "", "", prefix);
}
