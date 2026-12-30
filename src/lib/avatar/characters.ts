// SVG renderer bridge for the avatar runtime. Backed by the 100 job mascots
// collection so every character (and every saved widget) renders the same art
// on the dashboard, the direct widget and the embedded Shadow DOM launcher.
import { AVATAR_CHARACTERS, normalizeAvatarCharacterId, type AvatarCharacterId } from "./config";
import { buildJobMascotSvg } from "./mascots";

export interface CharacterRigInfo {
  earPivots: [[number, number], [number, number]];
  tailPivot?: [number, number];
  antennaPivot?: [number, number];
  spikePivot?: [number, number];
}

// The new mascots use a static full-body rig (blink via CSS, motion via the
// outer .bav-rig wrapper), so none of the old per-part pivots are required.
export const RIG_INFO: Record<string, CharacterRigInfo> = {};

export function buildCharacterSvg(
  character: AvatarCharacterId,
  _palette?: string,
  _customColor?: string,
  prefix = "m",
): string {
  const id = normalizeAvatarCharacterId(character);
  return buildJobMascotSvg(id, prefix);
}

export function characterSvgForDisplay(character: AvatarCharacterId, prefix = "m"): string {
  return buildCharacterSvg(character, "", "", prefix);
}
