"""Fake providers for tests: scripted, instant, no network."""

from __future__ import annotations

import asyncio
from contextlib import asynccontextmanager

import numpy as np

from stt import SttClosed
from tone import ModelOut


def voiced_pcm(secs: float = 2.0, freq: float = 180.0) -> bytes:
    t = np.arange(int(16000 * secs)) / 16000
    y = 0.3 * np.sin(2 * np.pi * freq * t) * (0.7 + 0.3 * np.sin(2 * np.pi * 4 * t))
    return (y * 32767).astype("<i2").tobytes()


class ScriptedConn:
    """Waits for the first audio frame, then plays its script, then stays open."""

    def __init__(self, script):
        self.script, self.sent, self.pinged, self.ended = list(script), [], 0, False
        self._got_audio = asyncio.Event()

    async def send_audio(self, pcm):
        self.sent.append(pcm)
        self._got_audio.set()

    async def ping(self):
        self.pinged += 1

    async def end(self):
        self.ended = True

    async def events(self):
        await self._got_audio.wait()
        for item in self.script:
            if isinstance(item, SttClosed):
                raise item
            await asyncio.sleep(0.01)
            yield item
        await asyncio.Event().wait()


class ScriptedStt:
    """Factory: each connect() uses the next ScriptedConn (or raises it if it is an SttClosed)."""

    def __init__(self, *plans):
        self.plans, self.connects = list(plans), 0

    def __call__(self):
        plan = self.plans[min(self.connects, len(self.plans) - 1)]
        self.connects += 1

        @asynccontextmanager
        async def cm():
            if isinstance(plan, SttClosed):
                raise plan
            yield plan

        return cm()


class FakeTone:
    def __init__(self, out: ModelOut | None = None, boom: Exception | None = None):
        self.out, self.boom, self.calls = out, boom, 0

    async def classify(self, inp):
        self.calls += 1
        if self.boom:
            raise self.boom
        return self.out


class FakeTts:
    def __init__(self, audio=b"FAKEMP3", boom=None):
        self.audio, self.boom, self.calls = audio, boom, []

    async def synth(self, text, voice):
        self.calls.append((text, voice))
        if self.boom:
            raise self.boom
        return self.audio, "audio/mpeg"
