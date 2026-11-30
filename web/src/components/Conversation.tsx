import { useEffect, useRef } from "react";
import { AnimatePresence, motion } from "motion/react";
import type { Item, ReplyTone } from "../lib/types";
import type { Prefs } from "../lib/prefs";
import { ToneChip, TonePending } from "./ToneChip";
import { Face, REPLY_MOOD } from "./Faces";
import { STAMP } from "./feel";
import type { Seen } from "../lib/useReaction";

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
  /** Reaction check: how the reader looked at each line (by caption id). Absent when it is off. */
  seen?: Record<number, Seen>;
}

const SEEN_WORD = { smiled: "you smiled", frowned: "you frowned", surprised: "you looked surprised", mixed: "mixed look" } as const;

// The zoom between a reply card and its big screen. A plain ease, not a spring,
// so the big screen is gone quickly once closed.
const ZOOM = { duration: 0.36, ease: [0.22, 1, 0.36, 1] } as const;

const REPLY_WORD = { warm: "warmly", neutral: "plainly", urgent: "urgently" } as const;
const clock = new Intl.DateTimeFormat(undefined, { hour: "2-digit", minute: "2-digit" });

/** The card frame (paper + ink border) and its hard shadow, stamped on.
 *  They sit behind the words; the words only fade in, never move. */
function Frame({ still }: { still?: boolean }) {
  const off = { scale: 1.06, opacity: 0 };
  return (
    <>
      <motion.span
        className="frame-shadow"
        aria-hidden="true"
        initial={still ? false : { ...off, x: 0, y: 0 }}
        animate={{ scale: 1, opacity: 1, x: 4, y: 4 }}
        transition={{ default: STAMP, opacity: { duration: 0.1 } }}
      />
      <motion.span
        className="frame"
        aria-hidden="true"
        initial={still ? false : off}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ default: STAMP, opacity: { duration: 0.1 } }}
      />
    </>
  );
}

const fadeIn = (delay: number) => ({
  initial: { opacity: 0 },
  animate: { opacity: 1 },
  transition: { duration: 0.24, delay },
});

/** The words of the live partial line: new words fade in, nothing moves. */
function PartialWords({ text }: { text: string }) {
  const words = text.split(/\s+/).filter(Boolean);
  return (
    <>
      {words.map((w, i) => (
        <motion.span key={`${i}-${w}`} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.14 }}>
          {w}{" "}
        </motion.span>
      ))}
      <span className="caret" aria-hidden="true" />
    </>
  );
}

export function Conversation({ items, partial, prefs, onShowBig, voiced, onReplay, busy, empty, seen }: Props) {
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
          {items.map((it, n) => {
            if (it.kind === "scene") {
              return (
                <motion.section className="scene" key={it.key} {...fadeIn(0)}>
                  <span className="scene-no" aria-hidden="true">
                    {String(items.slice(0, n + 1).filter((x) => x.kind === "scene").length).padStart(2, "0")}
                  </span>
                  <div>
                    <h2>{it.title}</h2>
                    {it.note && <p>{it.note}</p>}
                  </div>
                </motion.section>
              );
            }
            if (it.kind === "reply") {
              return (
                <motion.article className={`line line-reply rt-${it.tone}`} key={it.key} layoutId={`said-${it.key}`} transition={ZOOM}>
                  <Frame />
                  <motion.div className="line-body" {...fadeIn(0.1)}>
                    <p className="meta">
                      <span className="who who-you">
                        <Face mood={REPLY_MOOD[it.tone]} size={22} />
                        you, {REPLY_WORD[it.tone]}
                      </span>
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
                  </motion.div>
                </motion.article>
              );
            }
            const now = it.key === lastCaption && !partial;
            return (
              <article className={`line ${now ? "is-now" : ""}`} key={it.key}>
                <Frame />
                <motion.div className="line-body" {...(it.fromPartial ? { initial: false } : fadeIn(0.12))}>
                  <p className="meta">
                    <span className="who">them</span>
                    <time>{clock.format(it.at)}</time>
                    {now && <span className="now-tag">abhi abhi</span>}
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
                  {prefs.reactShow && seen?.[it.id] && seen[it.id].reaction in SEEN_WORD && seen[it.id].confidence >= 0.5 && (
                    <p className="seen" title="Your reaction as the camera saw it. A hint only, it can be wrong.">
                      {SEEN_WORD[seen[it.id].reaction as keyof typeof SEEN_WORD]}
                    </p>
                  )}
                </motion.div>
              </article>
            );
          })}
        </AnimatePresence>
        {/* Outside AnimatePresence on purpose: when the final line arrives the
            draft goes in the same frame, so the new card never gets pushed down. */}
        {partial && (
          <motion.article className="line line-partial" key="partial" initial={{ opacity: 0 }} animate={{ opacity: 1 }} aria-live="off">
            <span className="frame frame-draft" aria-hidden="true" />
            <div className="line-body">
              <p className="meta">
                <span className="who">them, speaking</span>
              </p>
              <p className="caption" lang="hi">
                <PartialWords text={partial} />
              </p>
            </div>
          </motion.article>
        )}
        <div ref={end} />
      </div>
    </div>
  );
}
