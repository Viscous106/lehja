// Runs the mic worklet outside the browser with fake AudioWorklet globals and
// checks it turns 48 kHz / 44.1 kHz float audio into clean 16 kHz PCM16 frames.
// Run: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const SRC = readFileSync(new URL("../src/lib/pcm-worklet.js", import.meta.url), "utf8");

function load(rate) {
  let Proc;
  const posted = [];
  const scope = {
    sampleRate: rate,
    AudioWorkletProcessor: class {
      constructor() {
        this.port = { postMessage: (buf) => posted.push(new Int16Array(buf)), onmessage: null };
      }
    },
    registerProcessor: (_name, cls) => (Proc = cls),
  };
  new Function(...Object.keys(scope), SRC)(...Object.values(scope));
  return { proc: new Proc({ processorOptions: {} }), posted };
}

function feed(proc, rate, secs, fn) {
  const total = rate * secs;
  for (let t = 0; t + 128 <= total; t += 128) {
    const block = new Float32Array(128);
    for (let i = 0; i < 128; i++) block[i] = fn((t + i) / rate);
    proc.process([[block]]);
  }
}

for (const rate of [48000, 44100]) {
  test(`resamples a ${rate} Hz sine to 16 kHz frames of 1600 samples`, () => {
    const { proc, posted } = load(rate);
    const sine = (t) => 0.5 * Math.sin(2 * Math.PI * 440 * t);
    feed(proc, rate, 2, sine);
    assert.ok(posted.length >= 19, `got ${posted.length} frames`);
    assert.ok(posted.every((f) => f.length === 1600));
    const all = posted.flatMap((f) => Array.from(f));
    let worst = 0;
    for (let k = 0; k < all.length; k++) worst = Math.max(worst, Math.abs(all[k] - sine(k / 16000) * 0x7fff));
    assert.ok(worst < 60, `max error ${worst.toFixed(1)} LSB`); // linear interpolation error at 440 Hz
  });
}

test("clips out-of-range input instead of wrapping", () => {
  const { proc, posted } = load(48000);
  feed(proc, 48000, 0.2, () => 1.7);
  feed(proc, 48000, 0.2, () => -1.7);
  const all = posted.flatMap((f) => Array.from(f));
  assert.equal(Math.max(...all), 0x7fff);
  assert.equal(Math.min(...all), -0x8000);
});

test("down-mixes stereo input", () => {
  const { proc, posted } = load(48000);
  for (let n = 0; n < 400; n++) proc.process([[new Float32Array(128).fill(0.5), new Float32Array(128).fill(-0.5)]]);
  assert.ok(posted.length > 0);
  assert.ok(posted.every((f) => f.every((v) => v === 0)));
});

test("sends nothing while paused, and resumes", () => {
  const { proc, posted } = load(48000);
  proc.port.onmessage({ data: { on: false } });
  feed(proc, 48000, 0.5, () => 0.3);
  assert.equal(posted.length, 0);
  proc.port.onmessage({ data: { on: true } });
  feed(proc, 48000, 0.5, () => 0.3);
  assert.ok(posted.length >= 4);
});
