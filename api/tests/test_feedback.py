"""Reaction-check feedback: anonymous counts in, counts out, nothing else kept. No keys, no network."""

from __future__ import annotations

import json
import os
import sys
from pathlib import Path

API = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(API))

for var in ("SARVAM_API_KEY", "GEMINI_API_KEY", "LEHJA_MODE"):
    os.environ.pop(var, None)

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

import main  # noqa: E402
from session import IpLimiter, SessionHub  # noqa: E402


@pytest.fixture()
def client():
    main.hub = SessionHub(main.settings.max_live_sessions, main.settings.sessions_per_hour_per_ip)
    with TestClient(main.app) as c:
        main.app.state.feedback_limiter = IpLimiter(1000)
        yield c


def ev(state="chip", intent="caring", reaction="smiled"):
    return {"state": state, "intent": intent, "reaction": reaction}


def test_events_are_counted_and_shown_in_stats(client):
    r = client.post("/api/feedback", json={"events": [ev(), ev(), ev(intent="angry", reaction="frowned")]})
    assert r.status_code == 200 and r.json() == {"accepted": 3, "rejected": 0}
    counts = client.get("/stats").json()["reactions"]
    assert counts == {"chip|angry|frowned": 1, "chip|caring|smiled": 2}


def test_counts_add_up_across_requests(client):
    for _ in range(3):
        client.post("/api/feedback", json={"events": [ev()]})
    assert client.get("/stats").json()["reactions"]["chip|caring|smiled"] == 3


def test_only_chip_tags_keep_an_intent(client):
    client.post("/api/feedback", json={"events": [ev(state="unclear", intent="caring", reaction="no_change"),
                                                   ev(state="cues_only", intent=None, reaction="smiled")]})
    assert client.get("/stats").json()["reactions"] == {"cues_only|-|smiled": 1, "unclear|-|no_change": 1}


@pytest.mark.parametrize("bad", [
    {"events": []},
    {"events": [ev(reaction="happy")]},
    {"events": [ev(state="chipp")]},
    {"events": [ev(intent="furious")]},
    {"events": [{**ev(), "text": "mummy said khana kha le"}]},  # extra fields (like text) are refused, not stored
    {"events": [ev()] * 51},
    {"events": "nope"},
    {},
])
def test_bad_payloads_are_refused_and_nothing_is_stored(client, bad):
    assert client.post("/api/feedback", json=bad).status_code == 422
    assert client.get("/stats").json()["reactions"] == {}


def test_no_face_is_not_accepted(client):
    assert client.post("/api/feedback", json={"events": [ev(reaction="no_face")]}).status_code == 422


def test_feedback_is_rate_limited_per_ip(client):
    main.app.state.feedback_limiter = IpLimiter(2)
    codes = [client.post("/api/feedback", json={"events": [ev()]}).status_code for _ in range(4)]
    assert codes == [200, 200, 429, 429]
    assert client.get("/stats").json()["reactions"]["chip|caring|smiled"] == 2  # blocked ones are not counted


def test_stats_never_hold_anything_but_label_counts(client):
    client.post("/api/feedback", json={"events": [ev()]})
    body = json.dumps(client.get("/stats").json())
    assert "mummy" not in body
    assert set(client.get("/stats").json()["reactions"]) <= {f"{s}|{i}|{r}" for s in ("chip", "unclear", "cues_only")
        for i in ("caring", "sarcastic", "teasing", "angry", "worried", "neutral", "-")
        for r in ("smiled", "frowned", "surprised", "mixed", "no_change")}


def test_all_readers_together_have_a_cap(client):
    main.app.state.feedback_total = IpLimiter(2)
    codes = [client.post("/api/feedback", json={"events": [ev()]}).status_code for _ in range(3)]
    assert codes == [200, 200, 429]


def test_proxy_header_is_ignored_unless_trusted(client):
    main.app.state.feedback_limiter = IpLimiter(1)
    hdr = lambda n: {"X-Forwarded-For": f"9.9.9.{n}"}  # noqa: E731
    assert client.post("/api/feedback", json={"events": [ev()]}, headers=hdr(1)).status_code == 200
    assert client.post("/api/feedback", json={"events": [ev()]}, headers=hdr(2)).status_code == 429  # same real client


def test_trusted_proxy_gives_each_reader_their_own_limit(client, monkeypatch):
    import dataclasses
    monkeypatch.setattr(main, "settings", dataclasses.replace(main.settings, trust_proxy=True))
    main.app.state.feedback_limiter = IpLimiter(1)
    hdr = lambda n: {"X-Forwarded-For": f"9.9.9.{n}, 10.0.0.1"}  # noqa: E731
    assert client.post("/api/feedback", json={"events": [ev()]}, headers=hdr(1)).status_code == 200
    assert client.post("/api/feedback", json={"events": [ev()]}, headers=hdr(2)).status_code == 200
    assert client.post("/api/feedback", json={"events": [ev()]}, headers=hdr(1)).status_code == 429


def test_one_bad_event_does_not_throw_away_the_good_ones(client):
    r = client.post("/api/feedback", json={"events": [
        ev(reaction="smiled"),
        ev(reaction="happy"),                                  # not a label
        {**ev(), "text": "mummy said khana kha le"},           # extra field: refused whole
        "junk",
        ev(reaction="frowned", intent="angry"),
    ]})
    assert r.status_code == 200
    assert r.json() == {"accepted": 2, "rejected": 3}
    assert client.get("/stats").json()["reactions"] == {"chip|caring|smiled": 1, "chip|angry|frowned": 1}


def test_all_bad_events_are_refused_with_422(client):
    r = client.post("/api/feedback", json={"events": [ev(reaction="happy"), "junk"]})
    assert r.status_code == 422 and r.json()["error"] == "no_valid_events"
