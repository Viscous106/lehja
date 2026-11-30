# Lehja

Live captions that show what people say and how they mean it.

Lehja is for hard-of-hearing and late-deafened people, including elders, who
follow conversations through captions. It writes Hindi, English and Hinglish
speech as live captions. Under each line it adds a short tag that separates how
the voice sounded from what the speaker most likely meant:

- "Sounds loud / Means caring" (Maa telling you to eat)
- "Sounds flat / Means sarcastic" (nice words, flat voice)
- "Tone unclear" when Lehja is not sure. It does not guess.

You reply by typing, or by dictating with Wispr Flow. Lehja speaks your reply
aloud in the tone you pick (warm, plain or urgent), or shows it big on screen
for the other person to read.

For readers who sign, a **sign language avatar (beta)** signs a short list of common words
beside the captions. It is on by default (Settings turns it off) and its poses have not been
checked by an ISL signer yet; see [Sign language (beta)](#sign-language-beta).

Built for the Scaler x Wispr Flow "India Runs on Voice" hackathon, theme
"Everyday access for all".

**Try it:** https://lehja.onrender.com (free plan: if nobody has visited for a while, the
first load takes about a minute to wake up).

## Run it

```bash
git clone https://github.com/Viscous106/lehja
cd lehja
docker compose up
```

Open http://localhost:8000 for the landing page, or http://localhost:8000/app/
for the app itself.

No keys or `.env` file are needed. Without keys Lehja starts in demo mode: the
app says "Demo mode", and **Play the demo** plays a sample conversation through
the same messages the live pipeline sends. **Start listening** explains that
the speech key is not set.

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
| `LEHJA_MAX_LIVE_SESSIONS`, `LEHJA_MAX_SESSION_MINUTES`, `LEHJA_SESSIONS_PER_HOUR_PER_IP`, `LEHJA_SPEAKS_PER_HOUR_PER_IP` | Cost guard for live mode and spoken replies |
| `LEHJA_TONE_MODEL`, `LEHJA_TONE_THRESHOLD`, `LEHJA_STT_LANGUAGE`, `LEHJA_VOICE_*` | Optional tuning, see `.env.example` |

## Test it with your keys

Everything below needs only the two keys in `.env`; nothing else to configure.

```bash
cp .env.example .env            # add SARVAM_API_KEY and GEMINI_API_KEY
docker compose up --build -d
curl localhost:8000/api/status  # expect "mode":"live","stt":"live","tone":"live","tts":"live"
```

1. **Live captions and tone, in the browser.** Open http://localhost:8000/app/, press Start listening, speak
   Hindi, English or Hinglish. Captions appear about a second after you stop; a tone tag
   follows within about 2 s. The first ~30 s of a voice show how it sounded only: Lehja is
   still learning your normal volume and pitch.
2. **Same thing without a browser mic** (needs `ffmpeg` and `pip install websockets`):
   `python scripts/smoke.py some-clip.wav` streams the clip in real time and prints when each
   caption and tag arrived. Add `--speak "theek hai" --tone warm` to test spoken replies and
   save `smoke-reply.mp3`.
3. **Pick the reply voices.** `python scripts/list_voices.py` shows which speakers your key
   accepts. Listen, then set `LEHJA_VOICE_WARM_EN` and friends in `.env`.
4. **Measure the tone engine and choose the threshold.** Record clips, fill `eval/labels.csv`,
   run `python eval/eval_tone.py`. See [`eval/README.md`](eval/README.md).
5. **Check the failure paths.** A wrong `SARVAM_API_KEY` shows a "key rejected" banner and falls
   back to the demo. Unplug the network mid-sentence: captions retry after 1, 2, 4 s, then the
   demo. `curl localhost:8000/stats` shows counts and timings only, never captions or audio.

Run the tests (no keys needed, about 20 s): `cd api && pytest -q`.

Browsers only give a page the microphone on `https://` or `http://localhost`.
Opening Lehja by LAN address (`http://192.168.x.x:8000`) shows the demo but
**Start listening** will say it needs https. To try it on a phone, use the hosted link
or put the server behind an https tunnel.

## Host it

`render.yaml` deploys the same Docker image to Render (Singapore, free plan):

1. On https://dashboard.render.com choose **New > Blueprint** and pick this repo.
2. Render asks for `SARVAM_API_KEY` and `GEMINI_API_KEY`. Paste them there; they stay in
   Render's environment, never in the repo. Leave them empty and the link runs the demo.
