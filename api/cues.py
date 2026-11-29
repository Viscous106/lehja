"""Voice cues: how loud, how high and how fast a sentence was, measured against
the same speaker's own recent sentences (z-scores).

Pure numbers, no network, no keys. Heavy work (librosa pitch tracking) runs in
a worker thread so it never blocks the event loop. The first librosa call
compiles numba code and takes seconds, so ``warm_up()`` runs once at boot.
"""

from __future__ import annotations

import math
from collections import deque
from dataclasses import dataclass, field

import numpy as np

SAMPLE_RATE = 16_000
FRAME = 320  # 20 ms
MIN_STD = {"loud": 2.0, "pitch": 12.0, "rate": 0.6}  # floors so tiny spreads do not explode z
BASELINE_SENTENCES = 20
BASELINE_SECONDS = 30.0  # voiced seconds needed before cues are compared to a baseline


def pcm16_to_float(pcm: bytes) -> np.ndarray:
    if len(pcm) % 2:
        pcm = pcm[:-1]
    return np.frombuffer(pcm, dtype="<i2").astype(np.float32) / 32768.0


def frame_db(y: np.ndarray) -> np.ndarray:
    n = len(y) // FRAME
    if n == 0:
        return np.zeros(0, dtype=np.float32)
    frames = y[: n * FRAME].reshape(n, FRAME)
    rms = np.sqrt(np.mean(frames**2, axis=1) + 1e-12)
    return 20.0 * np.log10(rms)


def voiced_mask(db: np.ndarray) -> np.ndarray:
    """Frames that hold speech: within 25 dB of the loudest frame and above a floor."""
    if db.size == 0:
        return np.zeros(0, dtype=bool)
    return (db > db.max() - 25.0) & (db > -55.0)


def trim_bounds(mask: np.ndarray) -> tuple[int, int]:
    """First and last voiced frame (exclusive end). (0, 0) if there is no speech."""
    idx = np.flatnonzero(mask)
    if idx.size == 0:
        return 0, 0
    return int(idx[0]), int(idx[-1]) + 1


def trim_pcm(pcm: bytes, pad_s: float = 0.3) -> bytes:
    """Cut leading and trailing silence (keeping a short pad) so the model gets just the sentence.

    The live buffer holds everything since the last final caption, which can include a long quiet gap."""
    y = pcm16_to_float(pcm)
    lo, hi = trim_bounds(voiced_mask(frame_db(y)))
    if hi <= lo:
        return pcm
    pad = int(pad_s * SAMPLE_RATE / FRAME)
    start, end = max(0, lo - pad) * FRAME, min(len(y) // FRAME, hi + pad) * FRAME
    return pcm[start * 2:end * 2]


@dataclass
class Measure:
    """Raw numbers for one sentence, before comparing to a baseline."""

    voiced_s: float  # seconds of speech without leading/trailing silence
    loud_db: float | None
    pitch_hz: float | None
    rate_wps: float | None  # words per voiced second


def _pitch_hz(y: np.ndarray) -> float | None:
    import librosa  # imported lazily: heavy, and keeps keyless unit tests fast

    if len(y) < SAMPLE_RATE * 0.3:
        return None
    f0, voiced, _ = librosa.pyin(y, fmin=65, fmax=500, sr=SAMPLE_RATE, frame_length=1024, hop_length=320)
    f0 = f0[voiced & ~np.isnan(f0)]
    if f0.size < 5:
        return None
    return float(np.median(f0))


def measure(pcm: bytes, words: int) -> Measure:
    """Measure one sentence. CPU-bound: call from a worker thread."""
    y = pcm16_to_float(pcm)
    db = frame_db(y)
    mask = voiced_mask(db)
    lo, hi = trim_bounds(mask)
    if hi <= lo:
        return Measure(0.0, None, None, None)
    voiced_s = (hi - lo) * FRAME / SAMPLE_RATE
    loud = float(np.mean(db[lo:hi][mask[lo:hi]]))
    core = y[lo * FRAME : hi * FRAME]
    pitch = _pitch_hz(core)
    rate = (words / voiced_s) if (voiced_s > 0 and words > 0) else None
    return Measure(voiced_s, loud, pitch, rate)


@dataclass
class Cues:
    loud_z: float | None
    pitch_z: float | None
    rate_z: float | None

    def as_dict(self) -> dict:
        return {k: (None if v is None else round(v, 2)) for k, v in
                (("loud_z", self.loud_z), ("pitch_z", self.pitch_z), ("rate_z", self.rate_z))}


@dataclass
class Baseline:
    """One speaker's rolling baseline. Z-scores use the sentences seen BEFORE this one."""

    loud: deque = field(default_factory=lambda: deque(maxlen=BASELINE_SENTENCES))
    pitch: deque = field(default_factory=lambda: deque(maxlen=BASELINE_SENTENCES))
    rate: deque = field(default_factory=lambda: deque(maxlen=BASELINE_SENTENCES))
    voiced_s: float = 0.0

    @property
    def ready(self) -> bool:
        """Enough of this voice has been heard to compare against it."""
        return self.voiced_s >= BASELINE_SECONDS and len(self.loud) >= 3

    def _z(self, values: deque, x: float | None, floor: float) -> float | None:
        if x is None or len(values) < 3:
            return None
        arr = np.asarray(values, dtype=np.float64)
        std = max(float(arr.std()), floor)
        return float((x - arr.mean()) / std)

    def score(self, m: Measure) -> Cues:
        return Cues(self._z(self.loud, m.loud_db, MIN_STD["loud"]),
                    self._z(self.pitch, m.pitch_hz, MIN_STD["pitch"]),
                    self._z(self.rate, m.rate_wps, MIN_STD["rate"]))

    def update(self, m: Measure) -> None:
        if m.voiced_s <= 0:
            return
        self.voiced_s += m.voiced_s
        for dq, x in ((self.loud, m.loud_db), (self.pitch, m.pitch_hz), (self.rate, m.rate_wps)):
            if x is not None and not math.isnan(x):
                dq.append(x)


def surface_from_cues(c: Cues) -> str:
    """Plain 'how it sounded' word from numbers alone (used when we cannot judge meaning)."""
    if c.loud_z is not None and c.loud_z >= 1.0:
        return "loud"
    if c.loud_z is not None and c.loud_z <= -1.0:
        return "soft"
    if c.rate_z is not None and c.rate_z >= 1.0:
        return "fast"
    return "neutral"


def warm_up() -> float:
    """Trigger numba compilation once. Returns seconds taken. Safe to call from a thread."""
    import time

    t0 = time.monotonic()
    try:
        t = np.arange(SAMPLE_RATE) / SAMPLE_RATE
        y = (0.2 * np.sin(2 * np.pi * 150 * t) * 32767).astype("<i2").tobytes()
        measure(y, 2)
    except Exception:  # warm-up must never stop the server
        pass
    return time.monotonic() - t0
