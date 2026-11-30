// Camera and face tracking for the reaction check. Frames are read in this browser tab and never
// leave it; the model file itself comes from Google (see below).
//
// Privacy by construction:
//  - frames go from the camera straight into the MediaPipe model; they are never
//    drawn to a canvas, encoded, recorded or sent anywhere;
//  - only 52 face-movement scores come out, and reaction.ts reduces those to a label;
//  - stop() releases the camera (the browser's camera light goes off).
//
// The camera itself is shared with gesture replies (camera.ts). MediaPipe loading is in
// vision.ts. The face model is looked for at /models/face_landmarker.task first, then on
// Google's storage.

import type { FaceLandmarker } from "@mediapipe/tasks-vision";
import type { Blend } from "./reaction";
import { acquireCamera, CameraError, fail, type CameraProblem } from "./camera";
import { loadVision, modelLocal, withFallback } from "./vision";

const MODEL_GOOGLE = "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task";

/** Frames per second the tracker aims for. Enough for a 2-second reaction, light on battery. */
export const FPS = 10;

export type FaceProblem = CameraProblem;
export { CameraError as FaceError };

const MODEL_TEXT = "Could not load the face model. Check your connection and try again. Captions are not affected.";

export interface FaceTracker {
  /** The (hidden or previewed) <video> showing the camera. Attach it to show a small preview. */
  readonly video: HTMLVideoElement;
  stop(): void;
}

async function loadLandmarker(): Promise<FaceLandmarker> {
  const kit = await loadVision();
  const model = await kit.model(modelLocal("face_landmarker.task"), MODEL_GOOGLE);
  return withFallback((delegate) =>
    kit.tasks.FaceLandmarker.createFromOptions(kit.vision, {
      baseOptions: { modelAssetPath: model, delegate },
      runningMode: "VIDEO",
      numFaces: 1,
      outputFaceBlendshapes: true,
      outputFacialTransformationMatrixes: false,
    }),
  );
}

/**
 * Test seam, development builds only (`npm run dev`): a page can set
 * `window.__lehjaFakeFace = (ms) => blendshapes | null` to feed made-up faces without a
 * camera or the model. Vite removes this branch from production builds.
 */
type FakeFace = (ms: number) => Blend | null;

function startFake(fake: FakeFace, onFrame: (blend: Blend | null, t: number) => void): FaceTracker {
  const t0 = Date.now();
  const timer = window.setInterval(() => onFrame(fake(Date.now() - t0), Date.now()), 1000 / FPS);
  return { video: document.createElement("video"), stop: () => window.clearInterval(timer) };
}

/**
 * Opens the front camera and starts reading face movements.
 * `onFrame` gets the 52 scores about ten times a second, or null when no face is in view.
 * Call from a click: iOS only allows camera access after a user gesture.
 */
export async function startFace(
  onFrame: (blend: Blend | null, t: number) => void,
  /** Called when the camera is lost without us asking (unplugged, taken by another app, permission revoked). */
  onEnd?: () => void,
  /** Aborted when the user turns the check off while the camera or model is still starting: the camera is released at once. */
  signal?: AbortSignal,
): Promise<FaceTracker> {
  if (import.meta.env.DEV) {
    const fake = (window as unknown as { __lehjaFakeFace?: FakeFace }).__lehjaFakeFace;
    if (fake) return startFake(fake, onFrame);
  }
  const cam = await acquireCamera();
  let landmarker: FaceLandmarker | null = null;
  let timer = 0;
  let stopped = false;

  const release = () => {
    if (stopped) return;
    stopped = true;
    window.clearTimeout(timer);
    cam.release();
    try {
      landmarker?.close();
    } catch {
      // already closed
    }
    landmarker = null;
  };

  signal?.addEventListener("abort", release);
  if (signal?.aborted) {
    // Turned off while the browser was still asking for the camera: an abort that already
    // happened never fires its listener, so let go of the camera before loading the model.
    release();
    throw fail("failed");
  }
  cam.onLost(() => {
    if (stopped) return;
    release();
    onEnd?.();
  });
  try {
    const lm = await loadLandmarker().catch(() => {
      throw fail("model", MODEL_TEXT);
    });
    if (stopped) {
      // Turned off while the model was loading: do not keep it.
      try {
        lm.close();
      } catch {
        // already closed
      }
      throw fail("failed");
    }
    landmarker = lm;
  } catch (e) {
    release();
    throw e instanceof CameraError ? e : fail("failed");
  }

  const video = cam.video;
  let lastVideoTime = -1;
  let lastStamp = 0;
  const tick = () => {
    if (stopped || !landmarker) return;
    timer = window.setTimeout(tick, 1000 / FPS);
    if (document.hidden || video.readyState < 2 || video.currentTime === lastVideoTime) return;
    lastVideoTime = video.currentTime;
    // MediaPipe needs strictly rising timestamps.
    const stamp = Math.max(performance.now(), lastStamp + 1);
    lastStamp = stamp;
    let blend: Blend | null = null;
    try {
      const result = landmarker.detectForVideo(video, stamp);
      const cats = result.faceBlendshapes?.[0]?.categories;
      if (cats?.length) {
        blend = {};
        for (const c of cats) blend[c.categoryName] = c.score;
      }
    } catch {
      return; // one bad frame is not worth stopping for
    }
    onFrame(blend, Date.now());
  };
  timer = window.setTimeout(tick, 1000 / FPS);

  return { video, stop: release };
}
