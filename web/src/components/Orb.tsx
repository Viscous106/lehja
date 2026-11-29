import { useEffect, useRef } from "react";
import { useMotionValueEvent, type MotionValue } from "motion/react";

interface OrbProps {
  level: MotionValue<number>;
  size: number;
  state: "idle" | "listening" | "voice";
}

/** The voice orb: layered gradients that swell and glow with the level.
 * Pure CSS so it runs anywhere, no WebGL needed. */
export function Orb({ level, size, state }: OrbProps) {
  const el = useRef<HTMLSpanElement>(null);
  useMotionValueEvent(level, "change", (v) => el.current?.style.setProperty("--lvl", v.toFixed(3)));
  return (
    <span ref={el} className={`orb orb-${state}`} style={{ ["--size" as string]: `${size}px` }} aria-hidden="true">
      <span className="orb-glow" />
      <span className="orb-core" />
      <span className="orb-swirl orb-swirl-a" />
      <span className="orb-swirl orb-swirl-b" />
      <span className="orb-shine" />
    </span>
  );
}

const BARS = 24;

/** A strip of level bars, written straight to the DOM each frame. */
export function LevelBars({ level, active }: { level: MotionValue<number>; active: boolean }) {
  const wrap = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    let raf = 0;
    const bars = Array.from(wrap.current?.children ?? []) as HTMLElement[];
    const step = (now: number) => {
      const l = active ? level.get() : 0.04;
      const t = now / 1000;
      bars.forEach((b, i) => {
        const shape = Math.exp(-(((i - BARS / 2) / (BARS / 2.6)) ** 2));
        const wobble = 0.55 + 0.45 * Math.sin(t * 7 + i * 1.7) * Math.sin(t * 3.1 + i * 0.9);
        b.style.transform = `scaleY(${Math.max(0.08, Math.min(1, l * 1.6 * shape * wobble + 0.06)).toFixed(3)})`;
      });
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [level, active]);
  return (
    <span className="bars" ref={wrap} aria-hidden="true">
      {Array.from({ length: BARS }, (_, i) => (
        <span key={i} />
      ))}
    </span>
  );
}
