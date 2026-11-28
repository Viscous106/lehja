import { useEffect, useRef } from "react";
import type { ReplyTone } from "../lib/types";
import { IconExpand, IconMic, IconSpeak, IconStop } from "./Icons";

export interface ListenState {
  listening: boolean;
  disabled: boolean;
  onToggle: () => void;
}

interface Props {
  text: string;
  tone: ReplyTone;
  busy: boolean;
  wide: boolean;
  listen: ListenState;
  lastSaid: { text: string; tone: ReplyTone } | null;
  onText: (t: string) => void;
  onTone: (t: ReplyTone) => void;
  onSpeak: () => void;
  onShowBig: (text: string, tone: ReplyTone) => void;
}

const TONES: { id: ReplyTone; label: string }[] = [
  { id: "warm", label: "Warm" },
  { id: "neutral", label: "Plain" },
  { id: "urgent", label: "Urgent" },
];
const SAID = { warm: "said warmly", neutral: "said plainly", urgent: "said urgently" } as const;

/** Listening control + reply composer. Docked at the bottom on phones, a side panel on wide screens. */
export function Composer(p: Props) {
  const input = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const el = input.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 168)}px`;
    el.style.overflowY = el.scrollHeight > 168 ? "auto" : "hidden";
  }, [p.text]);

  const listenBtn = (
    <button
      type="button"
      className={`listen ${p.listen.listening ? "is-on" : ""}`}
      onClick={p.listen.onToggle}
      disabled={p.listen.disabled}
      aria-pressed={p.listen.listening}
    >
      {p.listen.listening ? <IconStop /> : <IconMic />}
      <span>{p.listen.listening ? "Stop listening" : "Start listening"}</span>
    </button>
  );

  const tones = (
    <div className="seg" role="radiogroup" aria-label="How your reply should sound">
      {TONES.map((t) => (
        <button
          key={t.id}
          type="button"
          role="radio"
          aria-checked={p.tone === t.id}
          className={p.tone === t.id ? "is-on" : ""}
          onClick={() => p.onTone(t.id)}
        >
          {t.label}
        </button>
      ))}
    </div>
  );

  const field = (
    <>
      <label className="sr-only" htmlFor="reply">
        Your reply
      </label>
      <textarea
        id="reply"
        ref={input}
        rows={p.wide ? 3 : 1}
        value={p.text}
        placeholder="Type your reply"
        maxLength={500}
        onChange={(e) => p.onText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey) {
            e.preventDefault();
            if (p.text.trim()) p.onSpeak();
          }
        }}
      />
    </>
  );

  const speak = (
    <button type="submit" className="btn-primary" disabled={!p.text.trim() || p.busy}>
      <IconSpeak />
      <span>{p.busy ? "Speaking…" : "Speak"}</span>
    </button>
  );

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (p.text.trim()) p.onSpeak();
  };

  if (!p.wide) {
    return (
      <form className="dock" onSubmit={submit}>
        <div className="dock-row">
          {field}
          {speak}
        </div>
        <div className="dock-row">
          {tones}
          {listenBtn}
        </div>
      </form>
    );
  }

  return (
    <div className="panel-inner">
      <section className="panel-sec">
        <h2>Listen</h2>
        {listenBtn}
        <p className="hint">Keep the phone near whoever is talking. Nothing is saved.</p>
      </section>
      <form className="panel-sec" onSubmit={submit}>
        <h2>Reply</h2>
        {field}
        {tones}
        <div className="row-end">
          <button
            type="button"
            className="btn-quiet"
            disabled={!p.text.trim()}
            onClick={() => p.onShowBig(p.text.trim(), p.tone)}
          >
            <IconExpand />
            <span>Show big</span>
          </button>
          {speak}
        </div>
      </form>
      {p.lastSaid && (
        <section className="panel-sec last">
          <h2>Last said</h2>
          <p className="last-tone">{SAID[p.lastSaid.tone]}</p>
          <p className="last-text">{p.lastSaid.text}</p>
          <button
            type="button"
            className="btn-quiet"
            onClick={() => p.lastSaid && p.onShowBig(p.lastSaid.text, p.lastSaid.tone)}
          >
            <IconExpand />
            <span>Show big</span>
          </button>
        </section>
      )}
    </div>
  );
}
