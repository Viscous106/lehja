"""Lehja server: one FastAPI app that serves the web build, the WebSocket
session and the small REST API. Boots with no keys and no .env file.
"""

from __future__ import annotations

import asyncio
import contextlib
import json
import logging
from contextlib import asynccontextmanager
from dataclasses import dataclass
from typing import Any, Literal

from fastapi import FastAPI, Request, WebSocket, WebSocketDisconnect
from fastapi.responses import HTMLResponse, JSONResponse, Response
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field, ValidationError

import cues as cues_mod
from config import Settings, load_settings
from live import LiveSession
from replay import ScriptError, load_script, play_script
from session import IpLimiter, SessionHub
from stt import SarvamStt
from tone import GeminiToneModel, ToneJob
from tts import AudioStore, SarvamTts, TtsError, Synthesiser, normalise_tone, pick_voice

MAX_AUDIO_FRAME = 128 * 1024  # bytes

log = logging.getLogger("lehja")
logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")

settings = load_settings()
hub = SessionHub(settings.max_live_sessions, settings.sessions_per_hour_per_ip)

KEY_NOT_SET = {
    "stt": "Speech key not set. Add SARVAM_API_KEY to .env and restart to caption live.",
    "tts": "Voice key not set. Add SARVAM_API_KEY to .env and restart to speak replies aloud.",
}


@dataclass
class Providers:
    """The three outside services. None means 'no key': that part stays in demo/cues-only mode.
    Tests replace these with fakes; clients are built lazily so a missing key never crashes boot."""

    stt_factory: object | None = None
    tone_model: object | None = None
    tts: Synthesiser | None = None


def build_providers(s: Settings) -> Providers:
    return Providers(
        stt_factory=SarvamStt(s.sarvam_api_key, language=s.stt_language) if (s.live and s.has_stt_key) else None,
        tone_model=GeminiToneModel(s.gemini_api_key, s.tone_model) if (s.live and s.has_tone_key) else None,
        tts=SarvamTts(s.sarvam_api_key) if (s.live and s.has_tts_key) else None,
    )


@asynccontextmanager
async def lifespan(app: FastAPI):
    app.state.providers = build_providers(settings)
    app.state.audio = AudioStore()
    app.state.speak_limiter = IpLimiter(settings.speaks_per_hour_per_ip)
    app.state.feedback_limiter = IpLimiter(settings.feedback_per_hour_per_ip)
    app.state.feedback_total = IpLimiter(settings.feedback_per_hour_total)
    app.state.session_limit_s = settings.max_session_minutes * 60
    if app.state.providers.stt_factory is not None:
        # librosa compiles on first use (seconds). Do it now, not during the first sentence.
        asyncio.get_running_loop().run_in_executor(None, cues_mod.warm_up)
    path = settings.fixtures_dir / "demo.json"
    try:
        app.state.script = load_script(path)
        log.info("demo script loaded: %d items", len(app.state.script.items))
    except (OSError, ValueError, ScriptError) as exc:
        # Never block boot on the demo: the main screen must still load.
        app.state.script = None
        log.error("demo script unavailable (%s): %s", path, exc)
    st = settings.status()
    log.info("mode=%s stt=%s tone=%s tts=%s", st["mode"], st["stt"], st["tone"], st["tts"])
    yield


app = FastAPI(title="Lehja", lifespan=lifespan, docs_url=None, redoc_url=None)


@app.get("/healthz")
async def healthz():
    return {"ok": True}


@app.get("/api/status")
async def status():
    st = settings.status()
    st["demo_available"] = app.state.script is not None
    return st


@app.get("/stats")
async def stats():
    """Counts and stage timings only. Never captions or audio."""
    return hub.snapshot()


class SpeakRequest(BaseModel):
    text: str = Field(min_length=1, max_length=500)
    tone: str = "neutral"


@app.post("/api/speak")
async def speak(req: SpeakRequest, request: Request):
    tone = normalise_tone(req.tone)
    if tone is None:
        return JSONResponse({"error": "bad_tone", "message": "Tone must be warm, neutral or urgent."},
                            status_code=422)
    tts = app.state.providers.tts
    if tts is None:
        return JSONResponse({"error": "key_not_set", "message": KEY_NOT_SET["tts"]}, status_code=503)
    ip = client_ip(request)
    if not app.state.speak_limiter.allow(ip):
        return JSONResponse({"error": "rate_limited",
                             "message": "Too many spoken replies from this network. Try again later."},
                            status_code=429)
    voice = pick_voice(req.text, tone, dict(settings.voices))
    try:
        audio, mime = await tts.synth(req.text, voice)
    except TtsError as exc:
        log.warning("tts failed: %s", exc.code)
        return JSONResponse({"error": exc.code, "message": exc.message}, status_code=502)
    key = app.state.audio.put(audio, mime)
    return {"audio_url": f"/api/audio/{key}"}


