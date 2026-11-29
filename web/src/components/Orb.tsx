import { useEffect, useRef } from "react";
import { useMotionValueEvent, type MotionValue } from "motion/react";
import { useCalm } from "./feel";

interface OrbProps {
  level: MotionValue<number>;
  size: number;
  state: "idle" | "listening" | "voice";
}

// idle: "listen"; listening: "listening"; voice (someone, or Lehja, is talking): "voice".
const SAY = { idle: "suno", listening: "sun rahe", voice: "awaaz" } as const;

/** The Listen sticker: a round die-cut sticker with an ear on it, ringed by a
 *  marching-ants border that runs faster the louder the room is. */
export function Orb({ level, size, state }: OrbProps) {
  const el = useRef<HTMLSpanElement>(null);
  const ants = useRef<SVGCircleElement>(null);
  const calm = useCalm();
  useMotionValueEvent(level, "change", (v) => el.current?.style.setProperty("--lvl", v.toFixed(3)));

  useEffect(() => {
    const ring = ants.current;
    if (!ring || calm || state === "idle") return;
    let raf = 0;
    let off = 0;
    let last = performance.now();
    const step = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      // px per second along the ring: a slow walk when quiet, a sprint for a loud voice.
      off -= dt * (14 + Math.min(1, level.get()) * 230);
      ring.style.strokeDashoffset = off.toFixed(1);
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [calm, state, level]);

  const big = size >= 100;
  return (
    <span ref={el} className={`orb sticker-listen is-${state}`} style={{ ["--size" as string]: `${size}px` }} aria-hidden="true">
      <svg className="ants" viewBox="0 0 100 100">
        <circle ref={ants} cx="50" cy="50" r="47" pathLength={120} />
      </svg>
      <span className="listen-face">
        <svg viewBox="0 0 40 40" className="ear">
          <path d="M13.5 17.5c0-6.2 4.6-10.6 10.2-10.6 5.4 0 9.6 4 9.6 9.4 0 4.4-2.6 6.4-4.8 8.2-2 1.6-2.4 3.2-2.8 5.4-.6 3.4-3 5.4-6 5.4-2.8 0-5-1.8-5.6-4.4" />
          <path d="M18.6 17.2c0-3 2.2-5.2 5-5.2s4.8 2 4.8 4.6c0 2.2-1.8 3.2-3 4" />
          <path d="M5.6 13.2q-2.4 4.6 0 9.6M2.4 10.6q-3.6 7.4 0 14.8" className="waves" />
        </svg>
        {big && <span className="listen-say">{SAY[state]}</span>}
      </span>
    </span>
  );
}

const BARS = 14;

/** A strip of chunky level bars, written straight to the DOM each frame. */
export function LevelBars({ level, active }: { level: MotionValue<number>; active: boolean }) {
  const wrap = useRef<HTMLSpanElement>(null);
  const calm = useCalm();
  useEffect(() => {
    let raf = 0;
    const bars = Array.from(wrap.current?.children ?? []) as HTMLElement[];
    const step = (now: number) => {
      const l = active ? level.get() : 0.04;
      // Calm: a still bump that shows "on" or "off", no wobble.
      const t = calm ? 0.2 : now / 1000;
      bars.forEach((b, i) => {
        const shape = Math.exp(-(((i - BARS / 2) / (BARS / 2.4)) ** 2));
        const wobble = 0.55 + 0.45 * Math.sin(t * 7 + i * 1.7) * Math.sin(t * 3.1 + i * 0.9);
        b.style.transform = `scaleY(${Math.max(0.12, Math.min(1, l * 1.6 * shape * wobble + 0.08)).toFixed(3)})`;
      });
      if (!calm) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [level, active, calm]);
  return (
    <span className="bars" ref={wrap} aria-hidden="true">
      {Array.from({ length: BARS }, (_, i) => (
        <span key={i} />
      ))}
    </span>
  );
}
