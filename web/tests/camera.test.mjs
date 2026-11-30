// The shared camera, with a fake browser: no real camera.
// Run: npm test
import { test } from "node:test";
import assert from "node:assert/strict";

let opened = 0;
let tracks = [];
function fakeTrack() {
  const t = { readyState: "live", listeners: {}, stop() { this.readyState = "ended"; }, addEventListener(n, f) { this.listeners[n] = f; } };
  tracks.push(t);
  return t;
}
globalThis.window = { isSecureContext: true };
Object.defineProperty(globalThis, "navigator", {
  configurable: true,
  value: {
    mediaDevices: {
      async getUserMedia() {
        opened++;
        await new Promise((r) => setTimeout(r, 10));
        const t = fakeTrack();
        return { getTracks: () => [t], getVideoTracks: () => [t] };
      },
    },
  },
});
globalThis.document = {
  createElement: () => ({ setAttribute() {}, async play() {}, srcObject: null }),
};

const { acquireCamera, CameraError } = await import("../src/lib/camera.ts");

test("two users at the same time open the camera once", async () => {
  opened = 0; tracks = [];
  const [a, b] = await Promise.all([acquireCamera(), acquireCamera()]);
  assert.equal(opened, 1);
  assert.equal(a.video, b.video);
  a.release(); b.release();
});

test("the camera stays on until the last user lets go", async () => {
  tracks = [];
  const a = await acquireCamera();
  const b = await acquireCamera();
  a.release();
  assert.equal(tracks[0].readyState, "live");
  a.release(); // twice is harmless and does not steal b's hold
  assert.equal(tracks[0].readyState, "live");
  b.release();
  assert.equal(tracks[0].readyState, "ended");
});

test("after everyone lets go, the next user opens it again", async () => {
  opened = 0;
  const a = await acquireCamera(); a.release();
  const b = await acquireCamera(); b.release();
  assert.equal(opened, 2);
});

test("a lost camera tells everyone holding it, once, and the next user gets a fresh one", async () => {
  opened = 0; tracks = [];
  const a = await acquireCamera();
  const b = await acquireCamera();
  let la = 0, lb = 0;
  a.onLost(() => la++);
  b.onLost(() => lb++);
  tracks[0].listeners.ended();
  tracks[0].listeners.ended();
  assert.deepEqual([la, lb], [1, 1]);
  a.release(); b.release(); // harmless after a loss
  const c = await acquireCamera();
  assert.equal(opened, 2);
  c.release();
});

test("a handle that was released is not told about a later loss", async () => {
  tracks = [];
  const a = await acquireCamera();
  const b = await acquireCamera();
  let la = 0;
  a.onLost(() => la++);
  a.release();
  tracks[0].listeners.ended();
  assert.equal(la, 0);
  b.release();
});

test("no secure context gives a clear error", async () => {
  globalThis.window.isSecureContext = false;
  await assert.rejects(acquireCamera(), (e) => e instanceof CameraError && e.problem === "insecure");
  globalThis.window.isSecureContext = true;
});

test("a denied camera is reported as denied and leaves nothing open", async () => {
  const real = navigator.mediaDevices.getUserMedia;
  navigator.mediaDevices.getUserMedia = async () => { throw Object.assign(new Error("x"), { name: "NotAllowedError" }); };
  await assert.rejects(acquireCamera(), (e) => e.problem === "denied");
  navigator.mediaDevices.getUserMedia = real;
  const a = await acquireCamera(); // and it still works afterwards
  a.release();
});
