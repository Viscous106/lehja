"""Demo replay: plays a bundled conversation through the same WebSocket messages
the live pipeline sends (caption_partial, caption_final, tone).

The UI cannot tell replay from live by message shape, only by the status banner,
so the demo exercises the real client code path. No network, no keys.
"""

from __future__ import annotations

import asyncio
import json
import time
from dataclasses import dataclass
from pathlib import Path
from typing import Awaitable, Callable

Send = Callable[[dict], Awaitable[None]]

TONE_STATES = {"chip", "unclear", "cues_only"}
SURFACES = {"loud", "soft", "flat", "fast", "excited", "shaky", "neutral"}
INTENTS = {"caring", "sarcastic", "teasing", "angry", "worried", "neutral"}
REPLY_TONES = {"warm", "neutral", "urgent"}


class ScriptError(ValueError):
    pass


@dataclass
class Script:
    label: str
    items: list[dict]


def _check_tone(tone: dict, where: str) -> None:
    state = tone.get("state")
    if state not in TONE_STATES:
        raise ScriptError(f"{where}: bad tone state {state!r}")
    if state == "chip":
        if tone.get("surface") not in SURFACES:
            raise ScriptError(f"{where}: bad surface {tone.get('surface')!r}")
        if tone.get("intent") not in INTENTS:
            raise ScriptError(f"{where}: bad intent {tone.get('intent')!r}")
    conf = tone.get("conf", 0)
    if not isinstance(conf, (int, float)) or not 0 <= conf <= 1:
        raise ScriptError(f"{where}: conf must be 0..1")


def load_script(path: Path) -> Script:
    """Load and validate the fixture so a bad edit fails at boot, not mid-demo."""
    data = json.loads(path.read_text(encoding="utf-8"))
    items = data.get("items")
    if not isinstance(items, list) or not items:
        raise ScriptError("script has no items")
    for i, item in enumerate(items):
        where = f"item {i}"
        kind = item.get("type")
        if kind == "scene":
            if not item.get("title"):
                raise ScriptError(f"{where}: scene needs a title")
        elif kind == "utterance":
            if not item.get("final"):
                raise ScriptError(f"{where}: utterance needs final text")
            if not isinstance(item.get("partials", []), list):
                raise ScriptError(f"{where}: partials must be a list")
            if "tone" in item:
                _check_tone(item["tone"], where)
        elif kind == "reply":
            if not item.get("text") or item.get("tone") not in REPLY_TONES:
                raise ScriptError(f"{where}: reply needs text and a warm/neutral/urgent tone")
        else:
            raise ScriptError(f"{where}: unknown type {kind!r}")
    return Script(label=str(data.get("label", "demo")), items=items)


async def play_script(script: Script, send: Send, speed: float = 1.0, start_id: int = 1) -> int:
    """Stream the script. Returns the next free caption id.

    Tone results go out on their own tasks, after a delay, the way the live
    tone engine does: captions never wait for tone.
    """
    speed = min(max(speed, 0.25), 4.0)
    t0 = time.monotonic()
    next_id = start_id
    pending: set[asyncio.Task] = set()

    def ts() -> float:
        return round(time.monotonic() - t0, 2)

    async def pause(ms: float) -> None:
        if ms > 0:
            await asyncio.sleep(ms / 1000 / speed)

    async def late_tone(cid: int, tone: dict, delay_ms: float) -> None:
        await pause(delay_ms)
        await send({"t": "tone", "id": cid, **tone})

    scenes = sum(1 for it in script.items if it["type"] == "scene")
    await send({"t": "demo", "event": "start", "label": script.label, "scenes": scenes})
    try:
        for item in script.items:
            await pause(item.get("gap_ms", 600))
            kind = item["type"]
            if kind == "scene":
                await send({"t": "demo", "event": "scene", "title": item["title"],
                            "note": item.get("note", "")})
            elif kind == "reply":
                await send({"t": "demo", "event": "reply", "text": item["text"],
                            "tone": item["tone"]})
            else:
                cid = next_id
                next_id += 1
                partials = item.get("partials", [])
                dur_ms = float(item.get("dur_ms", 2000))
                step = dur_ms / max(len(partials), 1)
                if item.get("audio"):
                    await send({"t": "demo", "event": "audio", "id": cid, "src": item["audio"]})
                for text in partials:
                    await pause(step)
                    await send({"t": "caption_partial", "text": text, "ts": ts()})
                # Server VAD waits ~500 ms of silence before it finalises.
                await pause(item.get("final_lag_ms", 500))
                await send({"t": "caption_final", "id": cid, "text": item["final"],
                            "unstable": False, "ts": ts()})
                if "tone" in item:
                    task = asyncio.create_task(
                        late_tone(cid, item["tone"], item.get("tone_delay_ms", 900)))
                    pending.add(task)
                    task.add_done_callback(pending.discard)
        if pending:
            await asyncio.gather(*pending)
        await send({"t": "demo", "event": "end"})
    finally:
        for task in pending:
            task.cancel()
    return next_id
