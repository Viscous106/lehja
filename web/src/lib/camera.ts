// One camera for everything that needs it (the reaction check and gesture replies).
//
// Both features read the same front camera. Opening it twice can fail on some phones, so the
// stream is opened once, shared, and released only when the last user lets go. Frames are never
// drawn to a canvas, recorded or sent anywhere.

export type CameraProblem = "insecure" | "denied" | "no_camera" | "busy" | "model" | "failed";

export class CameraError extends Error {
  problem: CameraProblem;

  constructor(problem: CameraProblem, message: string) {
    super(message);
    this.problem = problem;
  }
}

export const PROBLEM_TEXT: Record<CameraProblem, string> = {
  insecure: "The camera only works on https:// or localhost. Open Lehja on one of those.",
  denied: "Camera access is blocked. Allow the camera for this site in your browser, then try again.",
  no_camera: "No camera found on this device.",
  busy: "Another app is using the camera. Close it and try again.",
  model: "Could not load the model. Check your connection and try again. Captions are not affected.",
  failed: "Could not start the camera. Reload the page and try again.",
};

export const fail = (p: CameraProblem, message?: string) => new CameraError(p, message ?? PROBLEM_TEXT[p]);

export interface CameraHandle {
  /** The <video> showing the camera. Shared: do not pause it or change its source. */
  readonly video: HTMLVideoElement;
  /** Call once when the camera is lost without us asking (unplugged, taken by another app, permission revoked). */
  onLost(cb: () => void): void;
  /** Let go. The camera turns off when nobody else holds it. Safe to call twice. */
  release(): void;
}

interface Shared {
  stream: MediaStream;
  video: HTMLVideoElement;
  refs: number;
  lost: Set<() => void>;
}

let shared: Shared | null = null;
let opening: Promise<Shared> | null = null;

async function open(): Promise<Shared> {
  if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) throw fail("insecure");
  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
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
  const video = document.createElement("video");
  video.playsInline = true;
  video.muted = true;
  video.setAttribute("aria-hidden", "true");
  video.srcObject = stream;
  const s: Shared = { stream, video, refs: 0, lost: new Set() };
  for (const tr of stream.getVideoTracks()) {
    tr.addEventListener("ended", () => {
      if (shared !== s) return;
      shared = null;
      const cbs = [...s.lost];
      s.lost.clear();
      video.srcObject = null;
      for (const cb of cbs) cb();
    });
  }
  try {
    await video.play();
  } catch {
    for (const tr of stream.getTracks()) tr.stop();
    throw fail("failed");
  }
  return s;
}

/** Opens the front camera, or joins the one already open. Call from a click: iOS needs a tap first. */
export async function acquireCamera(): Promise<CameraHandle> {
  if (!shared) {
    opening ??= open().finally(() => {
      opening = null;
    });
    shared = await opening;
  }
  const s = shared;
  s.refs++;
  let held = true;
  let cb: (() => void) | null = null;
  return {
    video: s.video,
    onLost(fn) {
      cb = fn;
      s.lost.add(() => {
        if (held) {
          held = false;
          cb?.();
        }
      });
    },
    release() {
      if (!held) return;
      held = false;
      if (--s.refs > 0 || shared !== s) return;
      shared = null;
      for (const tr of s.stream.getTracks()) tr.stop();
      s.video.srcObject = null;
    },
  };
}
