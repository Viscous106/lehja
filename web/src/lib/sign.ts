// The signing avatar's poses and its timeline. Pure numbers, no DOM, so it is
// tested without a browser. The poses are our own rough approximations and have
// NOT been checked by an ISL signer: the UI labels the avatar a practice avatar.

import type { Mood } from "../components/Faces";

export type Pt = [number, number];

/** One arm. `e` is the elbow bend, `w` the wrist, `rot` the hand's turn in degrees
 *  (0 = fingers up), `ext` the thumb then four fingers (0 curled, 1 straight). */
export interface Arm {
  e: Pt;
  w: Pt;
  rot: number;
  ext: [number, number, number, number, number];
  spread: number;
}

export type Gloss =
  | "EAT"
  | "TIME"
  | "TEN"
  | "PHONE"
  | "KEEP-DOWN"
  | "NOW"
  | "COME"
  | "GOOD"
  | "TOMORROW"
  | "DOCTOR"
  | "CLOSE";

export interface Pose {
  a: Arm;
  b: Arm;
  hint: string;
}

/** Shoulders in the avatar's drawing space (a is on the viewer's left). */
export const SHOULDERS = { a: [136, 220], b: [184, 220] } as { a: Pt; b: Pt };

export const REST: { a: Arm; b: Arm } = {
  a: { e: [122, 282], w: [126, 338], rot: 185, ext: [0.8, 0.9, 0.9, 0.9, 0.9], spread: 3 },
  b: { e: [198, 282], w: [194, 338], rot: 175, ext: [0.8, 0.9, 0.9, 0.9, 0.9], spread: 3 },
};

export const POSES: Record<Gloss, Pose> = {
  EAT: {
    hint: "bunched fingers to the mouth",
    a: { e: [92, 262], w: [134, 172], rot: 38, ext: [0.55, 0.6, 0.62, 0.6, 0.5], spread: 2 },
    b: REST.b,
  },
  TIME: {
    hint: "point at the wrist",
    a: { e: [96, 268], w: [138, 244], rot: 62, ext: [0.3, 1, 0.28, 0.26, 0.25], spread: 3 },
    b: { e: [228, 262], w: [176, 252], rot: -92, ext: [0.7, 0.95, 0.95, 0.95, 0.9], spread: 2 },
  },
  TEN: {
    hint: "both hands, all fingers open",
    a: { e: [86, 262], w: [102, 196], rot: -12, ext: [1, 1, 1, 1, 1], spread: 13 },
    b: { e: [234, 262], w: [218, 196], rot: 12, ext: [1, 1, 1, 1, 1], spread: 13 },
  },
  PHONE: {
    hint: "thumb and little finger at the ear",
    a: { e: [86, 246], w: [108, 150], rot: 8, ext: [1, 0.26, 0.26, 0.26, 1], spread: 16 },
    b: REST.b,
  },
  "KEEP-DOWN": {
    hint: "flat hands, pressing down",
    a: { e: [88, 264], w: [128, 262], rot: 84, ext: [0.85, 1, 1, 1, 1], spread: 2 },
    b: { e: [232, 264], w: [192, 262], rot: -84, ext: [0.85, 1, 1, 1, 1], spread: 2 },
  },
  NOW: {
    hint: "both palms, a short drop",
    a: { e: [90, 266], w: [124, 236], rot: 28, ext: [0.9, 1, 1, 1, 1], spread: 6 },
    b: { e: [230, 266], w: [196, 236], rot: -28, ext: [0.9, 1, 1, 1, 1], spread: 6 },
  },
  COME: {
    hint: "both index fingers curl toward the body",
    a: { e: [92, 272], w: [126, 246], rot: 20, ext: [0.4, 1, 0.3, 0.3, 0.3], spread: 3 },
    b: { e: [228, 272], w: [194, 246], rot: -20, ext: [0.4, 1, 0.3, 0.3, 0.3], spread: 3 },
  },
  GOOD: {
    hint: "flat hand from the chin, out",
    a: { e: [96, 268], w: [144, 178], rot: 52, ext: [0.85, 1, 1, 1, 1], spread: 2 },
    b: REST.b,
  },
  TOMORROW: {
    hint: "thumb on the cheek, hand rolls forward",
    a: { e: [84, 250], w: [116, 158], rot: 14, ext: [1, 0.2, 0.2, 0.2, 0.2], spread: 3 },
    b: REST.b,
  },
  DOCTOR: {
    hint: "two fingers at the wrist, like a pulse",
    a: { e: [96, 268], w: [140, 246], rot: 64, ext: [0.3, 1, 1, 0.26, 0.25], spread: 4 },
    b: { e: [228, 262], w: [176, 252], rot: -92, ext: [0.7, 0.95, 0.95, 0.95, 0.9], spread: 2 },
  },
  CLOSE: {
    hint: "flat hands meet in the middle",
    a: { e: [100, 270], w: [142, 254], rot: 10, ext: [0.85, 1, 1, 1, 1], spread: 2 },
    b: { e: [220, 270], w: [178, 254], rot: -10, ext: [0.85, 1, 1, 1, 1], spread: 2 },
  },
};

