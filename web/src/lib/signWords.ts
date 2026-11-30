// Caption words to signs. A small fixed word list, so the avatar can only sign
// what we have a pose for and never invents a sign. Words it cannot sign are
// listed, not guessed and not fingerspelled. Signs follow the order the words
// were spoken: this is signed words, not ISL grammar.

import type { Gloss } from "./sign";

/** The most signs played for one caption, so a long line does not sign for a minute. */
export const MAX_SIGNS = 12;

const LIST: Record<Gloss, string[]> = {
  EAT: ["खाना", "खा", "खाओ", "khana", "kha", "eat"],
  TIME: ["बज", "बजे", "बजा", "समय", "baje", "baj", "time"],
  TEN: ["दस", "das", "ten", "10"],
  PHONE: ["फोन", "फ़ोन", "phone", "mobile"],
  "KEEP-DOWN": ["रख", "रखो", "rakh", "rakho"],
  NOW: ["अब", "अभी", "ab", "abhi", "now"],
  COME: ["आ", "आओ", "aao", "come"],
  GOOD: ["अच्छा", "अच्छी", "accha", "achha", "good"],
  // कल / kal is left out on purpose: it means both "yesterday" and "tomorrow".
  TOMORROW: ["tomorrow"],
  DOCTOR: ["डॉक्टर", "doctor"],
  CLOSE: ["बंद", "band", "close", "closed"],
};

// Normalised (NFC) so the same Devanagari word typed with a precomposed or a
// separate nukta lands on one key.
const norm = (s: string) => s.normalize("NFC").toLowerCase();

const WORDS = new Map<string, Gloss>();
for (const [gloss, words] of Object.entries(LIST) as [Gloss, string[]][]) {
  for (const w of words) WORDS.set(norm(w), gloss);
}

// Small function words: never listed as "not signed".
const STOP = new Set(
  ["है", "हैं", "हो", "गया", "गए", "गई", "ले", "दे", "का", "की", "के", "को", "से", "में", "पर", "भी", "तो", "ही", "और", "या", "कि", "यह", "वह", "ये", "वो", "ने", "the", "a", "an", "is", "are", "to", "of"].map(norm),
);

export interface Signed {
  /** Signs in caption order, neighbours that repeat merged, at most MAX_SIGNS. */
  signs: Gloss[];
  /** Content words with no sign, each once, in the order first seen. */
  missed: string[];
  /** Signs dropped because of the cap. */
  more: number;
}

export function signsFor(text: string): Signed {
  const all: Gloss[] = [];
  const missed: string[] = [];
  for (const token of norm(text).split(/[^\p{L}\p{M}\p{N}]+/u)) {
    if (!token) continue;
    const gloss = WORDS.get(token);
    if (gloss) {
      if (all[all.length - 1] !== gloss) all.push(gloss);
    } else if (!STOP.has(token) && !missed.includes(token)) {
      missed.push(token);
    }
  }
  return { signs: all.slice(0, MAX_SIGNS), missed, more: Math.max(0, all.length - MAX_SIGNS) };
}
