// Sign poses, the timeline and the tone face, with no browser.
// Run: npm test
import { test } from "node:test";
import assert from "node:assert/strict";

const { frameAt, totalMs, signFace, POSES, REST, TIMING } = await import("../src/lib/sign.ts");

const STEP = TIMING.moveMs + TIMING.holdMs;

test("no signs: the avatar rests and is done", () => {
  const f = frameAt([], 0);
  assert.equal(f.index, -1);
  assert.equal(f.done, true);
  assert.deepEqual(f.a, REST.a);
});

test("at time zero the first sign has not moved yet", () => {
  const f = frameAt(["EAT"], 0);
  assert.equal(f.index, 0);
  assert.equal(f.done, false);
  assert.deepEqual(f.a, REST.a);
});

test("after the move time the avatar is exactly on the pose", () => {
  assert.deepEqual(frameAt(["EAT"], TIMING.moveMs).a, POSES.EAT.a);
});

test("halfway through the move the hand is between rest and the pose", () => {
  const x = frameAt(["EAT"], TIMING.moveMs / 2).a.w[0];
  const lo = Math.min(REST.a.w[0], POSES.EAT.a.w[0]);
  const hi = Math.max(REST.a.w[0], POSES.EAT.a.w[0]);
  assert.ok(x > lo && x < hi, `x ${x} should be strictly between ${lo} and ${hi}`);
});

test("the pose is held, then the avatar returns to rest and is done", () => {
  assert.equal(frameAt(["EAT"], STEP - 1).index, 0);
  const end = frameAt(["EAT"], STEP);
  assert.equal(end.index, -1);
  assert.equal(end.done, true);
  assert.deepEqual(end.a, REST.a);
});

test("the second sign takes over after the first one's time", () => {
  const f = frameAt(["EAT", "TEN"], STEP + TIMING.moveMs);
  assert.equal(f.index, 1);
  assert.deepEqual(f.a, POSES.TEN.a);
});

test("calm motion snaps to the pose with no in-between frames", () => {
  assert.deepEqual(frameAt(["EAT"], 1, true).a, POSES.EAT.a);
});

test("total time is one step per sign", () => {
  assert.equal(totalMs(["EAT", "TEN"]), 2 * STEP);
  assert.equal(totalMs([]), 0);
});

test("a negative or non-finite time counts as the start", () => {
  for (const ms of [-50, NaN, Infinity * -1]) {
    const f = frameAt(["EAT"], ms);
    assert.equal(f.index, 0);
    assert.deepEqual(f.a, REST.a);
  }
});

test("the face is neutral without a tone, and when the tone is unclear or cues only", () => {
  assert.equal(signFace(undefined), "neutral");
  assert.equal(signFace({ state: "unclear" }), "neutral");
  assert.equal(signFace({ state: "unclear", intent: "angry" }), "neutral");
  assert.equal(signFace({ state: "cues_only" }), "neutral");
  assert.equal(signFace({ state: "chip" }), "neutral");
});

test("the face follows the intent of a confident tone", () => {
  assert.equal(signFace({ state: "chip", intent: "caring" }), "caring");
  assert.equal(signFace({ state: "chip", intent: "angry" }), "angry");
});

test("every pose is made of finite numbers with five finger values from 0 to 1", () => {
  const arms = [REST.a, REST.b];
  for (const p of Object.values(POSES)) {
    arms.push(p.a, p.b);
    assert.ok(typeof p.hint === "string" && p.hint.length > 0);
  }
  for (const arm of arms) {
    for (const n of [...arm.e, ...arm.w, arm.rot, arm.spread]) assert.ok(Number.isFinite(n));
    assert.equal(arm.ext.length, 5);
    for (const v of arm.ext) assert.ok(v >= 0 && v <= 1);
  }
});

test("holding a pose hands back the same arms every time, so nothing needs redrawing", () => {
  const a = frameAt(["EAT"], TIMING.moveMs + 10);
  const b = frameAt(["EAT"], TIMING.moveMs + 600);
  assert.equal(a.index, b.index);
  assert.equal(a.a, b.a);
  assert.equal(a.b, b.b);
  assert.equal(frameAt(["EAT"], 1, true).a, frameAt(["EAT"], 700, true).a);
});
