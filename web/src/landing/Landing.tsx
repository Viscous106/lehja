import { Component, Suspense, lazy, useEffect, useRef, useState, type ReactNode } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useGSAP } from "@gsap/react";
import Lenis from "lenis";
import type { Drive } from "./RibbonScene";
import { canRender3D, prefersReducedMotion } from "./can3d";

gsap.registerPlugin(ScrollTrigger, useGSAP);

const RibbonScene = lazy(() => import("./RibbonScene"));
const APP = "/app/";

class Quiet extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

type Tone = "caring" | "worried" | "sarcastic" | "unclear";
interface Cue {
  s: number;
  e: number;
  line: string;
  sound: string;
  mean: string;
  tone: Tone;
}

// Illustrative lines laid over the hero clip, timed to its 12 seconds.
const HERO_CUES: Cue[] = [
  { s: 0.4, e: 3.6, line: "बेटा, खाना खा लिया?", sound: "loud", mean: "caring", tone: "caring" },
  { s: 4.1, e: 7.6, line: "इतनी रात तक phone पे क्यों हो?", sound: "fast", mean: "worried", tone: "worried" },
  { s: 8.1, e: 11.6, line: "अच्छा, अब जल्दी सो जाना।", sound: "soft", mean: "caring", tone: "caring" },
];

const READINGS = [
  { who: "The shopkeeper, no change in hand", line: "वाह, बहुत अच्छा किया।", sounded: "Flat and low, a bit slow", meant: "sarcastic", tone: "sarcastic" as Tone, cues: [0.2, 0.75, 0.35] },
  { who: "Maa, from the kitchen", line: "खाना खा ले! दस बज गए हैं।", sounded: "Loud and fast", meant: "caring", tone: "caring" as Tone, cues: [0.9, 0.6, 0.65] },
  { who: "A short, quiet answer", line: "हाँ… देखते हैं।", sounded: "Quiet and short", meant: "", tone: "unclear" as Tone, cues: [0.15, 0.3, 0.3] },
];

const VOICES = [
  { id: "warm", name: "Warm", how: "A softer voice, a little slower." },
  { id: "plain", name: "Plain", how: "The default voice, nothing added." },
  { id: "urgent", name: "Urgent", how: "A firmer voice, quicker and louder." },
] as const;

function Tag({ sound, mean, tone }: { sound: string; mean: string; tone: Tone }) {
  if (tone === "unclear") return <span className="tag unclear">Tone unclear</span>;
  return (
    <span className={`tag ${tone}`}>
      <span className="tag-sound">Sounds {sound}</span>
      <span className="tag-mean">
        Means <strong>{mean}</strong>
      </span>
    </span>
  );
}

/** Captions that type themselves in time with the video, like the app does live. */
function LiveCaption({ video, drive }: { video: React.RefObject<HTMLVideoElement | null>; drive: Drive }) {
  const [state, setState] = useState<{ i: number; words: number; tag: boolean }>({ i: -1, words: 0, tag: false });
  useEffect(() => {
    const v = video.current;
    if (!v) return;
    let raf = 0;
    // Only follow the film while it is actually playing (not paused, off screen, or still).
    const step = () => {
      {
        const t = v.currentTime;
        const i = HERO_CUES.findIndex((c) => t >= c.s && t < c.e);
        if (i >= 0) {
          const c = HERO_CUES[i];
          const k = (t - c.s) / (c.e - c.s);
          const total = c.line.split(" ").length;
          const words = Math.min(total, Math.ceil((k / 0.55) * total));
          drive.voice = k < 0.6 ? 0.65 + 0.35 * Math.abs(Math.sin(t * 9)) : 0.12;
          setState((s) => (s.i === i && s.words === words && s.tag === k > 0.62 ? s : { i, words, tag: k > 0.62 }));
        } else {
          drive.voice = 0.05;
        }
      }
      raf = requestAnimationFrame(step);
    };
    const start = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(step);
    };
    const stop = () => {
      cancelAnimationFrame(raf);
      drive.voice = 0.05;
    };
    v.addEventListener("playing", start);
    v.addEventListener("pause", stop);
    if (!v.paused) start();
    return () => {
      stop();
      v.removeEventListener("playing", start);
      v.removeEventListener("pause", stop);
    };
  }, [video, drive]);

  if (state.i < 0) return null;
  const c = HERO_CUES[state.i];
  const shown = c.line.split(" ").slice(0, state.words).join(" ");
  const done = state.words >= c.line.split(" ").length;
  return (
    <div className="live" aria-hidden="true">
      <p className="live-meta">them, live</p>
      <p className={`live-line ${done ? "is-final" : ""}`} lang="hi" key={state.i}>
        {shown}
        {!done && <span className="caret" />}
      </p>
      <div className={`live-tag ${state.tag ? "is-on" : ""}`}>{state.tag && <Tag sound={c.sound} mean={c.mean} tone={c.tone} />}</div>
    </div>
  );
}

