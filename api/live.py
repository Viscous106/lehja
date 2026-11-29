"""One live captioning session: mic audio in, captions and tone tags out.

Captions never wait for tone: ``caption_final`` is sent first, then a separate task
measures voice cues and asks the tone model, and the ``tone`` message follows with
the same ``id``. Audio and caption text live only in memory for the session.
"""

from __future__ import annotations

import asyncio
import contextlib
import logging
import re
import time
from collections import deque
from difflib import SequenceMatcher
from typing import Awaitable, Callable

import cues as cues_mod
from stt import SttFactory, SttRelay
from tone import ToneInput, ToneJob, decide, pcm_to_wav

log = logging.getLogger("lehja.live")

BYTES_PER_SECOND = 32_000  # 16 kHz mono PCM16
RING_MAX_SECONDS = 30
MAX_TONE_JOBS = 4  # pending tone jobs per session before new lines skip the model
UNSTABLE_BELOW = 0.45  # final vs partial similarity under this -> speech was unclear

_DEVANAGARI_WORD = re.compile(r"[ऀ-ॿ]+")


def is_unstable(partial: str, final: str, threshold: float = UNSTABLE_BELOW) -> bool:
    """Did the final text differ a lot from the last partial?

    Sarvam gives no word confidence, so this is our proxy (LLD-4). With ``mode=codemix``
    the final may be written in mixed script while the partial is plain Devanagari, so we
    compare only the Devanagari words, and skip the check when either side has too few.
    """
    a, b = _DEVANAGARI_WORD.findall(partial), _DEVANAGARI_WORD.findall(final)
    if not partial.strip() or len(a) < 2 or len(b) < 2:
        return False
    return SequenceMatcher(None, a, b).ratio() < threshold


class Sender:
    """What a LiveSession needs from the browser socket."""

    send: Callable[[dict], Awaitable[None]]
    error: Callable[[str, str], Awaitable[None]]


class LiveSession:
    def __init__(self, conn, stt_factory: SttFactory, tone_job: ToneJob,
                 on_fallback: Callable[[str, str], Awaitable[None]],
                 relay_kwargs: dict | None = None, clock: Callable[[], float] = time.monotonic):
        self.conn = conn  # needs: send(dict), error(code, message), next_id
        self.tone_job = tone_job
        self.clock = clock
        self.t0 = clock()
        self.ring = bytearray()
        self.baseline = cues_mod.Baseline()
        self.history: deque[tuple[str, str]] = deque(maxlen=3)
        self.last_partial = ""
        self._cue_lock = asyncio.Lock()  # cue measurement runs one at a time so the baseline stays in order
        self._tone_tasks: set[asyncio.Task] = set()
        self._on_fallback = on_fallback
        self.relay = SttRelay(stt_factory, self._partial, self._final, self._fallback,
                              self.conn.error, **(relay_kwargs or {}))

    # -- lifecycle
    def start(self) -> None:
        self.relay.start()

    async def stop(self) -> None:
        try:
            await self.relay.stop()
        finally:
            for t in list(self._tone_tasks):
                t.cancel()
            for t in list(self._tone_tasks):
                with contextlib.suppress(asyncio.CancelledError, Exception):
                    await t

    def feed(self, pcm: bytes) -> None:
        self.ring += pcm
        cap = RING_MAX_SECONDS * BYTES_PER_SECOND
        if len(self.ring) > cap:
            del self.ring[: len(self.ring) - cap]
        self.relay.feed(pcm)

    def _ts(self) -> float:
        return round(self.clock() - self.t0, 2)

    # -- down: provider events
    async def _partial(self, text: str) -> None:
        if text == self.last_partial:
            return  # the provider often repeats a partial word for word; skip the resend
        self.last_partial = text
        await self.conn.send({"t": "caption_partial", "text": text, "ts": self._ts()})

    async def _final(self, text: str) -> None:
        pcm = bytes(self.ring)
        self.ring.clear()
        partial, self.last_partial = self.last_partial, ""
        if not text.strip():
            return
        unstable = is_unstable(partial, text)
        cid = self.conn.next_id
        self.conn.next_id += 1
        # Caption first. The tone task is created after this send, never before.
        await self.conn.send({"t": "caption_final", "id": cid, "text": text, "unstable": unstable,
                              "ts": self._ts()})
        # Each pending tone job holds up to 30 s of audio. If the model falls behind,
        # later lines skip it and get a cues-only tag instead of piling up memory.
        skip_model = len(self._tone_tasks) >= MAX_TONE_JOBS
        task = asyncio.create_task(self._tone(cid, text, pcm, unstable, skip_model))
        self._tone_tasks.add(task)
        task.add_done_callback(self._tone_tasks.discard)

    async def _fallback(self, code: str, message: str) -> None:
        await self._on_fallback(code, message)

    # -- tone path (runs beside the captions)
    async def _tone(self, cid: int, text: str, pcm: bytes, unstable: bool, skip_model: bool = False) -> None:
        try:
            async with self._cue_lock:
                m = await asyncio.to_thread(cues_mod.measure, pcm, len(text.split()))
                ready = self.baseline.ready
                c = self.baseline.score(m)
                self.baseline.update(m)
            inp = ToneInput(text=text, wav=pcm_to_wav(cues_mod.trim_pcm(pcm)) if m.voiced_s > 0 else b"", voiced_s=m.voiced_s,
                            cues=c, baseline_ready=ready, unstable=unstable, history=list(self.history))
            msg = decide(inp, None, self.tone_job.threshold) if skip_model else await self.tone_job.run(inp)
            self.history.append((text, f"{msg.get('surface', '?')}/{msg.get('intent', 'unclear')}"))
            await self.conn.send({"t": "tone", "id": cid, **msg})
        except asyncio.CancelledError:
            raise
        except Exception as exc:  # a tone failure must never break captions
            log.warning("tone path failed: %s", type(exc).__name__)
