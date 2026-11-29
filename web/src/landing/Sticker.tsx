import type { ReactNode } from "react";
import { Face, type Mood } from "../components/Faces";
import type { Tone } from "./content";

/** The face each tone wears, the same hand-drawn faces as the app's stickers. */
export const MOOD: Record<Tone, Mood> = {
  caring: "caring",
  worried: "worried",
  sarcastic: "sarcastic",
  teasing: "teasing",
  neutral: "neutral",
  unclear: "unclear",
};

/**
 * A die-cut tone sticker, as the app slaps on a caption. The meaning is
 * always written out; the colour and the face only repeat it.
 */
export function ToneSticker({ tone, className = "", faceSize = 28, children }: { tone: Tone; className?: string; faceSize?: number; children: ReactNode }) {
  return (
    <p className={`sticker tone-${tone} ${className}`}>
      <Face mood={MOOD[tone]} size={faceSize} />
      <span className="sticker-text">{children}</span>
    </p>
  );
}

/** "Sounds loud · Means caring", in the app's words. */
export function SoundMean({ sound, mean }: { sound: string; mean: string }) {
  return (
    <>
      <span className="t-sound">Sounds {sound}</span>
      <span className="t-dot" aria-hidden="true">
        ·
      </span>
      <span className="t-mean">
        Means <b>{mean}</b>
      </span>
    </>
  );
}
