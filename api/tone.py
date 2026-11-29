"""Tone job and tone gate.

For every final caption the server measures voice cues (cues.py), optionally asks
a Gemini audio model how the sentence sounded and what it meant, then the gate
decides what the user sees:

  chip       "Sounds loud / Means caring"
  unclear    "Tone unclear"  (the model was not sure enough)
  cues_only  how it sounded, no meaning line (too short, voice not learnt yet,
             speech unclear, or the model failed). It never guesses.

The gate is a pure function so every rule is unit-tested with fake model replies.
"""

from __future__ import annotations

import asyncio
import io
import json
import logging
import math
import wave
from dataclasses import dataclass, field
from typing import Callable, Literal, Protocol

from pydantic import BaseModel, Field, ValidationError

from cues import Cues, surface_from_cues

log = logging.getLogger("lehja.tone")

SURFACES = ("loud", "soft", "flat", "fast", "excited", "shaky", "neutral")
INTENTS = ("caring", "sarcastic", "teasing", "angry", "worried", "neutral")

MIN_SECONDS = 1.5  # shorter sentences carry almost no prosody (LLD-2)
DEFAULT_THRESHOLD = 0.6  # starting value; tune on the eval clips (eval/eval_tone.py)
MAX_WHY_WORDS = 12
HISTORY_LINES = 3


class IntentProbs(BaseModel):
    # allow_inf_nan=False: NaN slips past ge/le and would end up as bare NaN in the JSON we send.
    caring: float = Field(0, ge=0, le=1, allow_inf_nan=False)
    sarcastic: float = Field(0, ge=0, le=1, allow_inf_nan=False)
    teasing: float = Field(0, ge=0, le=1, allow_inf_nan=False)
    angry: float = Field(0, ge=0, le=1, allow_inf_nan=False)
    worried: float = Field(0, ge=0, le=1, allow_inf_nan=False)
    neutral: float = Field(0, ge=0, le=1, allow_inf_nan=False)


class ModelOut(BaseModel):
    """What the tone model sends back (LLD-5a). Validated, so bad JSON never reaches the gate."""

    surface: Literal["loud", "soft", "flat", "fast", "excited", "shaky", "neutral"]
    intent_probs: IntentProbs
    words_vs_voice_mismatch: bool = False
    why: str = ""


@dataclass
class ToneInput:
    text: str
    wav: bytes  # the sentence audio as a WAV file
    voiced_s: float  # speech length without leading/trailing silence
    cues: Cues
    baseline_ready: bool  # enough of this speaker's voice heard (30 s)
    unstable: bool  # final text differed a lot from the last partial
    history: list[tuple[str, str]] = field(default_factory=list)  # (text, "loud/caring") x3
    use_audio: bool = True  # eval setups: C sends text only
    use_cues: bool = True  # eval setups: A sends audio + text without the numbers


class ToneModel(Protocol):
    async def classify(self, inp: ToneInput) -> ModelOut: ...


# ---------------------------------------------------------------- the gate


def agreement(surface: str, cues: Cues) -> float:
    """1.0 when our own numbers back the model's 'how it sounded'; 0.5 when they contradict it."""
    loud, rate = cues.loud_z, cues.rate_z
    if surface == "loud" and loud is not None and loud < -0.3:
        return 0.5
    if surface == "soft" and loud is not None and loud > 0.3:
        return 0.5
    if surface == "fast" and rate is not None and rate < -0.3:
        return 0.5
    return 1.0


def _cues_only(inp: ToneInput, why: str) -> dict:
    return {"state": "cues_only", "surface": surface_from_cues(inp.cues), "conf": 0,
            "cues": inp.cues.as_dict(), "why": why}


def _short_why(text: str) -> str:
    words = text.split()
    return " ".join(words[:MAX_WHY_WORDS])


def decide(inp: ToneInput, out: ModelOut | None, threshold: float = DEFAULT_THRESHOLD) -> dict:
    """Apply the LLD-2 gate. Returns the tone message body (without 't' and 'id')."""
    if inp.voiced_s < MIN_SECONDS:
        return _cues_only(inp, "too short to judge")
    if not inp.baseline_ready:
        return _cues_only(inp, "still learning this voice")
    if inp.unstable:
        return _cues_only(inp, "the speech was not clear enough")
    if out is None:
        return _cues_only(inp, "could not judge this one")

    probs = out.intent_probs.model_dump()
    total = sum(probs.values())
    if not math.isfinite(total) or total <= 0:
        return _cues_only(inp, "could not judge this one")
    probs = {k: v / total for k, v in probs.items()}
    intent = max(probs, key=probs.get)
    conf = round(probs[intent] * agreement(out.surface, inp.cues), 3)
    msg = {"state": "chip" if conf >= threshold else "unclear", "surface": out.surface,
           "intent": intent, "conf": conf, "cues": inp.cues.as_dict(),
           "why": _short_why(out.why) or "no reason given"}
    return msg


# ---------------------------------------------------------------- gemini


