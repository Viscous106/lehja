"""Reply voice: typed text -> Sarvam Bulbul -> audio kept in memory.

Nothing is written to disk. Audio lives in a small in-memory store and is served
at /api/audio/<id>; old items are dropped by age and by count.
"""

from __future__ import annotations

import base64
import re
import secrets
import time
from collections import OrderedDict
from dataclasses import dataclass
from typing import Protocol

import httpx

TTS_URL = "https://api.sarvam.ai/text-to-speech"
MODEL = "bulbul:v4-flash"

# UI tone -> voice settings. The contract sends warm / neutral / urgent ("plain" is accepted too).
TONE_ALIASES = {"plain": "neutral"}
PACE_LOUDNESS = {"warm": (0.95, 1.0), "neutral": (1.0, 1.0), "urgent": (1.15, 1.4)}

# Persona ids are v4-flash names: <voice>_<language>_<style>. These defaults are the
# examples from Sarvam's docs and are NOT yet checked by ear. Run
# `python scripts/list_voices.py` with a key, listen, then override via env:
# LEHJA_VOICE_WARM_EN, LEHJA_VOICE_URGENT_HI, ... (see config.py).
DEFAULT_VOICES = {
    ("warm", "en-IN"): "simran_en_customer",
    ("neutral", "en-IN"): "simran_en_customer",
    ("urgent", "en-IN"): "shubh_enhi_ads",
    ("warm", "hi-IN"): "ishita_hi_devotional",
    ("neutral", "hi-IN"): "ishita_hi_devotional",
    ("urgent", "hi-IN"): "shubh_enhi_ads",
}

_DEVANAGARI = re.compile(r"[ऀ-ॿ]")


def language_for(text: str) -> str:
    """Devanagari anywhere -> Hindi voice; otherwise Indian English (covers typed Hinglish)."""
    return "hi-IN" if _DEVANAGARI.search(text) else "en-IN"


def normalise_tone(tone: str) -> str | None:
    tone = TONE_ALIASES.get(tone, tone)
    return tone if tone in PACE_LOUDNESS else None


@dataclass
class Voice:
    speaker: str
    language: str
    pace: float
    loudness: float


def pick_voice(text: str, tone: str, overrides: dict[tuple[str, str], str] | None = None) -> Voice:
    lang = language_for(text)
    speaker = (overrides or {}).get((tone, lang)) or DEFAULT_VOICES[(tone, lang)]
    pace, loud = PACE_LOUDNESS[tone]
    return Voice(speaker, lang, pace, loud)


class TtsError(Exception):
    """Carries a message that is safe to show the user."""

    def __init__(self, code: str, message: str):
        super().__init__(message)
        self.code, self.message = code, message


class Synthesiser(Protocol):
    async def synth(self, text: str, voice: Voice) -> tuple[bytes, str]: ...


class SarvamTts:
    def __init__(self, api_key: str, client: httpx.AsyncClient | None = None, timeout_s: float = 10.0):
        self.api_key = api_key
        self._client = client
        self.timeout_s = timeout_s

    def _http(self) -> httpx.AsyncClient:
        if self._client is None:
            self._client = httpx.AsyncClient(timeout=self.timeout_s)
        return self._client

    async def synth(self, text: str, voice: Voice) -> tuple[bytes, str]:
        body = {"text": text, "language_code": voice.language, "model": MODEL, "speaker": voice.speaker,
                "pace": voice.pace, "loudness": voice.loudness, "speech_sample_rate": 24000,
                "output_audio_codec": "mp3"}
        try:
            r = await self._http().post(TTS_URL, json=body, headers={"api-subscription-key": self.api_key})
        except httpx.TimeoutException:
            raise TtsError("tts_timeout", "The voice took too long. Show this screen instead.")
        except httpx.HTTPError:
            raise TtsError("tts_unreachable", "Could not reach the voice service. Show this screen instead.")
        if r.status_code in (401, 403, 429):
            raise TtsError("tts_key_rejected",
                           "The voice key was rejected or is out of credit. Show this screen instead.")
        if r.status_code == 400:
            # Sarvam lists the accepted speakers in a 400. Keep that out of the user message, log-only.
            raise TtsError("tts_bad_voice",
                           "That voice is not available. Ask the host to check the voice settings.")
        if r.status_code >= 400:
            raise TtsError("tts_failed", "The voice service had a problem. Show this screen instead.")
        try:
            audio = base64.b64decode(r.json()["audios"][0])
        except (KeyError, IndexError, ValueError):
            raise TtsError("tts_failed", "The voice service sent something we could not play.")
        return audio, "audio/mpeg"


class AudioStore:
    """In-memory, capped by age and count. Never touches disk."""

    def __init__(self, max_items: int = 50, ttl_s: float = 300.0, clock=time.monotonic):
        self.max_items, self.ttl_s, self.clock = max_items, ttl_s, clock
        self._items: OrderedDict[str, tuple[float, bytes, str]] = OrderedDict()

    def _evict(self) -> None:
        now = self.clock()
        for key in [k for k, (t, _, _) in self._items.items() if now - t > self.ttl_s]:
            del self._items[key]
        while len(self._items) > self.max_items:
            self._items.popitem(last=False)

    def put(self, data: bytes, mime: str) -> str:
        key = secrets.token_urlsafe(12)
        self._items[key] = (self.clock(), data, mime)
        self._evict()
        return key

    def get(self, key: str) -> tuple[bytes, str] | None:
        self._evict()
        item = self._items.get(key)
        return (item[1], item[2]) if item else None

    def __len__(self) -> int:
        return len(self._items)
