// Caption words to signs, with the demo script's lines. No browser.
// Run: npm test
import { test } from "node:test";
import assert from "node:assert/strict";

const { signsFor, MAX_SIGNS } = await import("../src/lib/signWords.ts");

test("Maa's line is signed in the order it was said, with nothing left out", () => {
  const r = signsFor("खाना खा ले! दस बज गए हैं, phone रख दे अब।");
  assert.deepEqual(r.signs, ["EAT", "TEN", "TIME", "PHONE", "KEEP-DOWN", "NOW"]);
  assert.deepEqual(r.missed, []);
  assert.equal(r.more, 0);
});

test("words without a sign are listed, and small function words are not", () => {
  const r = signsFor("आ गए बेटा? बहुत late हो गया।");
  assert.deepEqual(r.signs, ["COME"]);
  assert.deepEqual(r.missed, ["बेटा", "बहुत", "late"]);
});

test("the doctor line signs doctor and time and lists the rest, including कल", () => {
  const r = signsFor("Doctor का appointment कल सुबह ग्यारह बजे है।");
  assert.deepEqual(r.signs, ["DOCTOR", "TIME"]);
  assert.deepEqual(r.missed, ["appointment", "कल", "सुबह", "ग्यारह"]);
});

test("कल and kal mean both yesterday and tomorrow, so they are never signed as tomorrow", () => {
  assert.deepEqual(signsFor("कल kal"), { signs: [], missed: ["कल", "kal"], more: 0 });
  assert.deepEqual(signsFor("tomorrow").signs, ["TOMORROW"]);
});

test("the shopkeeper line signs only good", () => {
  assert.deepEqual(signsFor("वाह, बहुत अच्छा किया, exact change भी नहीं लाए।").signs, ["GOOD"]);
});

test("the gate line signs close and keep-down", () => {
  assert.deepEqual(signsFor("मैंने कितनी बार बोला है, gate बंद रखो!").signs, ["CLOSE", "KEEP-DOWN"]);
});

test("empty, blank and punctuation-only captions give nothing and do not throw", () => {
  for (const text of ["", "   ", "…!?"]) {
    assert.deepEqual(signsFor(text), { signs: [], missed: [], more: 0 });
  }
});

test("spelling variants, capital letters and digits find the same sign", () => {
  assert.deepEqual(signsFor("Phone PHONE फ़ोन फोन").signs, ["PHONE"]);
  assert.deepEqual(signsFor("10").signs, ["TEN"]);
});

test("a word repeated later is signed again, only neighbours are merged", () => {
  assert.deepEqual(signsFor("phone eat phone").signs, ["PHONE", "EAT", "PHONE"]);
});

test("a very long caption stops at the cap and counts what was left out", () => {
  const r = signsFor("eat phone ".repeat(15));
  assert.equal(r.signs.length, MAX_SIGNS);
  assert.equal(r.more, 30 - MAX_SIGNS);
});

test("a long caption of unknown words lists each word once", () => {
  const r = signsFor("zxq blorp ".repeat(50));
  assert.deepEqual(r.signs, []);
  assert.deepEqual(r.missed, ["zxq", "blorp"]);
});
