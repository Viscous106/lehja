import { useCallback, useEffect, useRef, useState } from "react";
import { Composer } from "./components/Composer";
import { Conversation } from "./components/Conversation";
import { IconPlay, IconSettings, IconStop } from "./components/Icons";
import { FlipScreen, SettingsSheet } from "./components/Overlays";
import { usePrefs, useMedia } from "./lib/prefs";
import { LehjaSocket, apiBase, type SocketState } from "./lib/socket";
import type { Item, ReplyTone, ServerMsg, StatusMsg } from "./lib/types";

const REPLY_VOICE = { warm: "a warm", neutral: "a plain", urgent: "an urgent" } as const;
// Server errors that mean the mic is not (or no longer) streaming.
const MIC_STOPPERS = new Set(["key_not_set", "stt_not_ready", "busy", "rate_limited"]);

type Flip = { text: string; tone: ReplyTone; note?: string };

export default function App() {
  const [prefs, setPrefs] = usePrefs();
  const wide = useMedia("(min-width: 960px)");
  const [status, setStatus] = useState<StatusMsg | null>(null);
  const [sock, setSock] = useState<SocketState>("connecting");
  const [items, setItems] = useState<Item[]>([]);
  const [partial, setPartial] = useState("");
  const [demo, setDemo] = useState<{ running: boolean; label: string }>({ running: false, label: "" });
  const [listening, setListening] = useState(false);
  const [notice, setNotice] = useState("");
  const [reply, setReply] = useState("");
  const [replyTone, setReplyTone] = useState<ReplyTone>("warm");
  const [lastSaid, setLastSaid] = useState<{ text: string; tone: ReplyTone } | null>(null);
  const [speaking, setSpeaking] = useState(false);
  const [flip, setFlip] = useState<Flip | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const socket = useRef<LehjaSocket | null>(null);
  const run = useRef(0);

  const onMessage = useCallback((m: ServerMsg) => {
    switch (m.t) {
      case "status":
        setStatus(m);
        break;
      case "caption_partial":
        setPartial(m.text);
        break;
      case "caption_final":
        setPartial("");
        setItems((xs) => [
          ...xs,
          { kind: "caption", key: `c${run.current}-${m.id}`, id: m.id, text: m.text, at: Date.now() },
        ]);
        break;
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
          setDemo({ running: true, label: m.label });
        } else if (m.event === "scene") {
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
    const s = new LehjaSocket({ onMessage, onState: setSock });
    socket.current = s;
    s.connect();
    return () => s.close();
  }, [onMessage]);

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
    setSpeaking(true);
    setItems((xs) => [...xs, { kind: "reply", key: `u${Date.now()}`, text, tone, at: Date.now() }]);
    setLastSaid({ text, tone });
    setReply("");
    const note = await speakText(text, tone);
    setSpeaking(false);
    if (note) setFlip({ text, tone, note });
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

  const empty = (
    <div className="welcome">
      <h1>Ready when you are.</h1>
      <p>
        Lehja writes what people say as live captions in Hindi, English or both, and tags each line with how it
        sounded and what they most likely meant. When it is not sure, it says so.
      </p>
      <div className="welcome-actions">
        {status?.demo_available !== false && (
          <button type="button" className="btn-primary" onClick={playDemo} disabled={!open}>
            <IconPlay />
            <span>Play the demo conversation</span>
          </button>
        )}
      </div>
      <p className="hint">Tell the people around you that Lehja is listening.</p>
    </div>
  );

  return (
    <div className={`shell ${wide ? "is-wide" : ""}`}>
      <header className="top">
        <a className="brand" href="/">
          Lehja
        </a>
        <span className={`status ${chip.cls}`} role="status">
          <span className="status-dot" aria-hidden="true" />
          {chip.word}
        </span>
        <button type="button" className="icon-btn" onClick={() => setSettingsOpen(true)} aria-label="Settings">
          <IconSettings />
        </button>
      </header>

      {status && isDemo && (
        <div className="banner">
          <div className="banner-text">
            <p>
              Demo mode. Sample voices, nothing is recorded.
              {status.stt === "key_not_set" && <span className="wide-only"> Add SARVAM_API_KEY to caption live.</span>}
            </p>
            {demo.label && items.length > 0 && <p className="banner-sub">{demo.label}</p>}
          </div>
          {items.length > 0 &&
            (demo.running ? (
              <button type="button" className="btn-quiet" onClick={stopDemo}>
                <IconStop />
                <span>Stop demo</span>
              </button>
            ) : (
              <button type="button" className="btn-quiet" onClick={playDemo}>
                <IconPlay />
                <span>Play again</span>
              </button>
            ))}
        </div>
      )}

      {notice && (
        <p className="notice" role="alert">
          {notice}
        </p>
      )}

      <main className="main">
        <Conversation
          items={items}
          partial={partial}
          prefs={prefs}
          onShowBig={(text, tone) => setFlip({ text, tone })}
          empty={empty}
        />
      </main>

      <aside className="panel">
        <Composer
          text={reply}
          tone={replyTone}
          busy={speaking}
          wide={wide}
          listen={{ listening, disabled: !open, onToggle: toggleListen }}
          lastSaid={lastSaid}
          onText={setReply}
          onTone={setReplyTone}
          onSpeak={speak}
          onShowBig={(text, tone) => setFlip({ text, tone })}
        />
      </aside>

      {flip && (
        <FlipScreen
          text={flip.text}
          tone={flip.tone}
          note={flip.note}
          onReadAloud={async () => {
            const note = await speakText(flip.text, flip.tone);
            setFlip((f) => (f ? { ...f, note } : f));
          }}
          onClose={() => setFlip(null)}
        />
      )}
      {settingsOpen && <SettingsSheet prefs={prefs} set={setPrefs} onClose={() => setSettingsOpen(false)} />}
    </div>
  );
}
