import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, LayoutGroup, MotionConfig, motion, useMotionValueEvent } from "motion/react";
import { Composer, type SpeakPhase } from "./components/Composer";
import { Conversation } from "./components/Conversation";
import { SignWindow, type SignFeed } from "./components/SignAvatar";
import { IconPlay, IconSettings, IconStop } from "./components/Icons";
import { FlipScreen, ReactionConsent, SettingsSheet } from "./components/Overlays";
import { REPLIES } from "./lib/gesture";
import { useGesture } from "./lib/useGesture";
import { CameraPill, GestureHold } from "./components/CameraPill";
import { useReaction } from "./lib/useReaction";
import { usePrefs, useMedia } from "./lib/prefs";
import { EASE, SNAP, useVoiceLevel, type LevelMode } from "./lib/motion";
import { Face, type Mood } from "./components/Faces";
import { SLAP } from "./components/feel";
import { LehjaSocket, apiBase, type SocketState } from "./lib/socket";
import { MicError, startMic, type Mic } from "./lib/mic";
import { Player } from "./lib/player";
import { useWakeLock } from "./lib/wakeLock";
import type { Item, ReplyTone, ServerMsg, StatusMsg } from "./lib/types";

const REPLY_VOICE = { warm: "a warm", neutral: "a plain", urgent: "an urgent" } as const;
// Server errors that mean live captions are not (or no longer) running.
// Every stt_* code (key rejected, bad request, provider unreachable) also stops the mic.
const MIC_STOPPERS = new Set(["key_not_set", "stt_not_ready", "busy", "rate_limited", "session_limit"]);
const stopsMic = (code: string) => MIC_STOPPERS.has(code) || code.startsWith("stt_");
// The server says "Showing the demo instead" for these; the app keeps that promise.
const FALLS_BACK_TO_DEMO = new Set(["stt_key_rejected", "stt_unavailable"]);

const NO_LIVE = {
  key_not_set: "Live captions need a speech key (SARVAM_API_KEY in .env). Play the demo to see Lehja work without one.",
  off: "This server is in demo mode, so live captions are off. Play the demo instead.",
} as const;

type Flip = { text: string; tone: ReplyTone; key: string; note?: string };
type Clip = { url: string; text: string; tone: ReplyTone };

// Keep the spoken audio of the last few replies in the browser: the server
// forgets it after five minutes, and replaying should not cost another voice call.
const KEEP_CLIPS = 20;
// After Lehja stops talking, wait this long before the mic sends again,
// so the end of its own voice is not captioned as "them".
const MIC_RESUME_MS = 300;
type Demo = { running: boolean; label: string; scenes: number; seen: number };

// Three blank stickers waiting for something to be said.
const BLANKS: { mood: Mood; cls: string; x: number; r: number }[] = [
  { mood: "caring", cls: "tone-caring", x: 64, r: -3 },
  { mood: "sarcastic", cls: "tone-sarcastic", x: 0, r: 1 },
  { mood: "unclear", cls: "tone-unclear", x: -64, r: 3 },
];

