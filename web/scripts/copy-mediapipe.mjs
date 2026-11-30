// Copies MediaPipe's WebAssembly files from node_modules into public/mediapipe/wasm,
// so the reaction check loads them from this site (no third-party CDN at run time).
// Runs before `npm run dev` and `npm run build`. The copy is git-ignored.
import { cpSync, existsSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const from = join(root, "node_modules", "@mediapipe", "tasks-vision", "wasm");
const to = join(root, "public", "mediapipe", "wasm");

if (!existsSync(from)) {
  console.warn("copy-mediapipe: @mediapipe/tasks-vision is not installed; skipping (the camera feature will use a CDN).");
  process.exit(0);
}
mkdirSync(to, { recursive: true });
// forVisionTasks() without `useModule` loads vision_wasm_internal.*; the "module" pair is not needed.
const NEEDED = ["vision_wasm_internal.js", "vision_wasm_internal.wasm"];
for (const f of NEEDED) cpSync(join(from, f), join(to, f));
console.log(`copy-mediapipe: ${NEEDED.length} files -> public/mediapipe/wasm`);
