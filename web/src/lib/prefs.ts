import { useEffect, useState } from "react";

export type TextSize = "s" | "m" | "l" | "xl";

export interface Prefs {
  size: TextSize;
  tone: boolean;
  emoji: boolean;
  dark: boolean;
  reasons: boolean;
}

const DEFAULTS: Prefs = { size: "m", tone: true, emoji: false, dark: false, reasons: false };
const KEY = "lehja.prefs.v1";

function read(): Prefs {
  try {
    const raw = window.localStorage.getItem(KEY);
    if (raw) return { ...DEFAULTS, ...(JSON.parse(raw) as Partial<Prefs>) };
  } catch {
    // Private windows can block storage; defaults are fine.
  }
  const dark = window.matchMedia?.("(prefers-color-scheme: dark)").matches ?? false;
  return { ...DEFAULTS, dark };
}

export function usePrefs(): [Prefs, (p: Partial<Prefs>) => void] {
  const [prefs, setPrefs] = useState<Prefs>(read);
  useEffect(() => {
    try {
      window.localStorage.setItem(KEY, JSON.stringify(prefs));
    } catch {
      // ignore
    }
    document.documentElement.dataset.theme = prefs.dark ? "dark" : "light";
    document.documentElement.dataset.size = prefs.size;
  }, [prefs]);
  return [prefs, (p) => setPrefs((cur) => ({ ...cur, ...p }))];
}
