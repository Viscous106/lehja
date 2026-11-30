import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, type MotionValue } from "motion/react";
import type { ReplyTone } from "../lib/types";
import type { Suggestion } from "../lib/reaction";
import { EASE, SOFT } from "../lib/motion";
import { IconExpand, IconSpeak } from "./Icons";
import { LevelBars, Orb } from "./Orb";
import { Face, REPLY_MOOD } from "./Faces";
import { SignWindow, type SignFeed } from "./SignAvatar";
import { useCalm, useWordIndex, wordWeights, type Progress } from "./feel";

export interface ListenState {
  listening: boolean;
  /** Waiting for mic permission. Pressing the button again cancels. */
  starting?: boolean;
  disabled: boolean;
  onToggle: () => void;
}

export type SpeakPhase = "idle" | "speaking" | "done";

interface Props {
  text: string;
  tone: ReplyTone;
  phase: SpeakPhase;
  wide: boolean;
  level: MotionValue<number>;
  orbState: "idle" | "listening" | "voice";
  stateWord: string;
  listen: ListenState;
  lastSaid: { text: string; tone: ReplyTone; key: string } | null;
  onText: (t: string) => void;
  onTone: (t: ReplyTone) => void;
  onSpeak: () => void;
  onShowBig: (text: string, tone: ReplyTone, key: string) => void;
  canReplay: boolean;
  onReplay: (key: string) => void;
  /** The reply being spoken right now, and where its audio is. */
  spoken: { key: string; text: string } | null;
  progress: Progress;
  /** From the reaction check: a reply tone to offer. The user decides. */
  suggestion?: Suggestion | null;
  onUseSuggestion?: (tone: ReplyTone) => void;
  onDismissSuggestion?: () => void;
  /** Sign language (beta), short layout: on phones above the reply bar, on narrow desktops above the listening card.
   *  Null or left out when the setting is off, or when the full window sits beside the captions instead. */
  sign?: SignFeed | null;
}

const TONES: { id: ReplyTone; label: string; how: string }[] = [
  { id: "warm", label: "Warm", how: "warmly" },
  { id: "neutral", label: "Plain", how: "plainly" },
  { id: "urgent", label: "Urgent", how: "urgently" },
];
const SAID = { warm: "said warmly", neutral: "said plainly", urgent: "said urgently" } as const;
const IDEAS = ["Haan maa, abhi aata hoon", "Thoda dheere boliye, please", "Doctor ka time kal 11 baje hai", "Main theek hoon, chinta mat karo"];

type Fill = { id: number; tone: ReplyTone; x: number; y: number; r: number };

/** The composer's colour: each tone pick floods it from the tap point. */
function FillStack({ fills }: { fills: Fill[] }) {
  const calm = useCalm();
  // Fills that existed before this form appeared are just there, not replayed.
  const born = useRef(fills[fills.length - 1]?.id ?? 0);
  return (
    <span className="fill-stack" aria-hidden="true">
      {fills.map((f) => {
        const old = f.id <= born.current;
        const from = calm ? { opacity: 0 } : { clipPath: `circle(0px at ${f.x}px ${f.y}px)` };
        const to = calm ? { opacity: 1 } : { clipPath: `circle(${f.r}px at ${f.x}px ${f.y}px)` };
        return (
          <motion.span
            key={f.id}
            className={`fill rt-${f.tone}`}
            initial={old ? false : from}
            animate={to}
            transition={{ duration: calm ? 0.2 : 0.55, ease: EASE }}
          />
        );
      })}
    </span>
  );
}

function useFills(tone: ReplyTone) {
  const [fills, setFills] = useState<Fill[]>([{ id: 0, tone, x: 0, y: 0, r: 4000 }]);
  const pick = (t: ReplyTone, e: React.MouseEvent<HTMLButtonElement>, onTone: (t: ReplyTone) => void) => {
    onTone(t);
    if (t === fills[fills.length - 1]?.tone) return;
    const form = e.currentTarget.closest("form");
    if (!form) return;
    const box = form.getBoundingClientRect();
    const b = e.currentTarget.getBoundingClientRect();
    // A keyboard press has no pointer position: start from the key's centre.
    const px = e.clientX || b.left + b.width / 2;
    const py = e.clientY || b.top + b.height / 2;
    const x = px - box.left;
    const y = py - box.top;
    const r = Math.hypot(Math.max(x, box.width - x), Math.max(y, box.height - y)) + 8;
    setFills((fs) => [...fs.slice(-2), { id: (fs[fs.length - 1]?.id ?? 0) + 1, tone: t, x, y, r }]);
  };
  return { fills, pick };
}

