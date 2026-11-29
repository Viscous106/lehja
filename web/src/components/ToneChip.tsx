import { useEffect, useId, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import type { Cues, ToneMsg } from "../lib/types";
import { INTENT_EMOJI, INTENT_WORD, SURFACE_WORD, chipClass, sureWord } from "../lib/tone";
import { Face, type Mood } from "./Faces";
import { SLAP, TURN } from "./feel";

interface Props {
  tone: ToneMsg;
  emoji: boolean;
  reasons: boolean;
}

/** While the tone is still being read: a blank sticker holds the tag's place
 *  so the caption never jumps. Gives up after a while. */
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
      <div className="tone-row">
        <span className="chip chip-pending">
          <Face mood="blank" size={30} />
          <span className="chip-text">
            <span className="chip-seg chip-mean">Reading tone…</span>
            <span className="chip-seg chip-sound">ruko zara</span>
          </span>
        </span>
      </div>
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

function moodOf(tone: ToneMsg): Mood {
  if (tone.state === "unclear") return "unclear";
  if (tone.state === "cues_only") return "cues";
  return tone.intent ?? "neutral";
}

/** One sticker per caption line, slapped onto the card's corner. Tap it and
 *  it flips over to show why. The meaning is always written out in words. */
export function ToneChip({ tone, emoji, reasons }: Props) {
  const [open, setOpen] = useState(reasons);
  // Turning "always show the reason" on or off applies to tags already on screen too.
  useEffect(() => setOpen(reasons), [reasons]);
  const panelId = useId();
  const surface = SURFACE_WORD[tone.surface ?? "neutral"];
  const isChip = tone.state === "chip";
  const mood = moodOf(tone);

  let body;
  if (tone.state === "unclear") {
    body = (
      <>
        <span className="chip-seg chip-mean">Tone unclear</span>
        <span className="chip-seg chip-sound">pakka nahi pata</span>
      </>
    );
  } else if (tone.state === "cues_only") {
    body = (
      <>
        <span className="chip-seg chip-mean">Sounds {surface}</span>
        <span className="chip-seg chip-quiet">still learning this voice</span>
      </>
    );
  } else {
    const intent = tone.intent ?? "neutral";
    const mark = emoji && INTENT_EMOJI[intent] ? `${INTENT_EMOJI[intent]} ` : "";
    body = (
      <>
        <span className="chip-seg chip-sound">Sounds {surface}</span>
        <span className="chip-seg chip-mean">
          {mark}Means <strong>{INTENT_WORD[intent]}</strong>
        </span>
      </>
    );
  }

  const conf = Math.max(0, Math.min(1, tone.conf ?? 0));
  const cls = chipClass(tone);
  return (
    <div className={`tone ${cls}`}>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            className="why"
            id={panelId}
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ height: { duration: 0.26, ease: [0.22, 1, 0.36, 1] }, opacity: { duration: 0.16 } }}
          >
            <div className="why-stage">
              <motion.div className="why-card" initial={{ rotateY: 180 }} animate={{ rotateY: 0 }} exit={{ rotateY: 180 }} transition={TURN}>
                <div className="why-face why-front">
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
                                animate={{ scaleX: Math.max(0.04, Math.min(1, Math.abs(z) / 2.5)) }}
                                transition={{ type: "spring", stiffness: 380, damping: 20, delay: 0.32 + i * 0.04 }}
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
                <div className="why-face why-back" aria-hidden="true">
                  <span>peeche dekho…</span>
                </div>
              </motion.div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
      <div className="tone-row">
        {isChip && (
          <span className="sure">
            <span className="sure-track" aria-hidden="true">
              <motion.span
                className="sure-fill"
                initial={{ scaleX: 0 }}
                animate={{ scaleX: conf }}
                transition={{ duration: 0.5, delay: 0.3, ease: [0.22, 1, 0.36, 1] }}
              />
            </span>
            <span className="sure-word">{sureWord(tone.conf)}</span>
          </span>
        )}
        <motion.button
          type="button"
          className={`chip ${cls}`}
          aria-expanded={open}
          aria-controls={panelId}
          onClick={() => setOpen((o) => !o)}
          initial={{ opacity: 0, scale: 1.4, rotate: -12 }}
          animate={{ opacity: 1, scale: 1, rotate: -4 }}
          whileTap={{ scale: 0.95, rotate: -2 }}
          transition={{ default: SLAP, opacity: { duration: 0.12 } }}
        >
          <Face mood={mood} size={34} />
          <span className="chip-text">{body}</span>
          <span className="chip-caret" aria-hidden="true">
            {open ? "close" : "why?"}
          </span>
        </motion.button>
      </div>
    </div>
  );
}

function capital(s: string): string {
  return s ? s[0].toUpperCase() + s.slice(1) : s;
}
