import type { Cues, Intent, Surface, ToneMsg } from "./types";

// Plain words first. Emoji are opt-in: deaf participants in user studies
// called them "cartoony".
export const SURFACE_WORD: Record<Surface, string> = {
  loud: "loud",
  soft: "soft",
  flat: "flat",
  fast: "fast",
  excited: "excited",
  shaky: "shaky",
  neutral: "even",
};

export const INTENT_WORD: Record<Intent, string> = {
  caring: "caring",
  sarcastic: "sarcastic",
  teasing: "teasing",
  angry: "angry",
  worried: "worried",
  neutral: "just information",
};

export const INTENT_EMOJI: Record<Intent, string> = {
  caring: "🤗",
  sarcastic: "🙄",
  teasing: "😜",
  angry: "😠",
  worried: "😟",
  neutral: "",
};

function describe(z: number | null | undefined, more: string, less: string, what: string): string | null {
  // null means the server could not measure it (too short, unvoiced, voice not learnt yet).
  if (z == null || Number.isNaN(z)) return null;
  const a = Math.abs(z);
  if (a < 0.5) return `usual ${what}`;
  const word = z > 0 ? more : less;
  return a < 1.5 ? `a bit ${word}` : `much ${word}`;
}

/** Turns z-scores against this speaker's own baseline into plain phrases. */
export function cueWords(cues: Cues | undefined): string[] {
  if (!cues) return [];
  return [
    describe(cues.loud_z, "louder than usual", "quieter than usual", "volume"),
    describe(cues.pitch_z, "higher than usual", "lower than usual", "pitch"),
    describe(cues.rate_z, "faster than usual", "slower than usual", "speed"),
  ].filter((x): x is string => x !== null);
}

export function sureWord(conf: number | undefined): string {
  if (conf === undefined) return "";
  if (conf >= 0.8) return "fairly sure";
  if (conf >= 0.6) return "somewhat sure";
  return "not sure";
}

export function chipClass(tone: ToneMsg): string {
  if (tone.state === "unclear") return "tone-unclear";
  if (tone.state === "cues_only") return "tone-cues";
  return `tone-${tone.intent ?? "neutral"}`;
}
