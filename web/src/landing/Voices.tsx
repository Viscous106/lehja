import { useMemo, useRef, useState } from "react";
import { CLIPS, REPLY, VOICES } from "./content";
import { graphemes, smooth, type Env } from "./env";
import { Film, useScrollProgress } from "./Film";
import { Face } from "../components/Faces";

/** The same faces the app's Warm / Plain / Urgent keys wear. */
const FACE = { warm: "caring", plain: "neutral", urgent: "urgent" } as const;

type VoiceId = (typeof VOICES)[number]["id"];

/**
 * The reply is typed onto a sheet, then the sheet folds into three panels:
 * the same scene played warm (slower), plain, and urgent (quicker).
 */
export default function Voices({ env, playing }: { env: Env; playing: boolean }) {
  const section = useRef<HTMLElement>(null);
  const letter = useRef<HTMLDivElement>(null);
  const chars = useMemo(() => graphemes(REPLY), []);
  const [typed, setTyped] = useState(env.still ? chars.length : 0);
  const [voice, setVoice] = useState<VoiceId>("warm");

  useScrollProgress(
    section,
    (p) => {
      const n = Math.round(smooth(0.0, 0.34, p) * chars.length);
      setTyped((t) => (t === n ? t : n));
      const el = letter.current;
      if (!el) return;
      el.style.setProperty("--crease", smooth(0.36, 0.46, p).toFixed(3));
      el.style.setProperty("--fold", smooth(0.44, 0.74, p).toFixed(3));
    },
    !env.still,
    env.narrow ? "top 70%" : "top top",
    env.narrow ? "bottom 85%" : "bottom bottom",
  );

  const done = typed >= chars.length;
  return (
    <section className={`voices ${env.still ? "is-still" : ""}`} ref={section} aria-labelledby="voices-title">
      <div className="voices-stage">
        <div className="voices-head">
          <h2 id="voices-title">Answer back in the tone you mean.</h2>
          <p className="section-lede">Type a reply, or say it with Wispr Flow. Lehja speaks it in the voice you pick, or shows it big across the table.</p>
        </div>
        <div className="letter" ref={letter} style={env.still ? ({ "--crease": 1, "--fold": 0.55 } as React.CSSProperties) : undefined}>
          <div className="letter-head">
            <p className="letter-label">
              Your reply
              <span className="scribble letter-note" lang="hi-Latn">
                type karo, Lehja bol dega
              </span>
            </p>
            <p className="typed" lang="hi">
              <span aria-hidden="true">
                {chars.slice(0, typed).join("")}
                {!done && <span className="caret" />}
              </span>
              <span className="sr-only">{REPLY}</span>
            </p>
          </div>
          <div className="letter-folds" role="group" aria-label="Reply voice">
            {VOICES.map((v) => (
              <button
                key={v.id}
                type="button"
                aria-pressed={voice === v.id}
                className={`panel voice voice-${v.id}`}
                onClick={() => setVoice(v.id)}
              >
                <span className="panel-film">
                  <Film src={CLIPS.grandma.src} poster={CLIPS.grandma.poster} play={playing} rate={v.rate} />
                </span>
                <span className="panel-name">
                  <Face mood={FACE[v.id]} size={30} />
                  {v.name}
                </span>
                <span className="panel-how">{v.how}</span>
              </button>
            ))}
          </div>
        </div>
        <p className="voices-note">Illustrative scene. Each panel plays the same moment at the pace of that voice.</p>
      </div>
    </section>
  );
}
