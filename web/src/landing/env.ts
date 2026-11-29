/** What this device gets. Decided once at load. */
export interface Env {
  /** prefers-reduced-motion: still page, posters, no scroll-driven motion. */
  still: boolean;
  /** Data saver: posters until the visitor presses "Play video". */
  saver: boolean;
  /** Under 768px wide. */
  narrow: boolean;
  /** Portrait phone: the tall hero clip. */
  tall: boolean;
  /** Desktop with WebGL: the 3D sheet fly-through. */
  gl: boolean;
  /** Scroll sets video time. Off on Safari/iOS and phones, which get timed playback. */
  scrub: boolean;
}

function hasWebGL(): boolean {
  if ((navigator.hardwareConcurrency ?? 8) < 4) return false;
  const n = navigator as Navigator & { deviceMemory?: number };
  if ((n.deviceMemory ?? 8) < 4) return false;
  try {
    const c = document.createElement("canvas");
    return !!(c.getContext("webgl2", { failIfMajorPerformanceCaveat: true }) || c.getContext("webgl"));
  } catch {
    return false;
  }
}

function isSafariLike(): boolean {
  const ua = navigator.userAgent;
  const ios = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const safari = /^((?!chrome|chromium|crios|fxios|android|edg).)*safari/i.test(ua);
  return ios || safari;
}

export function readEnv(): Env {
  const mq = (q: string) => window.matchMedia(q).matches;
  const still = mq("(prefers-reduced-motion: reduce)");
  const saver = !!(navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData;
  const narrow = mq("(max-width: 767px)");
  const tall = mq("(max-width: 767px) and (orientation: portrait)");
  const gl = !still && !narrow && !saver && hasWebGL();
  const scrub = !still && !narrow && !saver && !isSafariLike() && !mq("(pointer: coarse)");
  return { still, saver, narrow, tall, gl, scrub };
}

/** Wait for the faces a canvas will draw with, including the subsets the text needs. */
export async function fontsReady(sample: string): Promise<void> {
  try {
    await Promise.all([
      document.fonts.load(`400 64px "Tiro Devanagari Hindi"`, sample),
      document.fonts.load(`300 32px "Anek Devanagari Variable"`, sample),
      document.fonts.load(`500 32px "Anek Devanagari Variable"`, sample),
      document.fonts.load(`800 32px "Baloo 2"`, "Sounds Means"),
      document.fonts.load(`800 condensed 32px "Bricolage Grotesque Variable"`, "The real app"),
    ]);
  } catch {
    /* draw with whatever is there */
  }
}

/** Split into user-perceived characters so typing never shows half a conjunct. */
export function graphemes(s: string): string[] {
  if (typeof Intl.Segmenter !== "function") return Array.from(s);
  return Array.from(new Intl.Segmenter("hi", { granularity: "grapheme" }).segment(s), (x) => x.segment);
}

export const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
export const smooth = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