function saveData(): boolean {
  return !!(navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData;
}

/**
 * A muted looping film that only downloads once it is near the screen, plays
 * while visible, and pauses when scrolled away or when the visitor pauses video.
 */
function AmbientVideo({ src, poster, play, label, vref }: { src: string; poster: string; play: boolean; label?: string; vref?: React.RefObject<HTMLVideoElement | null> }) {
  const own = useRef<HTMLVideoElement>(null);
  const ref = vref ?? own;
  const [near, setNear] = useState(false);
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setNear(e.isIntersecting), { rootMargin: "200px 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, [ref]);
  const active = near && play;
  useEffect(() => {
    if (active) setLoaded(true);
  }, [active]);
  useEffect(() => {
    const v = ref.current;
    if (!v || !loaded) return;
    if (active) v.play().catch(() => undefined);
    else v.pause();
  }, [active, loaded, ref]);
  return (
    <video
      ref={ref}
      src={loaded ? src : undefined}
      poster={poster}
      muted
      loop
      playsInline
      preload={loaded ? "auto" : "none"}
      aria-hidden={label ? undefined : "true"}
      aria-label={label}
    />
  );
}

/** Drag between how a line sounded and what it most likely meant. */
function TwoReadings() {
  const [i, setI] = useState(0);
  const [split, setSplit] = useState(50);
  const r = READINGS[i];
  return (
    <div className="readings-stage">
      <p className="reading-who">{r.who}</p>
      <p className="reading-line" lang="hi">
        {r.line}
      </p>
      <div className="compare" style={{ ["--split" as string]: `${split}%` }}>
        <div className="side sounded">
          <p className="side-label">How it sounded</p>
          <p className="side-value">{r.sounded}</p>
          <ul className="cue-bars" aria-hidden="true">
            {["Volume", "Pitch", "Speed"].map((name, k) => (
              <li key={name}>
                <span>{name}</span>
                <span className="cue-track">
                  <span className="cue-fill" style={{ transform: `scaleX(${r.cues[k]})` }} />
                </span>
              </li>
            ))}
          </ul>
        </div>
        <div className={`side meant tone-${r.tone}`}>
          <p className="side-label">What it most likely meant</p>
          <p className="side-value big">{r.tone === "unclear" ? "Not sure, so Lehja says so" : r.meant}</p>
          <Tag sound={r.sounded.split(" ")[0].toLowerCase()} mean={r.meant} tone={r.tone} />
        </div>
        <span className="divider" aria-hidden="true" />
        <input
          className="split"
          type="range"
          min={0}
          max={100}
          value={split}
          onChange={(e) => setSplit(Number(e.target.value))}
          aria-label="Slide between how it sounded and what it meant"
          aria-valuetext={split <= 15 ? "Showing what it meant" : split >= 85 ? "Showing how it sounded" : "Showing both"}
        />
      </div>
      <div className="reading-pick" role="group" aria-label="Example lines">
        {READINGS.map((x, k) => (
          <button
            key={x.line}
            type="button"
            aria-pressed={k === i}
            className={k === i ? "is-on" : ""}
            onClick={() => {
              setI(k);
              setSplit(50);
            }}
          >
            {x.tone === "unclear" ? "Tone unclear" : `Means ${x.meant}`}
          </button>
        ))}
      </div>
    </div>
  );
}

export default function Landing() {
  const root = useRef<HTMLDivElement>(null);
  const heroVideo = useRef<HTMLVideoElement>(null);
  const drive = useRef<Drive>({ progress: 0, voice: 0 });
  const [live3d] = useState(canRender3D);
  const [still] = useState(prefersReducedMotion);
  const [tall] = useState(() => window.matchMedia("(max-width: 720px) and (orientation: portrait)").matches);
  const [voice, setVoice] = useState<(typeof VOICES)[number]["id"]>("warm");
  // Videos start on their posters for reduced motion or data saver; anyone can pause or play them.
  const [playing, setPlaying] = useState(() => !still && !saveData());

  useGSAP(
    () => {
      if (still) return;
      const lenis = new Lenis({ lerp: 0.11 });
      lenis.on("scroll", ScrollTrigger.update);
      const tick = (t: number) => lenis.raf(t * 1000);
      gsap.ticker.add(tick);
      gsap.ticker.lagSmoothing(0);

      // One load-in moment: the film comes into focus, then the words.
      gsap.from(".film", { filter: "blur(24px)", scale: 1.06, duration: 1.6, ease: "power2.out" });
      gsap.from(".hero-copy > *", { y: 24, opacity: 0, duration: 1.1, stagger: 0.09, delay: 0.35, ease: "power3.out" });

      // Hero: the full-bleed film settles into a tilted card, the ribbon calms.
      gsap
        .timeline({
          scrollTrigger: {
            trigger: ".hero",
            start: "top top",
            end: "bottom bottom",
            scrub: 0.6,
            onUpdate: (st) => {
              drive.current.progress = st.progress;
            },
          },
        })
        .to(".film", { clipPath: "inset(14% 8% 14% 8% round 36px)", rotateX: 9, scale: 0.94, ease: "none", duration: 0.55 }, 0.05)
        .to(".hero-copy", { opacity: 0, y: -60, duration: 0.25 }, 0.05)
        .to(".live", { y: () => -window.innerHeight * 0.14, ease: "none", duration: 0.55 }, 0.05)
        .fromTo(".hero-after", { opacity: 0, y: 40 }, { opacity: 1, y: 0, duration: 0.25 }, 0.45);

      // The real app tilts up into place.
      gsap.fromTo(
        ".window",
        { rotateX: 22, scale: 0.86, y: 60 },
        { rotateX: 0, scale: 1, y: 0, ease: "none", scrollTrigger: { trigger: ".product", start: "top 85%", end: "top 15%", scrub: 0.5 } },
      );

      // The reply film opens from a small circle.
      gsap.fromTo(
        ".reply-film",
        { clipPath: "circle(8% at 50% 55%)" },
        { clipPath: "circle(75% at 50% 55%)", ease: "none", scrollTrigger: { trigger: ".voices", start: "top 80%", end: "top 10%", scrub: 0.5 } },
      );

      gsap.utils.toArray<HTMLElement>(".reveal").forEach((el) => {
        gsap.from(el, { opacity: 0, y: 32, duration: 0.9, ease: "power3.out", scrollTrigger: { trigger: el, start: "top 86%" } });
      });

      return () => {
        gsap.ticker.remove(tick);
        lenis.destroy();
      };
    },
    { scope: root },
  );

  return (
    <div className={`landing ${still ? "is-still" : ""}`} ref={root}>
      <header className="nav">
        <a className="wordmark" href="/">
          Lehja
        </a>
        <div className="nav-right">
          <button type="button" className="nav-link nav-pause" aria-pressed={!playing} onClick={() => setPlaying((p) => !p)}>
            {playing ? "Pause video" : "Play video"}
          </button>
          <a className="nav-link" href={APP}>
            Open the app
          </a>
        </div>
      </header>

      <section className="hero" aria-labelledby="hero-title">
        <div className="stage">
          <div className="film">
            <AmbientVideo
              vref={heroVideo}
              src={tall ? "/media/hero-family-tall.mp4" : "/media/hero-family.mp4"}
              poster={tall ? "/media/hero-family-tall.jpg" : "/media/hero-family.jpg"}
              play={playing}
            />
            <span className="film-scrim" aria-hidden="true" />
            <span className="film-note">Illustrative scene</span>
            {live3d && !still && (
              <Quiet>
                <Suspense fallback={null}>
                  <RibbonScene drive={drive.current} />
                </Suspense>
              </Quiet>
            )}
            <LiveCaption video={heroVideo} drive={drive.current} />
          </div>

          <div className="hero-copy">
            <h1 id="hero-title">Hear how it was meant.</h1>
            <p className="lede">Live Hindi and English captions that also catch the tone.</p>
            <div className="actions">
              <a className="btn btn-ink" href={APP}>
                Try the demo
              </a>
              <a className="btn btn-glass" href="#readings">
                See how it works
              </a>
            </div>
          </div>

          <p className="hero-after">
            Every line becomes a caption. A tag then says how it sounded and what they most likely meant.
          </p>
        </div>
      </section>

      <section className="readings" id="readings" aria-labelledby="readings-title">
        <div className="readings-film" aria-hidden="true">
          <AmbientVideo src="/media/market.mp4" poster="/media/market.jpg" play={playing} />
        </div>
        <div className="readings-body">
          <h2 id="readings-title" className="reveal">
            The words are only half of it.
          </h2>
          <p className="section-lede reveal">Drag across the line to see both readings Lehja keeps apart.</p>
          <div className="reveal">
            <TwoReadings />
          </div>
        </div>
      </section>

      <section className="product" aria-labelledby="product-title">
        <div className="product-copy reveal">
          <h2 id="product-title">The real app, mid conversation.</h2>
          <p>This is Lehja playing its demo: captions as each line is spoken, the tone tag a moment later, and your reply in the tone you pick.</p>
        </div>
        <div className="window-wrap">
          <figure className="window">
            <AmbientVideo
              src="/media/app-demo.mp4"
              poster="/media/app-demo.jpg"
              play={playing}
              label="Screen recording of the Lehja app playing its demo conversation"
            />
          </figure>
        </div>
      </section>

      <section className="voices" aria-labelledby="voices-title">
        <div className="reply-film" aria-hidden="true">
          <AmbientVideo src="/media/grandma.mp4" poster="/media/grandma.jpg" play={playing} />
        </div>
        <div className="voices-card">
          <h2 id="voices-title" className="reveal">
            Answer back in the tone you mean.
          </h2>
          <p className="section-lede reveal">Type a reply, or say it with Wispr Flow. Lehja speaks it in the voice you pick, or shows it big.</p>
          <div className="voice-row reveal" role="group" aria-label="Reply voice">
            {VOICES.map((v) => (
              <button
                key={v.id}
                type="button"
                aria-pressed={voice === v.id}
                className={`voice voice-${v.id} ${voice === v.id ? "is-on" : ""}`}
                onClick={() => setVoice(v.id)}
              >
                <span className="voice-orb" aria-hidden="true" />
                <span className="voice-name">{v.name}</span>
              </button>
            ))}
          </div>
          <p className="voice-how" key={voice}>
            {VOICES.find((v) => v.id === voice)?.how}
          </p>
          <p className="voice-sample" lang="hi">
            हाँ माँ, अभी आता हूँ। Two minutes.
          </p>
        </div>
      </section>

      <section className="promise" aria-labelledby="promise-title">
        <h2 id="promise-title" className="reveal">
          Built for people who read conversations.
        </h2>
        <ul className="promise-list">
          <li className="reveal">
            <strong>For hard-of-hearing people and elders</strong> who already lean on captions, in the mix of Hindi and English people actually speak.
          </li>
          <li className="reveal">
            <strong>Says "tone unclear"</strong> when it is not sure, instead of guessing.
          </li>
          <li className="reveal">
            <strong>Nothing is saved.</strong> Audio and captions stay in memory and are gone when you close the app.
          </li>
        </ul>
        <a className="btn btn-ink reveal" href={APP}>
          Try the demo
        </a>
      </section>

      <footer className="foot">
        <p className="wordmark">Lehja</p>
        <p>Built for Scaler and Wispr Flow's India Runs on Voice hackathon, 2026.</p>
        <p>
          Video from Pexels and Coverr under their free licences. Scenes and lines are illustrative; the people shown are not
          Lehja users and do not endorse it.
        </p>
        <p>
          <a href="https://github.com/Viscous106/lehja">Source on GitHub</a>
        </p>
      </footer>
    </div>
  );
}
