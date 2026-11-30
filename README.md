<div align="center">

# Lehja · लहजा

### Live captions that show what people say, and how they mean it.

Hindi, English and Hinglish captions with a tone tag under every line,
for deaf, hard-of-hearing and late-deafened people.

<p>
  <a href="https://lehja.onrender.com/app/"><img alt="Open the live app" src="https://img.shields.io/badge/Open_the_live_app-lehja.onrender.com-FFB627?style=for-the-badge&labelColor=141414"></a>
  <a href="#quick-start"><img alt="docker compose up, no keys needed" src="https://img.shields.io/badge/docker_compose_up-no_keys_needed-2496ED?style=for-the-badge&logo=docker&logoColor=white&labelColor=141414"></a>
</p>

<p>
  <img alt="Scaler x Wispr Flow: India Runs on Voice" src="https://img.shields.io/badge/Scaler_×_Wispr_Flow-India_Runs_on_Voice-7C5CFF?style=flat-square">
  <img alt="Theme: Everyday access for all" src="https://img.shields.io/badge/theme-Everyday_access_for_all-B8A4FF?style=flat-square">
  <a href="LICENSE"><img alt="MIT licence" src="https://img.shields.io/badge/licence-MIT-3DDC97?style=flat-square"></a>
  <img alt="API tests: 127 passing" src="https://img.shields.io/badge/API_tests-127_passing-3DDC97?style=flat-square&logo=pytest&logoColor=white">
  <img alt="Web tests: 82 passing" src="https://img.shields.io/badge/web_tests-82_passing-3DDC97?style=flat-square&logo=nodedotjs&logoColor=white">
</p>

<p>
  <img alt="Python 3.12" src="https://img.shields.io/badge/Python-3.12-3776AB?style=flat-square&logo=python&logoColor=white">
  <img alt="FastAPI" src="https://img.shields.io/badge/FastAPI-0.165-009688?style=flat-square&logo=fastapi&logoColor=white">
  <img alt="React 19" src="https://img.shields.io/badge/React-19-61DAFB?style=flat-square&logo=react&logoColor=black">
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-5.9-3178C6?style=flat-square&logo=typescript&logoColor=white">
  <img alt="Vite 8" src="https://img.shields.io/badge/Vite-8-646CFF?style=flat-square&logo=vite&logoColor=white">
  <img alt="Sarvam AI" src="https://img.shields.io/badge/Sarvam_AI-saaras_v4_·_bulbul-141414?style=flat-square">
  <img alt="Google Gemini" src="https://img.shields.io/badge/Gemini-3.5_flash--lite-8E75B2?style=flat-square&logo=googlegemini&logoColor=white">
  <img alt="MediaPipe" src="https://img.shields.io/badge/MediaPipe-on--device-0097A7?style=flat-square&logo=google&logoColor=white">
  <img alt="Hosted on Render" src="https://img.shields.io/badge/hosted_on-Render-46E3B7?style=flat-square&logo=render&logoColor=black">
</p>

