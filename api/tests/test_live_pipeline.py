"""The whole live path through the real FastAPI app, with fake Sarvam/Gemini/Bulbul. No keys."""

from __future__ import annotations

import json
import os
import sys
from pathlib import Path

import pytest

API = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(API))
sys.path.insert(0, str(API / "tests"))

for var in ("SARVAM_API_KEY", "GEMINI_API_KEY", "LEHJA_MODE"):
    os.environ.pop(var, None)

from fastapi.testclient import TestClient  # noqa: E402

import cues  # noqa: E402
import main  # noqa: E402
from fakes import FakeTone, FakeTts, ScriptedConn, ScriptedStt, voiced_pcm  # noqa: E402
from session import SessionHub  # noqa: E402
from stt import SttClosed, SttFinal, SttPartial  # noqa: E402
from tone import IntentProbs, ModelOut  # noqa: E402
from tts import TtsError  # noqa: E402

CARING = ModelOut(surface="loud", intent_probs=IntentProbs(caring=0.85, worried=0.1, neutral=0.05),
                  words_vs_voice_mismatch=False, why="loud but the words show concern")


@pytest.fixture()
def baseline_ready(monkeypatch):
    # Pretend this speaker's voice has been learnt, so the gate reaches the model.
    monkeypatch.setattr(cues.Baseline, "ready", property(lambda self: True))


@pytest.fixture()
def client():
    # Fresh cost guard per test: the per-IP hourly limit must not leak between tests.
    main.hub = SessionHub(main.settings.max_live_sessions, main.settings.sessions_per_hour_per_ip)
    with TestClient(main.app) as c:
        yield c
    assert main.hub.live_active == 0, "a live slot leaked"


def use(stt=None, tone=None, tts=None, limit_s=None):
    main.app.state.providers = main.Providers(stt_factory=stt, tone_model=tone, tts=tts)
    if limit_s is not None:
        main.app.state.session_limit_s = limit_s


def until(ws, pred, max_msgs=30):
    seen = []
    for _ in range(max_msgs):
        m = ws.receive_json()
        seen.append(m)
        if pred(m):
            return seen
    raise AssertionError(f"never saw the expected message; got {[m['t'] for m in seen]}")


def listen(ws):
    ws.receive_json()  # status
    ws.send_text(json.dumps({"t": "mic_start"}))
    ws.send_bytes(voiced_pcm(2.0))


def test_caption_then_tone_arrive_in_order_with_the_same_id(client, baseline_ready):
    conn = ScriptedConn([SttPartial("khana"), SttPartial("khana kha le"), SttFinal("खाना खा ले! दस बज गए")])
    use(ScriptedStt(conn), FakeTone(CARING))
    with client.websocket_connect("/ws") as ws:
        listen(ws)
        msgs = until(ws, lambda m: m["t"] == "tone")
    kinds = [m["t"] for m in msgs]
    assert kinds[:2] == ["caption_partial", "caption_partial"]
    fin = next(m for m in msgs if m["t"] == "caption_final")
    tone = msgs[-1]
    assert kinds.index("caption_final") < kinds.index("tone")
    assert fin["id"] == tone["id"] == 1 and fin["unstable"] is False
    assert tone["state"] == "chip" and tone["intent"] == "caring" and tone["surface"] == "loud"
    assert set(tone["cues"]) == {"loud_z", "pitch_z", "rate_z"}


def test_repeated_partials_are_sent_once(client, baseline_ready):
    conn = ScriptedConn([SttPartial("khana"), SttPartial("khana"), SttPartial("khana kha"),
                         SttPartial("khana kha"), SttFinal("खाना खा ले")])
    use(ScriptedStt(conn), FakeTone(CARING))
    with client.websocket_connect("/ws") as ws:
        listen(ws)
        msgs = until(ws, lambda m: m["t"] == "tone")
    assert [m["text"] for m in msgs if m["t"] == "caption_partial"] == ["khana", "khana kha"]


