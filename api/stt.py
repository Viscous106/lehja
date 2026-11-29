"""Speech relay: browser audio up to Sarvam realtime, captions back down.

Three tasks per live session (LLD-1):
  up    the WebSocket handler calls ``feed()``; frames go into a queue of 50
        that drops the OLDEST frame when full (a stalled provider never grows memory)
  send  queue -> Sarvam (base64), plus a ping while the mic is quiet or muted
        (Sarvam closes the socket after 60 s without audio)
  down  Sarvam events -> ``on_partial`` / ``on_final`` callbacks

When the provider drops, ``SttRelay.run()`` follows LLD-4:
  1003            key rejected, or out of credit/rate limit -> fall back to the demo, say why
  4000            bad parameter -> stop, no retry
  1006 / 1011 / ? retry after 1, 2, 4 s, then fall back to the demo
  1008            idle timeout -> reconnect straight away (not counted as a failure)

Nothing here logs audio or text. The Sarvam client is only created inside
``SarvamStt.connect()`` because the SDK raises when built without a key.
"""

from __future__ import annotations

import asyncio
import base64
import contextlib
import logging
import time
from collections import deque
from contextlib import asynccontextmanager
from dataclasses import dataclass
from typing import AsyncIterator, Awaitable, Callable, Protocol

log = logging.getLogger("lehja.stt")

FRAME_BYTES = 3200  # 100 ms of 16 kHz mono PCM16. Sarvam rejects frames over 500 ms.
QUEUE_MAX = 50
PING_AFTER_S = 15.0  # no audio sent for this long -> ping
BACKOFF_S = (1.0, 2.0, 4.0)
HEALTHY_S = 10.0  # a connection that lasted this long was working: the next drop starts a fresh outage

# Sarvam error.code -> the close code it corresponds to.
ERROR_CODE_TO_CLOSE = {"invalid_subscription_key": 1003, "invalid_model": 4000, "invalid_request": 4000,
                       "inactivity_timeout": 1008}


@dataclass
class SttPartial:
    text: str


@dataclass
class SttFinal:
    text: str


class SttClosed(Exception):
    """The provider connection ended. ``code`` is the WebSocket close code, or None if unknown."""

    def __init__(self, code: int | None):
        super().__init__(f"stt closed: {code}")
        self.code = code


class SttConnection(Protocol):
    async def send_audio(self, pcm: bytes) -> None: ...
    async def ping(self) -> None: ...
    async def end(self) -> None: ...
    def events(self) -> AsyncIterator[SttPartial | SttFinal]: ...


SttFactory = Callable[[], "contextlib.AbstractAsyncContextManager[SttConnection]"]


class DropOldestQueue:
    """Bounded audio queue. Full -> the oldest frame is dropped, never the newest."""

    def __init__(self, maxsize: int = QUEUE_MAX):
        self._q: deque[bytes] = deque()
        self.maxsize = maxsize
        self.dropped = 0
        self.closed = False
        self._ready = asyncio.Event()

    def put(self, frame: bytes) -> None:
        if len(self._q) >= self.maxsize:
            self._q.popleft()
            self.dropped += 1
        self._q.append(frame)
        self._ready.set()

    async def get(self, timeout: float | None = None) -> bytes | None:
        """Next frame, or None if nothing arrived within ``timeout``."""
        while not self._q:
            if self.closed:
                return None
            self._ready.clear()
            try:
                await asyncio.wait_for(self._ready.wait(), timeout)
            except asyncio.TimeoutError:
                return None
        frame = self._q.popleft()
        return frame

    def close(self) -> None:
        self.closed = True
        self._ready.set()

    def __len__(self) -> int:
        return len(self._q)


def split_frames(pcm: bytes, size: int = FRAME_BYTES) -> list[bytes]:
    pcm = pcm[: len(pcm) - (len(pcm) % 2)]
    return [pcm[i:i + size] for i in range(0, len(pcm), size)] if pcm else []


# --------------------------------------------------------------- relay


