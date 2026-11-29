"""Speech relay with a fake Sarvam connection. No keys, no network, no real waiting."""

from __future__ import annotations

import asyncio
import sys
from contextlib import asynccontextmanager
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from stt import (BACKOFF_S, DropOldestQueue, SttClosed, SttFinal, SttPartial, SttRelay,  # noqa: E402
                 close_code_of, closed_from_exception, split_frames)

FRAME = b"\x01\x00" * 1600  # 100 ms


class FakeConn:
    """Plays a script, then stays open until cancelled (like a quiet real connection)."""

    def __init__(self, script=()):
        self.script, self.sent, self.pinged, self.ended = list(script), [], 0, False

    async def send_audio(self, pcm):
        self.sent.append(pcm)

    async def ping(self):
        self.pinged += 1

    async def end(self):
        self.ended = True

    async def events(self):
        for item in self.script:
            if isinstance(item, SttClosed):
                raise item
            await asyncio.sleep(0)
            yield item
        await asyncio.Event().wait()


class FakeFactory:
    """One entry per connect: a FakeConn, or an SttClosed to raise on connect."""

    def __init__(self, *plans):
        self.plans, self.connects, self.conns = list(plans), 0, []

    def __call__(self):
        plan = self.plans[min(self.connects, len(self.plans) - 1)]
        self.connects += 1

        @asynccontextmanager
        async def cm():
            if isinstance(plan, SttClosed):
                raise plan
            self.conns.append(plan)
            yield plan

        return cm()


class Rec:
    def __init__(self):
        self.partials, self.finals, self.fallback, self.stop_err, self.sleeps = [], [], [], [], []

    async def partial(self, t):
        self.partials.append(t)

    async def final(self, t):
        self.finals.append(t)

    async def fb(self, code, msg):
        self.fallback.append((code, msg))

    async def stop(self, code, msg):
        self.stop_err.append((code, msg))

    async def sleep(self, s):
        self.sleeps.append(s)
        await asyncio.sleep(0)


def relay(factory, rec, **kw):
    return SttRelay(factory, rec.partial, rec.final, rec.fb, rec.stop, sleep=rec.sleep, flush_wait_s=0.02, **kw)


def run(coro):
    return asyncio.run(coro)


# ---- queue and framing

def test_split_into_100ms_frames_and_drop_odd_byte():
    frames = split_frames(b"\x00" * 6401)
    assert [len(f) for f in frames] == [3200, 3200]
    assert split_frames(b"") == []


def test_queue_of_50_drops_the_oldest():
    async def go():
        q = DropOldestQueue(50)
        for i in range(60):
            q.put(bytes([i]))
        assert q.dropped == 10 and len(q) == 50
        assert await q.get() == bytes([10])  # 0..9 are gone; newest kept

    run(go())


def test_queue_get_times_out_with_none_and_close_wakes_it():
    async def go():
        q = DropOldestQueue()
        assert await q.get(timeout=0.01) is None
        q.close()
        assert await q.get(timeout=5) is None

    run(go())


# ---- happy path

def test_audio_goes_up_and_captions_come_down():
    rec = Rec()
    conn = FakeConn([SttPartial("aa"), SttPartial("aa gaye"), SttFinal("आ गए बेटा")])
    r = relay(FakeFactory(conn), rec)

    async def go():
        r.start()
        r.feed(FRAME * 3)
        await asyncio.sleep(0.05)
        await r.stop()

    run(go())
    assert rec.partials == ["aa", "aa gaye"] and rec.finals == ["आ गए बेटा"]
    assert b"".join(conn.sent) == FRAME * 3 and conn.ended is True
    assert r.outcome == "stopped" and not rec.fallback


def test_oldest_frames_dropped_when_provider_is_slow_to_start():
    rec = Rec()
    conn = FakeConn()
    r = relay(FakeFactory(conn), rec)
    for i in range(60):
        r.feed(bytes([i, 0]) * 1600)  # 60 distinct frames queued before the first connect

    async def go():
        r.start()
        await asyncio.sleep(0.05)
        await r.stop()

    run(go())
    assert r.queue.dropped == 10 and len(conn.sent) == 50 and conn.sent[0][0] == 10


# ---- LLD-4: what to do when Sarvam drops

def test_1003_falls_back_to_demo_without_retry():
    rec = Rec()
    f = FakeFactory(FakeConn([SttClosed(1003)]))
    out = run(relay(f, rec).run())
    assert out == "demo" and f.connects == 1 and rec.sleeps == []
    assert rec.fallback[0][0] == "stt_key_rejected"


def test_1003_on_handshake_also_falls_back():
    rec = Rec()
    out = run(relay(FakeFactory(SttClosed(1003)), rec).run())
    assert out == "demo" and rec.fallback[0][0] == "stt_key_rejected"


def test_4000_stops_and_never_retries():
    rec = Rec()
    f = FakeFactory(FakeConn([SttClosed(4000)]))
    out = run(relay(f, rec).run())
    assert out == "stopped" and f.connects == 1 and rec.sleeps == [] and not rec.fallback
    assert rec.stop_err[0][0] == "stt_bad_request"


def test_1006_retries_after_1_2_4_seconds_then_falls_back_to_demo():
    rec = Rec()
    f = FakeFactory(FakeConn([SttClosed(1006)]))
    out = run(relay(f, rec).run())
    assert rec.sleeps == list(BACKOFF_S) == [1.0, 2.0, 4.0]
    assert f.connects == 4 and out == "demo" and rec.fallback[0][0] == "stt_unavailable"