SYSTEM_PROMPT = """You are the tone engine for Lehja, a captioning aid for deaf and hard-of-hearing people in India.
You get one spoken sentence (Hindi, English or Hinglish) as audio, its transcript, measured voice cues and the previous lines.
Decide HOW IT SOUNDS (surface) separately from WHAT IT MEANS (intent). A loud or fast voice is a surface, not an intent.
Intent comes from who the words are about and what the speaker wants for the listener:
- caring or worried: the words are about the listener's wellbeing (eating, health, medicine, sleep, safety, coming home, picking up the phone). In Indian families this is very often said loudly, fast and exasperated, even scolding. The scolding is how the care is shown: a loud "have you eaten? I've been asking forever!" means caring, not angry. Use worried when the speaker sounds afraid something has happened to the listener.
- angry: blame, insult, threat or contempt aimed at the listener, with nothing about the listener's wellbeing ("you never listen", "you are useless"). Never soften real anger because a polite word appears.
- sarcastic: praise or agreement that the situation or the voice contradicts (praise for a mistake, nice words said flat, slow or dry).
- teasing: playful praise or mockery between people who are close, said in a bright, lively or high voice, with no real criticism behind it.
- neutral: plain information or logistics.
Positive words in a flat or hostile voice usually mean the opposite of what they say. Quiet speech is not calm speech. Do not trust the words alone, and do not trust loudness alone.
Cues are z-scores against this speaker's own usual voice: positive = louder, higher or faster than usual.
Reply with JSON only: surface (one of loud, soft, flat, fast, excited, shaky, neutral), intent_probs (caring, sarcastic, teasing, angry, worried, neutral; each 0 to 1, roughly summing to 1), words_vs_voice_mismatch (true or false), why (12 words or fewer).
Examples:
"Dawai li ki nahi? Kitni baar yaad dilaun!" loud, fast, exasperated -> surface loud, caring 0.75, worried 0.15, angry 0.1.
"Khana kha le, kitna patla ho gaya!" shouted fast and loud -> surface loud, caring 0.8, worried 0.1.
"Tumhari awaaz itni ajeeb kyun hai, sab theek hai?" shaky, high -> surface shaky, worried 0.8, caring 0.1.
"Wah, kitna achha kiya" in a flat, slow voice -> surface flat, sarcastic 0.75, mismatch true.
"Oho, madam ne aaj khud chai banayi!" bright, high, laughing -> surface excited, teasing 0.8.
"Hadd hai! Har baar der se aate ho, sharam nahi aati?" loud, hard, clipped -> surface loud, angry 0.85.
"Kitni baar bola hai, sunta kyun nahi" loud, hard, clipped, nothing about the listener's wellbeing -> surface loud, angry 0.8."""


def pcm_to_wav(pcm: bytes, rate: int = 16_000) -> bytes:
    buf = io.BytesIO()
    with wave.open(buf, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(rate)
        w.writeframes(pcm)
    return buf.getvalue()


def build_user_prompt(inp: ToneInput) -> str:
    lines = [f"Transcript: {inp.text}"]
    if inp.use_cues:
        lines.append(f"Cues (z-scores vs this speaker): {json.dumps(inp.cues.as_dict())}")
    if inp.history:
        lines.append("Previous lines (text -> sounded/meant):")
        lines += [f"- {t} -> {s}" for t, s in inp.history[-HISTORY_LINES:]]
    return "\n".join(lines)


class GeminiToneModel:
    """Real model adapter. The client is created on first use: the SDK raises without a key."""

    def __init__(self, api_key: str, model: str, timeout_s: float = 8.0):
        self.api_key = api_key
        self.model = model
        self.timeout_s = timeout_s
        self._client = None

    def _get_client(self):
        if self._client is None:
            from google import genai  # lazy: keyless boot and tests never import it

            self._client = genai.Client(api_key=self.api_key)
        return self._client

    async def classify(self, inp: ToneInput) -> ModelOut:
        from google.genai import types

        client = self._get_client()
        config = types.GenerateContentConfig(
            system_instruction=SYSTEM_PROMPT,
            temperature=0,
            response_mime_type="application/json",
            response_schema=ModelOut,
            # Roomy on purpose: the JSON is ~60 tokens, but a cap that thinking can eat into
            # would cut it off and every line would fall back to cues-only.
            max_output_tokens=1024,
        )
        parts = [build_user_prompt(inp)]
        if inp.use_audio and inp.wav:
            parts.insert(0, types.Part.from_bytes(data=inp.wav, mime_type="audio/wav"))
        resp = await asyncio.wait_for(
            client.aio.models.generate_content(model=self.model, contents=parts, config=config),
            timeout=self.timeout_s,
        )
        return ModelOut.model_validate_json(resp.text or "")


# ---------------------------------------------------------------- the job


class ToneJob:
    """Runs the model with a concurrency cap and a timeout. Never raises: failure -> None."""

    def __init__(self, model: ToneModel | None, max_concurrent: int = 2, timeout_s: float = 8.0,
                 threshold: float = DEFAULT_THRESHOLD, on_timing: Callable[[float], None] | None = None):
        self.model = model
        self.sem = asyncio.Semaphore(max_concurrent)
        self.timeout_s = timeout_s
        self.threshold = threshold
        self.on_timing = on_timing

    async def run(self, inp: ToneInput) -> dict:
        import time

        t0 = time.monotonic()
        out: ModelOut | None = None
        # Skip the model call when the gate would ignore its answer anyway.
        needs_model = (self.model is not None and inp.voiced_s >= MIN_SECONDS
                       and inp.baseline_ready and not inp.unstable)
        if needs_model:
            try:
                # One deadline covers waiting for a free slot and the call itself, so a slow
                # model can never make a tag arrive long after its caption.
                async with asyncio.timeout(self.timeout_s):
                    async with self.sem:
                        out = await self.model.classify(inp)
            except (TimeoutError, ValidationError, ValueError) as exc:
                log.warning("tone model failed: %s", type(exc).__name__)
            except Exception as exc:  # network, quota, SDK: never take the session down
                log.warning("tone model error: %s", type(exc).__name__)
        msg = decide(inp, out, self.threshold)
        if self.on_timing and needs_model:  # instant cues-only answers would hide the model's real latency
            self.on_timing((time.monotonic() - t0) * 1000)
        return msg
