"""Tone gate rules (LLD-2) with fake model replies. No keys, no network."""

from __future__ import annotations

import asyncio
import sys
from pathlib import Path

import pytest
from pydantic import ValidationError

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from cues import Cues  # noqa: E402
from tone import (IntentProbs, ModelOut, ToneInput, ToneJob, agreement, build_user_prompt,  # noqa: E402
                  decide, pcm_to_wav)


def inp(**kw) -> ToneInput:
    base = dict(text="khana kha le", wav=b"", voiced_s=3.0, cues=Cues(1.9, 1.2, 0.8),
                baseline_ready=True, unstable=False, history=[])
    base.update(kw)
    return ToneInput(**base)


def out(surface="loud", **probs) -> ModelOut:
    p = IntentProbs(**probs)
    return ModelOut(surface=surface, intent_probs=p, words_vs_voice_mismatch=False, why="loud but worried")


def test_confident_and_backed_by_cues_shows_the_tag():
    m = decide(inp(), out("loud", caring=0.8, worried=0.1, neutral=0.1))
    assert m["state"] == "chip" and m["intent"] == "caring" and m["surface"] == "loud"
    assert m["conf"] == 0.8 and m["cues"]["loud_z"] == 1.9


def test_below_threshold_is_unclear_not_a_guess():
    m = decide(inp(), out("loud", caring=0.45, angry=0.4, neutral=0.15))
    assert m["state"] == "unclear" and m["conf"] == 0.45


def test_model_says_loud_but_our_numbers_say_quiet_lowers_confidence():
    quiet = Cues(-1.5, 0.0, 0.0)
    assert agreement("loud", quiet) == 0.5
    m = decide(inp(cues=quiet), out("loud", caring=0.9, neutral=0.1))
    assert m["conf"] == 0.45 and m["state"] == "unclear"


def test_loud_plus_caring_words_stays_a_chip():  # "loud + caring words = caring (fine)"
    assert decide(inp(), out("loud", caring=0.75, worried=0.25))["intent"] == "caring"


def test_flat_voice_with_praise_is_sarcastic():  # "praise + flat voice = sarcastic (fine)"
    m = decide(inp(cues=Cues(-0.2, -0.8, -0.9)), out("flat", sarcastic=0.8, neutral=0.2))
    assert m["state"] == "chip" and m["intent"] == "sarcastic"


def test_real_anger_stays_angry_never_softened():
    m = decide(inp(), out("loud", angry=0.85, caring=0.1, neutral=0.05))
    assert m["state"] == "chip" and m["intent"] == "angry"


def test_short_sentence_gets_cues_only_and_no_meaning():
    m = decide(inp(voiced_s=1.0), out("loud", caring=0.9, neutral=0.1))
    assert m["state"] == "cues_only" and "intent" not in m and m["conf"] == 0


def test_first_seconds_of_a_voice_get_cues_only():
    m = decide(inp(baseline_ready=False), out("loud", caring=0.9, neutral=0.1))
    assert m["state"] == "cues_only"


def test_unstable_speech_gets_cues_only():
    assert decide(inp(unstable=True), out("loud", caring=0.9, neutral=0.1))["state"] == "cues_only"


def test_model_failure_gets_cues_only():
    assert decide(inp(), None)["state"] == "cues_only"


def test_all_zero_probabilities_get_cues_only():
    assert decide(inp(), out("neutral"))["state"] == "cues_only"


def test_cues_only_names_how_it_sounded_from_numbers():
    assert decide(inp(voiced_s=1.0, cues=Cues(2.0, 0, 0)), None)["surface"] == "loud"


def test_threshold_is_adjustable():
    o = out("loud", caring=0.55, neutral=0.45)
    assert decide(inp(), o, threshold=0.6)["state"] == "unclear"
    assert decide(inp(), o, threshold=0.5)["state"] == "chip"


def test_why_is_cut_to_12_words():
    o = out("loud", caring=1.0)
    o.why = " ".join(f"w{i}" for i in range(30))
    assert len(decide(inp(), o)["why"].split()) == 12


def test_prompt_has_cues_and_last_three_lines():
    p = build_user_prompt(inp(history=[("a", "x/y"), ("b", "x/y"), ("c", "x/y"), ("d", "x/y")]))
    assert "loud_z" in p and "- b ->" in p and "- d ->" in p and "- a ->" not in p


def test_wav_wrapper_is_a_valid_wav():
    import wave, io
    w = wave.open(io.BytesIO(pcm_to_wav(b"\x01\x00" * 160)))
    assert w.getframerate() == 16000 and w.getnframes() == 160


# ---- the job: a slow, broken or missing model never raises and never hangs

class FakeModel:
    def __init__(self, result=None, delay=0.0, boom=None):
        self.result, self.delay, self.boom, self.calls, self.live, self.peak = result, delay, boom, 0, 0, 0

    async def classify(self, i):
        self.calls += 1
        self.live += 1
        self.peak = max(self.peak, self.live)
        try:
            await asyncio.sleep(self.delay)
            if self.boom:
                raise self.boom
            return self.result
        finally:
            self.live -= 1


def run(coro):
    return asyncio.run(coro)


def test_job_happy_path_and_timing_callback():
    times = []
    job = ToneJob(FakeModel(out("loud", caring=0.8, neutral=0.2)), on_timing=times.append)
    assert run(job.run(inp()))["state"] == "chip" and len(times) == 1


def test_job_without_a_model_still_returns_cues_only():
    assert run(ToneJob(None).run(inp()))["state"] == "cues_only"


def test_job_timeout_falls_back_to_cues_only():
    job = ToneJob(FakeModel(out("loud", caring=1.0), delay=1.0), timeout_s=0.05)
    assert run(job.run(inp()))["state"] == "cues_only"


def test_job_swallows_any_model_error():
    job = ToneJob(FakeModel(boom=RuntimeError("quota")))
    assert run(job.run(inp()))["state"] == "cues_only"


def test_job_does_not_call_the_model_when_the_gate_would_ignore_it():
    m = FakeModel(out("loud", caring=1.0))
    run(ToneJob(m).run(inp(voiced_s=0.8)))
    run(ToneJob(m).run(inp(baseline_ready=False)))
    assert m.calls == 0


def test_job_runs_at_most_two_model_calls_at_once():
    m = FakeModel(out("loud", caring=1.0), delay=0.05)
    job = ToneJob(m, max_concurrent=2)

    async def go():
        await asyncio.gather(*(job.run(inp()) for _ in range(6)))

    run(go())
    assert m.calls == 6 and m.peak == 2


def test_nan_from_the_model_is_rejected_not_sent():
    with pytest.raises(ValidationError):
        IntentProbs(caring=float("nan"))
    p = IntentProbs.model_construct(caring=float("nan"), neutral=0.5)  # bypasses validation
    m = decide(inp(), ModelOut.model_construct(surface="loud", intent_probs=p, why=""))
    assert m["state"] == "cues_only"


def test_waiting_for_a_slot_counts_toward_the_deadline():
    async def two():
        job = ToneJob(FakeModel(out("loud", caring=1.0), delay=0.3), max_concurrent=1, timeout_s=0.4)
        t0 = asyncio.get_running_loop().time()
        a, b = await asyncio.gather(job.run(inp()), job.run(inp()))
        return a, b, asyncio.get_running_loop().time() - t0

    a, b, took = run(two())
    # The second job waits 0.3 s for the slot, then would need 0.3 s more: past its 0.4 s deadline.
    assert {a["state"], b["state"]} == {"chip", "cues_only"}
    assert took < 0.55

