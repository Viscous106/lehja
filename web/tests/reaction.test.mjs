// Reaction check logic with made-up face numbers: no camera, no browser.
// Run: npm test
import { test } from "node:test";
import assert from "node:assert/strict";

const { ReactionEngine, ReactionLog, features, suggestTone, expectedValence, TUNING } = await import("../src/lib/reaction.ts");

/** A resting face with a little natural wobble, as MediaPipe blendshape scores. */
function rest(i = 0) {
  const w = ((i * 7) % 5) * 0.002;
  return { mouthSmileLeft: 0.03 + w, mouthSmileRight: 0.03 + w, browDownLeft: 0.05, browDownRight: 0.05, browInnerUp: 0.04, jawOpen: 0.02, eyeBlinkLeft: 0.1, eyeBlinkRight: 0.1 };
}

/** Run the camera at 10 fps from t0 for ms, merging `over` into the resting face. */
function play(eng, t0, ms, over = {}, face = true) {
  let i = 0;
  for (let t = t0; t < t0 + ms; t += 100, i++) eng.feed(t, face ? { ...rest(i), ...over } : null);
  return t0 + ms;
}

const META = { state: "chip", intent: "caring" };

function ready() {
  const eng = new ReactionEngine();
  play(eng, 0, 3000);
  assert.equal(eng.ready, true);
  return eng;
}

function readOne(over, meta = META, face = true) {
  const eng = ready();
  eng.watch(1, 3000, meta);
  play(eng, 3000, 2000, over, face);
  const out = eng.poll(5000);
  assert.equal(out.length, 1);
  return out[0];
}

test("features collapse left/right pairs and take the larger of related movements", () => {
  const f = features({ mouthSmileLeft: 0.2, mouthSmileRight: 0.4, mouthFrownLeft: 0.1, mouthPressLeft: 0.5, mouthPressRight: 0.5, browOuterUpLeft: 0.6, browInnerUp: 0.2 });
  assert.ok(Math.abs(f.smile - 0.3) < 1e-9);
  assert.ok(Math.abs(f.frown - 0.35) < 1e-9); // lips pressed (0.5 x 0.7) beats the small frown
  assert.ok(Math.abs(f.raise - 0.3) < 1e-9); // outer brows (avg of 0.6 and 0) beat the inner brow
  assert.equal(features({}).smile, 0); // a missing score is zero, never NaN
});

test("learns the resting face before reading anything", () => {
  const eng = new ReactionEngine();
  assert.equal(eng.ready, false);
  play(eng, 0, 1000);
  assert.ok(eng.progress > 0.4 && eng.progress < 0.6);
  assert.equal(eng.ready, false);
  play(eng, 1000, 1500);
  assert.equal(eng.ready, true);
  assert.equal(eng.progress, 1);
});

test("frames with no face or mid-blink do not count towards the resting face", () => {
  const eng = new ReactionEngine();
  play(eng, 0, 3000, {}, false);
  assert.equal(eng.progress, 0);
  play(eng, 3000, 3000, { eyeBlinkLeft: 0.9, eyeBlinkRight: 0.9 });
  assert.equal(eng.progress, 0);
  play(eng, 6000, 2500);
  assert.equal(eng.ready, true);
});

test("a quiet face is no_change", () => {
  const r = readOne({});
  assert.equal(r.reaction, "no_change");
  assert.equal(r.confidence, 0);
});

test("a clear smile is read as smiled with high confidence", () => {
  const r = readOne({ mouthSmileLeft: 0.5, mouthSmileRight: 0.5 });
  assert.equal(r.reaction, "smiled");
  assert.ok(r.confidence >= 0.9);
});

test("a furrowed brow is read as frowned", () => {
  const r = readOne({ browDownLeft: 0.45, browDownRight: 0.45 });
  assert.equal(r.reaction, "frowned");
});

test("raised brows plus open eyes is surprised, but raised brows alone is not", () => {
  assert.equal(readOne({ browInnerUp: 0.5, eyeWideLeft: 0.4, eyeWideRight: 0.4 }).reaction, "surprised");
  assert.equal(readOne({ browInnerUp: 0.5 }).reaction, "no_change");
});

test("a tiny movement below the line does not count", () => {
  assert.equal(readOne({ mouthSmileLeft: 0.08, mouthSmileRight: 0.08 }).reaction, "no_change");
});

test("a smile and a frown of equal strength are mixed, not a guess", () => {
  const r = readOne({ mouthSmileLeft: 0.4, mouthSmileRight: 0.4, browDownLeft: 0.4, browDownRight: 0.4 });
  assert.equal(r.reaction, "mixed");
});

test("someone who rests with a smiling face needs more than their usual smile", () => {
  const eng = new ReactionEngine();
  let t = 0;
  for (let i = 0; i < 30; i++, t += 100) eng.feed(t, { ...rest(i), mouthSmileLeft: 0.35, mouthSmileRight: 0.35 });
  eng.watch(1, t, META);
  for (let i = 0; i < 20; i++, t += 100) eng.feed(t, { ...rest(i), mouthSmileLeft: 0.4, mouthSmileRight: 0.4 }); // a little more than usual
  assert.equal(eng.poll(t)[0].reaction, "no_change");
});

test("a window with no face gives no_face, never a made-up reaction", () => {
  assert.equal(readOne({}, META, false).reaction, "no_face");
});