def client_ip(request: Request) -> str:
    """The caller's address, used only for rate limits. With LEHJA_TRUST_PROXY=1 the first
    X-Forwarded-For entry is used. Note that the Docker image already starts uvicorn with
    --forwarded-allow-ips='*', which applies the same header to request.client, so a client can
    pick its own address either way: per-IP limits are a courtesy, and the total caps and the
    bounded IpLimiter are what protect the server."""
    if settings.trust_proxy:
        fwd = request.headers.get("x-forwarded-for", "").split(",")[0].strip()
        if fwd:
            return fwd
    return request.client.host if request.client else "unknown"


class ReactionEvent(BaseModel):
    """One reader reaction to one tag, as a label. No text, no image, no time."""

    model_config = {"extra": "forbid"}
    state: Literal["chip", "unclear", "cues_only"]
    intent: Literal["caring", "sarcastic", "teasing", "angry", "worried", "neutral"] | None = None
    reaction: Literal["smiled", "frowned", "surprised", "mixed", "no_change"]


class FeedbackRequest(BaseModel):
    model_config = {"extra": "forbid"}
    # Checked one by one in the handler, so one bad event does not throw away the good ones.
    events: list[Any] = Field(min_length=1, max_length=50)


@app.post("/api/feedback")
async def feedback(req: FeedbackRequest, request: Request):
    """Anonymous reaction counts from readers who turned on the reaction check and chose to share.
    Only the counts are kept, in memory, and shown in /stats. Nothing about who sent them."""
    ip = client_ip(request)
    # Total first: when everyone together is over the cap, no per-address entry is created.
    if not app.state.feedback_total.allow("all") or not app.state.feedback_limiter.allow(ip):
        return JSONResponse({"error": "rate_limited", "message": "Too much feedback from this network. Try again later."},
                            status_code=429)
    good: list[ReactionEvent] = []
    for raw in req.events:
        try:
            good.append(ReactionEvent.model_validate(raw))
        except ValidationError:
            pass  # nothing from a refused event is kept, not even its fields
    if not good:
        return JSONResponse({"error": "no_valid_events", "message": "None of these events are valid reaction labels."},
                            status_code=422)
    for e in good:
        # Only a chip tag has an intent; keep the key space small and fixed.
        intent = e.intent if e.state == "chip" else None
        key = f"{e.state}|{intent or '-'}|{e.reaction}"
        hub.stats.reactions[key] = hub.stats.reactions.get(key, 0) + 1
    return {"accepted": len(good), "rejected": len(req.events) - len(good)}


@app.get("/api/audio/{key}")
async def audio(key: str):
    item = app.state.audio.get(key)
    if item is None:
        return JSONResponse({"error": "gone", "message": "That audio has expired."}, status_code=404)
    data, mime = item
    return Response(content=data, media_type=mime, headers={"Cache-Control": "no-store"})


class Conn:
    """One browser socket. Serialises sends, since several tasks write to it."""

    def __init__(self, ws: WebSocket):
        self.ws = ws
        self.lock = asyncio.Lock()
        self.demo: asyncio.Task | None = None
        self.next_id = 1
        self.live = False
        self.warned_key = False
        self.session: LiveSession | None = None
        self.limit: asyncio.Task | None = None
        self.force_demo = False  # set when the speech provider failed for good on this socket
        self.bg: set[asyncio.Task] = set()  # fire-and-forget teardown tasks, kept so they are not collected

    async def send(self, msg: dict) -> None:
        async with self.lock:
            await self.ws.send_text(json.dumps(msg, ensure_ascii=False))

    async def error(self, code: str, message: str) -> None:
        await self.send({"t": "error", "code": code, "message": message})

    def release_live(self) -> None:
        """Give the live slot back to the cost guard. Safe to call twice."""
        if self.live:
            self.live = False
            hub.end_live()
        if self.limit and not self.limit.done():
            self.limit.cancel()
        self.limit = None

    async def stop_live(self, only: LiveSession | None = None) -> None:
        """Stop the live session. With ``only``, do nothing unless that session is still current
        (a late teardown must never stop a newer session the user just started)."""
        if only is not None and self.session is not only:
            return
        session, self.session = self.session, None
        try:
            if session:
                await session.stop()
        finally:
            # Free the slot only once the provider connection is really closed.
            self.release_live()

    def stop_live_later(self, only: LiveSession | None) -> None:
        task = asyncio.create_task(self.stop_live(only))
        self.bg.add(task)
        task.add_done_callback(self.bg.discard)

    def stop_demo(self) -> None:
        if self.demo and not self.demo.done():
            self.demo.cancel()
        self.demo = None


