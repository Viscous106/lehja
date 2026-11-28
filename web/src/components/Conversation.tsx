import { useEffect, useRef } from "react";
import type { Item } from "../lib/types";
import type { Prefs } from "../lib/prefs";
import { ToneChip } from "./ToneChip";

interface Props {
  items: Item[];
  partial: string;
  prefs: Prefs;
  onShowBig: (text: string) => void;
  empty: React.ReactNode;
}

const REPLY_WORD = { warm: "warmly", neutral: "plainly", urgent: "urgently" } as const;

export function Conversation({ items, partial, prefs, onShowBig, empty }: Props) {
  const end = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const stick = useRef(true);

  // Follow new lines unless the reader scrolled up to re-read.
  useEffect(() => {
    if (stick.current) end.current?.scrollIntoView({ block: "end" });
  }, [items, partial]);

  const onScroll = () => {
    const el = box.current;
    if (el) stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
  };

  return (
    <div className="convo" ref={box} onScroll={onScroll} aria-live="polite" aria-relevant="additions">
      {items.length === 0 && !partial && empty}
      {items.map((it) => {
        if (it.kind === "scene") {
          return (
            <section className="scene" key={it.key}>
              <h2>{it.title}</h2>
              {it.note && <p>{it.note}</p>}
            </section>
          );
        }
        if (it.kind === "reply") {
          return (
            <div className="line reply" key={it.key}>
              <p className="reply-who">You said, {REPLY_WORD[it.tone]}</p>
              <p className="caption">{it.text}</p>
              <button type="button" className="link" onClick={() => onShowBig(it.text)}>
                Show it big
              </button>
              {it.note && <p className="reply-note">{it.note}</p>}
            </div>
          );
        }
        return (
          <div className="line" key={it.key}>
            <p className="caption" lang="hi">
              {it.text}
            </p>
            {prefs.tone && it.tone && <ToneChip tone={it.tone} emoji={prefs.emoji} reasons={prefs.reasons} />}
          </div>
        );
      })}
      {partial && (
        <p className="caption partial" lang="hi" aria-live="off">
          {partial}
        </p>
      )}
      <div ref={end} />
    </div>
  );
}