**[Live app](https://lehja.onrender.com/app/)** ·
**[Landing page](https://lehja.onrender.com)** ·
[Quick start](#quick-start) ·
[How it works](#how-it-works) ·
[Architecture](#architecture) ·
[Status](#status)

<br>

<a href="https://lehja.onrender.com"><img src="docs/assets/landing.jpg" alt="Lehja landing page: the word सुनो with a film playing inside the letters, the line 'Listen, and hear how it was meant', and a live caption card" width="100%"></a>

</div>

> [!NOTE]
> The hosted link runs on Render's free plan. If nobody has visited for about 15 minutes, the first
> load takes about a minute to wake up. After that it is instant.

## Contents

- [Why Lehja](#why-lehja)
- [What it does](#what-it-does)
- [Screenshots](#screenshots)
- [Quick start](#quick-start)
- [Go live with your keys](#go-live-with-your-keys)
- [How it works](#how-it-works)
- [Architecture](#architecture)
- [Tech stack](#tech-stack)
- [Status](#status)
- [Testing](#testing)
- [Camera and sign language features](#camera-and-sign-language-features)
- [Privacy and safety](#privacy-and-safety)
- [Host it](#host-it)
- [Develop](#develop)
- [Repo layout](#repo-layout)
- [Roadmap](#roadmap)
- [Team](#team)
- [Licence](#licence)

## Why Lehja

Captions tell a deaf reader **what** was said. They drop **how** it was said, and in Indian homes
that is often the whole message. "खाना खा ले! दस बज गए हैं" shouted from the kitchen is care,
not anger. "वाह, बहुत अच्छा किया" in a flat voice is not praise. A hearing person gets that
from the voice; a caption reader gets the words and has to guess.

Lehja keeps the caption exactly as spoken and adds one short tag under it that keeps two
things apart: how the voice **sounded** and what the speaker most likely **meant**.

| What was said | Lehja's tag |
| --- | --- |
| Maa telling you to eat, loudly | **Sounds loud · Means caring** |
| Nice words in a flat voice | **Sounds flat · Means sarcastic** |
| "आज तो hero लग रहा है!" | **Sounds excited · Means teasing** |
| Real anger | **Sounds loud · Means angry** (Lehja does not soften it) |
| A short or mumbled line | **Tone unclear**. When Lehja is not sure, it says so instead of guessing. |

## What it does

| | Feature | |
| :---: | --- | --- |
| 🗣️ | **Live captions** | Hindi, English and Hinglish (code-mixed) speech, final about a second after each sentence. |
| 🏷️ | **Tone tags** | "Sounds X · Means Y" under each line, about 2 s after the caption. Tap a tag to see why. |
| 🤚 | **Honest when unsure** | A confidence gate shows "Tone unclear" rather than a wrong guess. A new voice gets "how it sounded" only for its first 30 s while Lehja learns its normal level. |
| ⌨️ | **Reply by typing** | Type, or dictate with **Wispr Flow**. Lehja speaks the reply in the tone you pick (warm, plain or urgent), or shows it big on screen for the other person to read. |
| 🧏 | **Sign language avatar** (beta) | Signs the caption words it knows, beside the captions. Words it does not know are listed, never guessed. |
| 📷 | **Gesture replies** (experimental) | Thumbs up says "Yes", open palm says "Please wait". Runs on the device, video never leaves it. |
| 🙂 | **Reaction check** (experimental) | Notices if you smiled or frowned at a line and suggests a reply tone. On the device only. |
| ♿ | **Built for reading** | Big text option, dark paper, calm motion, emoji can be turned off; meaning is always a word, never colour alone. |
| 🎬 | **Works with no keys** | `docker compose up` boots a full demo conversation through the same messages the live pipeline sends. |

## Screenshots

<table>
  <tr>
    <td width="68%"><img src="docs/assets/app-desktop.jpg" alt="Lehja app on desktop during the demo: captions with 'Sounds loud, Means caring' and 'Sounds even, still learning this voice' tags, the sign language avatar signing 'phone', and the reply panel with Warm, Plain and Urgent"></td>
    <td width="32%"><img src="docs/assets/app-phone.jpg" alt="Lehja app on a phone: a caption tagged 'Sounds loud, Means angry', a mumbled line reading tone, the sign avatar and the reply bar"></td>
  </tr>
  <tr>
    <td align="center"><sub>Desktop: captions, tone stickers, the signing avatar and the reply panel</sub></td>
    <td align="center"><sub>Phone: the same conversation at 390 px</sub></td>
  </tr>
</table>

## Quick start

> [!TIP]
> **For judges: no keys, no `.env`, one command.**

```bash
git clone https://github.com/Viscous106/lehja
cd lehja
docker compose up
```

| Open | What you get |
| --- | --- |
| http://localhost:8000 | The landing page |
| http://localhost:8000/app/ | The app. Press **Play the demo** |

Without keys Lehja starts in demo mode: the app says "Demo mode", and **Play the demo** plays a
sample conversation (coming home, dinner, at the shop, the neighbour, a mumbled line, plain
information, your reply) through the same WebSocket messages the live pipeline sends. **Start listening** explains that the speech key
is not set. `curl localhost:8000/healthz` checks the server.

Or skip the install and use the hosted app: **https://lehja.onrender.com/app/** (live mode,
microphone works on phones).

## Go live with your keys

```bash
cp .env.example .env            # add SARVAM_API_KEY and GEMINI_API_KEY
docker compose up --build -d
curl localhost:8000/api/status  # expect "mode":"live","stt":"live","tone":"live","tts":"live"
```

| Variable | What it does |
| --- | --- |
| `SARVAM_API_KEY` | Live captions (Sarvam `saaras:v4`) and spoken replies (`bulbul:v4-flash`). Get one at [dashboard.sarvam.ai](https://dashboard.sarvam.ai) |
| `GEMINI_API_KEY` | Tone of each sentence (`gemini-3.5-flash-lite`). Get one at [aistudio.google.com/apikey](https://aistudio.google.com/apikey) |
| `LEHJA_MODE` | `auto` (live if a Sarvam key is set), `demo` or `live` |
| `LEHJA_MAX_LIVE_SESSIONS`, `LEHJA_MAX_SESSION_MINUTES`, `LEHJA_SESSIONS_PER_HOUR_PER_IP`, `LEHJA_SPEAKS_PER_HOUR_PER_IP` | Cost guard for live mode and spoken replies |
| `LEHJA_FEEDBACK_PER_HOUR_PER_IP`, `LEHJA_FEEDBACK_PER_HOUR_TOTAL` | Limits for the anonymous reaction counts |
| `LEHJA_TRUST_PROXY` | `1` only behind your own reverse proxy, so limits use the `X-Forwarded-For` address |
| `LEHJA_TONE_MODEL`, `LEHJA_TONE_THRESHOLD`, `LEHJA_STT_LANGUAGE`, `LEHJA_VOICE_*` | Optional tuning, see [`.env.example`](.env.example) |

Every variable is optional and every one is listed in [`.env.example`](.env.example).

> [!IMPORTANT]
> Browsers only give a page the microphone on `https://` or `http://localhost`. Opening Lehja by
> LAN address (`http://192.168.x.x:8000`) shows the demo, but **Start listening** will say it
> needs https. To try it on a phone, use the hosted link or put the server behind an https tunnel.

## How it works

One FastAPI server on one port serves the web app, relays audio to Sarvam and runs the tone job.
**Captions never wait for tone**: each final caption goes to the screen at once, and its tone tag
follows a moment later and attaches to the same line by `id`.

```mermaid
sequenceDiagram
    autonumber
    participant B as Browser (React)
    participant S as Lehja server (FastAPI)
    participant STT as Sarvam saaras:v4
    participant G as Gemini 3.5 flash-lite
    participant TTS as Sarvam bulbul:v4-flash
    B->>S: 16 kHz mono PCM, ~100 ms frames (WS /ws)
    S->>STT: realtime stream, codemix
    STT-->>S: partial and final transcript
    S-->>B: caption_partial, then caption_final (id 7)
    par tone job, in parallel with the next sentence
        S->>S: voice cues vs this speaker's baseline (loudness, pitch, rate)
        S->>G: sentence audio + transcript + cues
        G-->>S: how it sounded, intent probabilities, reason
        S-->>B: tone (id 7): chip, unclear or cues_only
    end
    B->>S: POST /api/speak {text, tone: warm, neutral or urgent}
    S->>TTS: text with the voice for that tone
    TTS-->>S: audio
    S-->>B: audio_url, played on the phone speaker
```

### The tone gate

The gate in [`api/tone.py`](api/tone.py) is a pure function, and every rule is unit-tested with
fake model replies. Confidence is the model's top intent probability times how well the model's
"how it sounded" agrees with the measured voice cues.

```mermaid
flowchart LR
    A([caption_final]) --> B{"at least 1.5 s<br>of speech?"}
    B -- no --> X["cues_only<br><i>how it sounded</i>"]
    B -- yes --> C{"30 s of this<br>voice heard?"}
    C -- no --> X
    C -- yes --> D{"clear speech and<br>a valid model reply?"}
    D -- no --> X
    D -- yes --> E{"confidence<br>≥ 0.6?"}
    E -- yes --> F["chip<br><b>Sounds loud · Means caring</b>"]
    E -- no --> U["unclear<br><b>Tone unclear</b>"]
```

Intents: caring, worried, sarcastic, teasing, angry, neutral. The threshold (`LEHJA_TONE_THRESHOLD`,
default 0.6) is tuned with the eval harness in [`eval/`](eval/README.md).

### Tag design

The tag follows what deaf and hard-of-hearing users asked for in caption research: captions stay
plain and legible and never move once shown, there is one tag per line attached to it, and the
meaning is always written as a word, so the sticker colour and face are never the only signal.
In Settings you can make text bigger, turn tags or emoji off, always show the reasons, switch to
dark paper, or turn motion down to plain fades.

<details>
<summary><b>Message contract</b> (WebSocket and HTTP)</summary>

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

</details>

## Architecture

High level: who uses Lehja, how it is deployed, and what happens for one sentence and one reply.

![Lehja high-level design](docs/architecture/lehja-hld.png)

Low level: backend and frontend parts, the tone gate, modes and failures, the message contract and the decision log.

![Lehja low-level design](docs/architecture/lehja-lld.png)

Editable board: [open in Excalidraw](https://excalidraw.com/#json=Exiv52PF0XjRdS1Rh2LEm,i-v5HNNZjCj2Ff3z0mMfLA).
The source file is [`docs/architecture/lehja-architecture.excalidraw`](docs/architecture/lehja-architecture.excalidraw)
(open it at excalidraw.com with File > Open). SVG versions sit next to the PNGs.

> [!NOTE]
> The diagrams were drawn before the camera features and the sign language avatar. Those run only
> in the browser and add nothing to the server or the message contract, so the server side of the
> diagrams is still accurate; the frontend parts diagram (LLD-3) does not list them.

## Tech stack

| Layer | Choice | Why |
| --- | --- | --- |
| Speech to text | Sarvam `saaras:v4`, realtime, `codemix` | Indian languages and Hinglish in one stream |
| Tone | Google `gemini-3.5-flash-lite` (audio + transcript) and our own voice cues (`librosa`) | Hears the audio, not just the words; cues keep it grounded |
| Spoken replies | Sarvam `bulbul:v4-flash` | Indian voices for Hindi and English, a different voice per tone |
| Dictation | Wispr Flow | Fast replies for readers who prefer to speak |
| Server | Python 3.12, FastAPI, uvicorn | One port for the app, the WebSocket relay and the API |
| Web | React 19, TypeScript, Vite 8, motion, GSAP, three.js | Two pages: landing at `/`, app at `/app/` |
| On-device vision | MediaPipe Tasks Vision (Face Landmarker, Gesture Recognizer) | Camera features without sending video anywhere |
| Ship | Docker (multi-stage: Node 22 builds the web app, Python 3.12 serves it), Render blueprint | Same image locally and hosted |

## Status

| Part | State |
| --- | --- |
| Docker boot with no keys, demo replay, caption and tone UI, reply big screen, settings | ✅ Working |
| Live captions (Sarvam realtime relay, retries, demo fallback) | ✅ Working with real keys: Hindi, English and Hinglish lines final about a second after they are spoken |
| Tone engine (voice cues + Gemini + gate) | ✅ Working with real keys: tag about 1.5 to 2.5 s after the caption (up to about 5 s on the free hosted plan). On 8 test lines the right tag 13 times out of 16, never a confidently wrong one (the rest show "Tone unclear") |
| Spoken replies (Bulbul, `/api/speak`) | ✅ Working with real keys: audio ready in under 1.5 s |
| Browser mic capture, reply playback, screen wake lock | ✅ Working in Chrome on desktop and at phone sizes; real-phone test pending |
| Hosted link (Render, `render.yaml`) | ✅ Live at https://lehja.onrender.com |
| Gesture replies (camera, experimental, off by default) | 🧪 Built; logic and UI tested with simulated hands, needs a test with a real hand and camera |
| Reaction check (camera, experimental, off by default) | 🧪 Built; logic and UI tested with simulated faces, needs a test with a real face and camera |
| Sign language avatar (beta, on by default) | 🧪 Built; signs a short word list, poses not yet checked by an ISL signer |
| Tone eval harness (`eval/`) | 🔧 Built; the threshold is still the starting value until our recorded clips are in |

## Testing

No keys needed for any of these.

```bash
cd api && pytest -q                 # 127 tests, about 20 s
cd web && npm test                  # 82 tests, no browser needed
cd web && npm run typecheck         # TypeScript, no errors
```

| Suite | Covers |
| --- | --- |
| `api/tests/test_tone_gate.py` | Every gate rule: too short, voice not learnt, unstable speech, model failure, threshold; real anger stays angry; the tone job's timeout and concurrency |
| `api/tests/test_live_pipeline.py` | Caption then tone with the same `id`, the frozen message shapes, a broken tone model never blocks captions, repeated partials sent once, cost guard and session time limit |
| `api/tests/test_stt_relay.py` | Sarvam relay: retries after 1, 2, 4 s then the demo, a rejected key falls back at once, keep-alive pings |
| `api/tests/test_keyless.py` | No keys at all: health and status, status never leaks keys, the full demo contract |
| `api/tests/test_limits.py`, `test_feedback.py` | Per-IP limits, bounded limiter memory, oversized frames ignored, feedback validation |
| `api/tests/test_cues.py`, `test_tts.py`, `test_eval.py` | Voice cues, spoken replies, eval metrics |
| `web/tests/*.test.mjs` | Mic audio conversion, reply player, shared camera, gesture and reaction logic, sign word lookup and timeline |

<details>
<summary><b>Test it with your keys</b></summary>

1. **Live captions and tone, in the browser.** Open http://localhost:8000/app/, press Start
   listening, speak Hindi, English or Hinglish. Captions appear about a second after you stop; a
   tone tag follows within about 2 s. The first ~30 s of a voice show how it sounded only: Lehja
   is still learning your normal volume and pitch.
2. **Same thing without a browser mic** (needs `ffmpeg` and `pip install websockets`):
   `python scripts/smoke.py some-clip.wav` streams the clip in real time and prints when each
   caption and tag arrived. Add `--speak "theek hai" --tone warm` to test spoken replies and save
   `smoke-reply.mp3`.
3. **Pick the reply voices.** `python scripts/list_voices.py` shows which speakers your key
   accepts. Listen, then set `LEHJA_VOICE_WARM_EN` and friends in `.env`.
4. **Measure the tone engine and choose the threshold.** Record clips, fill `eval/labels.csv`,
   run `python eval/eval_tone.py`. See [`eval/README.md`](eval/README.md).
5. **Check the failure paths.** A wrong `SARVAM_API_KEY` shows a "key rejected" banner and falls
   back to the demo. Unplug the network mid-sentence: captions retry after 1, 2, 4 s, then the
   demo. `curl localhost:8000/stats` shows counts and timings only, never captions or audio.

</details>

## Camera and sign language features

<details>
<summary><b>Sign language avatar (beta)</b>: on by default</summary>

<br>

It shows a practice avatar that signs the newest caption; Settings, "Sign language (ISL) · beta",
turns it off, and a saved choice is remembered on that device. On screens 1200 px wide or more it
sits beside the captions, level with the listening card. On phones a shorter version sits just
above the reply bar, and on narrower desktops just above the listening card. Captions always stay on.

* **What it does.** It looks each caption word up in a small fixed list
  ([`web/src/lib/signWords.ts`](web/src/lib/signWords.ts), Hindi, English and Hinglish spellings)
  and plays the signs it has, in the order the words were spoken. That is signed words,
  **not ISL grammar**.
* **What it will not do.** Words it has no sign for are listed under "Not signed", never guessed
  and never fingerspelled. कल / kal is never signed, because it means both "yesterday" and
  "tomorrow". A caption can sign at most 12 words; the window says how many were left out.
* **Not checked by a signer.** The poses ([`web/src/lib/sign.ts`](web/src/lib/sign.ts)) are our
  own rough approximations. **No ISL signer has checked them.** The window says so every time.
  Treat it as a demo, and read the caption for the exact words. Before anyone relies on it, a
  signer should check or replace every pose.
* **Face.** The avatar's face follows the tone sticker once it arrives (neutral until then, and
  when the tone is unclear).
* **Privacy and motion.** Everything runs in the browser: nothing is sent anywhere. Calm motion
  makes the avatar step between poses with no in-between frames.

Design notes and the plan are in [`docs/superpowers/`](docs/superpowers/).

</details>

<details>
<summary><b>Gesture replies (experimental)</b>: off by default</summary>

<br>

In Settings, "Gesture replies" watches the front camera for four hand shapes and says a ready
reply when you hold one for about a second: thumbs up says "Yes", thumbs down says "No", open palm
says "Please wait", a finger pointing up says "Please say that again". This is a shortcut for
typing, not sign language.

It uses MediaPipe's Gesture Recognizer on the device ([`web/src/lib/hands.ts`](web/src/lib/hands.ts));
the video is never saved or sent. The hold time, the "hand must go away before the next reply"
rule and a 2.5 second cooldown keep a stray hand from speaking by accident
([`web/src/lib/gesture.ts`](web/src/lib/gesture.ts)). It shares one camera with the reaction check
([`web/src/lib/camera.ts`](web/src/lib/camera.ts)). The model is fetched from Google's storage the
first time (about 8 MB), or put it at `web/public/models/gesture_recognizer.task`. In development,
`window.__lehjaFakeHand = (ms) => ({name, score})` feeds made-up hands.

</details>

<details>
<summary><b>Reaction check (experimental)</b>: off by default</summary>

<br>

In Settings, "Camera reaction check" opens the front camera while you read. In your browser,
MediaPipe Face Landmarker turns each camera frame into 52 face-movement scores. Lehja learns your
resting face for about 2 seconds, then for the 2 seconds after each tone tag appears it notes
whether you **smiled**, **frowned**, looked **surprised** or showed no change. It uses that two ways:

* **Reply tone suggestion.** "You smiled at that line. Reply warmly?" One tap uses it, one
  dismisses it. It never changes your reply on its own.
* **Model feedback.** Counts of (tag, reaction), for example "smiled at a caring tag", show which
  tags are met with a frown. They are a weak hint, not a label: people frown at caring nagging too.
  `GET /stats` shows the shared counts; Settings can download or delete the ones on your device.

What it is not: emotion reading. Faces do not reliably show feelings, and for people who sign the
face also carries grammar, so Lehja says "you smiled", never "you are happy".

**Privacy.** The video never leaves the phone: no frame is drawn, recorded or uploaded, and turning
the camera off (or the badge at the top) releases it. Only labels and counts are kept, and they are
sent to the server (`POST /api/feedback`, anonymous, rate-limited) only if "Share anonymous counts"
is on. The first time, a plain-language screen asks for consent. Under India's DPDP Act a face is
personal data, so keep this off for any demo where you have not asked the person.

**Files.** The WebAssembly runtime is copied from `node_modules` into the build
(`web/scripts/copy-mediapipe.mjs`) so it is served from this site. The face model
(`face_landmarker.task`) is looked for at `/models/face_landmarker.task` and otherwise downloaded
by the browser from Google's MediaPipe storage the first time the camera is turned on; to serve it
yourself, put the file in `web/public/models/`. Its licence should be checked before
redistributing it.

**Testing without a camera.** In `npm run dev`, a page can set
`window.__lehjaFakeFace = (ms) => blendshapes` to feed made-up faces (the hook is removed from
production builds). `npm test` covers the reaction logic.

</details>

## Privacy and safety

- **Nothing stored.** Lehja does not store audio or captions. While listening is on, audio goes to
  Sarvam for captions and sentence audio goes to Google Gemini for tone. Logs hold durations only.
- **Replies are temporary.** Spoken replies are kept in memory for a few minutes, never on disk.
- **Camera stays on the device.** The reaction check and gesture replies keep video on your device.
  The sign language avatar runs entirely in your browser and sends nothing anywhere.
- **No content in stats.** `GET /stats` shows counts and timings only.
- **Cost guard.** Live sessions, session length, spoken replies and feedback are capped per IP and
  in total, so a public link cannot run up a bill.
- **Keys stay out of the repo.** `.env` is gitignored; hosted keys live in Render's environment.

Tell the people around you that Lehja is listening.

## Host it

[`render.yaml`](render.yaml) deploys the same Docker image to Render (Singapore, free plan):

1. On https://dashboard.render.com choose **New > Blueprint** and pick this repo.
2. Render asks for `SARVAM_API_KEY` and `GEMINI_API_KEY`. Paste them there; they stay in Render's
   environment, never in the repo. Leave them empty and the link runs the demo.
3. Deploy. The page is served over https, so the microphone works on phones too.

The free plan sleeps after 15 minutes without visitors, so the first visit after that takes about
a minute to wake up. The cost guard (2 live sessions at a time, 10 minutes each) is set in
`render.yaml`. Gemini's free tier also limits requests per minute; when a fast conversation hits
it, tags fall back to "how it sounded" for a moment instead of failing.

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
docs/assets/         README screenshots
docs/superpowers/    design notes and implementation plans (the sign language avatar's are here)
```

## Roadmap

- [x] Live Hindi, English and Hinglish captions with tone tags
- [x] Spoken replies in three tones, big-screen reply
- [x] Keyless demo, Docker image, hosted link
- [x] Camera gesture replies and reaction check (experimental)
- [x] Sign language avatar for a starter word list (beta)
- [ ] Test on real phones, with a real face and hand for the camera features
- [ ] Record 50 labelled clips and set the tone threshold from [`eval/`](eval/README.md)
- [ ] Have an ISL signer check or replace every sign pose
- [ ] Pick the reply voices by ear
- [ ] Replace the scripted demo with recorded conversations

## Team

Built by team **missingKeybord??** for the Scaler × Wispr Flow "India Runs on Voice" hackathon.

| | Built |
| --- | --- |
| **Abhinav Singh** ([OfficialAbhinavSingh](https://github.com/OfficialAbhinavSingh)) | App and landing page, mic capture and reply playback, hosting, tone prompt tuning |
| **Mahak Agarwal** ([mahakagarwal7](https://github.com/mahakagarwal7)) | Live caption relay and reply voice, voice cues and the tone gate, camera reaction check, gesture replies |
| **Yash Virulkar** ([Viscous106](https://github.com/Viscous106)) | Repo setup, sign language avatar |

## Licence

[MIT](LICENSE)
