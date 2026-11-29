# Lehja

Live captions that show what people say and how they mean it.

Lehja is for hard-of-hearing and late-deafened people, including elders, who
follow conversations through captions. It writes Hindi, English and Hinglish
speech as live captions. Under each line it adds a short tag that separates how
the voice sounded from what the speaker most likely meant:

- "Sounds loud / Means caring" (Maa telling you to eat)
- "Sounds flat / Means sarcastic" (nice words, flat voice)
- "Tone unclear" when Lehja is not sure. It does not guess.

You reply by typing (or dictating). Lehja speaks your reply aloud in the tone
you pick: warm, plain or urgent.

Built for the Scaler x Wispr Flow "India Runs on Voice" hackathon, theme
"Everyday access for all".

## Run it

```bash
git clone https://github.com/Viscous106/lehja
cd lehja
docker compose up
```

Open http://localhost:8000.

No keys or `.env` file are needed. Without keys Lehja starts in demo mode: the
banner says the speech key is not set, and **Play demo conversation** plays a
sample conversation through the same messages the live pipeline sends.

To go live, copy `.env.example` to `.env`, add your keys and restart:

```bash
cp .env.example .env   # then edit it
docker compose up --build
```

| Variable | What it does |
| --- | --- |
| `SARVAM_API_KEY` | Live captions (Sarvam `saaras:v4`) and spoken replies (`bulbul:v4-flash`) |
| `GEMINI_API_KEY` | Tone of each sentence (`gemini-3.5-flash-lite`) |
| `LEHJA_MODE` | `auto` (live if a Sarvam key is set), `demo` or `live` |
| `LEHJA_MAX_LIVE_SESSIONS`, `LEHJA_MAX_SESSION_MINUTES`, `LEHJA_SESSIONS_PER_HOUR_PER_IP` | Cost guard for live mode |

Browsers only give a page the microphone on `https://` or `http://localhost`.
Opening Lehja by LAN address (`http://192.168.x.x:8000`) shows the demo but
**Listen** will say it needs https. To try it on a phone, use the hosted link
or put the server behind an https tunnel.

## Status

| Part | State |
| --- | --- |
| Docker boot with no keys, demo replay, caption and tone UI, reply flip screen, settings | Working |
| Live captions (Sarvam realtime relay, browser mic capture) | In progress |
| Tone engine (prosody cues + Gemini) | In progress |
| Spoken replies (Bulbul) | In progress |

## Architecture

High level: who uses Lehja, how it is deployed, and what happens for one sentence and one reply.

![Lehja HLD](docs/architecture/lehja-hld.png)

Low level: backend and frontend parts, the tone gate, modes and failures, the message contract and the decision log.

![Lehja LLD](docs/architecture/lehja-lld.png)

Editable board: [open in Excalidraw](https://excalidraw.com/#json=Exiv52PF0XjRdS1Rh2LEm,i-v5HNNZjCj2Ff3z0mMfLA).
The source file is [`docs/architecture/lehja-architecture.excalidraw`](docs/architecture/lehja-architecture.excalidraw)
(open it at excalidraw.com with File > Open). SVG versions sit next to the PNGs.

## How it works

```
browser (React)                       server (FastAPI, one port)
 mic -> 16 kHz PCM  --- WS /ws --->    Sarvam saaras:v4 (realtime, codemix)
 captions + tags   <-- WS /ws ----     caption_final -> tone job (in parallel)
 reply text        --- POST /api/speak -> Sarvam bulbul:v4-flash
```

Captions never wait for tone. Each final caption goes to the screen at once;
its tone tag follows a moment later and attaches to the same line by `id`.

### Message contract

```
client -> server  {"t":"demo_start","speed":1} | {"t":"demo_stop"} | {"t":"mic_start"} | {"t":"mic_stop"} | {"t":"ping"}
client -> server  binary frames: 16 kHz mono PCM16, ~100 ms each
server -> client  {"t":"status","mode":"live|demo","stt":"live|off|key_not_set","tone":...,"tts":...,"demo_available":true}
server -> client  {"t":"caption_partial","text":"...","ts":0.4}
server -> client  {"t":"caption_final","id":7,"text":"...","unstable":false,"ts":1.1}
server -> client  {"t":"tone","id":7,"state":"chip|unclear|cues_only","surface":"loud","intent":"caring",
                   "conf":0.78,"cues":{"loud_z":1.9,"pitch_z":1.2,"rate_z":0.8},"why":"..."}
server -> client  {"t":"demo","event":"start|scene|reply|audio|end|stopped",...}
server -> client  {"t":"error","code":"key_not_set|busy|rate_limited|...","message":"..."}
POST /api/speak   {"text":"...","tone":"warm|neutral|urgent"} -> {"audio_url":"..."} or an error with a message
GET  /healthz     GET /api/status     GET /stats (counts and timings only, never content)
```

### Tone tag design

The tag follows what deaf and hard-of-hearing users asked for in caption
research: captions stay plain and legible, one tag per line attached to it,
the meaning is always written as a word (colour is never the only signal),
colours come from the colour-blind-safe Okabe-Ito palette, no animation,
emoji off by default, tags can be turned off, and you tap a tag to see why.

## Repo layout

```
docker-compose.yml   one service on port 8000
.env.example         every variable, placeholder values
api/                 FastAPI server, Dockerfile (builds web/ too), tests
api/fixtures/replay  demo conversation (demo.json) and optional audio
web/                 React + Vite app (the same build is served by Docker)
```

## Develop

```bash
# server
cd api && python -m venv .venv && . .venv/bin/activate
pip install -r requirements-dev.txt
pytest -q
uvicorn main:app --reload --port 8000

# web (proxies /ws and /api to :8000)
cd web && npm ci && npm run dev
```

## Privacy

Lehja does not store audio or captions. While listening is on, audio goes to
Sarvam for captions and sentence audio goes to Google Gemini for tone. Logs
hold durations only. Tell the people around you that Lehja is listening.

## Licence

MIT
