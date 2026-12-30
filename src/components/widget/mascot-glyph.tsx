"use client";

import { useId, useMemo } from "react";
import { buildCharacterSvg } from "@/lib/avatar/characters";
import { normalizeAvatarCharacterId, type AvatarCharacterId } from "@/lib/avatar/config";

// Lightweight static SVG renderer for grids, cards and headers. Uses a unique
// id prefix per instance so gradients/clip paths never collide when several
// mascots are shown on the same page.
export function MascotGlyph({
  character,
  palette = "",
  customColor = "",
  size = 64,
  className,
  label,
}: {
  character: AvatarCharacterId;
  palette?: string;
  customColor?: string;
  size?: number;
  className?: string;
  label?: string;
}) {
  const reactId = useId();
  const prefix = useMemo(() => `mg${reactId.replace(/[^a-zA-Z0-9_-]/g, "")}`, [reactId]);
  const id = normalizeAvatarCharacterId(character);
  const svg = useMemo(() => buildCharacterSvg(id, palette, customColor, prefix), [id, palette, customColor, prefix]);
  return (
    <span
      className={className}
      aria-hidden={label ? undefined : "true"}
      aria-label={label}
      role={label ? "img" : undefined}
      style={{ display: "inline-block", width: size, height: size, lineHeight: 0, flex: "none" }}
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  );
}
