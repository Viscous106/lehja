#!/usr/bin/env python3
"""Tone eval: run our recorded clips through the tone engine and report how well it does.

    python eval/eval_tone.py            # needs GEMINI_API_KEY
    python eval/eval_tone.py --fake     # no keys; proves the harness works, results are meaningless

See eval/README.md for the clip and label format.
"""

from __future__ import annotations

import argparse
import asyncio
import csv
import datetime as dt
import os
import random
import subprocess
import sys
import time
import wave
from collections import defaultdict
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
sys.path.insert(0, str(HERE.parent / "api"))

import cues as cues_mod  # noqa: E402
from metrics import (macro_f1, pair_accuracy, percentile, per_label_accuracy, pick_threshold,  # noqa: E402
                     threshold_row)
from tone import INTENTS, SURFACES, GeminiToneModel, IntentProbs, ModelOut, ToneInput, decide, pcm_to_wav  # noqa: E402

THRESHOLDS = [round(0.40 + 0.05 * i, 2) for i in range(11)]
SETUPS = {
    "A": ("audio + text", dict(use_audio=True, use_cues=False)),
    "B": ("audio + text + cues (what the app sends)", dict(use_audio=True, use_cues=True)),
    "C": ("text only", dict(use_audio=False, use_cues=False)),
}
MIN_BASELINE_CLIPS = 3


def load_pcm(path: Path) -> bytes:
    """16 kHz mono PCM16 bytes from any audio file (ffmpeg), or a plain WAV already in that format."""
    try:
        return subprocess.run(["ffmpeg", "-v", "error", "-i", str(path), "-ac", "1", "-ar", "16000",
                               "-f", "s16le", "-"], check=True, capture_output=True).stdout
    except FileNotFoundError:
        with wave.open(str(path)) as w:
            if (w.getnchannels(), w.getsampwidth(), w.getframerate()) != (1, 2, 16000):
                sys.exit(f"{path.name}: ffmpeg is not installed, and the file is not 16 kHz mono 16-bit WAV")
            return w.readframes(w.getnframes())


def read_labels(path: Path) -> list[dict]:
    with path.open(newline="", encoding="utf-8") as f:
        rows = list(csv.DictReader(f))
    need = {"file", "speaker", "text", "surface", "intent", "ambiguous"}
    if not rows or not need <= set(rows[0]):
        sys.exit(f"{path}: needs a header with columns {sorted(need)}")
    for i, r in enumerate(rows, 2):
        if r["surface"] not in SURFACES:
            sys.exit(f"{path} line {i}: surface {r['surface']!r} not one of {SURFACES}")
        if r["intent"] not in INTENTS:
            sys.exit(f"{path} line {i}: intent {r['intent']!r} not one of {INTENTS}")
        r["ambiguous"] = r["ambiguous"].strip().lower() in ("yes", "y", "true", "1")
    return rows


class FakeModel:
    """For --fake only: returns the true label 70% of the time. Proves the harness, nothing else."""

    def __init__(self, truth: dict[str, dict]):
        self.truth, self.rng = truth, random.Random(7)

    async def classify(self, inp: ToneInput) -> ModelOut:
        await asyncio.sleep(0.01)
        t = self.truth[inp.text]
        intent = t["intent"] if self.rng.random() < 0.7 else self.rng.choice(INTENTS)
        probs = {k: 0.05 for k in INTENTS}
        probs[intent] = 0.75
        return ModelOut(surface=t["surface"], intent_probs=IntentProbs(**probs), why="fake model")


def build_inputs(rows: list[dict], clips_dir: Path) -> list[dict]:
    """Measure every clip, with each speaker's other clips as that clip's baseline."""
    items = []
    for r in rows:
        pcm = load_pcm(clips_dir / r["file"])
        items.append({**r, "pcm": pcm, "m": cues_mod.measure(pcm, len(r["text"].split()))})
    by_speaker = defaultdict(list)
    for it in items:
        by_speaker[it["speaker"]].append(it)
    for it in items:
        others = [o for o in by_speaker[it["speaker"]] if o is not it]
        b = cues_mod.Baseline()
        for o in others:
            b.update(o["m"])
        it["cues"] = b.score(it["m"])
        it["ready"] = len(others) >= MIN_BASELINE_CLIPS
    return items


async def run_setup(model, items: list[dict], flags: dict) -> list[dict]:
    results = []
    for it in items:
        inp = ToneInput(text=it["text"], wav=pcm_to_wav(it["pcm"]), voiced_s=it["m"].voiced_s,
                        cues=it["cues"], baseline_ready=True, unstable=False, **flags)
        t0 = time.monotonic()
        try:
            out = await asyncio.wait_for(model.classify(inp), timeout=15)
        except Exception as exc:  # count it, keep going
            print(f"  ! {it['file']}: {type(exc).__name__}", file=sys.stderr)
            out = None
        results.append({"item": it, "inp": inp, "out": out, "ms": (time.monotonic() - t0) * 1000})
    return results


def argmax_intent(out: ModelOut) -> str:
    probs = out.intent_probs.model_dump()
    return max(probs, key=probs.get)


def summarise(results: list[dict]) -> dict:
    ok = [r for r in results if r["out"] is not None]
    t_int = [r["item"]["intent"] for r in ok]
    p_int = [argmax_intent(r["out"]) for r in ok]
    t_pair = [(r["item"]["surface"], r["item"]["intent"]) for r in ok]
    p_pair = [(r["out"].surface, argmax_intent(r["out"])) for r in ok]
    ms = [r["ms"] for r in ok]
    return {"n": len(results), "failures": len(results) - len(ok),
            "macro_f1": macro_f1(t_int, p_int), "pair_acc": pair_accuracy(t_pair, p_pair),
            "p50": percentile(ms, 0.5), "p95": percentile(ms, 0.95),
            "per_intent": per_label_accuracy(t_int, p_int)}


