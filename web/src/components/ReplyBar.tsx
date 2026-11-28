import { useEffect, useRef } from "react";
import type { ReplyTone } from "../lib/types";

interface Props {
  text: string;
  tone: ReplyTone;
  busy: boolean;
  onText: (t: string) => void;
  onTone: (t: ReplyTone) => void;
  onSpeak: () => void;
}

const TONES: { id: ReplyTone; label: string }[] = [
  { id: "warm", label: "Warm" },
  { id: "neutral", label: "Plain" },
  { id: "urgent", label: "Urgent" },
];

/** Type (or dictate with Wispr Flow) a reply, pick how it should sound, speak it. */
export function ReplyBar({ text, tone, busy, onText, onTone, onSpeak }: Props) {
  const input = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const el = input.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
    el.style.overflowY = el.scrollHeight > 160 ? "auto" : "hidden";
  }, [text]);

  return (
    <form
      className="reply-bar"
      onSubmit={(e) => {
        e.preventDefault();
        if (text.trim()) onSpeak();
      }}
    >
      <label className="sr-only" htmlFor="reply">
        Your reply
      </label>
      <textarea
        id="reply"
        ref={input}
        rows={1}
        value={text}
        placeholder="Type your reply"
        maxLength={500}
        onChange={(e) => onText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey) {
            e.preventDefault();
            if (text.trim()) onSpeak();
          }
        }}
      />
      <div className="reply-row">
        <div className="tones" role="radiogroup" aria-label="How it should sound">
          {TONES.map((t) => (
            <button
              key={t.id}
              type="button"
              role="radio"
              aria-checked={tone === t.id}
              className={`tone-pick ${tone === t.id ? "on" : ""}`}
              onClick={() => onTone(t.id)}
            >
              {t.label}
            </button>
          ))}
        </div>
        <button type="submit" className="primary" disabled={!text.trim() || busy}>
          {busy ? "Speaking…" : "Speak"}
        </button>
      </div>
    </form>
  );
}
