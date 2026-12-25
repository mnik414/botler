"use client";

import { useEffect, useRef } from "react";
import { mountAvatar, type AvatarController, type AvatarPhase } from "@/lib/avatar/engine";
import type { AvatarMood, AvatarSettings } from "@/lib/avatar/config";

// Small live portrait of the selected mascot (used in the chat header and in
// the dashboard character cards). It shares the exact same SVG rig as the FAB.
export function AvatarPortrait({
  avatar,
  size = 40,
  mood,
  phase = "idle",
  className,
}: {
  avatar: Pick<AvatarSettings, "character" | "palette" | "customColor">;
  size?: number;
  mood?: AvatarMood;
  phase?: AvatarPhase;
  className?: string;
}) {
  const hostRef = useRef<HTMLSpanElement>(null);
  const ctrlRef = useRef<AvatarController | null>(null);
  const phaseRef = useRef<AvatarPhase>(phase);
  const moodRef = useRef<AvatarMood | undefined>(mood);

  useEffect(() => { phaseRef.current = phase; }, [phase]);
  useEffect(() => { moodRef.current = mood; }, [mood]);

  useEffect(() => {
    if (!hostRef.current) return;
    const c = mountAvatar({
      mode: "portrait",
      host: hostRef.current,
      character: avatar.character,
      palette: avatar.palette,
      customColor: avatar.customColor,
      size,
      language: "fa",
    });
    ctrlRef.current = c;
    if (phaseRef.current && phaseRef.current !== "idle") c.setPhase(phaseRef.current);
    if (moodRef.current) c.setMood(moodRef.current, 6000);
    return () => {
      c.destroy();
      ctrlRef.current = null;
    };
  }, [avatar.character, avatar.palette, avatar.customColor, size]);

  useEffect(() => {
    if (ctrlRef.current) ctrlRef.current.setPhase(phase || "idle");
  }, [phase]);

  useEffect(() => {
    if (ctrlRef.current && mood) ctrlRef.current.setMood(mood, 6000);
  }, [mood]);

  return (
    <span
      ref={hostRef}
      aria-hidden="true"
      className={className}
      style={{ display: "inline-block", width: size, height: size, lineHeight: 0, flex: "none" }}
    />
  );
}