3. Deploy. The page is served over https, so the microphone works on phones too.

The free plan sleeps after 15 minutes without visitors, so the first visit after that takes
about a minute to wake up. The cost guard (2 live sessions at a time, 10 minutes each) is set
in `render.yaml`.

## Status

| Part | State |
| --- | --- |
| Docker boot with no keys, demo replay, caption and tone UI, reply big screen, settings | Working |
| Live captions (Sarvam realtime relay, retries, demo fallback) | Working with real keys: Hindi, English and Hinglish lines final about a second after they are spoken |
| Tone engine (voice cues + Gemini + gate) | Working with real keys: tag about 1.5 to 2.5 s after the caption (up to about 5 s on the free hosted plan). On 8 test lines the right tag 13 times out of 16, never a confidently wrong one (the rest show "Tone unclear") |
| Spoken replies (Bulbul, `/api/speak`) | Working with real keys: audio ready in under 1.5 s |
| Browser mic capture, reply playback, screen wake lock | Working in Chrome on desktop and at phone sizes; real-phone test pending |
| Hosted link (Render, `render.yaml`) | Live at https://lehja.onrender.com |
| Gesture replies (camera, experimental, off by default) | Built; logic and UI tested with simulated hands, needs a test with a real hand and camera |
| Reaction check (camera, experimental, off by default) | Built; logic and UI tested with simulated faces, needs a test with a real face and camera |
| Sign language avatar (beta, on by default) | Built; signs a short word list, poses not yet checked by an ISL signer |
| Tone eval harness (`eval/`) | Built; the threshold is still the starting value until our recorded clips are in |

## Architecture

High level: who uses Lehja, how it is deployed, and what happens for one sentence and one reply.

![Lehja HLD](docs/architecture/lehja-hld.png)

Low level: backend and frontend parts, the tone gate, modes and failures, the message contract and the decision log.

![Lehja LLD](docs/architecture/lehja-lld.png)

