import { useEffect, useRef } from "react";
import type { Item } from "../lib/types";
import type { Prefs } from "../lib/prefs";
import { ToneChip } from "./ToneChip";

interface Props {
  items: Item[];
  partial: string;
  prefs: Prefs;
  onShowBig: (text: string, tone: "warm" | "neutral" | "urgent") => void;
  empty: React.ReactNode;
}

const REPLY_WORD = { warm: "warmly", neutral: "plainly", urgent: "urgently" } as const;
const clock = new Intl.DateTimeFormat(undefined, { hour: "2-digit", minute: "2-digit" });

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

  const blank = items.length === 0 && !partial;
  return (
    <div className="stream" ref={box} onScroll={onScroll}>
      <div className={`stream-col ${blank ? "is-empty" : ""}`} aria-live="polite" aria-relevant="additions">
        {blank && empty}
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
              <article className="line line-reply" key={it.key}>
                <p className="meta">
                  <span>you, {REPLY_WORD[it.tone]}</span>
                  <time>{clock.format(it.at)}</time>
                </p>
                <p className="caption">{it.text}</p>
                <button type="button" className="text-btn" onClick={() => onShowBig(it.text, it.tone)}>
                  Show it big
                </button>
                {it.note && <p className="line-note">{it.note}</p>}
              </article>
            );
          }
          return (
            <article className="line" key={it.key}>
              <p className="meta">
                <span>them</span>
                <time>{clock.format(it.at)}</time>
              </p>
              <p className="caption" lang="hi">
                {it.text}
              </p>
              {prefs.tone && it.tone && <ToneChip tone={it.tone} emoji={prefs.emoji} reasons={prefs.reasons} />}
            </article>
          );
        })}
        {partial && (
          <article className="line line-partial" aria-live="off">
            <p className="meta">
              <span>them, speaking</span>
            </p>
            <p className="caption" lang="hi">
              {partial} …
            </p>
          </article>
        )}
        <div ref={end} />
      </div>
    </div>
  );
}