def sweep(results: list[dict]) -> list[dict]:
    rows = []
    for t in THRESHOLDS:
        outcomes = []
        for r in results:
            msg = decide(r["inp"], r["out"], t)
            outcomes.append({"state": msg["state"], "intent": msg.get("intent"),
                             "true_intent": r["item"]["intent"], "ambiguous": r["item"]["ambiguous"]})
        rows.append(threshold_row(t, outcomes))
    return rows


def pct(x) -> str:
    return "n/a" if x is None else f"{100 * x:.0f}%"


def ms(x) -> str:
    return "n/a" if x is None else f"{x:.0f} ms"


def write_report(path: Path, args, items, summaries, sweeps, model_name: str, fake: bool) -> None:
    n = len(items)
    speakers = sorted({i["speaker"] for i in items})
    amb = sum(1 for i in items if i["ambiguous"])
    L = ["# Tone eval results", ""]
    if fake:
        L += ["> **DRY RUN with a fake model. These numbers mean nothing.** Run without `--fake` and with "
              "`GEMINI_API_KEY` set for real results.", ""]
    L += [f"Date: {dt.date.today().isoformat()}  ", f"Model: `{model_name}`  ",
          f"Clips: n = {n} ({amb} marked ambiguous), speakers: {len(speakers)} ({', '.join(speakers)})  ",
          "Set: self-recorded and acted by the team, not a general benchmark.", "",
          "## Setups", "", "| Setup | Inputs | Intent macro-F1 | Surface+intent pair accuracy | p50 | p95 | Failures |",
          "| --- | --- | --- | --- | --- | --- | --- |"]
    for k in args.setups:
        s = summaries[k]
        L.append(f"| {k} | {SETUPS[k][0]} | {s['macro_f1']:.2f} | {pct(s['pair_acc'])} | {ms(s['p50'])} | "
                 f"{ms(s['p95'])} | {s['failures']}/{s['n']} |")
    best = "B" if "B" in sweeps else args.setups[0]
    L += ["", f"## Threshold sweep (setup {best})", "",
          "| Threshold | Chips shown | Chip precision | Wrong chips | Correct-silence rate (ambiguous clips) |",
          "| --- | --- | --- | --- | --- |"]
    for r in sweeps[best]:
        L.append(f"| {r['threshold']:.2f} | {r['chips']}/{n} | {pct(r['chip_precision'])} | {r['wrong_chips']} | "
                 f"{pct(r['correct_silence'])} |")
    pick = pick_threshold(sweeps[best], args.target_precision)
    L.append("")
    if pick:
        L.append(f"**Recommended threshold: {pick['threshold']:.2f}** - shows {pick['chips']}/{n} chips with "
                 f"{pct(pick['chip_precision'])} precision (target {pct(args.target_precision)}). "
                 f"Set `LEHJA_TONE_THRESHOLD={pick['threshold']:.2f}`.")
    else:
        L.append(f"**No threshold reached {pct(args.target_precision)} chip precision.** Keep tags rare: raise the "
                 "threshold, or ship cues-only and say so.")
    L += ["", f"## Per-intent accuracy (setup {best}, argmax, no threshold)", "", "| Intent | Correct | Clips |",
          "| --- | --- | --- |"]
    for lab, (right, total) in summaries[best]["per_intent"].items():
        L.append(f"| {lab} | {right} | {total} |")
    L += ["", "Notes: baseline per speaker is built from that speaker's other clips (leave one out); "
              "report n and the date with any number quoted.", ""]
    path.write_text("\n".join(L), encoding="utf-8")


async def amain(args) -> int:
    rows = read_labels(Path(args.labels))
    items = build_inputs(rows, Path(args.clips))
    if args.fake:
        model, name = FakeModel({r["text"]: r for r in rows}), "fake"
    else:
        key = os.environ.get("GEMINI_API_KEY", "").strip()
        if not key:
            sys.exit("Set GEMINI_API_KEY (or use --fake to test the harness without keys).")
        name = os.environ.get("LEHJA_TONE_MODEL", "gemini-3.5-flash-lite")
        model = GeminiToneModel(key, name, timeout_s=15)
    summaries, sweeps = {}, {}
    for k in args.setups:
        print(f"setup {k}: {SETUPS[k][0]} ...")
        res = await run_setup(model, items, SETUPS[k][1])
        summaries[k], sweeps[k] = summarise(res), sweep(res)
        s = summaries[k]
        print(f"  macro-F1 {s['macro_f1']:.2f}  pair {pct(s['pair_acc'])}  p50 {ms(s['p50'])}  "
              f"p95 {ms(s['p95'])}  failures {s['failures']}")
    write_report(Path(args.out), args, items, summaries, sweeps, name, args.fake)
    print(f"wrote {args.out}")
    return 0


def parse(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--clips", default=str(HERE / "clips"))
    ap.add_argument("--labels", default=str(HERE / "labels.csv"))
    ap.add_argument("--out", default=str(HERE / "results.md"))
    ap.add_argument("--setups", default="A,B,C", type=lambda s: [x.strip().upper() for x in s.split(",")])
    ap.add_argument("--target-precision", type=float, default=0.85)
    ap.add_argument("--fake", action="store_true", help="use a fake model (no keys); numbers are meaningless")
    a = ap.parse_args(argv)
    bad = [s for s in a.setups if s not in SETUPS]
    if bad:
        ap.error(f"unknown setup(s): {bad}")
    return a


if __name__ == "__main__":
    sys.exit(asyncio.run(amain(parse())))
