// Camera and hand-shape tracking for gesture replies. Everything runs in this browser tab.
//
// Same privacy rules as the face tracker: frames go from the camera straight into the MediaPipe
// Gesture Recognizer and are never drawn, recorded or sent. Only a shape name and a score come
// out. The camera is shared (camera.ts) and let go on stop().
//
// The model is looked for at /models/gesture_recognizer.task first, then on Google's storage.

import type { GestureRecognizer } from "@mediapipe/tasks-vision";
import { acquireCamera, CameraError, fail } from "./camera";
import type { Seen } from "./gesture";
import { loadVision, modelLocal, withFallback } from "./vision";

const MODEL_GOOGLE = "https://storage.googleapis.com/mediapipe-models/gesture_recognizer/gesture_recognizer/float16/1/gesture_recognizer.task";
const MODEL_TEXT = "Could not load the hand model. Check your connection and try again. Captions are not affected.";

/** Frames per second. A hold lasts over a second, so this is plenty. */
export const HAND_FPS = 10;

export interface HandTracker {
  readonly video: HTMLVideoElement;
  stop(): void;
}

async function loadRecognizer(): Promise<GestureRecognizer> {
  const kit = await loadVision();
  const model = await kit.model(modelLocal("gesture_recognizer.task"), MODEL_GOOGLE);
  return withFallback((delegate) =>
    kit.tasks.GestureRecognizer.createFromOptions(kit.vision, {
      baseOptions: { modelAssetPath: model, delegate },
      runningMode: "VIDEO",
      numHands: 1,
    }),
  );
}

/**
 * Test seam, development builds only (`npm run dev`): a page can set
 * `window.__lehjaFakeHand = (ms) => ({name, score}) | null` to feed made-up hands without a
 * camera or the model. Vite removes this branch from production builds.
 */
type FakeHand = (ms: number) => Seen | null;

function startFake(fake: FakeHand, onFrame: (seen: Seen | null, t: number) => void): HandTracker {
  const t0 = Date.now();
  const timer = window.setInterval(() => onFrame(fake(Date.now() - t0), Date.now()), 1000 / HAND_FPS);
  return { video: document.createElement("video"), stop: () => window.clearInterval(timer) };
}

/**
 * Opens the front camera and starts reading hand shapes.
 * `onFrame` gets the top shape about ten times a second, or null when no hand is in view.
 * Call from a click: iOS only allows camera access after a user gesture.
 */
export async function startHands(
  onFrame: (seen: Seen | null, t: number) => void,
  /** Called when the camera is lost without us asking. */
  onEnd?: () => void,
  /** Aborted when the user turns it off while the camera or model is still starting. */
  signal?: AbortSignal,
): Promise<HandTracker> {
  if (import.meta.env.DEV) {
    const fake = (window as unknown as { __lehjaFakeHand?: FakeHand }).__lehjaFakeHand;
    if (fake) return startFake(fake, onFrame);
  }
  const cam = await acquireCamera();
  let rec: GestureRecognizer | null = null;
  let timer = 0;
  let stopped = false;

  const release = () => {
    if (stopped) return;
    stopped = true;
    window.clearTimeout(timer);
    cam.release();
    try {
      rec?.close();
    } catch {
      // already closed
    }
    rec = null;
  };

  signal?.addEventListener("abort", release);
  if (signal?.aborted) {
    // Turned off while the browser was still asking for the camera (see face.ts).
    release();
    throw fail("failed");
  }
  cam.onLost(() => {
    if (stopped) return;
    release();
    onEnd?.();
  });
  try {
    const r = await loadRecognizer().catch(() => {
      throw fail("model", MODEL_TEXT);
    });
    if (stopped) {
      try {
        r.close();
      } catch {
        // already closed
      }
      throw fail("failed");
    }
    rec = r;
  } catch (e) {
    release();
    throw e instanceof CameraError ? e : fail("failed");
  }

  const video = cam.video;
  let lastVideoTime = -1;
  let lastStamp = 0;
  const tick = () => {
    if (stopped || !rec) return;
    timer = window.setTimeout(tick, 1000 / HAND_FPS);
    if (document.hidden || video.readyState < 2 || video.currentTime === lastVideoTime) return;
    lastVideoTime = video.currentTime;
    const stamp = Math.max(performance.now(), lastStamp + 1); // MediaPipe needs rising timestamps
    lastStamp = stamp;
    let seen: Seen | null = null;
    try {
      const top = rec.recognizeForVideo(video, stamp).gestures?.[0]?.[0];
      if (top) seen = { name: top.categoryName, score: top.score };
    } catch {
      return; // one bad frame is not worth stopping for
    }
    onFrame(seen, Date.now());
  };
  timer = window.setTimeout(tick, 1000 / HAND_FPS);

  return { video, stop: release };
}
