"""Lehja server: one FastAPI app that serves the web build, the WebSocket
session and the small REST API. Boots with no keys and no .env file.
"""

from __future__ import annotations

import asyncio
import contextlib
import json
import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.responses import HTMLResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from config import load_settings
from replay import REPLY_TONES, ScriptError, load_script, play_script
from session import SessionHub

log = logging.getLogger("lehja")
logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")

settings = load_settings()
hub = SessionHub(settings.max_live_sessions, settings.sessions_per_hour_per_ip)

KEY_NOT_SET = {
    "stt": "Speech key not set. Add SARVAM_API_KEY to .env and restart to caption live.",
    "tts": "Voice key not set. Add SARVAM_API_KEY to .env and restart to speak replies aloud.",
}


@asynccontextmanager
async def lifespan(app: FastAPI):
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
async def speak(req: SpeakRequest):
    if req.tone not in REPLY_TONES:
        return JSONResponse({"error": "bad_tone", "message": "Tone must be warm, neutral or urgent."},
                            status_code=422)
    if not settings.has_tts_key or not settings.live:
        return JSONResponse({"error": "key_not_set", "message": KEY_NOT_SET["tts"]}, status_code=503)
    # Live Bulbul adapter lands in tts.py next; until then say so plainly.
    return JSONResponse({"error": "tts_not_ready", "message": "Spoken replies are not wired up yet."},
                        status_code=501)


class Conn:
    """One browser socket. Serialises sends, since several tasks write to it."""

    def __init__(self, ws: WebSocket):
        self.ws = ws
        self.lock = asyncio.Lock()
        self.demo: asyncio.Task | None = None
        self.next_id = 1
        self.live = False
        self.warned_key = False

    async def send(self, msg: dict) -> None:
        async with self.lock:
            await self.ws.send_text(json.dumps(msg, ensure_ascii=False))

    async def error(self, code: str, message: str) -> None:
        await self.send({"t": "error", "code": code, "message": message})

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
        if not settings.live or not settings.has_stt_key:
            conn.warned_key = True
            await conn.error("key_not_set", KEY_NOT_SET["stt"])
            return
        reason = hub.try_start_live(ip)
        if reason:
            text = {"busy": "Live captions are busy right now. Try again in a minute.",
                    "rate_limited": "Too many live sessions from this network. Try again later."}
            await conn.error(reason, text[reason])
            return
        conn.live = True
        # Live Saaras relay lands in stt.py next.
        await conn.error("stt_not_ready", "Live captions are not wired up yet. Use the demo for now.")
        hub.end_live()
        conn.live = False
    elif kind == "mic_stop":
        if conn.live:
            hub.end_live()
            conn.live = False
    elif kind == "audio_chunk":
        if not conn.live and not conn.warned_key:
            conn.warned_key = True
            await conn.error("key_not_set", KEY_NOT_SET["stt"])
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
                await handle(conn, {"t": "audio_chunk"}, ip)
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
        conn.stop_demo()
        if conn.live:
            hub.end_live()
        hub.close()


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