interface SuggestProps {
  suggestion?: Suggestion | null;
  onUse?: (tone: ReplyTone) => void;
  onDismiss?: () => void;
}

/** "You smiled at that line. Reply warmly?" One tap to accept, one to dismiss. Never applied on its own. */
function SuggestBar({ suggestion, current, onUse, onDismiss }: SuggestProps & { current: ReplyTone }) {
  if (!suggestion || !onUse) return null;
  const label = TONES.find((t) => t.id === suggestion.tone);
  const already = suggestion.tone === current;
  return (
    <p className="suggest" role="status">
      <span>
        {suggestion.why} {already ? `Your reply is already set to ${label?.label.toLowerCase()}.` : `Reply ${label?.how}?`}
      </span>
      {!already && (
        <button type="button" className="text-btn" onClick={() => onUse(suggestion.tone)}>
          Use {label?.label.toLowerCase()}
        </button>
      )}
      <button type="button" className="text-btn" onClick={onDismiss} aria-label="Dismiss the suggestion">
        Not now
      </button>
    </p>
  );
}

function ToneKeys({
  tone,
  onPick,
  suggestion,
  onUse,
  onDismiss,
}: { tone: ReplyTone; onPick: (t: ReplyTone, e: React.MouseEvent<HTMLButtonElement>) => void } & SuggestProps) {
  return (
    <div className="tone-pick">
      <SuggestBar suggestion={suggestion} current={tone} onUse={onUse} onDismiss={onDismiss} />
      <div className="keys" role="radiogroup" aria-label="How your reply should sound">
        {TONES.map((t) => (
          <button
            key={t.id}
            type="button"
            role="radio"
            aria-checked={tone === t.id}
            className={`key seg-btn tone-${t.id} rt-${t.id} ${tone === t.id ? "is-on" : ""}`}
            onClick={(e) => onPick(t.id, e)}
          >
            <Face mood={REPLY_MOOD[t.id]} size={24} />
            <span className="seg-label">{t.label}</span>
          </button>
        ))}
      </div>
      <p className="tone-say" aria-live="polite">
        Lehja will say this {TONES.find((t) => t.id === tone)?.how}.
      </p>
    </div>
  );
}

function SpeakButton({ phase, disabled, level, compact }: { phase: SpeakPhase; disabled: boolean; level: MotionValue<number>; compact?: boolean }) {
  return (
    <button
      type="submit"
      className={`btn-primary key-big speak is-${phase}`}
      disabled={disabled || phase === "speaking"}
      aria-label={compact ? "Speak" : undefined}
    >
      <AnimatePresence mode="wait" initial={false}>
        {phase === "speaking" ? (
          <motion.span key="s" className="speak-in" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            <LevelBars level={level} active />
            {!compact && <span>Speaking…</span>}
          </motion.span>
        ) : phase === "done" ? (
          <motion.span key="d" className="speak-in" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <motion.path d="M5 12.5l4.5 4.5L19 7.5" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 0.3, ease: EASE }} />
            </svg>
            {!compact && <span>Said</span>}
          </motion.span>
        ) : (
          <motion.span key="i" className="speak-in" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            <IconSpeak />
            {!compact && <span>Speak</span>}
          </motion.span>
        )}
      </AnimatePresence>
    </button>
  );
}

/** A ticket strip with the reply on it; each word lights up marigold as Lehja
 *  says it. Timing is estimated from the audio clip's length. */
