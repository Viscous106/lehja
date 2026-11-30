// Camera and face tracking for the reaction check. Frames are read in this browser tab and never
// leave it; the model file itself comes from Google (see below).
//
// Privacy by construction:
//  - frames go from the camera straight into the MediaPipe model; they are never
//    drawn to a canvas, encoded, recorded or sent anywhere;
//  - only 52 face-movement scores come out, and reaction.ts reduces those to a label;
//  - stop() releases the camera (the browser's camera light goes off).
//
// MediaPipe is loaded on demand, so people who never turn the feature on never
// download it. Its WebAssembly files are served from this site (copied into
// public/mediapipe by scripts/copy-mediapipe.mjs). The model file is looked for
// at /models/face_landmarker.task first, then on Google's storage.

import type { FaceLandmarker } from "@mediapipe/tasks-vision";
import type { Blend } from "./reaction";

const TASKS_VISION_VERSION = "1.2.3"; // keep equal to package.json
const WASM_LOCAL = `${import.meta.env.BASE_URL}mediapipe/wasm`;
const WASM_CDN = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${TASKS_VISION_VERSION}/wasm`;
const MODEL_LOCAL = `${import.meta.env.BASE_URL}models/face_landmarker.task`;
const MODEL_GOOGLE = "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task";

/** Frames per second the tracker aims for. Enough for a 2-second reaction, light on battery. */
export const FPS = 10;

export type FaceProblem = "insecure" | "denied" | "no_camera" | "busy" | "model" | "failed";

export class FaceError extends Error {
  constructor(public problem: FaceProblem, message: string) {
    super(message);
  }
}

const PROBLEM_TEXT: Record<FaceProblem, string> = {
  insecure: "The camera only works on https:// or localhost. Open Lehja on one of those.",
  denied: "Camera access is blocked. Allow the camera for this site in your browser, then try again.",
  no_camera: "No camera found on this device.",
  busy: "Another app is using the camera. Close it and try again.",
  model: "Could not load the face model. Check your connection and try again. Captions are not affected.",
  failed: "Could not start the camera. Reload the page and try again.",
};

const fail = (p: FaceProblem) => new FaceError(p, PROBLEM_TEXT[p]);

export interface FaceTracker {
  /** The (hidden or previewed) <video> showing the camera. Attach it to show a small preview. */
  readonly video: HTMLVideoElement;
  stop(): void;
}

async function reachable(url: string): Promise<boolean> {
  try {
    const r = await fetch(url, { method: "HEAD" });
    const type = r.headers.get("content-type") ?? "";
    // A dev server answers unknown paths with index.html: that is "not there".
    return r.ok && !type.includes("text/html");
  } catch {
    return false;
  }
}

async function openCamera(): Promise<MediaStream> {
  if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) throw fail("insecure");
  try {
    return await navigator.mediaDevices.getUserMedia({
      video: { facingMode: "user", width: { ideal: 320 }, height: { ideal: 240 }, frameRate: { ideal: 15 } },
      audio: false,
    });
  } catch (e) {
    const name = (e as { name?: string })?.name;
    if (name === "NotAllowedError" || name === "SecurityError") throw fail("denied");
    if (name === "NotFoundError" || name === "OverconstrainedError") throw fail("no_camera");
    if (name === "NotReadableError" || name === "AbortError") throw fail("busy");
    throw fail("failed");
  }
}

async function loadLandmarker(): Promise<FaceLandmarker> {
  const { FaceLandmarker, FilesetResolver } = await import("@mediapipe/tasks-vision");
  const wasm = (await reachable(`${WASM_LOCAL}/vision_wasm_internal.wasm`)) ? WASM_LOCAL : WASM_CDN;
  const model = (await reachable(MODEL_LOCAL)) ? MODEL_LOCAL : MODEL_GOOGLE;
  const vision = await FilesetResolver.forVisionTasks(wasm);
  const make = (delegate: "GPU" | "CPU") =>
    FaceLandmarker.createFromOptions(vision, {
      baseOptions: { modelAssetPath: model, delegate },
      runningMode: "VIDEO",
      numFaces: 1,
      outputFaceBlendshapes: true,
      outputFacialTransformationMatrixes: false,
    });
  try {
    return await make("GPU");
  } catch {
    return await make("CPU"); // some phones have no usable GPU delegate
  }
}

/**
 * Opens the front camera and starts reading face movements.
 * `onFrame` gets the 52 scores about ten times a second, or null when no face is in view.
 * Call from a click: iOS only allows camera access after a user gesture.
 */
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
  const stream = await openCamera();
  let landmarker: FaceLandmarker | null = null;
  let timer = 0;
  let stopped = false;
  const video = document.createElement("video");
  video.playsInline = true;
  video.muted = true;
  video.setAttribute("aria-hidden", "true");
  video.srcObject = stream;

  const release = () => {
    if (stopped) return;
    stopped = true;
    window.clearTimeout(timer);
    for (const tr of stream.getTracks()) tr.stop();
    video.srcObject = null;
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
    // happened never fires its listener, so close the camera here before loading the model.
    release();
    throw fail("failed");
  }
  try {
    await video.play();
    const lm = await loadLandmarker().catch(() => {
      throw fail("model");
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
    throw e instanceof FaceError ? e : fail("failed");
  }
  // The camera can also be taken away (unplugged, another app, permission revoked).
  for (const tr of stream.getVideoTracks()) {
    tr.addEventListener("ended", () => {
      if (stopped) return;
      release();
      onEnd?.();
    });
  }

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
