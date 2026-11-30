"""Cost and abuse guards: spoken replies are rate-limited, absurd audio frames are ignored,
and tone timings only count real model calls. No keys, no network."""

from __future__ import annotations

import asyncio
import json
import os
import sys
from pathlib import Path

API = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(API))
sys.path.insert(0, str(API / "tests"))

for var in ("SARVAM_API_KEY", "GEMINI_API_KEY", "LEHJA_MODE"):
    os.environ.pop(var, None)

from fastapi.testclient import TestClient  # noqa: E402

import main  # noqa: E402
from cues import Cues  # noqa: E402
from fakes import FakeTts, ScriptedConn, ScriptedStt, voiced_pcm  # noqa: E402
from session import IpLimiter, SessionHub  # noqa: E402
from tone import IntentProbs, ModelOut, ToneInput, ToneJob  # noqa: E402


def test_ip_limiter_is_per_ip_and_rolls_over_an_hour():
    now = [0.0]
    lim = IpLimiter(2, clock=lambda: now[0])
    assert lim.allow("a") and lim.allow("a") and not lim.allow("a")
    assert lim.allow("b")  # another network is not affected
    now[0] = 3601
    assert lim.allow("a")


def test_ip_limiter_memory_is_bounded_against_made_up_addresses():
    now = [0.0]
    lim = IpLimiter(5, clock=lambda: now[0], max_ips=3)
    assert all(lim.allow(f"10.0.0.{i}") for i in range(3))
    assert not lim.allow("10.0.0.99")  # full: a new address is refused, not stored
    assert len(lim._hits) == 3
    assert lim.allow("10.0.0.1")  # addresses already known keep working
    now[0] = 3601  # an hour later the old entries are swept and newcomers fit again
    assert lim.allow("10.0.0.99")
    assert len(lim._hits) == 1


def test_spoken_replies_are_rate_limited_per_ip():
    main.hub = SessionHub(2, 10)
    with TestClient(main.app) as client:
        tts = FakeTts()
        main.app.state.providers = main.Providers(tts=tts)
        main.app.state.speak_limiter = IpLimiter(3)
        codes = [client.post("/api/speak", json={"text": "hi", "tone": "warm"}).status_code for _ in range(5)]
        assert codes == [200, 200, 200, 429, 429]
        assert len(tts.calls) == 3  # blocked requests never reach the paid service
        body = client.post("/api/speak", json={"text": "hi", "tone": "warm"}).json()
        assert body["error"] == "rate_limited" and "Try again later" in body["message"]


def test_a_blocked_request_does_not_count_against_validation_errors():
    with TestClient(main.app) as client:
        main.app.state.providers = main.Providers(tts=FakeTts())
        main.app.state.speak_limiter = IpLimiter(1)
        assert client.post("/api/speak", json={"text": "hi", "tone": "shouty"}).status_code == 422
        assert client.post("/api/speak", json={"text": "hi", "tone": "warm"}).status_code == 200  # still allowed


def test_oversized_audio_frames_are_ignored_not_fatal():
    main.hub = SessionHub(2, 10)
    conn = ScriptedConn([])
    with TestClient(main.app) as client:
        main.app.state.providers = main.Providers(stt_factory=ScriptedStt(conn))
        with client.websocket_connect("/ws") as ws:
            ws.receive_json()
            ws.send_text(json.dumps({"t": "mic_start"}))
            ws.send_bytes(b"\x00\x00" * (main.MAX_AUDIO_FRAME))  # 256 KB, far over the cap
            ws.send_bytes(voiced_pcm(0.2))  # a normal frame still works
            ws.send_text(json.dumps({"t": "ping"}))
            assert ws.receive_json() == {"t": "pong"}
    total = sum(len(f) for f in conn.sent)
    assert 0 < total <= len(voiced_pcm(0.2))  # only the normal frame went upstream


class _Model:
    async def classify(self, inp):
        return ModelOut(surface="loud", intent_probs=IntentProbs(caring=0.9, neutral=0.1), why="x")


def _inp(**kw):
    base = dict(text="a b", wav=b"", voiced_s=3.0, cues=Cues(1, 1, 1), baseline_ready=True, unstable=False)
    base.update(kw)
    return ToneInput(**base)


def test_tone_timing_only_counts_calls_that_reached_the_model():
    times = []
    job = ToneJob(_Model(), on_timing=times.append)

    async def go():
        await job.run(_inp(voiced_s=0.5))  # too short: answered instantly, no model call
        await job.run(_inp(baseline_ready=False))  # voice not learnt: no model call
        assert times == []
        await job.run(_inp())  # a real model call
        assert len(times) == 1

    asyncio.run(go())