class SttRelay:
    """Runs one live captioning session against any ``SttFactory``."""

    def __init__(self, factory: SttFactory,
                 on_partial: Callable[[str], Awaitable[None]],
                 on_final: Callable[[str], Awaitable[None]],
                 on_fallback: Callable[[str, str], Awaitable[None]],
                 on_stop_error: Callable[[str, str], Awaitable[None]],
                 sleep: Callable[[float], Awaitable[None]] = asyncio.sleep,
                 clock: Callable[[], float] = time.monotonic,
                 ping_after_s: float = PING_AFTER_S,
                 flush_wait_s: float = 1.0):
        self.factory = factory
        self.on_partial, self.on_final = on_partial, on_final
        self.on_fallback, self.on_stop_error = on_fallback, on_stop_error
        self.sleep, self.clock, self.ping_after_s = sleep, clock, ping_after_s
        self.flush_wait_s = flush_wait_s  # how long to wait for Sarvam's last sentence after 'end'
        self.queue = DropOldestQueue()
        self.stopping = False
        self.outcome = "running"
        self.pings = 0
        self.connects = 0
        self._task: asyncio.Task | None = None

    # -- up: called by the browser socket handler
    def feed(self, pcm: bytes) -> None:
        for frame in split_frames(pcm):
            self.queue.put(frame)

    def start(self) -> None:
        self._task = asyncio.create_task(self.run())

    async def stop(self) -> None:
        self.stopping = True
        self.queue.close()
        if self._task:
            try:
                await asyncio.wait_for(asyncio.shield(self._task), 2.0)
            except (asyncio.TimeoutError, asyncio.CancelledError):
                self._task.cancel()
                with contextlib.suppress(asyncio.CancelledError, Exception):
                    await self._task
            except Exception as exc:  # run() died (e.g. the browser socket closed mid-callback)
                log.warning("stt relay ended with %s", type(exc).__name__)

    async def run(self) -> str:
        failures = 0
        while not self.stopping:
            began = self.clock()
            try:
                async with self.factory() as conn:
                    self.connects += 1
                    await self._session(conn)
                if self.stopping:
                    break
                raise SttClosed(None)  # provider ended the stream on its own
            except SttClosed as closed:
                code = closed.code
            except asyncio.CancelledError:
                raise
            except Exception as exc:  # SDK or network error: treat as an abnormal close
                log.warning("stt error: %s", type(exc).__name__)
                code = 1006

            if self.stopping:
                break
            # Count failures per outage, not per session: a long healthy stretch resets them.
            healthy = self.clock() - began >= HEALTHY_S
            if healthy:
                failures = 0
            if code == 1003:
                await self.on_fallback("stt_key_rejected",
                                       "The speech key was rejected or is out of credit. Showing the demo instead.")
                self.outcome = "demo"
                return self.outcome
            if code == 4000:
                await self.on_stop_error("stt_bad_request",
                                         "Speech settings were rejected by the provider. Captions stopped.")
                self.outcome = "stopped"
                return self.outcome
            if code == 1008:
                # Idle timeout: reconnect, not a failure. If it closes again right away,
                # wait a moment so a misbehaving provider can't cause a tight reconnect loop.
                if not healthy:
                    await self.sleep(BACKOFF_S[0])
                continue
            if failures >= len(BACKOFF_S):
                await self.on_fallback("stt_unavailable",
                                       "Live captions are not reachable right now. Showing the demo instead.")
                self.outcome = "demo"
                return self.outcome
            await self.sleep(BACKOFF_S[failures])
            failures += 1
        self.outcome = "stopped"
        return self.outcome

    async def _session(self, conn: SttConnection) -> None:
        send = asyncio.create_task(self._send(conn))
        down = asyncio.create_task(self._down(conn))
        try:
            done, _ = await asyncio.wait({send, down}, return_when=asyncio.FIRST_COMPLETED)
            for t in done:
                t.result()  # re-raise SttClosed / errors from either task
            if self.stopping:
                # Tell Sarvam we are done, then give it a moment to flush the last sentence.
                with contextlib.suppress(Exception):
                    await conn.end()
                with contextlib.suppress(asyncio.TimeoutError, SttClosed):
                    await asyncio.wait_for(asyncio.shield(down), self.flush_wait_s)
        finally:
            for t in (send, down):
                t.cancel()
            for t in (send, down):
                with contextlib.suppress(asyncio.CancelledError, Exception):
                    await t

    async def _send(self, conn: SttConnection) -> None:
        last_sent = self.clock()
        while not self.stopping:
            frame = await self.queue.get(timeout=self.ping_after_s)
            if self.stopping:
                return
            if frame is not None:
                await conn.send_audio(frame)
                last_sent = self.clock()
            elif self.clock() - last_sent >= self.ping_after_s:
                await conn.ping()  # mic is muted or quiet: keep Sarvam from closing at 60 s
                self.pings += 1
                last_sent = self.clock()

    async def _down(self, conn: SttConnection) -> None:
        async for event in conn.events():
            if isinstance(event, SttPartial):
                await self.on_partial(event.text)
            else:
                await self.on_final(event.text)


