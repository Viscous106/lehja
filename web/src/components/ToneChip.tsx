import { useEffect, useId, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import type { Cues, ToneMsg } from "../lib/types";
import { INTENT_EMOJI, INTENT_WORD, SURFACE_WORD, chipClass, sureWord } from "../lib/tone";
import { EASE, SNAP } from "../lib/motion";

interface Props {
  tone: ToneMsg;
  emoji: boolean;
  reasons: boolean;
}

/** While the tone is still being read: hold the tag's space so the caption
 * never jumps, with a quiet shimmer. Gives up after a while. */
export function TonePending({ at }: { at: number }) {
  const [alive, setAlive] = useState(() => Date.now() - at < 12000);
  useEffect(() => {
    if (!alive) return;
    const id = window.setTimeout(() => setAlive(false), Math.max(0, 12000 - (Date.now() - at)));
    return () => window.clearTimeout(id);
  }, [alive, at]);
  if (!alive) return null;
  return (
    <div className="tone">
      <span className="chip chip-pending">
        <span className="chip-seg shimmer">Reading tone…</span>
      </span>
    </div>
  );
}

const CUE_ROWS: { key: keyof Cues; label: string; up: string; down: string }[] = [
  { key: "loud_z", label: "Volume", up: "louder than usual", down: "quieter than usual" },
  { key: "pitch_z", label: "Pitch", up: "higher than usual", down: "lower than usual" },
  { key: "rate_z", label: "Speed", up: "faster than usual", down: "slower than usual" },
];

function cueWord(z: number, up: string, down: string): string {
  const a = Math.abs(z);
  if (a < 0.5) return "usual";
  return `${a < 1.5 ? "a bit" : "much"} ${z > 0 ? up : down}`;
}

/** One tag per caption line, attached to it. Tap for the reason.
 * Colour is never the only signal: the meaning is always written out. */
export function ToneChip({ tone, emoji, reasons }: Props) {
  const [open, setOpen] = useState(reasons);
  // Turning "always show the reason" on or off applies to tags already on screen too.
  useEffect(() => setOpen(reasons), [reasons]);
  const panelId = useId();
  const surface = SURFACE_WORD[tone.surface ?? "neutral"];
  const isChip = tone.state === "chip";

  let body;
  if (tone.state === "unclear") {
    body = <span className="chip-seg">Tone unclear</span>;
  } else if (tone.state === "cues_only") {
    body = (
      <>
        <motion.span className="chip-seg" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.2 }}>
          Sounds {surface}
        </motion.span>
        <span className="chip-seg chip-quiet">still learning this voice</span>
      </>
    );
  } else {
    const intent = tone.intent ?? "neutral";
    const mark = emoji && INTENT_EMOJI[intent] ? `${INTENT_EMOJI[intent]} ` : "";
    body = (
      <>
        <motion.span
          className="chip-seg chip-sound"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.2, ease: EASE }}
        >
          Sounds {surface}
        </motion.span>
        <motion.span
          className="chip-seg chip-mean"
          initial={{ opacity: 0, x: -6 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 0.24, delay: 0.08, ease: EASE }}
        >
          {mark}Means <strong>{INTENT_WORD[intent]}</strong>
        </motion.span>
      </>
    );
  }

  const conf = Math.max(0, Math.min(1, tone.conf ?? 0));
  return (
    <div className="tone">
      <motion.button
        layout
        transition={SNAP}
        type="button"
        className={`chip ${chipClass(tone)}`}
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((o) => !o)}
      >
        {body}
        <motion.span className="chip-caret" animate={{ rotate: open ? 180 : 0 }} transition={{ duration: 0.2 }} aria-hidden="true">
          ▾
        </motion.span>
      </motion.button>
      {isChip && (
        <span className="sure">
          <span className="sure-track" aria-hidden="true">
            <motion.span
              className="sure-fill"
              initial={{ scaleX: 0 }}
              animate={{ scaleX: conf }}
              transition={{ duration: 0.5, delay: 0.2, ease: EASE }}
            />
          </span>
          <span className="sure-word">{sureWord(tone.conf)}</span>
        </span>
      )}
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            className="why"
            id={panelId}
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.28, ease: EASE }}
          >
            <div className="why-inner">
              {tone.why && <p className="why-line">{capital(tone.why)}.</p>}
              {tone.cues && (
                <ul className="cue-list">
                  {CUE_ROWS.map((row, i) => {
                    const z = tone.cues?.[row.key];
                    if (z == null || Number.isNaN(z)) return null; // not measured for this line
                    return (
                      <li key={row.key}>
                        <span className="cue-label">{row.label}</span>
                        <span className="cue-track" aria-hidden="true">
                          <motion.span
                            className={`cue-fill ${z < 0 ? "is-down" : ""}`}
                            initial={{ scaleX: 0 }}
                            animate={{ scaleX: Math.min(1, Math.abs(z) / 2.5) }}
                            transition={{ duration: 0.4, delay: 0.06 + i * 0.04, ease: EASE }}
                          />
                        </span>
                        <span className="cue-word">{cueWord(z, row.up, row.down)}</span>
                      </li>
                    );
                  })}
                </ul>
              )}
              {tone.state === "unclear" && <p className="why-hint">Lehja shows this instead of guessing. Ask them if it matters.</p>}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function capital(s: string): string {
  return s ? s[0].toUpperCase() + s.slice(1) : s;
}
