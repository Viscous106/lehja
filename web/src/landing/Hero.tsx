import { useEffect, useRef, useState } from "react";
import { CLIPS, HERO_CUES } from "./content";
import { fontsReady, graphemes, smooth, type Env } from "./env";
import { useNear, useScrollProgress } from "./Film";
import { SoundMean, ToneSticker } from "./Sticker";
import type { Tone } from "./content";

const WORD = "सुनो";
const PAPER = "#fff6e5";
const ZOOM = 90;

/** A small tile of dotted paper with a little fibre, drawn once and repeated.
 *  The dots sit on the same 20px grid as the app's page. */
function grainTile(): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = c.height = 180;
  const g = c.getContext("2d")!;
  g.fillStyle = PAPER;
  g.fillRect(0, 0, 180, 180);
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 2600; i++) {
    const dark = rnd() < 0.55;
    g.fillStyle = dark ? `rgba(90,70,45,${0.025 + rnd() * 0.04})` : `rgba(255,255,255,${0.2 + rnd() * 0.3})`;
    g.fillRect(rnd() * 180, rnd() * 180, 1, 1);
  }
  g.fillStyle = "rgba(20,20,20,0.09)";
  for (let y = 10; y < 180; y += 20) {
    for (let x = 10; x < 180; x += 20) {
      g.beginPath();
      g.arc(x, y, 1.4, 0, Math.PI * 2);
      g.fill();
    }
  }
  g.lineCap = "round";
  for (let i = 0; i < 26; i++) {
    g.strokeStyle = `rgba(120,95,60,${0.03 + rnd() * 0.03})`;
    g.lineWidth = 0.6;
    const x = rnd() * 180;
    const y = rnd() * 180;
    const a = rnd() * Math.PI;
    const l = 6 + rnd() * 16;
    g.beginPath();
    g.moveTo(x, y);
    g.quadraticCurveTo(x + Math.cos(a) * l * 0.5 + 2, y + Math.sin(a) * l * 0.5, x + Math.cos(a) * l, y + Math.sin(a) * l);
    g.stroke();
  }
  return c;
}

interface Layout {
  w: number;
  h: number;
  dpr: number;
  size: number;
  x: number;
  y: number;
  /** A point inside a thick stroke: the zoom heads into it so the letter opens into the frame. */
  ox: number;
  oy: number;
}

function measure(w: number, h: number, narrow: boolean): Layout {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const probe = document.createElement("canvas").getContext("2d")!;
  probe.font = `400 100px "Tiro Devanagari Hindi"`;
  const m = probe.measureText(WORD);
  const per = m.width / 100;
  const asc = (m.actualBoundingBoxAscent || 70) / 100;
  const desc = (m.actualBoundingBoxDescent || 30) / 100;
  const size = Math.min((w * (narrow ? 0.86 : 0.7)) / per, (h * (narrow ? 0.3 : 0.46)) / (asc + desc));
  const cy = h * (narrow ? 0.3 : 0.37);
  const x = (w - per * size) / 2;
  const y = cy + ((asc - desc) / 2) * size;

  // Find the thickest bit of stroke near the middle of the word.
  const s = 0.25;
  const cw = Math.ceil(w * s);
  const ch = Math.ceil(h * s);
  const c = document.createElement("canvas");
  c.width = cw;
  c.height = ch;
  const g = c.getContext("2d", { willReadFrequently: true })!;
  g.scale(s, s);
  g.font = `400 ${size}px "Tiro Devanagari Hindi"`;
  g.fillStyle = "#000";
  g.fillText(WORD, x, y);
  const data = g.getImageData(0, 0, cw, ch).data;
  const at = (px: number, py: number) => (px < 0 || py < 0 || px >= cw || py >= ch ? 0 : data[(py * cw + px) * 4 + 3]);
  let best = { d: Infinity, x: w / 2, y: cy };
  const r = Math.max(2, Math.round(size * s * 0.035));
  const mx = (w / 2) * s;
  const my = cy * s;
  for (let py = 0; py < ch; py += 2) {
    for (let px = 0; px < cw; px += 2) {
      if (at(px, py) < 250) continue;
      if (at(px - r, py) < 250 || at(px + r, py) < 250 || at(px, py - r) < 250 || at(px, py + r) < 250) continue;
      const d = (px - mx) ** 2 + (py - my) ** 2;
      if (d < best.d) best = { d, x: px / s, y: py / s };
    }
  }
  return { w, h, dpr, size, x, y, ox: best.x, oy: best.y };
}

