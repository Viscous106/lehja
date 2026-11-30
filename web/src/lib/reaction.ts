// Reaction check: turns the reader's face movements into a coarse "reaction"
// to each caption, entirely in the browser. This file is plain logic with no
// camera and no DOM, so every rule can be tested with made-up numbers.
//
// What it is: a weak hint ("smiled", "frowned", "surprised") about how the reader
// looked while reading a line and its tone tag. What it is not: emotion reading.
// Faces do not reliably show emotions, and for sign-language users the face also
// carries grammar. So reactions are only ever
//   - suggestions the user accepts or ignores (reply tone), and
//   - counts used to spot tags that often meet a frown (model feedback).
// No image, video or per-line text is kept here.

import type { Intent, ReplyTone } from "./types";

/** MediaPipe face blendshape scores by category name, each 0..1. */
export type Blend = Record<string, number>;

export type Reaction = "smiled" | "frowned" | "surprised" | "mixed" | "no_change" | "no_face";
export type TagState = "chip" | "unclear" | "cues_only";

/** The numbers we keep from the 52 blendshapes, each 0..1. */
export interface Features {
  smile: number;
  frown: number; // mouth corners down / lips pressed
  brow: number; // brows pulled down and together
  raise: number; // brows raised
  wide: number; // eyes wide
  jaw: number; // mouth open
  sneer: number; // nose wrinkled
  blink: number;
}
const KEYS = ["smile", "frown", "brow", "raise", "wide", "jaw", "sneer", "blink"] as const;
type Key = (typeof KEYS)[number];

const pair = (b: Blend, name: string) => ((b[`${name}Left`] ?? 0) + (b[`${name}Right`] ?? 0)) / 2;

export function features(b: Blend): Features {
  const press = pair(b, "mouthPress");
  return {
    smile: pair(b, "mouthSmile"),
    frown: Math.max(pair(b, "mouthFrown"), press * 0.7),
    brow: pair(b, "browDown"),
    raise: Math.max(b.browInnerUp ?? 0, pair(b, "browOuterUp")),
    wide: pair(b, "eyeWide"),
    jaw: b.jawOpen ?? 0,
    sneer: pair(b, "noseSneer"),
    blink: pair(b, "eyeBlink"),
  };
}

// How far (above this person's own resting face) a movement must go to count,
// and how far counts as a "full" expression. Starting values: tune on real faces.
export const TUNING = {
  need: { smile: 0.12, frown: 0.1, brow: 0.12, raise: 0.15, wide: 0.1, jaw: 0.12, sneer: 0.1 },
  full: { smile: 0.4, frown: 0.3, brow: 0.35, raise: 0.35, wide: 0.25, jaw: 0.3, sneer: 0.3 },
  minStrength: 0.5, // below this the reaction is "no_change"
  mixedBand: 0.25, // smile and frown within this of each other -> "mixed"
  blinkFrame: 0.5, // frames mid-blink are ignored
  minFaceShare: 0.4, // a window needs a face in at least this share of expected frames
  noiseSigma: 2, // movement must also beat this many resting-noise widths
} as const;

const median = (xs: number[]): number => {
  const s = [...xs].sort((a, b) => a - b);
  const n = s.length;
  return n === 0 ? 0 : n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2;
};
const quantile = (xs: number[], q: number): number => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length === 0 ? 0 : s[Math.min(s.length - 1, Math.floor(q * s.length))];
};

interface Rest {
  mean: Features;
  noise: Features; // robust spread of the resting face
}

interface Frame {
  t: number;
  f: Features | null; // null = no face found
}

export interface Meta {
  state: TagState;
  intent: Intent | null;
}

export interface Result {
  id: number;
  reaction: Reaction;
  /** 0..1: how far past the "counts" line the movement went. Not a probability. */
  confidence: number;
  frames: number;
  meta: Meta;
}

export interface EngineOptions {
  /** Resting-face frames needed before reactions are read. */
  needFrames?: number;
  /** How long after a tag appears to watch the face, in ms. */
  windowMs?: number;
  /** Frames older than this are dropped, in ms. */
  keepMs?: number;
  /** Expected frames per second from the camera loop. */
  fps?: number;
}

/** Learns the reader's resting face, then reads a reaction for each opened window. */
export class ReactionEngine {
  readonly needFrames: number;
  readonly windowMs: number;
  readonly keepMs: number;
  readonly fps: number;
  private rest: Rest | null = null;
  private calib: Features[] = [];
  private frames: Frame[] = [];
  private open_: { id: number; start: number; meta: Meta }[] = [];

  constructor(o: EngineOptions = {}) {
    this.needFrames = o.needFrames ?? 20;
    this.windowMs = o.windowMs ?? 2000;
    this.keepMs = o.keepMs ?? 12000;
    this.fps = o.fps ?? 10;
  }

