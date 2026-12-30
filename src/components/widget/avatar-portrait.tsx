"use client";

import { MascotGlyph } from "@/components/widget/mascot-glyph";
import type { AvatarMood, AvatarSettings } from "@/lib/avatar/config";

// Small portrait of the selected mascot (used in the chat header and launcher
// style cards). Shares the exact same SVG renderer as the live FAB.
export function AvatarPortrait({
  avatar,
  size = 40,
  mood: _mood,
  phase: _phase,
  className,
}: {
  avatar: Pick<AvatarSettings, "character"> & { name?: string; palette?: string; customColor?: string };
  size?: number;
  mood?: AvatarMood;
  phase?: string;
  className?: string;
}) {
  return <MascotGlyph character={avatar.character} palette={avatar.palette} customColor={avatar.customColor} size={size} className={className} />;
}
