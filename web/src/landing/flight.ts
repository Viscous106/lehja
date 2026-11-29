import { clamp01, smooth } from "./env";

/** Shared, mutable scroll input read every frame (no React re-renders). */
export interface Drive {
  /** 0..1 progress through the section. */
  p: number;
}

/**
 * Where the camera is along the docks for a scroll progress.
 * Dock 0 is the establishing shot; dock k (k >= 1) is sheet k-1.
 * Each dock holds still for a stretch of scroll so a sheet can be read.
 */
export function flight(p: number, sheets: number): { at: number; docked: number } {
  const u = clamp01(p) * sheets;
  const i = Math.min(Math.floor(u), sheets - 1);
  const e = smooth(0.22, 0.78, u - i);
  const at = i + e;
  const docked = e < 0.02 ? i : e > 0.98 ? i + 1 : -1;
  return { at, docked };
}