function LiveCaption({ video, run }: { video: React.RefObject<HTMLVideoElement | null>; run: boolean }) {
  const [state, setState] = useState<{ i: number; n: number; tag: boolean }>({ i: -1, n: 0, tag: false });
  useEffect(() => {
    const v = video.current;
    if (!v || !run) return;
    let raf = 0;
    const step = () => {
      const t = v.currentTime;
      const i = HERO_CUES.findIndex((c) => t >= c.s && t < c.e);
      if (i >= 0) {
        const c = HERO_CUES[i];
        const k = (t - c.s) / (c.e - c.s);
        const total = graphemes(c.line).length;
        const n = Math.min(total, Math.ceil((k / 0.55) * total));
        const tag = k > 0.62;
        setState((s) => (s.i === i && s.n === n && s.tag === tag ? s : { i, n, tag }));
      }
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [video, run]);

  // Before any film has played (reduced motion, data saver), show the first line whole.
  const rest = state.i < 0 && !run;
  const c = HERO_CUES[Math.max(0, state.i)];
  const g = graphemes(c.line);
  const n = rest ? g.length : state.i < 0 ? 0 : state.n;
  return (
    <div className="live" aria-hidden="true">
      <p className="live-meta">
        <span className="who">them</span> live
      </p>
      <p className="live-line" lang="hi" key={state.i}>
        {g.slice(0, n).join("")}
        {n < g.length && <span className="caret" />}
      </p>
      <ToneSticker tone={c.mean as Tone} className={`live-tag ${rest || (state.tag && state.i >= 0) ? "is-on" : ""}`}>
        <SoundMean sound={c.sound} mean={c.mean} />
      </ToneSticker>
    </div>
  );
}

export default function Hero({ env, playing }: { env: Env; playing: boolean }) {
  const section = useRef<HTMLElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const paper = useRef<HTMLCanvasElement>(null);
  const copy = useRef<HTMLDivElement>(null);
  const tint = useRef<HTMLSpanElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const onScreen = useNear(stage, "0px");
  const progress = useRef(0);
  const intro = useRef(env.still ? 1 : 0);
  const layout = useRef<Layout | null>(null);
  const tile = useRef<HTMLCanvasElement | null>(null);
  const scrubFrom = useRef<number | null>(null);
  const redraw = useRef<() => void>(() => undefined);
  // Reduced motion and data saver keep the poster until the visitor asks for video.
  const [wanted, setWanted] = useState(playing);
  useEffect(() => {
    if (playing) setWanted(true);
  }, [playing]);

  const clip = env.tall ? CLIPS.familyTall : CLIPS.family;
  const src = env.scrub ? CLIPS.family.scrub : clip.src;

  // Paper with the word cut out of it.
  useEffect(() => {
    const cv = paper.current;
    const st = stage.current;
    if (!cv || !st) return;
    let raf = 0;
    let dead = false;
    tile.current = grainTile();
    const draw = () => {
      raf = 0;
      const L = layout.current;
      if (!L) return;
      const g = cv.getContext("2d")!;
      const p = progress.current;
      const e = env.still ? 0 : smooth(0.06, 0.82, p);
      g.setTransform(L.dpr, 0, 0, L.dpr, 0, 0);
      g.globalCompositeOperation = "source-over";
      g.globalAlpha = 1;
      g.clearRect(0, 0, L.w, L.h);
      if (e >= 0.999) {
        cv.style.opacity = "0";
        return;
      }
      cv.style.opacity = "1";
      g.fillStyle = g.createPattern(tile.current!, "repeat")!;
      g.fillRect(0, 0, L.w, L.h);
      g.globalCompositeOperation = "destination-out";
      g.globalAlpha = intro.current;
      const s = Math.exp(Math.log(ZOOM) * e * e);
      g.translate(L.ox, L.oy);
      g.scale(s, s);
      g.translate(-L.ox, -L.oy);
      g.font = `400 ${L.size}px "Tiro Devanagari Hindi"`;
      g.fillStyle = "#000";
      g.fillText(WORD, L.x, L.y);
    };
    redraw.current = () => {
      if (!raf) raf = requestAnimationFrame(draw);
    };
    const resize = () => {
      const r = st.getBoundingClientRect();
      const L = measure(r.width, r.height, env.narrow);
      cv.width = Math.round(r.width * L.dpr);
      cv.height = Math.round(r.height * L.dpr);
      layout.current = L;
      draw();
    };
    fontsReady(WORD).then(() => {
      if (dead) return;
      resize();
      if (!env.still) {
        // One load-in moment: the word presses through the paper.
        const t0 = performance.now();
        const tick = (now: number) => {
          const k = Math.min(1, (now - t0) / 1400);
          intro.current = 1 - (1 - k) ** 3;
          draw();
          if (k < 1 && !dead) requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      }
    });
    const ro = new ResizeObserver(() => layout.current && resize());
    ro.observe(st);
    return () => {
      dead = true;
      ro.disconnect();
      cancelAnimationFrame(raf);
    };
  }, [env.still, env.narrow]);

  const onScreenRef = useRef(onScreen);
  onScreenRef.current = onScreen;

  useScrollProgress(
    section,
    (p) => {
      progress.current = p;
      redraw.current();
      const c = copy.current;
      if (c) c.style.opacity = String(1 - smooth(0.02, 0.14, p));
      if (tint.current) tint.current.style.opacity = String(1 - smooth(0.12, 0.6, p));
      // Scrubbing: past the very top, scroll sets the film's time.
      const v = video.current;
      if (!env.scrub || !v || !v.duration) return;
      if (p > 0.015) {
        if (scrubFrom.current === null) {
          scrubFrom.current = v.currentTime;
          v.pause();
        }
        const t0 = scrubFrom.current;
        const t = t0 + (v.duration - 0.1 - t0) * smooth(0.015, 1, p);
        if (!v.seeking && Math.abs(v.currentTime - t) > 0.03) v.currentTime = t;
      } else if (scrubFrom.current !== null) {
        scrubFrom.current = null;
        if (playing && onScreenRef.current) v.play().catch(() => undefined);
      }
    },
    !env.still,
  );
  // Timed playback: plays while on screen and wanted; pauses otherwise.
  useEffect(() => {
    const v = video.current;
    if (!v || !wanted) return;
    const scrubbing = env.scrub && scrubFrom.current !== null;
    if (playing && onScreen && !scrubbing) v.play().catch(() => undefined);
    else v.pause();
  }, [playing, onScreen, wanted, env.scrub]);

  return (
    <section className="hero" ref={section} aria-labelledby="hero-title">
      <div className="hero-stage" ref={stage}>
        <video
          ref={video}
          className="hero-film"
          src={wanted ? src : undefined}
          poster={clip.poster}
          muted
          loop
          playsInline
          preload={wanted ? "auto" : "none"}
          aria-hidden="true"
        />
        <span className="hero-tint" ref={tint} aria-hidden="true" />
        <canvas className="hero-paper" ref={paper} aria-hidden="true" />
        <div className="hero-copy" ref={copy}>
          <p className="scribble hero-note" lang="hi-Latn">
            kuch bolo, hum sun rahe hain
          </p>
          <h1 id="hero-title">
            <span className="sr-only" lang="hi">
              सुनो.{" "}
            </span>
            Listen, and hear how it was meant.
          </h1>
          <p className="hero-after">
            Live Hindi, English and Hinglish captions that also catch the tone: how a line sounded, and what it most likely meant.
          </p>
          <div className="actions">
            <a className="btn btn-primary" href="/app/">
              Try the demo
            </a>
            <a className="btn-text" href="#conversation">
              Read a conversation
            </a>
          </div>
        </div>
        <LiveCaption video={video} run={onScreen && wanted} />
        <span className="film-note">Illustrative scene</span>
      </div>
    </section>
  );
}