def test_message_shapes_match_the_frozen_contract(client, baseline_ready):
    use(ScriptedStt(ScriptedConn([SttPartial("a b"), SttFinal("a b c d")])), FakeTone(CARING))
    with client.websocket_connect("/ws") as ws:
        listen(ws)
        msgs = until(ws, lambda m: m["t"] == "tone")
    part = next(m for m in msgs if m["t"] == "caption_partial")
    fin = next(m for m in msgs if m["t"] == "caption_final")
    assert set(part) == {"t", "text", "ts"}  # partials carry NO id (contract)
    assert set(fin) == {"t", "id", "text", "unstable", "ts"}


def test_ids_keep_counting_across_sentences(client, baseline_ready):
    use(ScriptedStt(ScriptedConn([SttFinal("ek do teen"), SttFinal("chaar paanch")])), FakeTone(CARING))
    with client.websocket_connect("/ws") as ws:
        listen(ws)
        msgs = until(ws, lambda m: m["t"] == "tone" and m["id"] == 2)
    assert [m["id"] for m in msgs if m["t"] == "caption_final"] == [1, 2]


def test_a_broken_tone_model_never_blocks_captions(client, baseline_ready):
    use(ScriptedStt(ScriptedConn([SttFinal("ek do teen")])), FakeTone(boom=RuntimeError("quota")))
    with client.websocket_connect("/ws") as ws:
        listen(ws)
        msgs = until(ws, lambda m: m["t"] == "tone")
    assert msgs[-2]["t"] == "caption_final"
    assert msgs[-1]["state"] == "cues_only" and "intent" not in msgs[-1]


def test_no_gemini_key_still_gives_cues_only_tags(client, baseline_ready):
    use(ScriptedStt(ScriptedConn([SttFinal("ek do teen")])), tone=None)
    with client.websocket_connect("/ws") as ws:
        listen(ws)
        msgs = until(ws, lambda m: m["t"] == "tone")
    assert msgs[-1]["state"] == "cues_only"


def test_first_seconds_of_a_voice_are_cues_only_and_skip_the_model(client):
    tone = FakeTone(CARING)
    use(ScriptedStt(ScriptedConn([SttFinal("ek do teen chaar")])), tone)
    with client.websocket_connect("/ws") as ws:
        listen(ws)
        msgs = until(ws, lambda m: m["t"] == "tone")
    assert msgs[-1]["state"] == "cues_only" and tone.calls == 0


def test_sarvam_rejects_the_key_so_we_fall_back_to_demo(client):
    use(ScriptedStt(ScriptedConn([SttClosed(1003)])))
    with client.websocket_connect("/ws") as ws:
        listen(ws)
        msgs = until(ws, lambda m: m["t"] == "status" and m["mode"] == "demo")
        err = next(m for m in msgs if m["t"] == "error")
        assert err["code"] == "stt_key_rejected" and "demo" in err["message"].lower()
        assert msgs[-1]["stt"] == "off" and msgs[-1]["demo_available"] is True
        ws.send_text(json.dumps({"t": "demo_start", "speed": 4}))  # the demo still works
        until(ws, lambda m: m.get("event") == "end", max_msgs=80)
        ws.send_text(json.dumps({"t": "mic_start"}))
        assert until(ws, lambda m: m["t"] == "error")[-1]["code"] == "stt_unavailable"


def test_bad_parameters_stop_without_retry(client):
    stt = ScriptedStt(ScriptedConn([SttClosed(4000)]))
    use(stt)
    with client.websocket_connect("/ws") as ws:
        listen(ws)
        err = until(ws, lambda m: m["t"] == "error")[-1]
    assert err["code"] == "stt_bad_request" and stt.connects == 1


def test_mic_stop_frees_the_live_slot_and_listening_can_restart(client):
    use(ScriptedStt(ScriptedConn([])))
    with client.websocket_connect("/ws") as ws:
        ws.receive_json()
        ws.send_text(json.dumps({"t": "mic_start"}))
        ws.send_bytes(voiced_pcm(0.3))
        ws.send_text(json.dumps({"t": "ping"}))
        assert ws.receive_json() == {"t": "pong"}
        assert client.get("/stats").json()["active_live"] == 1
        ws.send_text(json.dumps({"t": "mic_stop"}))
        ws.send_text(json.dumps({"t": "ping"}))
        assert ws.receive_json() == {"t": "pong"}
        assert client.get("/stats").json()["active_live"] == 0


