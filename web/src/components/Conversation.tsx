import { useEffect, useRef } from "react";
import { AnimatePresence, motion } from "motion/react";
import type { Item, ReplyTone } from "../lib/types";
import type { Prefs } from "../lib/prefs";
import { EASE, SNAP } from "../lib/motion";
import { ToneChip, TonePending } from "./ToneChip";

interface Props {
  items: Item[];
  partial: string;
  prefs: Prefs;
  onShowBig: (text: string, tone: ReplyTone, key: string) => void;
  /** Replies whose audio is kept in the browser and can be played again. */
  voiced: ReadonlySet<string>;
  onReplay: (key: string) => void;
  busy: boolean;
  empty: React.ReactNode;
}

const REPLY_WORD = { warm: "warmly", neutral: "plainly", urgent: "urgently" } as const;
const clock = new Intl.DateTimeFormat(undefined, { hour: "2-digit", minute: "2-digit" });

const enter = {
  initial: { opacity: 0, y: 12, filter: "blur(6px)" },
  animate: { opacity: 1, y: 0, filter: "blur(0px)" },
  transition: { duration: 0.32, ease: EASE },
};

/** The words of the live partial line: new words fade in, nothing moves. */
function PartialWords({ text }: { text: string }) {
  const words = text.split(/\s+/).filter(Boolean);
  return (
    <>
      {words.map((w, i) => (
        <motion.span
          key={`${i}-${w}`}
          initial={{ opacity: 0, filter: "blur(3px)" }}
          animate={{ opacity: 1, filter: "blur(0px)" }}
          transition={{ duration: 0.14 }}
        >
          {w}{" "}
        </motion.span>
      ))}
      <span className="caret" aria-hidden="true" />
    </>
  );
}

export function Conversation({ items, partial, prefs, onShowBig, voiced, onReplay, busy, empty }: Props) {
  const end = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const stick = useRef(true);

  // Follow new lines unless the reader scrolled up to re-read.
  useEffect(() => {
    if (stick.current) end.current?.scrollIntoView({ block: "end", behavior: "smooth" });
  }, [items, partial]);

  const onScroll = () => {
    const el = box.current;
    if (el) stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 120;
  };

  const lastCaption = [...items].reverse().find((x) => x.kind === "caption")?.key;
  const blank = items.length === 0 && !partial;

  return (
    <div className="stream" ref={box} onScroll={onScroll}>
      <div className={`stream-col ${blank ? "is-empty" : ""}`} aria-live="polite" aria-relevant="additions">
        {blank && empty}
        <AnimatePresence initial={false}>
          {items.map((it) => {
            if (it.kind === "scene") {
              return (
                <motion.section className="scene" key={it.key} {...enter}>
                  <h2>{it.title}</h2>
                  {it.note && <p>{it.note}</p>}
                </motion.section>
              );
            }
            if (it.kind === "reply") {
              return (
                <motion.article
                  className="line line-reply"
                  key={it.key}
                  layoutId={`said-${it.key}`}
                  initial={{ opacity: 0, y: 16, scale: 0.98 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  transition={SNAP}
                >
                  <p className="meta">
                    <span className="who who-you">you, {REPLY_WORD[it.tone]}</span>
                    <time>{clock.format(it.at)}</time>
                  </p>
                  <p className="caption">{it.text}</p>
                  <div className="reply-actions">
                    <button type="button" className="text-btn" onClick={() => onShowBig(it.text, it.tone, it.key)}>
                      Show it big
                    </button>
                    {voiced.has(it.key) && (
                      <button type="button" className="text-btn" onClick={() => onReplay(it.key)} disabled={busy}>
                        Play again
                      </button>
                    )}
                  </div>
                  {it.note && <p className="line-note">{it.note}</p>}
                </motion.article>
              );
            }
            const now = it.key === lastCaption && !partial;
            return (
              <motion.article className="line" key={it.key} {...(it.fromPartial ? { initial: false } : enter)}>
                {now && <motion.span className="now-card" layoutId="now-card" transition={SNAP} aria-hidden="true" />}
                <p className="meta">
                  <span className="who">them</span>
                  <time>{clock.format(it.at)}</time>
                </p>
                <p className="caption" lang="hi">
                  {it.text}
                </p>
                {prefs.tone &&
                  (it.tone ? (
                    <ToneChip tone={it.tone} emoji={prefs.emoji} reasons={prefs.reasons} />
                  ) : (
                    <TonePending at={it.at} />
                  ))}
              </motion.article>
            );
          })}
          {partial && (
            <motion.article className="line line-partial" key="partial" {...enter} exit={{ opacity: 0, transition: { duration: 0.1 } }} aria-live="off">
              <motion.span className="now-card" layoutId="now-card" transition={SNAP} aria-hidden="true" />
              <p className="meta">
                <span className="who">them, speaking</span>
              </p>
              <p className="caption" lang="hi">
                <PartialWords text={partial} />
              </p>
            </motion.article>
          )}
        </AnimatePresence>
        <div ref={end} />
      </div>
    </div>
  );
}