def test_1011_retry_can_recover():
    rec = Rec()
    good = FakeConn([SttFinal("theek hai")])
    f = FakeFactory(FakeConn([SttClosed(1011)]), good)
    r = relay(f, rec)

    async def go():
        r.start()
        await asyncio.sleep(0.05)
        await r.stop()

    run(go())
    assert rec.sleeps == [1.0] and rec.finals == ["theek hai"] and not rec.fallback


def test_unknown_close_and_surprise_exception_are_retried():
    rec = Rec()
    f = FakeFactory(FakeConn([SttClosed(None)]))
    assert run(relay(f, rec).run()) == "demo" and f.connects == 4
    rec2 = Rec()

    class Boom(FakeConn):
        async def events(self):
            raise RuntimeError("socket exploded")
            yield

    assert run(relay(FakeFactory(Boom()), rec2).run()) == "demo" and rec2.sleeps == [1.0, 2.0, 4.0]


def minute_clock():
    """Each reading is 61 s later: every connection looks like it ran past Sarvam's 60 s idle limit."""
    t = [0.0]

    def clock():
        t[0] += 61.0
        return t[0]
    return clock


def test_1008_idle_timeout_reconnects_without_backoff_or_failure_count():
    rec = Rec()
    f = FakeFactory(FakeConn([SttClosed(1008)]), FakeConn([SttClosed(1008)]), FakeConn([SttFinal("ok")]))
    r = relay(f, rec, clock=minute_clock())

    async def go():
        r.start()
        await asyncio.sleep(0.05)
        await r.stop()

    run(go())
    assert f.connects == 3 and rec.sleeps == [] and rec.finals == ["ok"]


def test_1008_right_after_connecting_waits_instead_of_spinning():
    rec = Rec()
    f = FakeFactory(FakeConn([SttClosed(1008)]), FakeConn([SttClosed(1008)]), FakeConn([SttFinal("ok")]))
    r = relay(f, rec)  # real clock: each connection closes at once

    async def go():
        r.start()
        await asyncio.sleep(0.05)
        await r.stop()

    run(go())
    assert f.connects == 3 and rec.sleeps == [1.0, 1.0] and rec.fallback == []


def test_a_long_healthy_connection_resets_the_retry_count():
    rec = Rec()
    # Three drops, but each after a long working stretch: never falls back to the demo.
    f = FakeFactory(*[FakeConn([SttClosed(1011)]) for _ in range(5)], FakeConn([SttFinal("still live")]))
    r = relay(f, rec, clock=minute_clock())

    async def go():
        r.start()
        await asyncio.sleep(0.1)
        await r.stop()

    run(go())
    assert rec.fallback == [] and rec.sleeps == [1.0] * 5 and rec.finals == ["still live"]


# ---- keep-alive while the mic is muted

def test_pings_while_no_audio_is_sent():
    rec = Rec()
    conn = FakeConn()
    r = relay(FakeFactory(conn), rec, ping_after_s=0.03)

    async def go():
        r.start()
        await asyncio.sleep(0.15)
        await r.stop()

    run(go())
    assert conn.pinged >= 2 and r.pings >= 2


def test_no_ping_while_audio_is_flowing():
    rec = Rec()
    conn = FakeConn()
    r = relay(FakeFactory(conn), rec, ping_after_s=0.05)

    async def go():
        r.start()
        for _ in range(10):
            r.feed(FRAME)
            await asyncio.sleep(0.01)
        await r.stop()

    run(go())
    assert conn.pinged == 0 and len(conn.sent) == 10


# ---- real-SDK exception mapping

def test_close_code_mapping():
    class E(Exception):
        code = 1011

    class R:
        code = 1003

    class E2(Exception):
        rcvd = R()

    class E3(Exception):
        class response:  # handshake rejected with HTTP 403
            status_code = 403

    assert close_code_of(E()) == 1011 and close_code_of(E2()) == 1003
    assert closed_from_exception(E3()).code == 1003
    assert closed_from_exception(ValueError()).code == 1006


# ---- Sarvam error events -> close codes

class _Msg:
    def __init__(self, **kw):
        self.__dict__.update(kw)


class _FakeSarvamWs:
    def __init__(self, *msgs):
        self.msgs = list(msgs)

    def __aiter__(self):
        return self

    async def __anext__(self):
        if not self.msgs:
            raise StopAsyncIteration
        return self.msgs.pop(0)


def _close_code_for(**err):
    from stt import _SarvamConn

    conn = _SarvamConn(_FakeSarvamWs(_Msg(event="error", is_fatal=True, message="x", **err)))

    async def go():
        try:
            async for _ in conn.events():
                pass
        except SttClosed as closed:
            return closed.code

    return run(go())


def test_known_error_codes_map_to_their_close_code():
    assert _close_code_for(code="invalid_subscription_key") == 1003
    assert _close_code_for(code="invalid_model") == 4000


def test_quota_and_rate_limit_errors_count_as_key_rejected():
    # Sarvam documents no error code for these, only the HTTP status.
    assert _close_code_for(code="quota_exhausted", status_code=429) == 1003
    assert _close_code_for(code="something_new", status_code=403) == 1003
    assert _close_code_for(code="something_new") == 1011
