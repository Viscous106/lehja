import { Component, Suspense, lazy, useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import Lenis from "lenis";
import { SHEETS, type Sheet } from "./content";
import { readEnv, smooth, type Env } from "./env";
import { Film, useNear, useScrollProgress } from "./Film";
import { flight, type Drive } from "./flight";
import Hero from "./Hero";
import Readings from "./Readings";
import { SoundMean, ToneSticker } from "./Sticker";
import Voices from "./Voices";

gsap.registerPlugin(ScrollTrigger);

const SheetsScene = lazy(() => import("./SheetsScene"));

class Quiet extends Component<{ children: ReactNode; onFail: () => void }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch() {
    this.props.onFail();
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

function Tag({ s }: { s: Sheet }) {
  return (
    <ToneSticker tone={s.tone} className="sheet-tag">
      <SoundMean sound={s.sound} mean={s.mean} />
    </ToneSticker>
  );
}

/** The app's mark: the name, and a tilted लहजा sticker. */
function Brand({ as = "a" }: { as?: "a" | "p" }) {
  const inner = (
    <>
      Lehja
      <span className="brand-dev" lang="hi" aria-hidden="true">
        लहजा
      </span>
    </>
  );
  return as === "a" ? (
    <a className="brand" href="/">
      {inner}
    </a>
  ) : (
    <p className="brand">{inner}</p>
  );
}

/** Phones, no WebGL, reduced motion: the same sheets as paper on the page. */
function FlatSheets({ playing }: { playing: boolean }) {
  return (
    <ol className="flat-sheets">
      {SHEETS.map((s, j) => (
        <li key={j} className={`flat-sheet tone-${s.tone} ${s.window ? "is-window" : ""}`} style={{ "--paper": s.paper } as CSSProperties}>
          <p className="sheet-head">
            <span className="sheet-num">{String(j + 1).padStart(2, "0")}</span>
            <span>{s.who}</span>
          </p>
          {s.window ? (
            <>
              <figure className="app-window">
                <Film src={s.clip.src} poster={s.clip.poster} play={playing} label="Screen recording of the Lehja app playing its demo conversation" />
              </figure>
              <p className="sheet-gloss">{s.gloss}</p>
            </>
          ) : (
            <>
              <div className="ko">
                <Film src={s.clip.src} poster={s.clip.poster} play={playing} className="ko-media" />
                <p className="ko-line" lang="hi">
                  {s.line}
                </p>
                <span className="ko-tint" aria-hidden="true" />
              </div>
              <p className="sheet-gloss">“{s.gloss}”</p>
              <Tag s={s} />
              <p className="sheet-why">
                <span className="why-label">Why this tag</span>
                {s.why}
              </p>
            </>
          )}
        </li>
      ))}
    </ol>
  );
}

/** Desktop: the camera flies through the conversation, one sheet at a time. */
function DepthSheets({ env, playing, onFail }: { env: Env; playing: boolean; onFail: () => void }) {
  const wrap = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const intro = useRef<HTMLDivElement>(null);
  const drive = useRef<Drive>({ p: 0 });
  const near = useNear(wrap, "100% 0px");
  const shown = useNear(stage, "0px");
  const [docked, setDocked] = useState(0);
  useScrollProgress(wrap, (p) => {
    drive.current.p = p;
    const f = flight(p, SHEETS.length);
    setDocked((d) => (d === f.docked ? d : f.docked));
    if (intro.current) intro.current.style.opacity = String(1 - smooth(0.0, 0.07, p));
  });
  const s = docked > 0 ? SHEETS[docked - 1] : null;
  return (
    <div className="depth" ref={wrap} style={{ height: `${(SHEETS.length + 1) * 100}vh` }}>
      <div className="depth-stage" ref={stage}>
        {near && (
          <Quiet onFail={onFail}>
            <Suspense fallback={null}>
              <SheetsScene drive={drive.current} playing={playing} scrub={env.scrub} active={shown} />
            </Suspense>
          </Quiet>
        )}
        <div className="depth-intro" ref={intro}>
          <h2 id="product-title">A conversation, page by page.</h2>
          <p className="section-lede">Every line someone says becomes a sheet: the words as they were spoken, then a tag for how they sounded and what they most likely meant. Scroll, and you set the pace.</p>
        </div>
        <p className={`depth-gloss ${s ? "is-on" : ""}`} aria-hidden="true">
          {s && !s.window && <span className="why-label">Why this tag</span>}
          {s ? s.why : " "}
        </p>
        <ol className="depth-pager" aria-hidden="true">
          {SHEETS.map((_, j) => (
            <li key={j} className={docked === j + 1 ? "is-on" : ""} />
          ))}
        </ol>
        <ol className="sr-only">
          {SHEETS.filter((x) => !x.window).map((x) => (
            <li key={x.line}>
              {x.who}: <span lang="hi">{x.line}</span> ({x.gloss}) Sounds {x.sound}, means {x.mean}.
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}

export default function Landing() {
  const [env] = useState(readEnv);
  const [glFailed, setGlFailed] = useState(false);
  // Videos start on their posters for reduced motion or data saver; anyone can pause or play them.
  const [playing, setPlaying] = useState(() => !env.still && !env.saver);

  useEffect(() => {
    if (env.still || env.narrow) return;
    const lenis = new Lenis({ lerp: 0.12 });
    lenis.on("scroll", ScrollTrigger.update);
    const tick = (t: number) => lenis.raf(t * 1000);
    gsap.ticker.add(tick);
    gsap.ticker.lagSmoothing(0);
    return () => {
      gsap.ticker.remove(tick);
      lenis.destroy();
    };
  }, [env.still, env.narrow]);

  useEffect(() => {
    const id = window.setTimeout(() => ScrollTrigger.refresh(), 400);
    return () => window.clearTimeout(id);
  }, []);

  const depth = env.gl && !glFailed;
  return (
    <div className={`landing ${env.still ? "is-still" : ""} ${env.narrow ? "is-narrow" : ""}`}>
      <header className="nav">
        <Brand />
        <div className="nav-right">
          <button type="button" className="btn btn-quiet btn-small nav-pause" aria-pressed={!playing} onClick={() => setPlaying((p) => !p)}>
            {playing ? "Pause video" : "Play video"}
          </button>
          <a className="btn btn-primary btn-small nav-app" href="/app/">
            Open the app
          </a>
        </div>
      </header>

      <main>
        <Hero env={env} playing={playing} />

        <section className={`product ${depth ? "is-depth" : "is-flat"}`} id="conversation" aria-labelledby="product-title">
          {depth ? (
            <DepthSheets env={env} playing={playing} onFail={() => setGlFailed(true)} />
          ) : (
            <>
              <div className="flat-intro">
                <h2 id="product-title">A conversation, page by page.</h2>
                <p className="section-lede">Every line someone says becomes a sheet: the words as they were spoken, then a tag for how they sounded and what they most likely meant.</p>
              </div>
              <FlatSheets playing={playing} />
            </>
          )}
        </section>

        <Readings env={env} playing={playing} />

        <Voices env={env} playing={playing} />

        <section className="promise" aria-labelledby="promise-title">
          <h2 id="promise-title">Made for people who read conversations.</h2>
          <ol className="notes">
            <li>
              <span className="note-n">i</span>
              <p>
                <b>For hard-of-hearing people and elders</b> who already lean on captions, in the mix of Hindi and English people actually speak.
              </p>
            </li>
            <li>
              <span className="note-n">ii</span>
              <p>
                <b>It says “Tone unclear”</b> when it is not sure, instead of guessing.
              </p>
            </li>
            <li>
              <span className="note-n">iii</span>
              <p>
                <b>Nothing is saved.</b> Audio and captions stay in memory and are gone when you close the app.
              </p>
            </li>
          </ol>
          <a className="btn btn-ink" href="/app/">
            Open the app
          </a>
        </section>
      </main>

      <footer className="foot">
        <Brand as="p" />
        <p>Built for Scaler and Wispr Flow's India Runs on Voice hackathon, 2026.</p>
        <p>
          Video from Pexels and Coverr under their free licences. Scenes and lines are illustrative; the people shown are not Lehja users and do not
          endorse it.
        </p>
        <p>
          <a href="https://github.com/Viscous106/lehja">Source on GitHub</a>
        </p>
      </footer>
    </div>
  );
}
