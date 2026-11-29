import { useEffect, useState } from "react";
import { useReducedMotionConfig } from "motion/react";

// Sticker Adda motion tokens. Captions never move: these springs drive the
// frames, stickers and keys around them.

/** A caption card's frame being stamped onto the page. */
export const STAMP = { type: "spring", stiffness: 500, damping: 28 } as const;
/** A tone sticker slapped onto a card: overshoots, then settles. */
export const SLAP = { type: "spring", stiffness: 640, damping: 15, mass: 0.9 } as const;
/** A sticker flipped over to read its back. */
export const TURN = { type: "spring", stiffness: 230, damping: 22 } as const;
/** "Turn for them": half a spin with a little overshoot. */
export const SPIN = { type: "spring", stiffness: 170, damping: 11 } as const;

/** True under the OS reduced-motion setting or the app's Calm motion switch
 *  (App sets MotionConfig reducedMotion="always" for Calm). */
export function useCalm(): boolean {
  return useReducedMotionConfig() ?? false;
}

export type Progress = () => { t: number; d: number } | null;

/** Splits a reply into words with a rough share of speaking time each
 *  (longer words take longer; every word gets a floor for its gap). */
export function wordWeights(text: string): { words: string[]; ends: number[] } {
  const words = text.split(/\s+/).filter(Boolean);
  const w = words.map((x) => [...x].length + 3);
  const total = w.reduce((a, b) => a + b, 0) || 1;
  let acc = 0;
  const ends = w.map((x) => (acc += x) / total);
  return { words, ends };
}

/**
 * Which word of `text` is being spoken now, estimated from how far the audio
 * clip has played. -1 before the audio starts. Only the highlight changes;
 * the words themselves never move.
 */
export function useWordIndex(text: string, progress: Progress | undefined, active: boolean): number {
  const [idx, setIdx] = useState(-1);
  useEffect(() => {
    if (!active || !progress) {
      setIdx(-1);
      return;
    }
    const { ends } = wordWeights(text);
    let raf = 0;
    const step = () => {
      const p = progress();
      let i = -1;
      // Nothing lights up until sound is actually coming out.
      if (p && p.t > 0) {
        // Until the clip's length is known, guess about 0.36 s per word.
        const d = Number.isFinite(p.d) && p.d > 0 ? p.d : ends.length * 0.36;
        const f = Math.min(0.9999, p.t / d);
        i = ends.findIndex((e) => f < e);
      }
      setIdx((cur) => (cur === i ? cur : i));
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [text, progress, active]);
  return idx;
}