def test_closing_the_browser_mid_session_frees_the_slot(client):
    use(ScriptedStt(ScriptedConn([])))
    with client.websocket_connect("/ws") as ws:
        ws.receive_json()
        ws.send_text(json.dumps({"t": "mic_start"}))
        ws.send_text(json.dumps({"t": "ping"}))
        ws.receive_json()
    # leaving the context closes the socket; the fixture asserts live_active == 0


def test_cost_guard_rejects_a_third_live_session(client):
    use(ScriptedStt(ScriptedConn([]), ScriptedConn([]), ScriptedConn([])))
    with client.websocket_connect("/ws") as a, client.websocket_connect("/ws") as b, \
            client.websocket_connect("/ws") as c:
        for w in (a, b, c):
            w.receive_json()
            w.send_text(json.dumps({"t": "mic_start"}))
            w.send_text(json.dumps({"t": "ping"}))
        assert a.receive_json() == {"t": "pong"} and b.receive_json() == {"t": "pong"}
        assert until(c, lambda m: m["t"] == "error")[-1]["code"] == "busy"


def test_session_time_limit_ends_the_session(client):
    use(ScriptedStt(ScriptedConn([])), limit_s=0.05)
    with client.websocket_connect("/ws") as ws:
        ws.receive_json()
        ws.send_text(json.dumps({"t": "mic_start"}))
        assert until(ws, lambda m: m["t"] == "error")[-1]["code"] == "session_limit"
        ws.send_text(json.dumps({"t": "ping"}))
        assert ws.receive_json() == {"t": "pong"}
        # The slot is freed once the provider connection has really closed (up to the 2 s stop wait).
        assert free_within(client, 3.0)


def free_within(client, secs: float) -> bool:
    import time

    end = time.monotonic() + secs
    while time.monotonic() < end:
        if client.get("/stats").json()["active_live"] == 0:
            return True
        time.sleep(0.05)
    return False


def test_stats_hold_counts_and_timings_never_text(client, baseline_ready):
    use(ScriptedStt(ScriptedConn([SttFinal("bahut secret baat hai")])), FakeTone(CARING))
    with client.websocket_connect("/ws") as ws:
        listen(ws)
        until(ws, lambda m: m["t"] == "tone")
    body = json.dumps(client.get("/stats").json())
    assert "secret" not in body and main.hub.stats.tone_ms


# ---- spoken replies

def test_speak_returns_audio_the_browser_can_fetch(client):
    tts = FakeTts(b"MP3-BYTES")
    use(tts=tts)
    r = client.post("/api/speak", json={"text": "theek hai", "tone": "warm"})
    assert r.status_code == 200
    url = r.json()["audio_url"]
    assert url.startswith("/api/audio/")
    got = client.get(url)
    assert got.status_code == 200 and got.content == b"MP3-BYTES" and got.headers["content-type"] == "audio/mpeg"
    assert tts.calls[0][1].pace < 1.0  # warm is slower than urgent
    assert client.get("/api/audio/nope").status_code == 404


def test_speak_accepts_plain_as_neutral_and_picks_hindi_voice_by_script(client):
    tts = FakeTts()
    use(tts=tts)
    assert client.post("/api/speak", json={"text": "ठीक है", "tone": "plain"}).status_code == 200
    assert tts.calls[0][1].language == "hi-IN"


def test_speak_failure_gives_a_message_the_screen_can_show(client):
    use(tts=FakeTts(boom=TtsError("tts_key_rejected", "The voice key was rejected. Show this screen instead.")))
    r = client.post("/api/speak", json={"text": "hi", "tone": "urgent"})
    assert r.status_code == 502 and "Show this screen" in r.json()["message"]


def test_speak_validates_input(client):
    use(tts=FakeTts())
    assert client.post("/api/speak", json={"text": "hi", "tone": "shouty"}).status_code == 422
    assert client.post("/api/speak", json={"text": "", "tone": "warm"}).status_code == 422
    assert client.post("/api/speak", json={"text": "x" * 501, "tone": "warm"}).status_code == 422