async def run_demo(conn: Conn, speed: float) -> None:
    script = app.state.script
    if script is None:
        await conn.error("demo_unavailable", "The demo conversation could not be loaded.")
        return
    hub.stats.demo_runs += 1
    try:
        conn.next_id = await play_script(script, conn.send, speed=speed, start_id=conn.next_id)
    except asyncio.CancelledError:
        with contextlib.suppress(Exception):
            await conn.send({"t": "demo", "event": "stopped"})
        raise


async def start_live(conn: Conn, ip: str) -> None:
    prov = app.state.providers
    if prov.stt_factory is None:
        conn.warned_key = True
        await conn.error("key_not_set", KEY_NOT_SET["stt"])
        return
    if conn.force_demo:
        await conn.error("stt_unavailable", "Live captions stopped working on this connection. Reload to try again.")
        return
    if conn.session is not None:
        return  # already listening
    reason = hub.try_start_live(ip)
    if reason:
        text = {"busy": "Live captions are busy right now. Try again in a minute.",
                "rate_limited": "Too many live sessions from this network. Try again later."}
        await conn.error(reason, text[reason])
        return
    conn.live = True

    async def fallback(code: str, message: str) -> None:
        conn.force_demo = True
        conn.stop_live_later(conn.session)  # not awaited here: the relay task is the caller
        with contextlib.suppress(Exception):  # the browser may already be gone
            await conn.error(code, message)
            st = settings.status()
            st.update(mode="demo", stt="off", demo_available=app.state.script is not None)
            await conn.send(st)

    async def stopped(code: str, message: str) -> None:
        conn.stop_live_later(conn.session)
        with contextlib.suppress(Exception):
            await conn.error(code, message)

    job = ToneJob(prov.tone_model, threshold=settings.tone_threshold, on_timing=hub.stats.tone_ms.append)
    conn.session = LiveSession(conn, prov.stt_factory, job, fallback)
    conn.session.relay.on_stop_error = stopped
    conn.session.start()

    async def limit() -> None:
        await asyncio.sleep(app.state.session_limit_s)
        conn.limit = None  # stop_live() below must not cancel this very task
        await conn.error("session_limit", "Live session time limit reached. Press Listen to start again.")
        await conn.stop_live()

    conn.limit = asyncio.create_task(limit())


async def handle(conn: Conn, msg: dict, ip: str) -> None:
    kind = msg.get("t")
    if kind == "demo_start":
        conn.stop_demo()
        try:
            speed = float(msg.get("speed", 1.0))
        except (TypeError, ValueError):
            speed = 1.0
        conn.demo = asyncio.create_task(run_demo(conn, speed))
    elif kind == "demo_stop":
        conn.stop_demo()
    elif kind == "mic_start":
        await start_live(conn, ip)
    elif kind == "mic_stop":
        await conn.stop_live()
    elif kind == "audio_chunk":
        pass  # JSON stand-in for binary frames; real audio goes through ws_endpoint
    elif kind == "ping":
        await conn.send({"t": "pong"})
    else:
        await conn.error("bad_message", f"Unknown message type: {kind!r}")


@app.websocket("/ws")
async def ws_endpoint(ws: WebSocket):
    await ws.accept()
    hub.open()
    conn = Conn(ws)
    ip = ws.client.host if ws.client else "unknown"
    try:
        await conn.send(await status())
        while True:
            frame = await ws.receive()
            if frame.get("type") == "websocket.disconnect":
                break
            if frame.get("bytes") is not None:
                if len(frame["bytes"]) > MAX_AUDIO_FRAME:
                    continue  # the browser sends ~3 KB frames; ignore anything absurd
                if conn.session is not None:
                    conn.session.feed(frame["bytes"])
                elif not conn.warned_key and app.state.providers.stt_factory is None:
                    conn.warned_key = True
                    await conn.error("key_not_set", KEY_NOT_SET["stt"])
                continue
            try:
                msg = json.loads(frame.get("text") or "")
            except json.JSONDecodeError:
                await conn.error("bad_json", "Message was not valid JSON.")
                continue
            if isinstance(msg, dict):
                await handle(conn, msg, ip)
    except WebSocketDisconnect:
        pass
    finally:
        try:
            conn.stop_demo()
            await conn.stop_live()
        finally:
            hub.close()  # always, so the open-socket count can't drift


if (settings.fixtures_dir / "audio").is_dir():
    app.mount("/demo-audio", StaticFiles(directory=settings.fixtures_dir / "audio"), name="demo-audio")

if settings.static_dir.is_dir():
    # Mounted last so /ws, /api and /healthz win.
    app.mount("/", StaticFiles(directory=settings.static_dir, html=True), name="web")
else:
    @app.get("/", response_class=HTMLResponse)
    async def no_build():
        return ("<!doctype html><title>Lehja</title><h1>Lehja</h1>"
                "<p>The API is running but the web build is missing. "
                "Run <code>docker compose up --build</code> from the repo root.</p>")