export function Ticket({ text, progress, active }: { text: string; progress: Progress; active: boolean }) {
  const idx = useWordIndex(text, progress, active);
  const { words } = wordWeights(text);
  return (
    <div className="ticket">
      <span className="ticket-label">Lehja bol raha hai</span>
      <p className="ticket-words">
        {words.map((w, i) => (
          <span key={i} className={i === idx ? "is-now" : i < idx ? "is-said" : ""}>
            {w}
          </span>
        ))}
      </p>
    </div>
  );
}

function useIdea() {
  const [i, setI] = useState(0);
  useEffect(() => {
    const id = window.setInterval(() => setI((x) => (x + 1) % IDEAS.length), 3200);
    return () => window.clearInterval(id);
  }, []);
  return IDEAS[i];
}

function Field({ p, rows, autoFocus }: { p: Props; rows: number; autoFocus?: boolean }) {
  const input = useRef<HTMLTextAreaElement>(null);
  const idea = useIdea();
  useEffect(() => {
    const el = input.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 168)}px`;
    el.style.overflowY = el.scrollHeight > 168 ? "auto" : "hidden";
  }, [p.text]);
  useEffect(() => {
    if (autoFocus) input.current?.focus();
  }, [autoFocus]);
  return (
    <div className="field">
      <label className="sr-only" htmlFor="reply">
        Your reply
      </label>
      <textarea
        id="reply"
        ref={input}
        rows={rows}
        value={p.text}
        maxLength={500}
        onChange={(e) => p.onText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey) {
            e.preventDefault();
            if (p.text.trim() && p.phase !== "speaking") p.onSpeak();
          }
        }}
      />
      {!p.text && (
        <AnimatePresence mode="wait">
          <motion.span
            key={idea}
            className="field-idea"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.25 }}
            aria-hidden="true"
          >
            {idea}
          </motion.span>
        </AnimatePresence>
      )}
    </div>
  );
}

/** Listening control + reply composer. A sticker tray docked at the bottom on
 *  phones, a column of cards on wide screens. */
export function Composer(p: Props) {
  const [open, setOpen] = useState(false);
  const { fills, pick } = useFills(p.tone);
  const onPick = (t: ReplyTone, e: React.MouseEvent<HTMLButtonElement>) => pick(t, e, p.onTone);
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (p.text.trim() && p.phase !== "speaking") p.onSpeak();
  };
  const speaking = p.phase === "speaking" && p.spoken && p.spoken.key !== "draft" ? p.spoken : null;
  const ticket = (
    <AnimatePresence initial={false}>
      {speaking && (
        <motion.div
          key={speaking.key}
          className="ticket-wrap"
          initial={{ opacity: 0, height: 0 }}
          animate={{ opacity: 1, height: "auto" }}
          exit={{ opacity: 0, height: 0 }}
          transition={{ duration: 0.22, ease: EASE }}
        >
          <Ticket text={speaking.text} progress={p.progress} active />
        </motion.div>
      )}
    </AnimatePresence>
  );

  const orbButton = (size: number) => (
    <motion.button
      type="button"
      className={`orb-btn ${p.listen.listening ? "is-on" : ""}`}
      onClick={p.listen.onToggle}
      disabled={p.listen.disabled}
      aria-pressed={p.listen.listening}
      aria-busy={p.listen.starting || undefined}
      aria-label={p.listen.starting ? "Cancel starting the mic" : p.listen.listening ? "Stop listening" : "Start listening"}
      whileTap={{ scale: 0.92, rotate: -2 }}
    >
      <Orb level={p.level} size={size} state={p.orbState} />
    </motion.button>
  );

  if (!p.wide) {
    return (
      <motion.div className={`dock ${open ? "is-open" : ""}`} layout transition={SOFT}>
        {!open && ticket}
        {!open && p.sign && <SignWindow compact feed={p.sign} />}
        <AnimatePresence mode="popLayout" initial={false}>
          {open ? (
            <motion.form
              key="open"
              className="dock-form compose"
              onSubmit={submit}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2, ease: EASE }}
            >
              <FillStack fills={fills} />
              <div className="dock-head">
                <span className="dock-title">Your reply</span>
                <button type="button" className="text-btn" onClick={() => setOpen(false)}>
                  Done
                </button>
              </div>
              {ticket}
              <Field p={p} rows={2} autoFocus />
              <ToneKeys tone={p.tone} onPick={onPick} suggestion={p.suggestion} onUse={p.onUseSuggestion} onDismiss={p.onDismissSuggestion} />
              <div className="row-end">
                <button
                  type="button"
                  className="btn-quiet key-big"
                  disabled={!p.text.trim()}
                  onClick={() => p.onShowBig(p.text.trim(), p.tone, "draft")}
                >
                  <IconExpand />
                  <span>Show big</span>
                </button>
                <SpeakButton phase={p.phase} disabled={!p.text.trim()} level={p.level} />
              </div>
            </motion.form>
          ) : (
            <motion.div
              key="closed"
              className="dock-bar"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.18 }}
            >
              {orbButton(58)}
              <button type="button" className="reply-pill" onClick={() => setOpen(true)}>
                {p.text || "Type a reply"}
              </button>
              <button
                type="button"
                className="icon-btn"
                aria-label="Show your last reply big"
                disabled={!p.lastSaid}
                onClick={() => p.lastSaid && p.onShowBig(p.lastSaid.text, p.lastSaid.tone, p.lastSaid.key)}
              >
                <IconExpand />
              </button>
            </motion.div>
          )}
        </AnimatePresence>
      </motion.div>
    );
  }

  return (
    <div className="panel-inner">
      <section className="card listen-card">
        {p.sign && <SignWindow compact feed={p.sign} />}
        <div className="listen-top">
          {orbButton(150)}
          <div className="listen-side">
            <AnimatePresence mode="wait" initial={false}>
              <motion.p
                key={p.stateWord}
                className="listen-word"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.16 }}
              >
                {p.stateWord}
              </motion.p>
            </AnimatePresence>
            <LevelBars level={p.level} active={p.orbState !== "idle"} />
          </div>
        </div>
        <button
          type="button"
          className={`listen key-big ${p.listen.listening ? "is-on" : ""}`}
          onClick={p.listen.onToggle}
          disabled={p.listen.disabled}
          aria-busy={p.listen.starting || undefined}
        >
          {p.listen.starting ? "Cancel" : p.listen.listening ? "Stop listening" : "Start listening"}
        </button>
      </section>

      <form className="card compose compose-card" onSubmit={submit}>
        <FillStack fills={fills} />
        <div className="compose-head">
          <h2>Reply</h2>
          <span className="scribble">type karo, Lehja bol dega</span>
        </div>
        {ticket}
        <Field p={p} rows={3} />
        <ToneKeys tone={p.tone} onPick={onPick} suggestion={p.suggestion} onUse={p.onUseSuggestion} onDismiss={p.onDismissSuggestion} />
        <div className="row-end">
          <button
            type="button"
            className="btn-quiet key-big"
            disabled={!p.text.trim()}
            onClick={() => p.onShowBig(p.text.trim(), p.tone, "draft")}
          >
            <IconExpand />
            <span>Show big</span>
          </button>
          <SpeakButton phase={p.phase} disabled={!p.text.trim()} level={p.level} />
        </div>
      </form>

      <AnimatePresence>
        {p.lastSaid && (
          <motion.section
            key={p.lastSaid.key}
            className={`card last rt-${p.lastSaid.tone}`}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
          >
            <p className="last-tone">
              <Face mood={REPLY_MOOD[p.lastSaid.tone]} size={22} />
              Last {SAID[p.lastSaid.tone]}
            </p>
            <p className="last-text">{p.lastSaid.text}</p>
            <div className="reply-actions">
              <button
                type="button"
                className="text-btn"
                onClick={() => p.lastSaid && p.onShowBig(p.lastSaid.text, p.lastSaid.tone, p.lastSaid.key)}
              >
                Show it big
              </button>
              {p.canReplay && (
                <button type="button" className="text-btn" onClick={() => p.lastSaid && p.onReplay(p.lastSaid.key)}>
                  Play again
                </button>
              )}
            </div>
          </motion.section>
        )}
      </AnimatePresence>
    </div>
  );
}
