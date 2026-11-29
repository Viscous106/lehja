"""The eval harness works end to end with a fake model. No keys, no real clips needed."""

from __future__ import annotations

import asyncio
import csv
import sys
import wave
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "api"))
sys.path.insert(0, str(ROOT / "eval"))

import eval_tone  # noqa: E402
from metrics import (macro_f1, pair_accuracy, percentile, per_label_accuracy, pick_threshold,  # noqa: E402
                     threshold_row)


def test_percentile():
    assert percentile([], 0.5) is None
    assert percentile([10, 20, 30, 40], 0.5) == 25
    assert percentile([1, 2, 3, 4, 5], 0.95) == 4.8


def test_macro_f1_known_values():
    assert macro_f1(["a", "b"], ["a", "b"]) == 1.0
    assert macro_f1(["a", "a", "b", "b"], ["a", "a", "a", "a"]) == (2 / 3 + 0.0) / 2  # a: P=.5 R=1 F1=2/3; b is never predicted so F1=0
    assert macro_f1([], []) == 0.0


def test_pair_accuracy_needs_both_right():
    t = [("loud", "caring"), ("flat", "sarcastic")]
    assert pair_accuracy(t, [("loud", "caring"), ("flat", "neutral")]) == 0.5


def test_per_label_accuracy():
    assert per_label_accuracy(["a", "a", "b"], ["a", "b", "b"]) == {"a": (1, 2), "b": (1, 1)}


def test_threshold_row_counts_chips_precision_and_silence():
    outs = [
        {"state": "chip", "intent": "caring", "true_intent": "caring", "ambiguous": False},
        {"state": "chip", "intent": "angry", "true_intent": "caring", "ambiguous": False},
        {"state": "chip", "intent": "caring", "true_intent": "caring", "ambiguous": True},  # chip on an unclear clip
        {"state": "unclear", "intent": "caring", "true_intent": "neutral", "ambiguous": True},
    ]
    r = threshold_row(0.6, outs)
    assert r["chips"] == 3 and r["wrong_chips"] == 2 and r["chip_precision"] == 1 / 3
    assert r["correct_silence"] == 0.5


def test_pick_threshold_is_precision_first():
    rows = [{"threshold": 0.5, "chips": 9, "chip_precision": 0.7},
            {"threshold": 0.6, "chips": 7, "chip_precision": 0.86},
            {"threshold": 0.7, "chips": 4, "chip_precision": 1.0}]
    assert pick_threshold(rows, 0.85)["threshold"] == 0.6
    assert pick_threshold(rows, 1.1) is None


def _wav(path: Path, freq: float, secs=2.0):
    t = np.arange(int(16000 * secs)) / 16000
    y = (0.3 * np.sin(2 * np.pi * freq * t) * 32767).astype("<i2")
    with wave.open(str(path), "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(16000)
        w.writeframes(y.tobytes())


def test_dry_run_writes_a_results_file(tmp_path):
    clips = tmp_path / "clips"
    clips.mkdir()
    rows = []
    labels = [("caring", "loud"), ("sarcastic", "flat"), ("angry", "loud"), ("caring", "loud"),
              ("sarcastic", "flat"), ("angry", "loud")]
    for i, (intent, surface) in enumerate(labels):
        name = f"c{i}.wav"
        _wav(clips / name, 150 + 20 * i)
        rows.append({"file": name, "speaker": "mum", "text": f"line number {i} hai", "surface": surface,
                     "intent": intent, "ambiguous": "yes" if i == 5 else "no"})
    lab = tmp_path / "labels.csv"
    with lab.open("w", newline="") as f:
        w = csv.DictWriter(f, fieldnames=list(rows[0]))
        w.writeheader()
        w.writerows(rows)
    out = tmp_path / "results.md"
    args = eval_tone.parse(["--fake", "--clips", str(clips), "--labels", str(lab), "--out", str(out)])
    assert asyncio.run(eval_tone.amain(args)) == 0
    text = out.read_text()
    assert "DRY RUN" in text and "n = 6 (1 marked ambiguous)" in text
    assert "| A |" in text and "| B |" in text and "| C |" in text
    assert "Threshold sweep" in text and "0.60" in text
