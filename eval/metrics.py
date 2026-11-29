"""Pure metric helpers for the tone eval. No I/O, no keys."""

from __future__ import annotations

import math
from collections import Counter


def percentile(values: list[float], p: float) -> float | None:
    if not values:
        return None
    s = sorted(values)
    k = (len(s) - 1) * p
    lo, hi = math.floor(k), math.ceil(k)
    return s[lo] + (s[hi] - s[lo]) * (k - lo)


def macro_f1(y_true: list[str], y_pred: list[str]) -> float:
    """Unweighted mean F1 over every label that appears in the truth."""
    labels = sorted(set(y_true))
    if not labels:
        return 0.0
    f1s = []
    for lab in labels:
        tp = sum(1 for t, p in zip(y_true, y_pred) if t == lab and p == lab)
        fp = sum(1 for t, p in zip(y_true, y_pred) if t != lab and p == lab)
        fn = sum(1 for t, p in zip(y_true, y_pred) if t == lab and p != lab)
        prec = tp / (tp + fp) if tp + fp else 0.0
        rec = tp / (tp + fn) if tp + fn else 0.0
        f1s.append(2 * prec * rec / (prec + rec) if prec + rec else 0.0)
    return sum(f1s) / len(f1s)


def pair_accuracy(true_pairs: list[tuple[str, str]], pred_pairs: list[tuple[str, str]]) -> float:
    """Share of clips where BOTH surface and intent are right."""
    if not true_pairs:
        return 0.0
    return sum(1 for t, p in zip(true_pairs, pred_pairs) if t == p) / len(true_pairs)


def per_label_accuracy(y_true: list[str], y_pred: list[str]) -> dict[str, tuple[int, int]]:
    """label -> (correct, total)."""
    total = Counter(y_true)
    right = Counter(t for t, p in zip(y_true, y_pred) if t == p)
    return {lab: (right[lab], total[lab]) for lab in sorted(total)}


def threshold_row(t: float, outcomes: list[dict]) -> dict:
    """outcomes: dicts with state ('chip'|'unclear'|'cues_only'), intent, true_intent, ambiguous (bool)."""
    n = len(outcomes)
    chips = [o for o in outcomes if o["state"] == "chip"]
    right = [o for o in chips if o["intent"] == o["true_intent"] and not o["ambiguous"]]
    amb = [o for o in outcomes if o["ambiguous"]]
    silent_ok = [o for o in amb if o["state"] != "chip"]
    return {
        "threshold": t,
        "chips": len(chips),
        "chip_rate": len(chips) / n if n else 0.0,
        "chip_precision": (len(right) / len(chips)) if chips else None,
        "wrong_chips": len(chips) - len(right),
        "correct_silence": (len(silent_ok) / len(amb)) if amb else None,
    }


def pick_threshold(rows: list[dict], target_precision: float = 0.85) -> dict | None:
    """Most chips shown while chip precision stays at or above the target. Precision-first."""
    ok = [r for r in rows if r["chip_precision"] is not None and r["chip_precision"] >= target_precision]
    if not ok:
        return None
    return max(ok, key=lambda r: (r["chips"], -r["threshold"]))