# --------------------------------------------------------------- Sarvam


def close_code_of(exc: BaseException) -> int | None:
    code = getattr(exc, "code", None)
    if isinstance(code, int):
        return code
    rcvd = getattr(exc, "rcvd", None)
    return getattr(rcvd, "code", None)


def closed_from_exception(exc: BaseException) -> SttClosed:
    """Map a websocket/SDK exception to an SttClosed with the right code."""
    code = close_code_of(exc)
    if code is None:
        status = getattr(getattr(exc, "response", None), "status_code", None) or getattr(exc, "status_code", None)
        if status in (401, 403, 429):
            code = 1003
    return SttClosed(code if code is not None else 1006)


class _SarvamConn:
    def __init__(self, ws):
        self.ws = ws

    async def send_audio(self, pcm: bytes) -> None:
        from sarvamai import RealtimeAudioInput

        await self.ws.send_realtime_audio_input(RealtimeAudioInput(audio=base64.b64encode(pcm).decode()))

    async def ping(self) -> None:
        from sarvamai import RealtimePing

        await self.ws.send_realtime_ping(RealtimePing())

    async def end(self) -> None:
        from sarvamai import RealtimeEnd

        await self.ws.send_realtime_end(RealtimeEnd())

    async def events(self) -> AsyncIterator[SttPartial | SttFinal]:
        try:
            async for m in self.ws:
                kind = getattr(m, "event", None)
                if kind == "transcript.partial":
                    if m.text:
                        yield SttPartial(m.text)
                elif kind == "transcript.final":
                    yield SttFinal(m.text or "")
                elif kind == "error":
                    log.warning("sarvam error code=%s fatal=%s", m.code, m.is_fatal)
                    if m.is_fatal:
                        code = ERROR_CODE_TO_CLOSE.get(m.code)
                        if code is None:
                            # Quota and rate-limit errors have no documented code, only an HTTP status.
                            code = 1003 if getattr(m, "status_code", None) in (401, 403, 429) else 1011
                        raise SttClosed(code)
                # session.begin, vad.*, pong, config.updated, session.end: nothing to do
        except SttClosed:
            raise
        except Exception as exc:
            raise closed_from_exception(exc)


class SarvamStt:
    """Factory for real Sarvam realtime connections (saaras:v4, codemix, Hindi, 16 kHz)."""

    def __init__(self, api_key: str, language: str = "hi-IN", mode: str = "codemix",
                 silence_ms: int = 500, model: str = "saaras:v4"):
        self.api_key, self.language, self.mode = api_key, language, mode
        self.silence_ms, self.model = silence_ms, model

    @asynccontextmanager
    async def __call__(self):
        from sarvamai import AsyncSarvamAI  # lazy: the SDK raises without a key

        client = AsyncSarvamAI(api_subscription_key=self.api_key)
        try:
            cm = client.speech_to_text_realtime_streaming.connect(
                language_code=self.language, model=self.model, mode=self.mode, stream_type="fast",
                endpointing="vad", encoding="linear16", sample_rate="16000",
                silence_duration_ms=str(self.silence_ms))
            ws = await cm.__aenter__()
        except Exception as exc:
            raise closed_from_exception(exc)
        try:
            yield _SarvamConn(ws)
        finally:
            with contextlib.suppress(Exception):
                await cm.__aexit__(None, None, None)
