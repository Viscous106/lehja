import { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, LayoutGroup, MotionConfig, motion, useMotionValueEvent } from "motion/react";
import { Composer, type SpeakPhase } from "./components/Composer";
import { Conversation } from "./components/Conversation";
import { IconPlay, IconSettings, IconStop } from "./components/Icons";
import { Orb } from "./components/Orb";
import { FlipScreen, SettingsSheet } from "./components/Overlays";
import { usePrefs, useMedia } from "./lib/prefs";
import { EASE, SNAP, useVoiceLevel, type LevelMode } from "./lib/motion";
import { LehjaSocket, apiBase, type SocketState } from "./lib/socket";
import type { Item, ReplyTone, ServerMsg, StatusMsg } from "./lib/types";

const REPLY_VOICE = { warm: "a warm", neutral: "a plain", urgent: "an urgent" } as const;
// Server errors that mean the mic is not (or no longer) streaming.
const MIC_STOPPERS = new Set(["key_not_set", "stt_not_ready", "busy", "rate_limited"]);

type Flip = { text: string; tone: ReplyTone; key: string; note?: string };
type Demo = { running: boolean; label: string; scenes: number; seen: number };

const SAMPLE_TAGS = [
  { sound: "loud", mean: "caring", cls: "tone-caring" },
  { sound: "flat", mean: "sarcastic", cls: "tone-sarcastic" },
];

