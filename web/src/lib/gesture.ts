// Gesture quick replies: hold a hand sign in front of the camera and Lehja says a ready reply.
//
// This is not sign language. It is four simple hand shapes that MediaPipe already knows, used as
// shortcuts for typing. Pure logic only (no camera), so it can be tested with made-up frames.

import type { ReplyTone } from "./types";

/** The hand shapes we use. They are names from MediaPipe's gesture model. */
export type Gesture = "Thumb_Up" | "Thumb_Down" | "Open_Palm" | "Pointing_Up";

export interface QuickReply {
  /** What is said aloud and shown as the reader's reply. */
  text: string;
  tone: ReplyTone;
  /** How the shape is named on screen. */
  look: string;
}

export const REPLIES: Record<Gesture, QuickReply> = {
  Thumb_Up: { text: "Yes", tone: "neutral", look: "thumbs up" },
  Thumb_Down: { text: "No", tone: "neutral", look: "thumbs down" },
  Open_Palm: { text: "Please wait", tone: "neutral", look: "open palm" },
  Pointing_Up: { text: "Please say that again", tone: "neutral", look: "finger up" },
};

export const isGesture = (name: string): name is Gesture => Object.prototype.hasOwnProperty.call(REPLIES, name);

/** Starting values. A wrong reply spoken out loud is worse than a slow one, so these lean slow and careful. */
export const TUNING = {
  /** The model must be at least this sure of the shape. */
  minScore: 0.7,
  /** The same shape has to be held this long. */
  holdMs: 1200,
  /** A short loss of the hand (a missed frame) does not restart the hold. */
  gapMs: 400,
  /** After a reply, the hand must be away this long before another can start. */
  restMs: 800,
  /** And at least this long must pass after a reply. */
  cooldownMs: 2500,
  /** Frames further apart than this mean the camera stalled: start over. */
  stallMs: 1500,
};

export interface Seen {
  name: string;
  score: number;
}

export interface Step {
  /** The shape being held right now, if any. */
  candidate: Gesture | null;
  /** 0..1 of the hold. */
  progress: number;
  /** Set once, on the frame the hold completes. */
  fire: Gesture | null;
}

export class GestureEngine {
  private cand: Gesture | null = null;
  private since = 0;
  private lastSeen = 0;
  private lastFrame = 0;
  private armed = true;
  private restFrom: number | null = null;
  private cooldownUntil = 0;

  private tune: typeof TUNING;

  constructor(tune: typeof TUNING = TUNING) {
    this.tune = tune;
  }

  reset() {
    this.cand = null;
    this.armed = true;
    this.restFrom = null;
    this.cooldownUntil = 0;
    this.lastFrame = 0;
  }

  /** One camera frame: what the model saw (or null for no hand), at time t in ms. */
  feed(t: number, seen: Seen | null): Step {
    const k = this.tune;
    if (this.lastFrame && t - this.lastFrame > k.stallMs) {
      this.cand = null;
      this.restFrom = null;
    }
    this.lastFrame = t;
    const g = seen && seen.score >= k.minScore && isGesture(seen.name) ? seen.name : null;

    if (!this.armed) {
      // Wait for the hand to go away (or turn into something else) before the next reply.
      if (g === null) {
        this.restFrom ??= t;
        if (t - this.restFrom >= k.restMs && t >= this.cooldownUntil) this.armed = true;
      } else {
        this.restFrom = null;
      }
      return { candidate: null, progress: 0, fire: null };
    }

    if (g === null) {
      if (this.cand && t - this.lastSeen > k.gapMs) this.cand = null;
    } else if (g !== this.cand) {
      this.cand = g;
      this.since = t;
      this.lastSeen = t;
    } else {
      this.lastSeen = t;
    }
    if (!this.cand) return { candidate: null, progress: 0, fire: null };

    const progress = Math.min(1, (t - this.since) / k.holdMs);
    if (progress >= 1 && g === this.cand) {
      const fire = this.cand;
      this.cand = null;
      this.armed = false;
      this.restFrom = null;
      this.cooldownUntil = t + k.cooldownMs;
      return { candidate: null, progress: 0, fire };
    }
    return { candidate: this.cand, progress, fire: null };
  }
}
