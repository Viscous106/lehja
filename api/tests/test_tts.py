"""Reply voice with a fake Sarvam HTTP server (httpx.MockTransport). No keys, no network."""

from __future__ import annotations

import asyncio
import base64
import json
import sys
from pathlib import Path

import httpx
import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from tts import (AudioStore, SarvamTts, TtsError, Voice, language_for, normalise_tone,  # noqa: E402
                 pick_voice)


def test_language_by_script():
    assert language_for("khana kha le") == "en-IN"
    assert language_for("खाना खा ले") == "hi-IN"
    assert language_for("ok चलो") == "hi-IN"


def test_tone_names_and_plain_alias():
    assert normalise_tone("warm") == "warm"
    assert normalise_tone("plain") == "neutral"
    assert normalise_tone("shouty") is None


def test_urgent_is_faster_and_louder_than_neutral():
    n, u = pick_voice("hello", "neutral"), pick_voice("hello", "urgent")
    assert u.pace > n.pace and u.loudness > n.loudness


def test_voice_override_wins():
    v = pick_voice("hello", "warm", {("warm", "en-IN"): "my_voice_en_x"})
    assert v.speaker == "my_voice_en_x"


def client_for(handler) -> SarvamTts:
    return SarvamTts("k", client=httpx.AsyncClient(transport=httpx.MockTransport(handler)))


def test_synth_sends_the_documented_request_and_decodes_audio():
    seen = {}

    def handler(req: httpx.Request) -> httpx.Response:
        seen["url"], seen["key"], seen["body"] = str(req.url), req.headers["api-subscription-key"], json.loads(req.content)
        return httpx.Response(200, json={"request_id": "r", "audios": [base64.b64encode(b"MP3DATA").decode()]})

    audio, mime = asyncio.run(client_for(handler).synth("hello", Voice("simran_en_customer", "en-IN", 1.0, 1.0)))
    assert audio == b"MP3DATA" and mime == "audio/mpeg"
    assert seen["url"] == "https://api.sarvam.ai/text-to-speech" and seen["key"] == "k"
    b = seen["body"]
    assert b["model"] == "bulbul:v4-flash" and b["language_code"] == "en-IN" and b["output_audio_codec"] == "mp3"
    assert b["speaker"] == "simran_en_customer" and "target_language_code" not in b


@pytest.mark.parametrize("status,code", [(401, "tts_key_rejected"), (403, "tts_key_rejected"),
                                         (429, "tts_key_rejected"), (400, "tts_bad_voice"),
                                         (500, "tts_failed")])
def test_http_errors_become_plain_messages(status, code):
    t = client_for(lambda r: httpx.Response(status, json={"error": "x speaker list secret"}))
    with pytest.raises(TtsError) as e:
        asyncio.run(t.synth("hi", Voice("s", "en-IN", 1, 1)))
    assert e.value.code == code and "secret" not in e.value.message


def test_timeout_and_network_errors():
    def slow(req):
        raise httpx.ReadTimeout("t")

    def down(req):
        raise httpx.ConnectError("c")

    with pytest.raises(TtsError) as e:
        asyncio.run(client_for(slow).synth("hi", Voice("s", "en-IN", 1, 1)))
    assert e.value.code == "tts_timeout"
    with pytest.raises(TtsError) as e:
        asyncio.run(client_for(down).synth("hi", Voice("s", "en-IN", 1, 1)))
    assert e.value.code == "tts_unreachable"


def test_garbled_success_response_is_an_error_not_a_crash():
    with pytest.raises(TtsError):
        asyncio.run(client_for(lambda r: httpx.Response(200, json={"audios": []})).synth("hi", Voice("s", "en-IN", 1, 1)))


def test_audio_store_evicts_by_count_and_age():
    now = [0.0]
    s = AudioStore(max_items=2, ttl_s=10, clock=lambda: now[0])
    a, b, c = (s.put(x, "audio/mpeg") for x in (b"a", b"b", b"c"))
    assert s.get(a) is None and s.get(b) == (b"b", "audio/mpeg") and len(s) == 2
    now[0] = 11
    assert s.get(c) is None and len(s) == 0
