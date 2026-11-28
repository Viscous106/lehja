"""The judges' boot: no keys, no .env. Everything here must pass offline."""

from __future__ import annotations

import json
import os
import sys
from pathlib import Path

import pytest

API = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(API))

for var in ("SARVAM_API_KEY", "GEMINI_API_KEY", "LEHJA_MODE"):
    os.environ.pop(var, None)

from fastapi.testclient import TestClient  # noqa: E402

import main  # noqa: E402
from replay import ScriptError, load_script  # noqa: E402
from session import SessionHub  # noqa: E402


@pytest.fixture()
def client():
    with TestClient(main.app) as c:
        yield c


def test_health_and_status(client):
    assert client.get("/healthz").json() == {"ok": True}
    st = client.get("/api/status").json()
    assert st["mode"] == "demo"
    assert st["stt"] == st["tone"] == st["tts"] == "key_not_set"
    assert st["demo_available"] is True


def test_status_never_leaks_keys(monkeypatch):
    monkeypatch.setenv("SARVAM_API_KEY", "secret-value-123")
    from config import load_settings

    st = load_settings().status()
    assert "secret-value-123" not in json.dumps(st)
    assert st["mode"] == "live" and st["stt"] == "live"


def test_demo_mode_forces_replay(monkeypatch):
    monkeypatch.setenv("SARVAM_API_KEY", "x")
    monkeypatch.setenv("LEHJA_MODE", "demo")
    from config import load_settings

    st = load_settings().status()
    assert st["mode"] == "demo" and st["stt"] == "off"


def test_speak_without_key_explains(client):
    r = client.post("/api/speak", json={"text": "hello", "tone": "warm"})
    assert r.status_code == 503
    assert "SARVAM_API_KEY" in r.json()["message"]
    assert client.post("/api/speak", json={"text": "hi", "tone": "shouty"}).status_code == 422


def test_mic_without_key_does_not_crash(client):
    with client.websocket_connect("/ws") as ws:
        assert ws.receive_json()["t"] == "status"
        ws.send_text(json.dumps({"t": "mic_start"}))
        err = ws.receive_json()
        assert err["code"] == "key_not_set"
        ws.send_bytes(b"\x00\x00" * 1600)
        ws.send_text("not json")
        assert ws.receive_json()["code"] == "bad_json"
        ws.send_text(json.dumps({"t": "ping"}))
        assert ws.receive_json() == {"t": "pong"}


def test_demo_replays_full_contract(client):
    with client.websocket_connect("/ws") as ws:
        ws.receive_json()
        ws.send_text(json.dumps({"t": "demo_start", "speed": 4}))
        msgs = []
        while True:
            m = ws.receive_json()
            msgs.append(m)
            if m.get("t") == "demo" and m.get("event") == "end":
                break
    finals = [m for m in msgs if m["t"] == "caption_final"]
    tones = [m for m in msgs if m["t"] == "tone"]
    assert len(finals) == 6
    assert {t["id"] for t in tones} == {f["id"] for f in finals}
    # Every tone arrives after its caption: captions never wait for tone.
    order = [(m["t"], m.get("id")) for m in msgs]
    for f in finals:
        assert order.index(("caption_final", f["id"])) < order.index(("tone", f["id"]))
    states = {t["state"] for t in tones}
    assert states == {"chip", "unclear", "cues_only"}
    assert any(m.get("event") == "reply" for m in msgs)


def test_bad_script_is_rejected(tmp_path):
    bad = tmp_path / "demo.json"
    bad.write_text(json.dumps({"items": [{"type": "utterance", "final": "x",
                                          "tone": {"state": "chip", "surface": "loud",
                                                   "intent": "furious", "conf": 0.9}}]}))
    with pytest.raises(ScriptError):
        load_script(bad)


def test_live_cost_guard():
    now = [0.0]
    hub = SessionHub(max_live=1, per_hour_per_ip=2, clock=lambda: now[0])
    assert hub.try_start_live("a") is None
    assert hub.try_start_live("b") == "busy"
    hub.end_live()
    assert hub.try_start_live("a") is None
    hub.end_live()
    assert hub.try_start_live("a") == "rate_limited"
    now[0] = 3601
    assert hub.try_start_live("a") is None
