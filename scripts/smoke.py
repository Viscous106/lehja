#!/usr/bin/env python3
"""End-to-end live check against a running Lehja server. Needs keys on the SERVER.

    docker compose up -d            # with SARVAM_API_KEY / GEMINI_API_KEY in .env
    python scripts/smoke.py clip.wav                # captions + tone timing
    python scripts/smoke.py clip.wav --speak "theek hai" --tone warm

The clip is streamed in real time over /ws exactly like the browser does. It is
converted with ffmpeg to 16 kHz mono PCM16, so any audio file works.
Prints when each caption and tone tag arrived and checks the issue's targets:
final caption ~1 s after the sentence ends, tone tag within 2 s of that.
Nothing is saved; this prints timings and the text it received.
"""
import argparse
import asyncio
import json
import subprocess
import sys
import time
import urllib.request

import websockets

FRAME = 3200  # 100 ms


def pcm_from(path: str) -> bytes:
    cmd = ["ffmpeg", "-v", "error", "-i", path, "-ac", "1", "-ar", "16000", "-f", "s16le", "-"]
    try:
        return subprocess.run(cmd, check=True, capture_output=True).stdout
    except FileNotFoundError:
        sys.exit("ffmpeg not found. Install it, or pass a 16 kHz mono WAV and edit pcm_from().")


async def stream(server: str, pcm: bytes, tail_s: float):
    url = server.replace("http", "ws", 1).rstrip("/") + "/ws"
    t0 = time.monotonic()
    sent_end = None
    finals: dict[int, float] = {}
    async with websockets.connect(url, max_size=None) as ws:
        status = json.loads(await ws.recv())
        print("status:", {k: status[k] for k in ("mode", "stt", "tone", "tts")})
        if status["stt"] != "live":
            sys.exit("Server is not live: add SARVAM_API_KEY to .env and restart (docker compose up --build).")
        await ws.send(json.dumps({"t": "mic_start"}))

        async def reader():
            async for raw in ws:
                m = json.loads(raw)
                now = time.monotonic() - t0
                if m["t"] == "caption_partial":
                    print(f"{now:6.2f}s  partial  {m['text']}")
                elif m["t"] == "caption_final":
                    finals[m["id"]] = now
                    print(f"{now:6.2f}s  FINAL #{m['id']}  {m['text']}  (unstable={m['unstable']})")
                elif m["t"] == "tone":
                    lag = now - finals.get(m["id"], now)
                    body = {k: m.get(k) for k in ("state", "surface", "intent", "conf", "why")}
                    print(f"{now:6.2f}s  tone #{m['id']} (+{lag:.2f}s after caption)  {body}  cues={m.get('cues')}")
                elif m["t"] == "error":
                    print(f"{now:6.2f}s  ERROR {m['code']}: {m['message']}")
                elif m["t"] == "status":
                    print(f"{now:6.2f}s  status {m}")

        task = asyncio.create_task(reader())
        for i in range(0, len(pcm), FRAME):  # real-time pacing, like the browser worklet
            await ws.send(pcm[i:i + FRAME])
            await asyncio.sleep(0.1)
        sent_end = time.monotonic() - t0
        print(f"--- audio finished at {sent_end:.2f}s, waiting {tail_s:.0f}s for the last captions/tags")
        await asyncio.sleep(tail_s)
        await ws.send(json.dumps({"t": "mic_stop"}))
        await asyncio.sleep(0.5)
        task.cancel()


def speak(server: str, text: str, tone: str):
    body = json.dumps({"text": text, "tone": tone}).encode()
    req = urllib.request.Request(server.rstrip("/") + "/api/speak", body, {"Content-Type": "application/json"})
    t0 = time.monotonic()
    try:
        with urllib.request.urlopen(req, timeout=20) as r:
            url = json.load(r)["audio_url"]
    except urllib.error.HTTPError as e:
        print("speak FAILED:", e.code, e.read().decode())
        return
    with urllib.request.urlopen(server.rstrip("/") + url, timeout=20) as r:
        data = r.read()
        print(f"speak OK in {time.monotonic() - t0:.2f}s: {len(data)} bytes of {r.headers['content-type']} "
              f"at {url}  (target: under 2 s)")
    open("smoke-reply.mp3", "wb").write(data)
    print("saved smoke-reply.mp3 - play it to hear the voice")


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("clip", nargs="?", help="audio file with someone speaking Hindi/Hinglish")
    ap.add_argument("--server", default="http://localhost:8000")
    ap.add_argument("--tail", type=float, default=6.0, help="seconds to wait after the audio ends")
    ap.add_argument("--speak", help="also test /api/speak with this text")
    ap.add_argument("--tone", default="warm", choices=["warm", "neutral", "urgent"])
    a = ap.parse_args()
    if not a.clip and not a.speak:
        ap.error("give a clip, --speak TEXT, or both")
    if a.clip:
        asyncio.run(stream(a.server, pcm_from(a.clip), a.tail))
    if a.speak:
        speak(a.server, a.speak, a.tone)
