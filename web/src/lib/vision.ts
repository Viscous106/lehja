// Shared loading of MediaPipe Tasks Vision for the face and gesture trackers.
//
// MediaPipe is loaded on demand, so people who never turn a camera feature on never download it.
// Its WebAssembly files are served from this site (copied into public/mediapipe by
// scripts/copy-mediapipe.mjs), with a CDN as the fallback. Each model file is looked for under
// /models first, then on Google's storage.

import type { FilesetResolver } from "@mediapipe/tasks-vision";

const TASKS_VISION_VERSION = "1.2.3"; // keep equal to package.json
const WASM_LOCAL = `${import.meta.env.BASE_URL}mediapipe/wasm`;
const WASM_CDN = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${TASKS_VISION_VERSION}/wasm`;
export const modelLocal = (file: string) => `${import.meta.env.BASE_URL}models/${file}`;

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

type Vision = Awaited<ReturnType<typeof FilesetResolver.forVisionTasks>>;

export interface VisionKit {
  vision: Vision;
  tasks: typeof import("@mediapipe/tasks-vision");
  /** The model URL to use: our own copy if there is one, else Google's. */
  model(localUrl: string, googleUrl: string): Promise<string>;
}

export async function loadVision(): Promise<VisionKit> {
  const tasks = await import("@mediapipe/tasks-vision");
  const wasm = (await reachable(`${WASM_LOCAL}/vision_wasm_internal.wasm`)) ? WASM_LOCAL : WASM_CDN;
  const vision = await tasks.FilesetResolver.forVisionTasks(wasm);
  return { vision, tasks, model: async (l, g) => ((await reachable(l)) ? l : g) };
}

/** Try the GPU first; some phones have no usable GPU delegate, so fall back to the CPU. */
export async function withFallback<T>(make: (delegate: "GPU" | "CPU") => Promise<T>): Promise<T> {
  try {
    return await make("GPU");
  } catch {
    return await make("CPU");
  }
}