  get ready(): boolean {
    return this.rest !== null;
  }
  /** 0..1 while learning the resting face. */
  get progress(): number {
    return this.rest ? 1 : Math.min(1, this.calib.length / this.needFrames);
  }

  /** Forget the resting face and start learning it again. */
  reset(): void {
    this.rest = null;
    this.calib = [];
    this.frames = [];
    this.open_ = [];
  }

  /** One camera frame. ``blend`` is null when no face was found. */
  feed(t: number, blend: Blend | null): void {
    const f = blend ? features(blend) : null;
    this.frames.push({ t, f });
    const cut = t - this.keepMs;
    while (this.frames.length && this.frames[0].t < cut) this.frames.shift();
    if (!this.rest && f && f.blink < TUNING.blinkFrame) {
      this.calib.push(f);
      if (this.calib.length >= this.needFrames) this.rest = learn(this.calib);
    }
  }

  /** Start watching for the reaction to a line. Call when its tone tag appears. */
  watch(id: number, t: number, meta: Meta): void {
    this.open_ = this.open_.filter((w) => w.id !== id);
    this.open_.push({ id, start: t, meta });
    if (this.open_.length > 30) this.open_.shift();
  }

  /** Windows that have run their full length by ``now``; each is returned once. */
  poll(now: number): Result[] {
    const done = this.open_.filter((w) => w.start + this.windowMs <= now);
    if (!done.length) return [];
    this.open_ = this.open_.filter((w) => !done.includes(w));
    return done.map((w) => this.read(w.id, w.start, w.meta));
  }

  private read(id: number, start: number, meta: Meta): Result {
    const inside = this.frames.filter((fr) => fr.t >= start && fr.t < start + this.windowMs);
    const faces = inside.filter((fr) => fr.f && fr.f.blink < TUNING.blinkFrame).map((fr) => fr.f as Features);
    const expected = (this.windowMs / 1000) * this.fps;
    if (!this.rest || faces.length < expected * TUNING.minFaceShare || faces.length < 4) {
      return { id, reaction: "no_face", confidence: 0, frames: faces.length, meta };
    }
    // How far each movement went above this person's resting face, at its strong end
    // (75th percentile) so one twitchy frame does not decide.
    const up = (k: Key) => {
      const base = this.rest!.mean[k];
      const noise = this.rest!.noise[k];
      const d = quantile(faces.map((f) => f[k] - base), 0.75);
      const floor = k === "blink" ? 0 : (TUNING.need as Record<string, number>)[k] ?? 0;
      return d >= Math.max(floor, TUNING.noiseSigma * noise) ? d : 0;
    };
    const d = { smile: up("smile"), frown: up("frown"), brow: up("brow"), raise: up("raise"), wide: up("wide"), jaw: up("jaw"), sneer: up("sneer") };
    const F = TUNING.full;
    const smiled = d.smile / F.smile;
    const frowned = Math.max(d.brow / F.brow, d.frown / F.frown, d.sneer / F.sneer);
    const surprised = d.raise > 0 && (d.wide > 0 || d.jaw > 0) ? Math.min(d.raise / F.raise, Math.max(d.wide / F.wide, d.jaw / F.jaw)) : 0;
    const scores: [Reaction, number][] = [["smiled", smiled], ["frowned", frowned], ["surprised", surprised]];
    scores.sort((a, b) => b[1] - a[1]);
    const [top, second] = scores;
    let reaction: Reaction = "no_change";
    let confidence = 0;
    if (top[1] >= TUNING.minStrength) {
      const opposed = (top[0] === "smiled" && second[0] === "frowned") || (top[0] === "frowned" && second[0] === "smiled");
      if (opposed && second[1] >= TUNING.minStrength && top[1] - second[1] <= TUNING.mixedBand) {
        reaction = "mixed";
        confidence = Math.min(1, top[1]);
      } else {
        reaction = top[0];
        confidence = Math.min(1, top[1]);
      }
    }
    if (reaction === "no_change") this.drift(faces);
    return { id, reaction, confidence: round2(confidence), frames: faces.length, meta };
  }

  /** Quiet windows slowly pull the resting face towards the current light and posture. */
  private drift(faces: Features[]): void {
    if (!this.rest) return;
    for (const k of KEYS) {
      const m = median(faces.map((f) => f[k]));
      this.rest.mean[k] += (m - this.rest.mean[k]) * 0.1;
    }
  }
}

const round2 = (x: number) => Math.round(x * 100) / 100;

function learn(frames: Features[]): Rest {
  const mean = {} as Features;
  const noise = {} as Features;
  for (const k of KEYS) {
    const xs = frames.map((f) => f[k]);
    const m = median(xs);
    mean[k] = m;
    // Robust spread (1.4826 x median absolute deviation), never below a small floor.
    noise[k] = Math.max(0.01, 1.4826 * median(xs.map((x) => Math.abs(x - m))));
  }
  return { mean, noise };
}

