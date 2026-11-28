import { useId, useState } from "react";
import type { ToneMsg } from "../lib/types";
import { INTENT_EMOJI, INTENT_WORD, SURFACE_WORD, chipClass, cueWords, sureWord } from "../lib/tone";

interface Props {
  tone: ToneMsg;
  emoji: boolean;
  reasons: boolean;
}

/** One chip per caption line, attached to it. Tap for the reason.
 * Colour is never the only signal: the intent is always written out. */
export function ToneChip({ tone, emoji, reasons }: Props) {
  const [open, setOpen] = useState(reasons);
  const panelId = useId();
  const surface = SURFACE_WORD[tone.surface ?? "neutral"];

  let body;
  if (tone.state === "unclear") {
    body = <span className="chip-seg chip-only">Tone unclear</span>;
  } else if (tone.state === "cues_only") {
    body = (
      <>
        <span className="chip-seg">Sounds {surface}</span>
        <span className="chip-seg chip-quiet">Meaning not shown yet</span>
      </>
    );
  } else {
    const intent = tone.intent ?? "neutral";
    const mark = emoji && INTENT_EMOJI[intent] ? `${INTENT_EMOJI[intent]} ` : "";
    body = (
      <>
        <span className="chip-seg">Sounds {surface}</span>
        <span className="chip-seg chip-intent">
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
          {cues.length > 0 && <p className="why-cues">Voice: {cues.join(", ")}.</p>}
          {tone.state === "chip" && <p className="why-cues">Lehja is {sureWord(tone.conf)}.</p>}
          {tone.state === "unclear" && (
            <p className="why-cues">Lehja shows this instead of guessing. Ask them if it matters.</p>
          )}
        </div>
      )}
    </div>
  );
}

function capital(s: string): string {
  return s ? s[0].toUpperCase() + s.slice(1) : s;
}