test("a window is read once, only after it has run its full length", () => {
  const eng = ready();
  eng.watch(7, 3000, META);
  play(eng, 3000, 1000, { mouthSmileLeft: 0.6, mouthSmileRight: 0.6 });
  assert.deepEqual(eng.poll(4000), []);
  play(eng, 4000, 1000, { mouthSmileLeft: 0.6, mouthSmileRight: 0.6 });
  assert.equal(eng.poll(5000).length, 1);
  assert.deepEqual(eng.poll(6000), []);
});

test("two lines in a row get their own readings", () => {
  const eng = ready();
  eng.watch(1, 3000, META);
  const t = play(eng, 3000, 2000, { mouthSmileLeft: 0.6, mouthSmileRight: 0.6 });
  eng.watch(2, t, { state: "chip", intent: "angry" });
  play(eng, t, 2000, { browDownLeft: 0.5, browDownRight: 0.5 });
  const out = eng.poll(t + 2000);
  assert.deepEqual(out.map((r) => [r.id, r.reaction]), [[1, "smiled"], [2, "frowned"]]);
});

test("reset forgets the face and starts learning again", () => {
  const eng = ready();
  eng.watch(1, 3000, META);
  eng.reset();
  assert.equal(eng.ready, false);
  assert.deepEqual(eng.poll(99999), []);
});

test("old frames are dropped so memory stays small", () => {
  const eng = new ReactionEngine({ keepMs: 3000 });
  play(eng, 0, 20000);
  assert.ok(eng.frames.length <= 32);
});

// ---- reply tone suggestion

const res = (reaction, confidence, intent = "caring", state = "chip") => ({ id: 3, reaction, confidence, frames: 20, meta: { state, intent } });

test("a smile suggests a warm reply and says what was seen, not what was felt", () => {
  const s = suggestTone(res("smiled", 0.9));
  assert.equal(s.tone, "warm");
  assert.match(s.why, /smiled/);
  assert.doesNotMatch(s.why, /happy|angry|sad|feel/i);
});

test("a frown at an angry or worried line suggests a firmer reply; at other lines, plain", () => {
  assert.equal(suggestTone(res("frowned", 0.8, "angry")).tone, "urgent");
  assert.equal(suggestTone(res("frowned", 0.8, "worried")).tone, "urgent");
  assert.equal(suggestTone(res("frowned", 0.8, "caring")).tone, "neutral");
});

test("no suggestion when the face was unclear, weak or absent", () => {
  assert.equal(suggestTone(res("smiled", 0.5)), null);
  assert.equal(suggestTone(res("mixed", 1)), null);
  assert.equal(suggestTone(res("no_change", 0)), null);
  assert.equal(suggestTone(res("no_face", 0)), null);
});

// ---- feedback log

test("the log counts reactions per tag and keeps no text", () => {
  const log = new ReactionLog();
  log.add(res("smiled", 0.9, "caring"));
  log.add(res("smiled", 0.9, "caring"));
  log.add(res("frowned", 0.8, "caring"));
  log.add(res("no_face", 0));
  assert.equal(log.total, 3);
  assert.deepEqual(log.toJSON(), { v: 1, counts: { "chip|caring|smiled": 2, "chip|caring|frowned": 1 } });
  assert.doesNotMatch(JSON.stringify(log.toJSON()), /[a-z]{12,}/); // no sentences
});

test("a weak reaction is counted as no change, so noise never reads as an opinion", () => {
  const log = new ReactionLog();
  const e = log.add(res("frowned", 0.3, "angry"));
  assert.equal(e.reaction, "no_change");
});

test("only chip tags keep their intent; cues-only and unclear lines have none", () => {
  const log = new ReactionLog();
  log.add({ ...res("smiled", 0.9, "caring", "unclear") });
  assert.deepEqual(Object.keys(log.toJSON().counts), ["unclear|-|smiled"]);
});

test("agreement: a smile at caring and a frown at angry agree, the reverse disagrees", () => {
  const log = new ReactionLog();
  for (let i = 0; i < 6; i++) log.add(res("smiled", 0.9, "caring"));
  for (let i = 0; i < 3; i++) log.add(res("frowned", 0.9, "angry"));
  for (let i = 0; i < 2; i++) log.add(res("frowned", 0.9, "caring")); // maybe the tag was wrong
  log.add(res("smiled", 0.9, "sarcastic")); // sarcasm has no expected reaction
  log.add(res("surprised", 0.9, "caring")); // not a smile or frown
  assert.deepEqual(log.agreement(), { agree: 9, disagree: 2, n: 11 });
  assert.equal(expectedValence("sarcastic"), null);
});

test("events wait to be shared and come back after a failed share", () => {
  const log = new ReactionLog();
  for (let i = 0; i < 5; i++) log.add(res("smiled", 0.9, "caring"));
  assert.equal(log.pending, 5);
  const batch = log.take(3);
  assert.equal(batch.length, 3);
  assert.equal(log.pending, 2);
  log.giveBack(batch);
  assert.equal(log.pending, 5);
  assert.equal(log.take(50).length, 5);
  assert.equal(log.pending, 0);
});

test("saved counts load back, and junk in storage is ignored", () => {
  const log = ReactionLog.fromJSON({ v: 1, counts: { "chip|caring|smiled": 4, "evil|key": 9, "chip|caring|frowned": -1, "chip|angry|frowned": "x" } });
  assert.equal(log.total, 4);
  assert.equal(ReactionLog.fromJSON(null).total, 0);
  assert.equal(ReactionLog.fromJSON("nope").total, 0);
});

test("tuning keeps a smile line above ordinary resting noise", () => {
  assert.ok(TUNING.need.smile >= 0.1);
});