// ---- reply tone suggestion

export interface Suggestion {
  tone: ReplyTone;
  /** Plain words for the user: what we saw, never what they feel. */
  why: string;
  id: number;
}

/** A suggestion for the reply tone, or null when the face did not say anything clear. */
export function suggestTone(r: Result): Suggestion | null {
  if (r.confidence < 0.6) return null;
  switch (r.reaction) {
    case "smiled":
      return { tone: "warm", why: "You smiled at that line.", id: r.id };
    case "surprised":
      return { tone: "neutral", why: "You looked surprised at that line.", id: r.id };
    case "frowned":
      // A frown at an angry or worried line may be a reaction to the speaker's mood: a firmer reply fits.
      return r.meta.intent === "angry" || r.meta.intent === "worried"
        ? { tone: "urgent", why: "You frowned at that line.", id: r.id }
        : { tone: "neutral", why: "You frowned at that line.", id: r.id };
    default:
      return null;
  }
}

// ---- feedback for the model

/** What a tag would be expected to draw, when it was right. Sarcasm and plain info: no expectation. */
export function expectedValence(intent: Intent | null): "positive" | "negative" | null {
  switch (intent) {
    case "caring":
    case "teasing":
      return "positive";
    case "angry":
    case "worried":
      return "negative";
    default:
      return null;
  }
}

export interface LogEvent {
  state: TagState;
  intent: Intent | null;
  reaction: Exclude<Reaction, "no_face">;
}

const KEEP = new Set<Reaction>(["smiled", "frowned", "surprised", "mixed", "no_change"]);

/** Counts of (tag state, intent, reaction). Holds no text, no images, no timestamps. */
export class ReactionLog {
  private counts = new Map<string, number>();
  private unsent: LogEvent[] = [];

  /** Record one result. "no_face" results are dropped: there is nothing to learn. */
  add(r: Result): LogEvent | null {
    if (!KEEP.has(r.reaction)) return null;
    // A weak reaction is counted as no change, so noise never reads as an opinion.
    const reaction = (r.confidence < 0.5 && r.reaction !== "no_change" ? "no_change" : r.reaction) as LogEvent["reaction"];
    const e: LogEvent = { state: r.meta.state, intent: r.meta.state === "chip" ? r.meta.intent : null, reaction };
    const key = `${e.state}|${e.intent ?? "-"}|${e.reaction}`;
    this.counts.set(key, (this.counts.get(key) ?? 0) + 1);
    this.unsent.push(e);
    if (this.unsent.length > 200) this.unsent.shift();
    return e;
  }

  get total(): number {
    let n = 0;
    for (const v of this.counts.values()) n += v;
    return n;
  }

  /** Events not yet shared, oldest first, at most ``max``. */
  take(max = 50): LogEvent[] {
    return this.unsent.splice(0, max);
  }
  /** Put events back after a failed share. */
  giveBack(events: LogEvent[]): void {
    this.unsent.unshift(...events);
    if (this.unsent.length > 200) this.unsent.length = 200;
  }
  /** Drop events not yet shared (the reader is not sharing). */
  discardUnsent(): void {
    this.unsent = [];
  }
  get pending(): number {
    return this.unsent.length;
  }

  /**
   * For chip tags with an expected reaction: how often a confident smile or frown
   * went the expected way. A hint that some tags may be off, nothing more:
   * people frown at caring nagging too.
   */
  agreement(): { agree: number; disagree: number; n: number } {
    let agree = 0;
    let disagree = 0;
    for (const [key, c] of this.counts) {
      const [state, intent, reaction] = key.split("|");
      if (state !== "chip") continue;
      const want = expectedValence(intent as Intent);
      if (!want) continue;
      if (reaction !== "smiled" && reaction !== "frowned") continue;
      const got = reaction === "smiled" ? "positive" : "negative";
      if (got === want) agree += c;
      else disagree += c;
    }
    return { agree, disagree, n: agree + disagree };
  }

  toJSON(): { v: 1; counts: Record<string, number> } {
    return { v: 1, counts: Object.fromEntries(this.counts) };
  }

  static fromJSON(raw: unknown): ReactionLog {
    const log = new ReactionLog();
    const counts = (raw as { counts?: Record<string, unknown> } | null)?.counts;
    if (counts && typeof counts === "object") {
      for (const [k, v] of Object.entries(counts)) {
        if (/^(chip|unclear|cues_only)\|[a-z-]+\|(smiled|frowned|surprised|mixed|no_change)$/.test(k) && Number.isFinite(v) && (v as number) > 0) {
          log.counts.set(k, Math.min(100000, Math.floor(v as number)));
        }
      }
    }
    return log;
  }

  clear(): void {
    this.counts.clear();
    this.unsent = [];
  }
}
