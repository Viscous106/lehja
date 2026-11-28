import { useId, useState } from "react";
import type { ToneMsg } from "../lib/types";
import { INTENT_EMOJI, INTENT_WORD, SURFACE_WORD, chipClass, cueWords, sureWord } from "../lib/tone";

interface Props {
  tone: ToneMsg;
  emoji: boolean;
  reasons: boolean;
}

/** One tag per caption line, attached to it. Tap for the reason.
 * Colour is never the only signal: the meaning is always written out. */
export function ToneChip({ tone, emoji, reasons }: Props) {
  const [open, setOpen] = useState(reasons);
  const panelId = useId();
  const surface = SURFACE_WORD[tone.surface ?? "neutral"];

  let body;
  if (tone.state === "unclear") {
    body = <span className="chip-seg">Tone unclear</span>;
  } else if (tone.state === "cues_only") {
    body = (
      <>
        <span className="chip-seg">Sounds {surface}</span>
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

  const cues = cueWords(tone.cues);
  return (
    <div className="tone">
      <button
        type="button"
        className={`chip ${chipClass(tone)}`}
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((o) => !o)}
      >
        {body}
      </button>
      {open && (
        <div className="why" id={panelId}>
          {tone.why && <p className="why-line">{capital(tone.why)}.</p>}
          {cues.length > 0 && <p>Voice: {cues.join(", ")}.</p>}
          {tone.state === "chip" && <p>Lehja is {sureWord(tone.conf)}.</p>}
          {tone.state === "unclear" && <p>Lehja shows this instead of guessing. Ask them if it matters.</p>}
        </div>
      )}
    </div>
  );
}

function capital(s: string): string {
  return s ? s[0].toUpperCase() + s.slice(1) : s;
}
