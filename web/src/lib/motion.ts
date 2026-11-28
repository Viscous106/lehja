import { useEffect } from "react";
import { useMotionValue, type MotionValue } from "motion/react";

// Shared motion tokens. Captions themselves never move once shown;
// everything here animates the things around them.
export const EASE = [0.22, 1, 0.36, 1] as const;
export const SNAP = { type: "spring", stiffness: 420, damping: 34 } as const;
export const SOFT = { type: "spring", stiffness: 220, damping: 26 } as const;

export type LevelMode = "idle" | "listening" | "voice";

/** Speech-like loudness: syllable bumps that come and go. */
function speech(t: number): number {
  const beat = t % 3.6;
  const bumps = [0.15, 0.4, 0.62, 0.95, 1.3, 1.52, 2.05, 2.3, 2.55, 2.95];
  let v = 0.12;
  for (const b of bumps) v += Math.exp(-((beat - b) ** 2) / 0.01) * (0.55 + 0.45 * Math.abs(Math.sin(b * 9.1)));
  return Math.min(v, 1);
}

/**
 * A 0..1 voice level as a MotionValue (no React re-renders per frame).
 * "voice" follows a speech envelope (demo lines, replies being spoken),
 * "listening" a low idle hum until the mic analyser feeds real levels,
 * "idle" a slow breath. `source` overrides with a live reading when given.
 */
export function useVoiceLevel(mode: LevelMode, calm: boolean, source?: () => number): MotionValue<number> {
  const level = useMotionValue(0.05);
  useEffect(() => {
    if (calm) {
      level.set(mode === "idle" ? 0.05 : 0.35);
      return;
    }
    let raf = 0;
    let cur = level.get();
    const t0 = performance.now();
    const step = (now: number) => {
      const t = (now - t0) / 1000;
      let target: number;
      if (source) target = source();
      else if (mode === "voice") target = speech(t);
      else if (mode === "listening") target = 0.14 + 0.06 * Math.sin(t * 2.2) + 0.04 * Math.sin(t * 5.3);
      else target = 0.05 + 0.03 * Math.sin(t * 1.1);
      cur += (target - cur) * 0.16;
      level.set(cur);
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [mode, calm, source, level]);
  return level;
}
