import { useEffect, useRef, useState, type RefObject } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";

gsap.registerPlugin(ScrollTrigger);

/** True while the element is on (or near) the screen. */
export function useNear(ref: RefObject<Element | null>, margin = "200px 0px") {
  const [near, setNear] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setNear(e.isIntersecting), { rootMargin: margin });
    io.observe(el);
    return () => io.disconnect();
  }, [ref, margin]);
  return near;
}

/** 0..1 progress of a tall section scrolling past its sticky stage. */
export function useScrollProgress(
  ref: RefObject<HTMLElement | null>,
  cb: (p: number, velocity: number) => void,
  enabled = true,
  start = "top top",
  end = "bottom bottom",
) {
  const cbRef = useRef(cb);
  cbRef.current = cb;
  useEffect(() => {
    const el = ref.current;
    if (!enabled || !el) return;
    const st = ScrollTrigger.create({
      trigger: el,
      start,
      end,
      onUpdate: (s) => cbRef.current(s.progress, s.getVelocity()),
      onRefresh: (s) => cbRef.current(s.progress, 0),
    });
    cbRef.current(st.progress, 0);
    return () => st.kill();
  }, [ref, enabled, start, end]);
}

/**
 * A muted looping film that only downloads once it is near the screen, plays
 * while visible, and pauses when scrolled away or when the visitor pauses video.
 */
export function Film({
  src,
  poster,
  play,
  label,
  rate = 1,
  className,
}: {
  src: string;
  poster: string;
  play: boolean;
  label?: string;
  rate?: number;
  className?: string;
}) {
  const ref = useRef<HTMLVideoElement>(null);
  const near = useNear(ref);
  const [loaded, setLoaded] = useState(false);
  const active = near && play;
  useEffect(() => {
    if (active) setLoaded(true);
  }, [active]);
  useEffect(() => {
    const v = ref.current;
    if (!v || !loaded) return;
    v.playbackRate = rate;
    if (active) v.play().catch(() => undefined);
    else v.pause();
  }, [active, loaded, rate]);
  return (
    <video
      ref={ref}
      className={className}
      src={loaded ? src : undefined}
      poster={poster}
      muted
      loop
      playsInline
      preload={loaded ? "auto" : "none"}
      onLoadedMetadata={(e) => (e.currentTarget.playbackRate = rate)}
      aria-hidden={label ? undefined : "true"}
      aria-label={label}
    />
  );
}