export default function App() {
  const [prefs, setPrefs] = usePrefs();
  const wide = useMedia("(min-width: 960px)");
  const [status, setStatus] = useState<StatusMsg | null>(null);
  const [sock, setSock] = useState<SocketState>("connecting");
  const [items, setItems] = useState<Item[]>([]);
  const [partial, setPartial] = useState("");
  const [voiceUntil, setVoiceUntil] = useState(0);
  const [demo, setDemo] = useState<Demo>({ running: false, label: "", scenes: 0, seen: 0 });
  const [listening, setListening] = useState(false);
  const [notice, setNotice] = useState("");
  const [reply, setReply] = useState("");
  const [replyTone, setReplyTone] = useState<ReplyTone>("warm");
  const [lastSaid, setLastSaid] = useState<{ text: string; tone: ReplyTone; key: string } | null>(null);
  const [phase, setPhase] = useState<SpeakPhase>("idle");
  const [flip, setFlip] = useState<Flip | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [, tick] = useState(0);

  const socket = useRef<LehjaSocket | null>(null);
  const run = useRef(0);
  const partialRef = useRef("");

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
        const fromPartial = partialRef.current !== "";
        partialRef.current = "";
        setPartial("");
        setVoiceUntil(Date.now() + 500);
        setItems((xs) => [
          ...xs,
          { kind: "caption", key: `c${run.current}-${m.id}`, id: m.id, text: m.text, at: Date.now(), fromPartial },
        ]);
        break;
      }
      case "tone":
        // Tone arrives after its caption; attach it to the right line by id.
        setItems((xs) => xs.map((x) => (x.kind === "caption" && x.id === m.id ? { ...x, tone: m } : x)));
        break;
      case "demo":
        if (m.event === "start") {
          run.current += 1;
          setItems([]);
          setPartial("");
          setNotice("");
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
          new Audio(`${apiBase()}${m.src}`).play().catch(() => undefined);
        } else {
          setPartial("");
          setDemo((d) => ({ ...d, running: false }));
        }
        break;
      case "error":
        if (MIC_STOPPERS.has(m.code)) setListening(false);
        setNotice(m.message);
        break;
    }
  }, []);

  useEffect(() => {
    const s = new LehjaSocket({
      onMessage,
      onState: (st) => {
        setSock(st);
        // The server ends the mic and the demo when the connection drops, without a message.
        if (st === "closed") {
          setListening(false);
          setPartial("");
          partialRef.current = "";
          setDemo((d) => (d.running ? { ...d, running: false } : d));
        }
      },
    });
    socket.current = s;
    s.connect();
    return () => s.close();
  }, [onMessage]);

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
  const level = useVoiceLevel(levelMode, prefs.calm);
  const glow = useRef<HTMLDivElement>(null);
  useMotionValueEvent(level, "change", (v) => glow.current?.style.setProperty("--lvl", v.toFixed(3)));

  const playDemo = () => socket.current?.send({ t: "demo_start", speed: 1 });
  const stopDemo = () => socket.current?.send({ t: "demo_stop" });
  const toggleListen = () => {
    setNotice("");
    if (listening) {
      socket.current?.send({ t: "mic_stop" });
      setListening(false);
    } else {
      socket.current?.send({ t: "mic_start" });
      setListening(true);
    }
  };

  const speakText = async (text: string, tone: ReplyTone): Promise<string | undefined> => {
    try {
      const r = await fetch(`${apiBase()}/api/speak`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text, tone }),
      });
      const body = (await r.json().catch(() => ({}))) as { audio_url?: string; message?: string };
      if (r.ok && body.audio_url) {
        await new Audio(`${apiBase()}${body.audio_url}`).play().catch(() => undefined);
        return undefined;
      }
      return `${body.message ?? "Could not speak this aloud."} Show this screen instead.`;
    } catch {
      return "Could not reach Lehja. Show this screen instead.";
    }
  };

  const speak = async () => {
    const text = reply.trim();
    if (!text) return;
    const tone = replyTone;
    const key = `u${Date.now()}`;
    setPhase("speaking");
    setItems((xs) => [...xs, { kind: "reply", key, text, tone, at: Date.now(), mine: true }]);
    setLastSaid({ text, tone, key });
    setReply("");
    const [note] = await Promise.all([speakText(text, tone), new Promise((r) => setTimeout(r, 900))]);
    setPhase("done");
    window.setTimeout(() => setPhase("idle"), 1400);
    if (note) setFlip({ text, tone, key, note });
  };

  const isDemo = status?.mode !== "live";
  const open = sock === "open";
  const chip = !open
    ? { cls: "is-wait", word: "Connecting" }
    : listening
      ? { cls: "is-rec", word: "Listening" }
      : demo.running
        ? { cls: "is-demo", word: "Playing demo" }
        : isDemo
          ? { cls: "is-demo", word: "Demo mode" }
          : { cls: "is-ready", word: "Ready" };
  const orbState = voiceActive ? "voice" : listening ? "listening" : "idle";
  const stateWord = voiceActive ? "Hearing someone" : listening ? "Listening" : demo.running ? "Demo is playing" : "Tap the orb to listen";

  const empty = (
    <div className="welcome">
      <motion.div className="welcome-orb" initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.6, ease: EASE }}>
        <Orb level={level} size={wide ? 200 : 148} state={orbState} />
      </motion.div>
      <motion.h1 initial={{ opacity: 0, y: 14, filter: "blur(8px)" }} animate={{ opacity: 1, y: 0, filter: "blur(0px)" }} transition={{ duration: 0.45, ease: EASE, delay: 0.1 }}>
        Put Lehja near whoever is talking.
      </motion.h1>
      <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.4, delay: 0.25 }}>
        Every line shows up as a caption, then a tag says how it sounded and what they most likely meant.
      </motion.p>
      <div className="sample-tags" aria-hidden="true">
        {SAMPLE_TAGS.map((t, i) => (
          <motion.span
            key={t.mean}
            className={`chip ${t.cls}`}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ ...SNAP, delay: 0.4 + i * 0.08 }}
          >
            <span className="chip-seg chip-sound">Sounds {t.sound}</span>
            <span className="chip-seg chip-mean">
              Means <strong>{t.mean}</strong>
            </span>
          </motion.span>
        ))}
        <motion.span
          className="chip tone-unclear"
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ ...SNAP, delay: 0.56 }}
        >
          <span className="chip-seg">Tone unclear</span>
        </motion.span>
      </div>
      <motion.div className="welcome-actions" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.35, delay: 0.5 }}>
        {status?.demo_available !== false && (
          <motion.button type="button" className="btn-primary" onClick={playDemo} disabled={!open} whileTap={{ scale: 0.97 }}>
            <IconPlay />
            <span>Play the demo</span>
          </motion.button>
        )}
        <motion.button type="button" className="btn-quiet" onClick={toggleListen} disabled={!open} whileTap={{ scale: 0.97 }}>
          Start listening
        </motion.button>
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
            <motion.button
              type="button"
              className="icon-btn"
              onClick={() => setSettingsOpen(true)}
              aria-label="Settings"
              whileHover={{ rotate: 30 }}
              whileTap={{ scale: 0.92 }}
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
                    <motion.button type="button" className="btn-quiet small" onClick={stopDemo} whileTap={{ scale: 0.97 }}>
                      <IconStop />
                      <span>Stop</span>
                    </motion.button>
                  ) : (
                    <motion.button type="button" className="btn-quiet small" onClick={playDemo} whileTap={{ scale: 0.97 }}>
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
              empty={empty}
            />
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
              listen={{ listening, disabled: !open, onToggle: toggleListen }}
              lastSaid={lastSaid}
              onText={setReply}
              onTone={setReplyTone}
              onSpeak={speak}
              onShowBig={(text, tone, key) => setFlip({ text, tone, key })}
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
                onReadAloud={async () => {
                  const note = await speakText(flip.text, flip.tone);
                  setFlip((f) => (f ? { ...f, note } : f));
                }}
                onClose={() => setFlip(null)}
              />
            )}
          </AnimatePresence>
          <AnimatePresence>
            {settingsOpen && (
              <SettingsSheet key="settings" prefs={prefs} wide={wide} set={setPrefs} onClose={() => setSettingsOpen(false)} />
            )}
          </AnimatePresence>
        </div>
      </LayoutGroup>
    </MotionConfig>
  );
}