Editable board: [open in Excalidraw](https://excalidraw.com/#json=Exiv52PF0XjRdS1Rh2LEm,i-v5HNNZjCj2Ff3z0mMfLA).
The source file is [`docs/architecture/lehja-architecture.excalidraw`](docs/architecture/lehja-architecture.excalidraw)
(open it at excalidraw.com with File > Open). SVG versions sit next to the PNGs.

The diagrams were drawn before the camera features and the sign language avatar. Those run
only in the browser and add nothing to the server or the message contract, so the server side
of the diagrams is still accurate; the frontend parts diagram (LLD-3) does not list them.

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
POST /api/speak   {"text":"...","tone":"warm|neutral|urgent"} -> {"audio_url":"/api/audio/<id>"} or an error with a message
GET  /api/audio/<id>   the spoken reply (kept in memory for a few minutes, never on disk)
POST /api/feedback     {"events":[{"state":"chip","intent":"caring","reaction":"smiled"}]} (up to 50) -> {"accepted":n,"rejected":m}; invalid events are skipped, 422 only if none are valid
                       anonymous reaction counts from readers who opted in; labels only, no text or images
GET  /healthz     GET /api/status     GET /stats (counts and timings only, never content)
```

### Tone tag design

The tag follows what deaf and hard-of-hearing users asked for in caption
research: captions stay plain and legible and never move once shown, one tag
per line attached to it, and the meaning is always written as a word, so the
sticker colour and face are never the only signal. Tap a tag to see why. In
settings you can make text bigger, turn tags or emoji off, always show the
reasons, switch to dark paper, or turn motion down to plain fades.

## Repo layout

```
docker-compose.yml   one service on port 8000
.env.example         every variable, placeholder values
render.yaml          the hosted link (same Docker image)
api/                 FastAPI server, Dockerfile (builds web/ too), tests
api/fixtures/replay  demo conversation (demo.json) and optional audio
web/                 React + Vite: landing page at /, the app at /app/
eval/                tone eval: record clips, score them, pick the threshold
scripts/             smoke test against a running server, list reply voices
docs/architecture/   HLD and LLD diagrams
docs/superpowers/    design notes and implementation plans (the sign language avatar's are here)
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
npm test              # unit tests, no browser or keys needed
npm run typecheck
```

## Reaction check (experimental)

Off by default. In Settings, "Camera reaction check" opens the front camera while you
read. In your browser, MediaPipe Face Landmarker turns each camera frame into 52
face-movement scores. Lehja learns your resting face for about 2 seconds, then for the
2 seconds after each tone tag appears it notes whether you **smiled**, **frowned**, looked
**surprised** or showed no change. It uses that two ways:

* **Reply tone suggestion.** "You smiled at that line. Reply warmly?" One tap uses it,
  one dismisses it. It never changes your reply on its own.
* **Model feedback.** Counts of (tag, reaction), for example "smiled at a caring tag", show
  which tags are met with a frown. They are a weak hint, not a label: people frown at
  caring nagging too. `GET /stats` shows the shared counts; Settings can download or delete
  the ones on your device.

What it is not: emotion reading. Faces do not reliably show feelings, and for people who
sign the face also carries grammar, so Lehja says "you smiled", never "you are happy".

**Privacy.** The video never leaves the phone: no frame is drawn, recorded or uploaded, and
turning the camera off (or the badge at the top) releases it. Only labels and counts are
kept, and they are sent to the server (`POST /api/feedback`, anonymous, rate-limited) only if
"Share anonymous counts" is on. The first time, a plain-language screen asks for consent.
Under India's DPDP Act a face is personal data, so keep this off for any demo where you
have not asked the person.

**Files.** The WebAssembly runtime is copied from `node_modules` into the build
(`web/scripts/copy-mediapipe.mjs`) so it is served from this site. The face model
(`face_landmarker.task`) is looked for at `/models/face_landmarker.task` and otherwise
downloaded by the browser from Google's MediaPipe storage the first time the camera is
turned on; to serve it yourself, put the file in `web/public/models/`. Its licence should be
checked before redistributing it.

**Testing without a camera.** In `npm run dev`, a page can set
`window.__lehjaFakeFace = (ms) => blendshapes` to feed made-up faces (the hook is removed
from production builds). `npm test` covers the reaction logic.

## Gesture replies (experimental)

Off by default. In Settings, "Gesture replies" watches the front camera for four hand
shapes and says a ready reply when you hold one for about a second: thumbs up says "Yes",
thumbs down says "No", open palm says "Please wait", a finger pointing up says "Please say
that again". This is a shortcut for typing, not sign language.

It uses MediaPipe's Gesture Recognizer on the device (`web/src/lib/hands.ts`); the video is
never saved or sent. The hold time, the "hand must go away before the next reply" rule and a
2.5 second cooldown keep a stray hand from speaking by accident (`web/src/lib/gesture.ts`).
It shares one camera with the reaction check (`web/src/lib/camera.ts`). The model is fetched
from Google's storage the first time (about 8 MB), or put it at
`web/public/models/gesture_recognizer.task`. In development,
`window.__lehjaFakeHand = (ms) => ({name, score})` feeds made-up hands.

## Sign language (beta)

On by default. It shows a practice avatar that signs the newest caption; Settings, "Sign
language (ISL) · beta", turns it off, and a saved choice is remembered on that device. On screens 1200 px wide or more it sits beside the captions, level with the
listening card. On phones a shorter version sits just above the reply bar, and on narrower
desktops just above the listening card. Captions always stay on.

* **What it does.** It looks each caption word up in a small fixed list (`web/src/lib/signWords.ts`,
  Hindi, English and Hinglish spellings) and plays the signs it has, in the order the words
  were spoken. That is signed words, **not ISL grammar**.
* **What it will not do.** Words it has no sign for are listed under "Not signed", never guessed
  and never fingerspelled. कल / kal is never signed, because it means both "yesterday" and
  "tomorrow". A caption can sign at most 12 words; the window says how many were left out.
* **Not checked by a signer.** The poses (`web/src/lib/sign.ts`) are our own rough approximations.
  **No ISL signer has checked them.** The window says so every time. Treat it as a demo, and read
  the caption for the exact words. Before anyone relies on it, a signer should check or replace every pose.
* **Face.** The avatar's face follows the tone sticker once it arrives (neutral until then, and
  when the tone is unclear).
* **Privacy and motion.** Everything runs in the browser: nothing is sent anywhere. Calm motion
  makes the avatar step between poses with no in-between frames.

## Privacy

Lehja does not store audio or captions. While listening is on, audio goes to
Sarvam for captions and sentence audio goes to Google Gemini for tone. Logs
hold durations only. Tell the people around you that Lehja is listening. The optional
camera reaction check and gesture replies keep video on your device (see above). The sign
language avatar runs entirely in your browser and sends nothing anywhere.

## Licence

MIT