/** How long one sign takes to reach and then to hold. */
export const TIMING = { moveMs: 420, holdMs: 900 };

// Exact at both ends, so a finished move lands on the pose with no rounding left over.
function lerp(a: number, b: number, t: number): number {
  return t <= 0 ? a : t >= 1 ? b : a + (b - a) * t;
}

function lerpPt(p: Pt, q: Pt, t: number): Pt {
  return [lerp(p[0], q[0], t), lerp(p[1], q[1], t)];
}

export function lerpArm(p: Arm, q: Arm, t: number): Arm {
  // The same object at both ends: a held pose is then identical from frame to frame,
  // so the screen can skip redrawing it.
  if (t <= 0) return p;
  if (t >= 1) return q;
  return {
    e: lerpPt(p.e, q.e, t),
    w: lerpPt(p.w, q.w, t),
    rot: lerp(p.rot, q.rot, t),
    spread: lerp(p.spread, q.spread, t),
    ext: p.ext.map((v, i) => lerp(v, q.ext[i], t)) as Arm["ext"],
  };
}

export interface Frame {
  /** The sign being shown, or -1 at rest. */
  index: number;
  a: Arm;
  b: Arm;
  done: boolean;
}

const STEP_MS = TIMING.moveMs + TIMING.holdMs;
const ease = (t: number) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);

export function totalMs(signs: readonly Gloss[]): number {
  return signs.length * STEP_MS;
}

/** Where the avatar is `ms` after signing started. Calm motion snaps with no in-between frames. */
export function frameAt(signs: readonly Gloss[], ms: number, calm = false): Frame {
  const rest: Frame = { index: -1, a: REST.a, b: REST.b, done: true };
  if (signs.length === 0) return rest;
  const t = Number.isFinite(ms) && ms > 0 ? ms : 0;
  const i = Math.floor(t / STEP_MS);
  if (i >= signs.length) return rest;
  const k = calm ? 1 : ease(Math.min(1, (t - i * STEP_MS) / TIMING.moveMs));
  const from = i === 0 ? REST : POSES[signs[i - 1]];
  const to = POSES[signs[i]];
  return { index: i, a: lerpArm(from.a, to.a, k), b: lerpArm(from.b, to.b, k), done: false };
}

const FACE_INTENTS: ReadonlySet<string> = new Set(["caring", "sarcastic", "teasing", "angry", "worried", "neutral"]);

/** The avatar's face. Neutral until a confident tone arrives; unclear or cues-only tones stay neutral. */
export function signFace(tone?: { state: string; intent?: string }): Mood {
  if (tone?.state === "chip" && tone.intent && FACE_INTENTS.has(tone.intent)) return tone.intent as Mood;
  return "neutral";
}
