// Gesture quick replies with made-up frames: no camera, no browser.
// Run: npm test
import { test } from "node:test";
import assert from "node:assert/strict";

const { GestureEngine, REPLIES, TUNING, isGesture } = await import("../src/lib/gesture.ts");

const up = { name: "Thumb_Up", score: 0.95 };

/** Feed `seen` at 10 fps from t0 for ms. Returns the fires and the time reached. */
function hold(eng, t0, ms, seen) {
  const fires = [];
  let t = t0;
  for (; t < t0 + ms; t += 100) {
    const s = eng.feed(t, seen);
    if (s.fire) fires.push([t, s.fire]);
  }
  return { fires, t };
}

test("holding a shape long enough says its reply once", () => {
  const eng = new GestureEngine();
  const { fires } = hold(eng, 1000, 3000, up);
  assert.equal(fires.length, 1);
  assert.equal(fires[0][1], "Thumb_Up");
  assert.ok(fires[0][0] - 1000 >= TUNING.holdMs);
});

test("a quick flash of a shape does nothing", () => {
  const eng = new GestureEngine();
  assert.deepEqual(hold(eng, 0, TUNING.holdMs - 300, up).fires, []);
});

test("progress rises while holding and the shape is named", () => {
  const eng = new GestureEngine();
  eng.feed(0, up);
  const s = eng.feed(600, up);
  assert.equal(s.candidate, "Thumb_Up");
  assert.ok(s.progress > 0.4 && s.progress < 0.6);
});

test("a shape the model is unsure of is ignored", () => {
  const eng = new GestureEngine();
  assert.deepEqual(hold(eng, 0, 4000, { name: "Thumb_Up", score: 0.6 }).fires, []);
});

test("shapes we do not use are ignored, including a resting fist", () => {
  const eng = new GestureEngine();
  for (const name of ["Closed_Fist", "Victory", "ILoveYou", "None", "Nonsense"]) {
    assert.deepEqual(hold(eng, 0, 4000, { name, score: 0.99 }).fires, [], name);
  }
  assert.equal(isGesture("Closed_Fist"), false);
});

test("changing the shape restarts the hold", () => {
  const eng = new GestureEngine();
  hold(eng, 0, 1000, up);
  const { fires } = hold(eng, 1000, 1000, { name: "Thumb_Down", score: 0.95 });
  assert.deepEqual(fires, []); // 1000 ms of thumb down is not enough
});

test("one or two missed frames do not break a hold, a long loss does", () => {
  const eng = new GestureEngine();
  hold(eng, 0, 600, up);
  hold(eng, 600, 200, null); // 200 ms hand lost: fine
  assert.equal(hold(eng, 800, 800, up).fires.length, 1);

  const eng2 = new GestureEngine();
  hold(eng2, 0, 600, up);
  hold(eng2, 600, 800, null); // 800 ms lost: start over
  assert.deepEqual(hold(eng2, 1400, 800, up).fires, []);
});

test("after a reply the same shape held on does not repeat", () => {
  const eng = new GestureEngine();
  const { fires } = hold(eng, 0, 12000, up);
  assert.equal(fires.length, 1);
});

test("the hand has to go away before the next reply, and the cooldown must pass", () => {
  const eng = new GestureEngine();
  let r = hold(eng, 0, 2000, up);
  assert.equal(r.fires.length, 1);
  r = hold(eng, r.t, 500, null); // hand away, but under restMs
  r = hold(eng, r.t, 2000, up);
  assert.deepEqual(r.fires, []);
  r = hold(eng, r.t, 1500, null); // away long enough now
  r = hold(eng, r.t, 2000, { name: "Open_Palm", score: 0.9 });
  assert.equal(r.fires.length, 1);
  assert.equal(r.fires[0][1], "Open_Palm");
});

test("a stalled camera starts the hold over", () => {
  const eng = new GestureEngine();
  hold(eng, 0, 1000, up);
  const s = eng.feed(1000 + TUNING.stallMs + 100, up); // phone slept, then woke
  assert.equal(s.fire, null);
  assert.ok(s.progress < 0.1);
});

test("reset clears everything", () => {
  const eng = new GestureEngine();
  hold(eng, 0, 2000, up);
  eng.reset();
  assert.equal(hold(eng, 5000, 2000, up).fires.length, 1);
});

test("every reply is short plain text with a tone", () => {
  for (const [g, r] of Object.entries(REPLIES)) {
    assert.ok(r.text.length > 0 && r.text.length < 40, g);
    assert.ok(["warm", "neutral", "urgent"].includes(r.tone), g);
    assert.ok(r.look.length > 0, g);
  }
});

test("even with the hand away, nothing new starts until the cooldown has passed", () => {
  const eng = new GestureEngine();
  let r = hold(eng, 0, 2000, up);
  assert.equal(r.fires.length, 1);
  r = hold(eng, r.t, 900, null); // away for longer than restMs, but inside the cooldown
  r = hold(eng, r.t, 2500, up); // held on without a gap, so the hand never "arrives" after the cooldown
  assert.deepEqual(r.fires, []);
});
