"""Voice cues on synthetic audio. No keys, no network."""

from __future__ import annotations

import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from cues import (Baseline, Cues, Measure, measure, surface_from_cues, trim_pcm)  # noqa: E402

SR = 16_000


def tone(freq: float, secs: float, amp: float, lead: float = 0.0, tail: float = 0.0) -> bytes:
    t = np.arange(int(SR * secs)) / SR
    y = amp * np.sin(2 * np.pi * freq * t) * (0.7 + 0.3 * np.sin(2 * np.pi * 4 * t))
    y = np.concatenate([np.zeros(int(SR * lead)), y, np.zeros(int(SR * tail))])
    return (np.clip(y, -1, 1) * 32767).astype("<i2").tobytes()


def test_silence_has_no_speech():
    m = measure(b"\x00\x00" * SR, words=3)
    assert m.voiced_s == 0 and m.loud_db is None and m.pitch_hz is None


def test_leading_and_trailing_silence_is_trimmed():
    m = measure(tone(180, 2.0, 0.3, lead=0.5, tail=0.5), words=6)
    assert 1.8 < m.voiced_s < 2.2
    assert m.rate_wps is not None and 2.7 < m.rate_wps < 3.4


def test_pitch_is_close_to_the_tone():
    m = measure(tone(200, 1.5, 0.3), words=4)
    assert m.pitch_hz is not None and abs(m.pitch_hz - 200) < 12


def test_louder_sentence_has_higher_loudness():
    quiet = measure(tone(180, 1.5, 0.05), 4)
    loud = measure(tone(180, 1.5, 0.5), 4)
    assert loud.loud_db - quiet.loud_db > 15


def test_baseline_not_ready_until_enough_voice_heard():
    b = Baseline()
    assert not b.ready
    for _ in range(3):
        b.update(Measure(5.0, -20.0, 180.0, 3.0))
    assert not b.ready  # 15 s of voice
    for _ in range(3):
        b.update(Measure(5.0, -20.0, 180.0, 3.0))
    assert b.ready  # 30 s


def test_z_scores_use_only_earlier_sentences():
    b = Baseline()
    for x in (-20.0, -21.0, -19.0, -20.5):
        b.update(Measure(2.0, x, 180.0, 3.0))
    c = b.score(Measure(2.0, -8.0, 180.0, 3.0))
    assert c.loud_z is not None and c.loud_z > 3  # much louder than this speaker's usual
    assert abs(c.pitch_z) < 0.5  # pitch unchanged (std floored, so not exploding)
    assert len(b.loud) == 4  # scoring does not add the sentence by itself


def test_no_z_without_history():
    c = Baseline().score(Measure(2.0, -10.0, 200.0, 3.0))
    assert c.loud_z is None and c.pitch_z is None and c.rate_z is None


def test_surface_words_from_cues():
    assert surface_from_cues(Cues(1.9, 0, 0)) == "loud"
    assert surface_from_cues(Cues(-1.5, 0, 0)) == "soft"
    assert surface_from_cues(Cues(0, 0, 1.4)) == "fast"
    assert surface_from_cues(Cues(0.2, None, None)) == "neutral"
    assert surface_from_cues(Cues(None, None, None)) == "neutral"


def test_cues_serialise_rounded():
    assert Cues(1.2345, None, -0.5).as_dict() == {"loud_z": 1.23, "pitch_z": None, "rate_z": -0.5}


def test_trim_removes_long_silence_but_keeps_the_sentence():
    pcm = tone(180, 1.5, 0.3, lead=8.0, tail=3.0)  # 12.5 s buffer, 1.5 s of speech
    out = trim_pcm(pcm)
    secs = len(out) / 2 / SR
    assert 1.9 < secs < 2.3  # speech plus a 0.3 s pad each side
    assert measure(out, 4).voiced_s > 1.3


def test_trim_leaves_pure_silence_alone():
    silence = b"\x00\x00" * SR
    assert trim_pcm(silence) == silence