export default function App() {
  const [prefs, setPrefs] = usePrefs();
  const wide = useMedia("(min-width: 960px)");
  // Room for the signing window beside the captions without squeezing them.
  const roomy = useMedia("(min-width: 1200px)");
  const [status, setStatus] = useState<StatusMsg | null>(null);
  const [sock, setSock] = useState<SocketState>("connecting");
  const [items, setItems] = useState<Item[]>([]);
  const [partial, setPartial] = useState("");
  const [voiceUntil, setVoiceUntil] = useState(0);
  const [demo, setDemo] = useState<Demo>({ running: false, label: "", scenes: 0, seen: 0 });
  const [listening, setListening] = useState(false);
  const [micStarting, setMicStarting] = useState(false);
  const [notice, setNotice] = useState("");
  const [reply, setReply] = useState("");
  const [replyTone, setReplyTone] = useState<ReplyTone>("warm");
  const [lastSaid, setLastSaid] = useState<{ text: string; tone: ReplyTone; key: string } | null>(null);
  const [phase, setPhase] = useState<SpeakPhase>("idle");
  // The reply being spoken right now, so its words can light up as they are said.
  const [spoken, setSpoken] = useState<{ key: string; text: string } | null>(null);
  const [flip, setFlip] = useState<Flip | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [consentFor, setConsentFor] = useState<"face" | "hands" | null>(null);
  const [, tick] = useState(0);
  // Reaction check (camera). Off until the user turns it on; everything stays in this tab.
  const react = useReaction({ notify: setNotice, share: prefs.reactShare, suggest: prefs.reactSuggest });
  const watchReaction = react.watch;
  const speakingNow = useRef(false);
  const gesture = useGesture({
    notify: setNotice,
    onGesture: (g) => {
      // One voice at a time: a hold that completes while Lehja is talking (a reply or a demo
      // line) is dropped, and the user is told so instead of the bar filling for nothing.
      if (speakingNow.current || player.playing) {
        setNotice("Lehja is still speaking. Hold the hand shape again when it stops.");
        return;
      }
      void sayReply(REPLIES[g].text, REPLIES[g].tone, false);
    },
  });

  const socket = useRef<LehjaSocket | null>(null);
  const run = useRef(0);
  const partialRef = useRef("");
  const mic = useRef<Mic | null>(null);
  // Bumped on every stop, so a mic that finishes starting after the user
  // pressed Stop (or the socket dropped) is closed instead of used.
  const micRun = useRef(0);
  // True once a real (mic) caption has been shown; the demo must not wipe those.
  const heardLive = useRef(false);
  // Keeps the "why" notice on screen when the app starts the demo by itself.
  const keepNotice = useRef(false);
  // key -> the reply's audio plus its words, so replay works even after the demo clears the screen.
  const clips = useRef(new Map<string, Clip>());
  const speechRun = useRef(0);
  const idleTimer = useRef(0);
  const [voiced, setVoiced] = useState<ReadonlySet<string>>(new Set());
  const [player] = useState(
    () =>
      new Player({
        // The mic stays open but stops sending while Lehja speaks.
        onStart: () => mic.current?.setSending(false),
        onEnd: () =>
          window.setTimeout(() => {
            if (!player.playing) mic.current?.setSending(true);
          }, MIC_RESUME_MS),
      }),
  );

  const stopMic = useCallback((tellServer: boolean) => {
    micRun.current++;
    const m = mic.current;
    mic.current = null;
    if (m) void m.stop();
    if (tellServer) socket.current?.send({ t: "mic_stop" });
    setListening(false);
    setMicStarting(false);
    // The server gets a moment to send the last sentence as a final caption.
    // Anything still half-heard after that would otherwise sit on screen as "speaking".
    const left = partialRef.current;
    if (left) {
      window.setTimeout(() => {
        if (partialRef.current === left) {
          partialRef.current = "";
          setPartial("");
        }
      }, 2500);
    }
  }, []);

  const onMessage = useCallback((m: ServerMsg) => {
    switch (m.t) {
      case "status":
        setStatus(m);
        break;
      case "caption_partial":
        partialRef.current = m.text;
        setPartial(m.text);
        setVoiceUntil(Date.now() + 900);
        break;
      case "caption_final": {
        if (mic.current) heardLive.current = true;
        const fromPartial = partialRef.current !== "";
        partialRef.current = "";
        setPartial("");
        setVoiceUntil(Date.now() + 500);
        react.forget(m.id); // ids restart on a new connection: never show an old line's label
        setItems((xs) => [
          ...xs,
          { kind: "caption", key: `c${run.current}-${m.id}`, id: m.id, text: m.text, at: Date.now(), fromPartial },
        ]);
        break;
      }
      case "tone":
        // Tone arrives after its caption; attach it to the right line by id.
        setItems((xs) => xs.map((x) => (x.kind === "caption" && x.id === m.id ? { ...x, tone: m } : x)));
        // The next two seconds of the reader's face are their reaction to this line and tag.
        watchReaction(m.id, { state: m.state, intent: m.state === "chip" ? (m.intent ?? null) : null });
        break;
      case "demo":
        if (m.event === "start") {
          run.current += 1;
          react.forget();
          setItems([]);
          setPartial("");
          if (keepNotice.current) keepNotice.current = false;
          else setNotice("");
          setDemo({ running: true, label: m.label, scenes: m.scenes ?? 0, seen: 0 });
        } else if (m.event === "scene") {
          setDemo((d) => ({ ...d, seen: d.seen + 1 }));
          setItems((xs) => [...xs, { kind: "scene", key: `s${run.current}-${xs.length}`, title: m.title, note: m.note }]);
        } else if (m.event === "reply") {
          setItems((xs) => [
            ...xs,
            {
              kind: "reply",
              key: `r${run.current}-${xs.length}`,
              text: m.text,
              tone: m.tone,
              at: Date.now(),
              note: `With a voice key, Lehja speaks this aloud in ${REPLY_VOICE[m.tone]} voice.`,
            },
          ]);
        } else if (m.event === "audio") {
          void player.play(`${apiBase()}${m.src}`);
        } else {
          // "stopped" can arrive just after the mic started; keep a live half-line.
          if (!mic.current) setPartial("");
          setDemo((d) => ({ ...d, running: false }));
        }
        break;
      case "error":
        if (stopsMic(m.code)) stopMic(true); // mic_stop is harmless if the server already ended it
        if (FALLS_BACK_TO_DEMO.has(m.code) && !heardLive.current) {
          keepNotice.current = true;
          socket.current?.send({ t: "demo_start", speed: 1 });
        }
        setNotice(m.message);
        break;
    }
  }, [stopMic, player, watchReaction]);

  const onSockState = useCallback(
    (st: SocketState) => {
      setSock(st);
      // The live session lives on the connection. A new connection starts with no session.
      if (st === "closed") {
        if (mic.current) setNotice("Connection lost. Tap Listen to start again.");
        stopMic(false);
        // The server also ends the demo when the connection drops, without a message.
        setPartial("");
        partialRef.current = "";
        setDemo((d) => (d.running ? { ...d, running: false } : d));
      }
    },
    [stopMic],
  );

  useEffect(() => {
    const s = new LehjaSocket({ onMessage, onState: onSockState });
    socket.current = s;
    s.connect();
    return () => {
      stopMic(false);
      player.stop();
      s.close();
    };
  }, [onMessage, onSockState, stopMic, player]);

  // Re-check "is someone speaking" shortly after the last caption event.
  useEffect(() => {
    const left = voiceUntil - Date.now();
    if (left <= 0) return;
    const id = window.setTimeout(() => tick((n) => n + 1), left + 20);
    return () => window.clearTimeout(id);
  }, [voiceUntil]);

  useEffect(() => {
    if (!notice) return;
    const id = window.setTimeout(() => setNotice(""), 7000);
    return () => window.clearTimeout(id);
  }, [notice]);

  const voiceActive = phase === "speaking" || Date.now() < voiceUntil || partial !== "";
  const levelMode: LevelMode = voiceActive ? "voice" : listening ? "listening" : "idle";
  useWakeLock(listening || demo.running || phase === "speaking");
  const micLevel = useCallback(() => mic.current?.level() ?? 0, []);
  // While Lehja talks the mic is paused, so the orb follows the voice, not the mic.
  const level = useVoiceLevel(levelMode, prefs.calm, listening && phase !== "speaking" ? micLevel : undefined);
  const glow = useRef<HTMLDivElement>(null);
  useMotionValueEvent(level, "change", (v) => glow.current?.style.setProperty("--lvl", v.toFixed(3)));

  const playDemo = () => {
    player.prime(); // the demo's voice clips play later, outside this tap
    if (mic.current || micStarting) stopMic(true); // the demo and the mic would talk over each other
    socket.current?.send({ t: "demo_start", speed: 1 });
  };
  const stopDemo = () => {
    player.stop(); // a demo voice clip may be mid-sentence
    socket.current?.send({ t: "demo_stop" });
  };
  const toggleListen = () => {
    setNotice("");
    if (listening || micStarting) {
      stopMic(true);
      return;
    }
    // No point asking for the mic when the server cannot caption it.
    if (status && status.stt !== "live") {
      setNotice(status.stt === "key_not_set" ? NO_LIVE.key_not_set : NO_LIVE.off);
      return;
    }
    if (sock !== "open") {
      setNotice("Reconnecting to Lehja. Try again in a moment.");
      return;
    }
    if (demo.running) stopDemo();
    const runId = ++micRun.current;
    setMicStarting(true);
    // startMic must run inside this click: iOS only unlocks audio during a user gesture.
    const onEnded = () => {
      if (runId !== micRun.current) return;
      stopMic(true);
      setNotice("The microphone was disconnected. Tap Listen to start again.");
    };
    startMic((pcm) => socket.current?.sendAudio(pcm), onEnded).then(
      (m) => {
        if (runId !== micRun.current) {
          void m.stop();
          return;
        }
        mic.current = m;
        if (player.playing) m.setSending(false); // Lehja is mid-sentence; the player's end resumes it
        socket.current?.send({ t: "mic_start" });
        setMicStarting(false);
        setListening(true);
      },
      (err: unknown) => {
        if (runId !== micRun.current) return;
        setMicStarting(false);
        setNotice(err instanceof MicError ? err.message : "Could not start the microphone.");
      },
    );
  };

  /** Asks the server for the voice and keeps it as a local blob. Returns a URL or a note for the flip screen. */
  const fetchVoice = async (text: string, tone: ReplyTone): Promise<{ url: string } | { note: string }> => {
    const ctl = new AbortController();
    const timer = window.setTimeout(() => ctl.abort(), 15000);
    try {
      const r = await fetch(`${apiBase()}/api/speak`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text, tone }),
        signal: ctl.signal,
      });
      const body = (await r.json().catch(() => ({}))) as { audio_url?: string; message?: string };
      if (!r.ok || !body.audio_url) {
        const msg = body.message ?? "Could not speak this aloud.";
        // Some server messages already say what to do next.
        return { note: /this screen/i.test(msg) ? msg : `${msg} Show this screen instead.` };
      }
      const a = await fetch(`${apiBase()}${body.audio_url}`, { signal: ctl.signal });
      if (!a.ok) return { note: "The voice did not come through. Show this screen instead." };
      return { url: URL.createObjectURL(await a.blob()) };
    } catch {
      return { note: "Could not reach Lehja. Show this screen instead." };
    } finally {
      window.clearTimeout(timer);
    }
  };

  const remember = (key: string, clip: Clip) => {
    const map = clips.current;
    const prev = map.get(key);
    if (prev && prev.url !== clip.url && prev.url !== player.current) URL.revokeObjectURL(prev.url);
    map.delete(key); // re-insert so the map stays in least-recently-used order
    map.set(key, clip);
    for (const [k, c] of map) {
      if (map.size <= KEEP_CLIPS) break;
      if (c.url === player.current) continue; // never pull audio out from under the player
      URL.revokeObjectURL(c.url);
      map.delete(k);
    }
    setVoiced(new Set(map.keys()));
  };

  /** Speaks one reply. `key` "draft" (Show big on unsent text) is never cached: the text may still change. */
  const say = async (key: string, text: string, tone: ReplyTone): Promise<string | undefined> => {
    const hit = clips.current.get(key);
    let url: string;
    if (hit) {
      url = hit.url;
      remember(key, hit); // mark as recently used
    } else {
      const got = await fetchVoice(text, tone);
      if ("note" in got) return got.note;
      url = got.url;
      if (key !== "draft") remember(key, { url, text, tone });
    }
    const res = await player.play(url);
    if (key === "draft") URL.revokeObjectURL(url);
    if (res === "blocked") return "This browser blocked the sound. Tap Read aloud, or show this screen instead.";
    if (res === "failed") return "Could not play the voice. Show this screen instead.";
    return undefined;
  };

  const runSpeech = async (key: string, text: string, tone: ReplyTone) => {
    const id = ++speechRun.current;
    window.clearTimeout(idleTimer.current);
    setPhase("speaking");
    setSpoken({ key, text });
    // Hold "speaking" at least briefly so a fast failure still reads as an attempt.
    const [note] = await Promise.all([say(key, text, tone), new Promise((r) => setTimeout(r, 600))]);
    // If a newer speech started meanwhile, it owns the phase; this one must not end it.
    if (id === speechRun.current) {
      setSpoken(null);
      setPhase("done");
      idleTimer.current = window.setTimeout(() => setPhase("idle"), 1400);
    }
    return note;
  };

  const replay = (key: string) => {
    const clip = clips.current.get(key);
    if (!clip || phase === "speaking") return;
    player.prime();
    void runSpeech(key, clip.text, clip.tone).then(
      (note) => note && setFlip({ text: clip.text, tone: clip.tone, key, note }),
    );
  };

  /** Shows a reply from the reader and says it aloud. */
  const sayReply = async (text: string, tone: ReplyTone, fromTap = true) => {
    const key = `u${Date.now()}`;
    if (fromTap) player.prime(); // inside the tap, before any await. A hand shape is not a tap: the toggle primed it.
    setItems((xs) => [...xs, { kind: "reply", key, text, tone, at: Date.now(), mine: true }]);
    setLastSaid({ text, tone, key });
    react.dismissSuggestion();
    const note = await runSpeech(key, text, tone);
    if (note) setFlip({ text, tone, key, note });
  };

  const speak = async () => {
    const text = reply.trim();
    if (!text) return;
    setReply("");
    await sayReply(text, replyTone);
  };

  speakingNow.current = phase === "speaking";
  const camAvailable = typeof navigator !== "undefined" && !!navigator.mediaDevices?.getUserMedia;
  const toggleReaction = () => {
    if (react.phase !== "off") {
      react.stop();
      return;
    }
    if (!prefs.reactConsent) {
      setConsentFor("face");
      return;
    }
    void react.start();
  };
  const toggleGesture = () => {
    if (gesture.phase !== "off") {
      gesture.stop();
      return;
    }
    player.prime(); // a hand shape is not a tap, so allow sound now, inside this one
    if (!prefs.gestureConsent) {
      setConsentFor("hands");
      return;
    }
    void gesture.start();
  };
  // Runs inside the click on "Allow the camera": browsers only open the camera after a tap.
  const allowCamera = () => {
    const kind = consentFor;
    setConsentFor(null);
    if (kind === "hands") {
      player.prime();
      setPrefs({ gestureConsent: true });
      void gesture.start();
    } else {
      setPrefs({ reactConsent: true });
      void react.start();
    }
  };
  const stopCamera = () => {
    react.stop();
    gesture.stop();
  };
  const exportReaction = () => {
    const url = URL.createObjectURL(new Blob([react.exportJson()], { type: "application/json" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "lehja-reaction-counts.json";
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const isDemo = status?.mode !== "live";
  const open = sock === "open";
  const chip = !open
    ? { cls: "is-wait", word: "Connecting" }
    : micStarting
      ? { cls: "is-wait", word: "Starting mic" }
      : listening
        ? { cls: "is-rec", word: "Listening" }
        : demo.running
          ? { cls: "is-demo", word: "Playing demo" }
          : isDemo
            ? { cls: "is-demo", word: "Demo mode" }
            : { cls: "is-ready", word: "Ready" };
  const progress = useCallback(() => player.progress, [player]);
  // Sign language (beta): the newest caption and its tone. A new caption changes `key`, so signing restarts.
  const signFeed = useMemo<SignFeed | null>(() => {
    if (!prefs.sign) return null;
    const captions = items.filter((x): x is Extract<Item, { kind: "caption" }> => x.kind === "caption");
    const last = captions[captions.length - 1];
    return { text: last?.text ?? "", key: last?.key ?? "none", tone: last?.tone, line: captions.length };
  }, [prefs.sign, items]);
  const orbState = voiceActive ? "voice" : listening ? "listening" : "idle";
  const stateWord = micStarting
    ? "Asking for the mic…"
    : phase === "speaking"
      ? "Lehja is speaking"
      : voiceActive
        ? "Hearing someone"
        : listening
          ? "Listening"
          : demo.running
            ? "Demo is playing"
            : "Tap the ear sticker to listen";

  const empty = (
    <div className="welcome">
      <div className="blank-stickers" aria-hidden="true">
        {BLANKS.map((b, i) => (
          <motion.span
            key={b.mood}
            className={`blank-sticker ${b.cls}`}
            initial={{ opacity: 0, x: b.x, rotate: 0, scale: 1.25 }}
            animate={{ opacity: 1, x: 0, rotate: b.r, scale: 1 }}
            transition={{ default: { ...SLAP, delay: 0.12 + i * 0.08 }, opacity: { duration: 0.15, delay: 0.12 + i * 0.08 } }}
          >
            <Face mood={b.mood} size={wide ? 52 : 42} />
            <span className="blank-lines">
              <i />
              <i />
            </span>
          </motion.span>
        ))}
      </div>
      <motion.p className="scribble welcome-scribble" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.4, delay: 0.45 }}>
        kuch bolo, hum sun rahe hain
      </motion.p>
      <motion.h1 initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.4, ease: EASE, delay: 0.1 }}>
        Put Lehja near whoever is talking.
      </motion.h1>
      <motion.p className="welcome-sub" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.4, delay: 0.25 }}>
        Every line shows up as a caption. Then a sticker lands on it: how it sounded, and what they most likely meant.
      </motion.p>
      <motion.div className="welcome-actions" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.35, delay: 0.4 }}>
        {status?.demo_available !== false && (
          <button type="button" className="btn-primary key-big" onClick={playDemo} disabled={!open}>
            <IconPlay />
            <span>Play the demo</span>
          </button>
        )}
        <button type="button" className="btn-quiet key-big" onClick={toggleListen} disabled={!open}>
          {micStarting ? "Starting the mic…" : listening ? "Stop listening" : "Start listening"}
        </button>
      </motion.div>
      <p className="hint">Tell the people around you that Lehja is listening. Nothing is saved.</p>
    </div>
  );

  return (
    <MotionConfig reducedMotion={prefs.calm ? "always" : "user"}>
      <LayoutGroup>
        <div className={`shell ${wide ? "is-wide" : ""} ${prefs.calm ? "is-calm" : ""}`}>
          <div className="wash" aria-hidden="true" />
          <div ref={glow} className={`edge-glow ${orbState !== "idle" ? "is-on" : ""}`} aria-hidden="true" />

          <header className="top glass-bar">
            <a className="brand" href="/">
              Lehja
              <span className="brand-dev" lang="hi" aria-hidden="true">
                लहजा
              </span>
            </a>
            <motion.span layout className={`status ${chip.cls}`} role="status" transition={SNAP}>
              <span className="status-dot" aria-hidden="true" />
              <AnimatePresence mode="popLayout" initial={false}>
                <motion.span
                  key={chip.word}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.2, ease: EASE }}
                >
                  {chip.word}
                </motion.span>
              </AnimatePresence>
            </motion.span>
            <CameraPill phase={react.phase} progress={react.progress} faceInView={react.faceInView} hands={gesture.phase} video={react.video ?? gesture.video} onStop={stopCamera} />
            <motion.button
              type="button"
              className="icon-btn"
              onClick={() => setSettingsOpen(true)}
              aria-label="Settings"
              whileHover={{ rotate: -8 }}
              whileTap={{ y: 3 }}
            >
              <IconSettings />
            </motion.button>
          </header>

          <AnimatePresence initial={false}>
            {status && isDemo && items.length > 0 && (
              <motion.section
                aria-label="Demo"
                className="demo-card glass-bar"
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: "auto" }}
                exit={{ opacity: 0, height: 0 }}
                transition={{ duration: 0.3, ease: EASE }}
              >
                <div className="demo-inner">
                  <div className="demo-text">
                    <p className="demo-title">{demo.running ? "Demo conversation" : "Demo finished"}</p>
                    <p className="demo-sub">{demo.label || "Sample voices, nothing is recorded."}</p>
                  </div>
                  {demo.scenes > 0 && (
                    <div
                      className="demo-progress"
                      role="progressbar"
                      aria-label="Demo progress"
                      aria-valuemin={0}
                      aria-valuemax={demo.scenes}
                      aria-valuenow={demo.seen}
                      aria-valuetext={`Scene ${demo.seen} of ${demo.scenes}`}
                    >
                      {Array.from({ length: demo.scenes }, (_, i) => (
                        <span key={i} className="seg-track">
                          <motion.span
                            className="seg-fill"
                            initial={false}
                            animate={{ scaleX: i < demo.seen - 1 ? 1 : i === demo.seen - 1 ? (demo.running ? 0.55 : 1) : 0 }}
                            transition={{ duration: 0.5, ease: EASE }}
                          />
                        </span>
                      ))}
                    </div>
                  )}
                  {demo.running ? (
                    <motion.button type="button" className="btn-quiet key-big small" onClick={stopDemo}>
                      <IconStop />
                      <span>Stop</span>
                    </motion.button>
                  ) : (
                    <motion.button type="button" className="btn-quiet key-big small" onClick={playDemo}>
                      <IconPlay />
                      <span>Play again</span>
                    </motion.button>
                  )}
                </div>
              </motion.section>
            )}
          </AnimatePresence>

          <AnimatePresence>
            {notice && (
              <motion.p
                className="notice"
                role="alert"
                initial={{ opacity: 0, y: -12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -12 }}
                transition={SNAP}
              >
                <span className="tape" aria-hidden="true" />
                {notice}
              </motion.p>
            )}
          </AnimatePresence>

          <main className="main">
            <Conversation
              items={items}
              partial={partial}
              prefs={prefs}
              onShowBig={(text, tone, key) => setFlip({ text, tone, key })}
              voiced={voiced}
              onReplay={replay}
              busy={phase === "speaking"}
              empty={empty}
              seen={react.seen}
            />
            {roomy && signFeed && (
              <div className="sign-col">
                <SignWindow feed={signFeed} />
              </div>
            )}
          </main>

          <aside className="panel">
            <Composer
              text={reply}
              tone={replyTone}
              phase={phase}
              wide={wide}
              level={level}
              orbState={orbState}
              stateWord={stateWord}
              listen={{ listening: listening || micStarting, starting: micStarting, disabled: !open, onToggle: toggleListen }}
              lastSaid={lastSaid}
              canReplay={!!lastSaid && voiced.has(lastSaid.key) && phase !== "speaking"}
              onReplay={replay}
              onText={setReply}
              onTone={setReplyTone}
              onSpeak={speak}
              onShowBig={(text, tone, key) => setFlip({ text, tone, key })}
              spoken={spoken}
              progress={progress}
              suggestion={react.suggestion}
              onUseSuggestion={(tone) => {
                setReplyTone(tone);
                react.dismissSuggestion();
              }}
              onDismissSuggestion={react.dismissSuggestion}
              sign={roomy ? null : signFeed}
            />
          </aside>

          <AnimatePresence>
            {flip && (
              <FlipScreen
                key="flip"
                text={flip.text}
                tone={flip.tone}
                layoutKey={flip.key}
                note={flip.note}
                speaking={phase === "speaking"}
                saying={phase === "speaking" && spoken?.key === flip.key}
                progress={progress}
                onReadAloud={async () => {
                  if (phase === "speaking") return;
                  player.prime();
                  const note = await runSpeech(flip.key, flip.text, flip.tone);
                  const key = flip.key;
                  setFlip((f) => (f && f.key === key ? { ...f, note } : f));
                }}
                onClose={() => setFlip(null)}
              />
            )}
          </AnimatePresence>
          <AnimatePresence>
            {settingsOpen && (
              <SettingsSheet
                key="settings"
                prefs={prefs}
                wide={wide}
                set={setPrefs}
                onClose={() => setSettingsOpen(false)}
                reaction={
                  camAvailable
                    ? {
                        phase: react.phase,
                        progress: react.progress,
                        total: react.total,
                        onToggle: toggleReaction,
                        onExport: exportReaction,
                        onClear: () => {
                          react.clearData();
                          setNotice("Your reaction counts were deleted from this device.");
                        },
                      }
                    : undefined
                }
                gesture={camAvailable ? { phase: gesture.phase, onToggle: toggleGesture } : undefined}
              />
            )}
          </AnimatePresence>
          <AnimatePresence>{consentFor && <ReactionConsent key="consent" kind={consentFor} onAllow={allowCamera} onCancel={() => setConsentFor(null)} />}</AnimatePresence>
          {gesture.holding && <GestureHold gesture={gesture.holding.gesture} progress={gesture.holding.progress} />}
        </div>
      </LayoutGroup>
    </MotionConfig>
  );
}
