// The reply player with a fake <audio> element: results, hooks, and one clip at a time.
// Run: npm test
import { test } from "node:test";
import assert from "node:assert/strict";

class FakeAudio {
  static last;
  static mode = "ok"; // ok | blocked | broken
  constructor() {
    this.src = "";
    this.paused = true;
    FakeAudio.last = this;
  }
  play() {
    if (FakeAudio.mode === "blocked") return Promise.reject(Object.assign(new Error("no"), { name: "NotAllowedError" }));
    if (FakeAudio.mode === "broken") {
      queueMicrotask(() => this.onerror?.());
      return Promise.resolve();
    }
    this.paused = false;
    return Promise.resolve();
  }
  pause() {
    this.paused = true;
  }
  end() {
    this.paused = true;
    this.onended?.();
  }
}
globalThis.Audio = FakeAudio;
globalThis.URL.createObjectURL = () => "blob:silence";

const { Player } = await import("../src/lib/player.ts");

function make() {
  const calls = [];
  const p = new Player({ onStart: () => calls.push("start"), onEnd: () => calls.push("end") });
  return { p, calls, el: FakeAudio.last };
}

test("plays to the end and calls start then end once", async () => {
  FakeAudio.mode = "ok";
  const { p, calls, el } = make();
  const r = p.play("a.mp3");
  assert.equal(p.playing, true);
  el.end();
  assert.equal(await r, "ended");
  assert.equal(p.playing, false);
  assert.deepEqual(calls, ["start", "end"]);
});

test("a new clip stops the current one", async () => {
  FakeAudio.mode = "ok";
  const { p, calls, el } = make();
  const first = p.play("a.mp3");
  const second = p.play("b.mp3");
  assert.equal(await first, "stopped");
  assert.equal(el.src, "b.mp3");
  el.end();
  assert.equal(await second, "ended");
  assert.deepEqual(calls, ["start", "end", "start", "end"]);
});

test("stop() resolves as stopped and pauses", async () => {
  FakeAudio.mode = "ok";
  const { p, el } = make();
  const r = p.play("a.mp3");
  p.stop();
  assert.equal(await r, "stopped");
  assert.equal(el.paused, true);
  p.stop(); // nothing playing: no throw
});

test("autoplay refusal reports blocked", async () => {
  FakeAudio.mode = "blocked";
  const { p, calls } = make();
  assert.equal(await p.play("a.mp3"), "blocked");
  assert.deepEqual(calls, ["start", "end"]);
});

test("a broken file reports failed", async () => {
  FakeAudio.mode = "broken";
  const { p } = make();
  assert.equal(await p.play("a.mp3"), "failed");
});
