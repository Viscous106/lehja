import { useEffect, useRef, useState } from "react";
import { CLIPS, READINGS } from "./content";
import type { Env } from "./env";
import { Film, useNear } from "./Film";
import { ToneSticker } from "./Sticker";

const UNCLEAR = "हाँ… देखते हैं।";
const GHOSTS = 4;

/**
 * A line Lehja can't read the tone of. The paper can't settle between two
 * colours, and outlined ghosts of the words trail behind fast scrolling.
 * The line itself never moves.
 */
function UnclearSheet({ env, playing }: { env: Env; playing: boolean }) {
  const wrap = useRef<HTMLDivElement>(null);
  const ghosts = useRef<(HTMLSpanElement | null)[]>([]);
  const near = useNear(wrap, "0px");
  useEffect(() => {
    if (env.still || !near) return;
    let raf = 0;
    let y = window.scrollY;
    let t = performance.now();
    let v = 0;
    const step = (now: number) => {
      const dt = Math.max(1, now - t);
      const ny = window.scrollY;
      const inst = ((ny - y) / dt) * 1000;
      y = ny;
      t = now;
      v += (inst - v) * 0.18;
      if (Math.abs(v) < 1) v = 0;
      const k = Math.max(-1, Math.min(1, v / 2200));
      ghosts.current.forEach((g, i) => {
        if (!g) return;
        const n = i + 1;
        g.style.transform = `translate3d(0, ${(k * n * 22).toFixed(2)}px, 0)`;
        g.style.opacity = (Math.abs(k) * (1 - i / (GHOSTS + 1)) * 0.9).toFixed(3);
      });
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [env.still, near]);

  return (
    <div className={`unclear ${env.still ? "" : "is-live"}`} ref={wrap}>
      <div className="unclear-sheet">
        <p className="sheet-head">
          <span className="sheet-num">07</span>
          <span>A short, quiet answer</span>
        </p>
        <div className="ko ko-unclear">
          <Film src={CLIPS.market.src} poster={CLIPS.market.poster} play={playing} className="ko-media" />
          <p className="ko-line" lang="hi">
            {UNCLEAR}
          </p>
          <span className="ko-tint" aria-hidden="true" />
          <div className="ghosts" aria-hidden="true">
            {Array.from({ length: GHOSTS }, (_, i) => (
              <span key={i} className="ghost" lang="hi" ref={(el) => void (ghosts.current[i] = el)}>
                {UNCLEAR}
              </span>
            ))}
          </div>
        </div>
        <p className="sheet-gloss">“Yes… we'll see.”</p>
        <ToneSticker tone="unclear" className="sheet-tag">
          <span className="t-sound">Sounds quiet and short</span>
          <span className="t-dot" aria-hidden="true">
            ·
          </span>
          <span className="t-unclear">Tone unclear</span>
        </ToneSticker>
      </div>
    </div>
  );
}

/** Peel the top sheet (how it sounded) back to read the one under it (what it meant). */
function Peel() {
  const [i, setI] = useState(0);
  const [split, setSplit] = useState(56);
  const r = READINGS[i];
  return (
    <div className="peel">
      <p className="peel-who">{r.who}</p>
      <p className="peel-line" lang="hi">
        {r.line}
      </p>
      <div className="compare" style={{ ["--split" as string]: `${split}%` }}>
        <div className={`leaf leaf-meant tone-${r.tone}`}>
          <p className="leaf-label">What it most likely meant</p>
          <p className="leaf-value">{r.tone === "unclear" ? "Not sure, so Lehja says so" : r.meant}</p>
          <ToneSticker tone={r.tone} className="leaf-tag">
            {r.tone === "unclear" ? (
              <span className="t-unclear">Tone unclear</span>
            ) : (
              <span className="t-mean">
                Means <b>{r.meant}</b>
              </span>
            )}
          </ToneSticker>
        </div>
        <div className="leaf leaf-sounded">
          <p className="leaf-label">How it sounded</p>
          <p className="leaf-value">{r.sounded}</p>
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
        <span className="flap" aria-hidden="true" />
        <input
          className="split"
          type="range"
          min={0}
          max={100}
          value={split}
          onChange={(e) => setSplit(Number(e.target.value))}
          aria-label="Peel between how it sounded and what it meant"
          aria-valuetext={split <= 15 ? "Showing what it meant" : split >= 85 ? "Showing how it sounded" : "Showing both"}
        />
      </div>
      <p className="peel-hint" aria-hidden="true">
        Drag the page, or use the arrow keys.
      </p>
      <div className="reading-pick" role="group" aria-label="Example lines">
        {READINGS.map((x, k) => (
          <button
            key={x.line}
            type="button"
            aria-pressed={k === i}
            onClick={() => {
              setI(k);
              setSplit(56);
            }}
          >
            {x.tone === "unclear" ? "Tone unclear" : `Means ${x.meant}`}
          </button>
        ))}
      </div>
    </div>
  );
}

export default function Readings({ env, playing }: { env: Env; playing: boolean }) {
  return (
    <section className="readings" id="readings" aria-labelledby="readings-title">
      <div className="readings-head">
        <h2 id="readings-title">Some lines don't say how they were meant.</h2>
        <p className="section-lede">
          When Lehja can't tell, the tag says <em>Tone unclear</em> instead of guessing.
        </p>
      </div>
      <UnclearSheet env={env} playing={playing} />
      <div className="readings-peel">
        <h3>Two readings of one line</h3>
        <p className="section-lede">The top page is how it sounded. Peel it back for what it most likely meant.</p>
        <Peel />
      </div>
    </section>
  );
}
