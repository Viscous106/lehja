import { useEffect, useState } from "react";

/** Caption size steps, in px: 22 / 28 / 34 / 40 / 48. */
export const SIZE_STEPS = [22, 28, 34, 40, 48] as const;
export type SizeStep = 0 | 1 | 2 | 3 | 4;

export interface Prefs {
  size: SizeStep;
  tone: boolean;
  emoji: boolean;
  dark: boolean;
  reasons: boolean;
  calm: boolean;
  /** Reaction check (camera): the user has read and accepted what it does. */
  reactConsent: boolean;
  /** Offer a reply tone from the face. */
  reactSuggest: boolean;
  /** Share anonymous counts (labels only) with the server. */
  reactShare: boolean;
  /** Show the reaction under each line. */
  reactShow: boolean;
  /** Gesture replies (camera): the user has read and accepted what they do. */
  gestureConsent: boolean;
  /** Sign language (ISL, beta): a practice avatar signs a few common words. On by default; Settings turns it off. */
  sign: boolean;
}

const DEFAULTS: Prefs = {
  size: 1,
  tone: true,
  emoji: false,
  dark: false,
  reasons: false,
  calm: false,
  reactConsent: false,
  reactSuggest: true,
  reactShare: false,
  reactShow: true,
  gestureConsent: false,
  sign: true,
};
const KEY = "lehja.prefs.v2";

function read(): Prefs {
  try {
    const raw = window.localStorage.getItem(KEY);
    if (raw) {
      const p = { ...DEFAULTS, ...(JSON.parse(raw) as Partial<Prefs>) };
      if (!Number.isInteger(p.size) || p.size < 0 || p.size > 4) p.size = DEFAULTS.size;
      return p;
    }
  } catch {
    // Private windows can block storage; defaults are fine.
  }
  return DEFAULTS;
}

export function usePrefs(): [Prefs, (p: Partial<Prefs>) => void] {
  const [prefs, setPrefs] = useState<Prefs>(read);
  useEffect(() => {
    try {
      window.localStorage.setItem(KEY, JSON.stringify(prefs));
    } catch {
      // ignore
    }
    const root = document.documentElement;
    root.dataset.theme = prefs.dark ? "dark" : "light";
    root.style.setProperty("--cap", `${SIZE_STEPS[prefs.size] / 16}rem`);
  }, [prefs]);
  return [prefs, (p) => setPrefs((cur) => ({ ...cur, ...p }))];
}

/** True while the viewport matches the query; follows resizes. */
export function useMedia(query: string): boolean {
  const [on, setOn] = useState(() => window.matchMedia?.(query).matches ?? false);
  useEffect(() => {
    const m = window.matchMedia(query);
    const fn = () => setOn(m.matches);
    m.addEventListener("change", fn);
    return () => m.removeEventListener("change", fn);
  }, [query]);
  return on;
}
