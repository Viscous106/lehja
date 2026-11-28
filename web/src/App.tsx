import { useCallback, useEffect, useRef, useState } from "react";
import { Conversation } from "./components/Conversation";
import { FlipScreen, SettingsSheet } from "./components/Overlays";
import { ReplyBar } from "./components/ReplyBar";
import { LehjaSocket, apiBase, type SocketState } from "./lib/socket";
import { usePrefs } from "./lib/prefs";
import type { Item, ReplyTone, ServerMsg, StatusMsg } from "./lib/types";

const REPLY_VOICE = { warm: "a warm", neutral: "a plain", urgent: "an urgent" } as const;

export default function App() {
  const [prefs, setPrefs] = usePrefs();
  const [status, setStatus] = useState<StatusMsg | null>(null);
  const [sock, setSock] = useState<SocketState>("connecting");
  const [items, setItems] = useState<Item[]>([]);
  const [partial, setPartial] = useState("");
  const [demo, setDemo] = useState<{ running: boolean; label: string }>({ running: false, label: "" });
  const [notice, setNotice] = useState("");
  const [reply, setReply] = useState("");
  const [replyTone, setReplyTone] = useState<ReplyTone>("warm");
  const [speaking, setSpeaking] = useState(false);
  const [flip, setFlip] = useState<{ text: string; note?: string } | null>(null);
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
        setItems((xs) => [...xs, { kind: "caption", key: `c${run.current}-${m.id}`, id: m.id, text: m.text }]);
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
  const listen = () => {
    setNotice("");
    socket.current?.send({ t: "mic_start" });
  };

  const speak = async () => {
    const text = reply.trim();
    if (!text) return;
    setSpeaking(true);
    setItems((xs) => [...xs, { kind: "reply", key: `u${Date.now()}`, text, tone: replyTone }]);
    setReply("");
    let note: string | undefined;
    try {
      const r = await fetch(`${apiBase()}/api/speak`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text, tone: replyTone }),
      });
      const body = (await r.json().catch(() => ({}))) as { audio_url?: string; message?: string };
      if (r.ok && body.audio_url) {
        await new Audio(`${apiBase()}${body.audio_url}`).play().catch(() => undefined);
      } else {
        note = `${body.message ?? "Could not speak this aloud."} Show this screen instead.`;
      }
    } catch {
      note = "Could not reach Lehja. Show this screen instead.";
    }
    setSpeaking(false);
    setFlip({ text, note });
  };

  const isDemo = status?.mode !== "live";
  const empty = (
    <div className="welcome">
      <h1>See what people say, and how they mean it.</h1>
      <p>
        Lehja writes Hindi, English and Hinglish speech as live captions. Under each line it tells you how the voice
        sounded and what the speaker most likely meant: loud but caring, or nice words said sarcastically. When it is
        not sure, it says so.
      </p>
      <p>Reply by typing. Lehja speaks your words aloud in the tone you choose.</p>
      <div className="welcome-actions">
        {status?.demo_available !== false && (
          <button type="button" className="primary" onClick={playDemo} disabled={sock !== "open"}>
            Play demo conversation
          </button>
        )}
        <button type="button" className="secondary" onClick={listen} disabled={sock !== "open"}>
          Start listening
        </button>
      </div>
      <p className="welcome-small">Tell the people around you that Lehja is listening. Nothing is saved.</p>
    </div>
  );

  return (
    <div className="app">
      <header className="top">
        <span className="brand">Lehja</span>
        <span className={`mode ${isDemo ? "mode-demo" : "mode-live"}`}>
          {sock !== "open" ? "Connecting" : isDemo ? "Demo" : "Live"}
        </span>
        <button type="button" className="icon-btn" onClick={() => setSettingsOpen(true)} aria-label="Settings">
          <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M4 7h10M18 7h2M4 17h2M10 17h10" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
            <circle cx="16" cy="7" r="2.2" fill="none" stroke="currentColor" strokeWidth="2" />
            <circle cx="8" cy="17" r="2.2" fill="none" stroke="currentColor" strokeWidth="2" />
          </svg>
        </button>
      </header>

      {status && isDemo && (
        <div className="banner" role="status">
          <div className="banner-text">
            <p>
              {status.stt === "key_not_set"
                ? "Speech key not set, so live captions are off. The demo plays a sample conversation."
                : "Demo mode is on. The demo plays a sample conversation."}
            </p>
            {demo.label && items.length > 0 && <p className="demo-label">{demo.label}</p>}
          </div>
          {items.length > 0 &&
            (demo.running ? (
              <button type="button" className="secondary small" onClick={stopDemo}>
                Stop demo
              </button>
            ) : (
              <button type="button" className="secondary small" onClick={playDemo}>
                Play demo again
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
        <Conversation items={items} partial={partial} prefs={prefs} onShowBig={(t) => setFlip({ text: t })} empty={empty} />
      </main>

      <footer className="bottom">
        <ReplyBar
          text={reply}
          tone={replyTone}
          busy={speaking}
          onText={setReply}
          onTone={setReplyTone}
          onSpeak={speak}
        />
      </footer>

      {flip && <FlipScreen text={flip.text} note={flip.note} onClose={() => setFlip(null)} />}
      {settingsOpen && <SettingsSheet prefs={prefs} set={setPrefs} onClose={() => setSettingsOpen(false)} />}
    </div>
  );
}
