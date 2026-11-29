import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, type MotionValue } from "motion/react";
import type { ReplyTone } from "../lib/types";
import { EASE, SNAP, SOFT } from "../lib/motion";
import { IconExpand, IconSpeak } from "./Icons";
import { LevelBars, Orb } from "./Orb";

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
}

const TONES: { id: ReplyTone; label: string; how: string }[] = [
  { id: "warm", label: "Warm", how: "warmly" },
  { id: "neutral", label: "Plain", how: "plainly" },
  { id: "urgent", label: "Urgent", how: "urgently" },
];
const SAID = { warm: "said warmly", neutral: "said plainly", urgent: "said urgently" } as const;
const IDEAS = ["Haan maa, abhi aata hoon", "Thoda dheere boliye, please", "Doctor ka time kal 11 baje hai", "Main theek hoon, chinta mat karo"];

function ToneSelector({ tone, onTone }: { tone: ReplyTone; onTone: (t: ReplyTone) => void }) {
  return (
    <div className="tone-pick">
      <div className="seg" role="radiogroup" aria-label="How your reply should sound">
        {TONES.map((t) => (
          <button
            key={t.id}
            type="button"
            role="radio"
            aria-checked={tone === t.id}
            className={`seg-btn tone-${t.id} ${tone === t.id ? "is-on" : ""}`}
            onClick={() => onTone(t.id)}
          >
            {tone === t.id && <motion.span className="seg-pill" layoutId="tone-pill" transition={SNAP} />}
            <span className="seg-label">{t.label}</span>
          </button>
        ))}
      </div>
      <AnimatePresence mode="wait" initial={false}>
        <motion.p
          key={tone}
          className="tone-say"
          initial={{ opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -4 }}
          transition={{ duration: 0.16 }}
        >
          Lehja will say this {TONES.find((t) => t.id === tone)?.how}.
        </motion.p>
      </AnimatePresence>
    </div>
  );
}

function SpeakButton({ phase, disabled, level, compact }: { phase: SpeakPhase; disabled: boolean; level: MotionValue<number>; compact?: boolean }) {
  return (
    <motion.button
      type="submit"
      className={`btn-primary speak is-${phase}`}
      disabled={disabled || phase === "speaking"}
      whileTap={{ scale: 0.97 }}
      layout
      transition={SNAP}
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
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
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
    </motion.button>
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
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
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

/** Listening control + reply composer. A floating dock on phones,
 * a glass side panel on wide screens. */
export function Composer(p: Props) {
  const [open, setOpen] = useState(false);
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (p.text.trim() && p.phase !== "speaking") p.onSpeak();
  };

  const orbButton = (size: number) => (
    <motion.button
      type="button"
      className={`orb-btn ${p.listen.listening ? "is-on" : ""}`}
      onClick={p.listen.onToggle}
      disabled={p.listen.disabled}
      aria-pressed={p.listen.listening}
      aria-busy={p.listen.starting || undefined}
      aria-label={p.listen.starting ? "Cancel starting the mic" : p.listen.listening ? "Stop listening" : "Start listening"}
      whileTap={{ scale: 0.94 }}
    >
      <Orb level={p.level} size={size} state={p.orbState} />
    </motion.button>
  );

  if (!p.wide) {
    return (
      <motion.div className={`dock ${open ? "is-open" : ""}`} layout transition={SOFT}>
        <AnimatePresence mode="popLayout" initial={false}>
          {open ? (
            <motion.form
              key="open"
              className="dock-form"
              onSubmit={submit}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.22, ease: EASE }}
            >
              <div className="dock-head">
                <span className="dock-title">Your reply</span>
                <button type="button" className="text-btn" onClick={() => setOpen(false)}>
                  Done
                </button>
              </div>
              <Field p={p} rows={2} autoFocus />
              <ToneSelector tone={p.tone} onTone={p.onTone} />
              <div className="row-end">
                <button
                  type="button"
                  className="btn-quiet"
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
              {orbButton(52)}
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
      <section className="glass listen-card">
        {orbButton(168)}
        <AnimatePresence mode="wait" initial={false}>
          <motion.p
            key={p.stateWord}
            className="listen-word"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.2, ease: EASE }}
          >
            {p.stateWord}
          </motion.p>
        </AnimatePresence>
        <LevelBars level={p.level} active={p.orbState !== "idle"} />
        <motion.button
          type="button"
          className={`listen ${p.listen.listening ? "is-on" : ""}`}
          onClick={p.listen.onToggle}
          disabled={p.listen.disabled}
          aria-busy={p.listen.starting || undefined}
          whileTap={{ scale: 0.97 }}
        >
          {p.listen.starting ? "Cancel" : p.listen.listening ? "Stop listening" : "Start listening"}
        </motion.button>
      </section>

      <form className="glass compose-card" onSubmit={submit}>
        <h2>Reply</h2>
        <Field p={p} rows={3} />
        <ToneSelector tone={p.tone} onTone={p.onTone} />
        <div className="row-end">
          <button
            type="button"
            className="btn-quiet"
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
            className="glass last"
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={SOFT}
          >
            <p className="last-tone">Last {SAID[p.lastSaid.tone]}</p>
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
