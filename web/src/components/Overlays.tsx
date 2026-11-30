import { useEffect, useRef, useState } from "react";
import { motion } from "motion/react";
import { SIZE_STEPS, type Prefs, type SizeStep } from "../lib/prefs";
import type { ReplyTone } from "../lib/types";
import { EASE, SNAP, SOFT } from "../lib/motion";
import { IconClose, IconSpeak } from "./Icons";
import { Face, REPLY_MOOD } from "./Faces";
import { SPIN, useWordIndex, wordWeights, type Progress } from "./feel";
import type { GesturePhase } from "../lib/useGesture";
import type { ReactionPhase } from "../lib/useReaction";
import { REPLIES } from "../lib/gesture";

const SAID = { warm: "said warmly", neutral: "said plainly", urgent: "said urgently" } as const;

const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"])';

/** Modal behaviour: Escape closes, Tab stays inside the dialog, and focus
 *  goes back to whatever opened it when it closes. */
// Open dialogs, oldest first. Only the top one answers Escape and Tab, so a dialog opened over
// another (the camera consent over Settings) does not close or steal focus from the one below.
const dialogStack: object[] = [];

function useDialog(box: React.RefObject<HTMLElement | null>, onClose: () => void) {
  // The parent passes a new onClose on every render. Keep the latest in a ref so the
  // effect below runs once per open; re-running it would hand focus back to the opener
  // while the dialog is still up (e.g. when the Speak button re-renders behind it).
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  }, [onClose]);
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    const token = {};
    dialogStack.push(token);
    const fn = (e: KeyboardEvent) => {
      if (dialogStack[dialogStack.length - 1] !== token) return;
      if (e.key === "Escape") return close.current();
      if (e.key !== "Tab" || !box.current) return;
      const els = [...box.current.querySelectorAll<HTMLElement>(FOCUSABLE)];
      if (els.length === 0) return;
      const first = els[0];
      const last = els[els.length - 1];
      const inside = box.current.contains(document.activeElement);
      if (e.shiftKey && (document.activeElement === first || !inside)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && (document.activeElement === last || !inside)) {
        e.preventDefault();
        first.focus();
      }
    };
    window.addEventListener("keydown", fn);
    return () => {
      window.removeEventListener("keydown", fn);
      const at = dialogStack.indexOf(token);
      if (at >= 0) dialogStack.splice(at, 1);
      if (opener?.isConnected) opener.focus();
    };
  }, [box]);
}

interface FlipProps {
  text: string;
  tone: ReplyTone;
  layoutKey: string;
  note?: string;
  speaking: boolean;
  /** True while this very reply is being spoken (not some other one). */
  saying: boolean;
  progress: Progress;
  onReadAloud: () => void;
  onClose: () => void;
}

/** The reply, huge and plain, for the hearing person to read.
 * "Turn for them" spins it round for someone across the table. */
export function FlipScreen({ text, tone, layoutKey, note, speaking, saying, progress, onReadAloud, onClose }: FlipProps) {
  const close = useRef<HTMLButtonElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const [turned, setTurned] = useState(false);
  useDialog(box, onClose);
  useEffect(() => close.current?.focus(), []);
  const idx = useWordIndex(text, progress, saying);
  const { words } = wordWeights(text);
  return (
    <motion.div
      className="flip-wrap"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      // While it zooms back into its card, taps go through to the page.
      exit={{ opacity: 0, pointerEvents: "none" }}
      transition={{ duration: 0.2 }}
    >
      <motion.div
        ref={box}
        className={`flip rt-${tone}`}
        role="dialog"
        aria-modal="true"
        aria-label="Reply shown big"
        layoutId={`said-${layoutKey}`}
        transition={{ duration: 0.36, ease: EASE }}
      >
        <div className="flip-head">
          <p className="flip-tone">
            <Face mood={REPLY_MOOD[tone]} size={30} />
            {SAID[tone]}
          </p>
          <span className="scribble">phone ghuma ke dikhao</span>
        </div>
        <motion.p
          className={`flip-text ${text.length > 90 ? "is-long" : ""}`}
          animate={{ rotate: turned ? 180 : 0 }}
          transition={SPIN}
        >
          {words.map((w, i) => (
            <span key={i} className={i === idx ? "is-now" : i < idx ? "is-said" : ""}>
              {w}{" "}
            </span>
          ))}
        </motion.p>
        {note && <p className="flip-note">{note}</p>}
        <div className="flip-actions">
          <button type="button" className="btn-quiet key-big big" onClick={onReadAloud} disabled={speaking} aria-busy={speaking || undefined}>
            <IconSpeak />
            <span>{speaking ? "Speaking…" : "Read aloud"}</span>
          </button>
          <button type="button" className="btn-quiet key-big big" onClick={() => setTurned((t) => !t)} aria-pressed={turned}>
            <span>Turn for them</span>
          </button>
          <button type="button" className="btn-primary key-big big" ref={close} onClick={onClose}>
            Close
          </button>
        </div>
      </motion.div>
    </motion.div>
  );
}

interface SettingsProps {
  prefs: Prefs;
  wide: boolean;
  set: (p: Partial<Prefs>) => void;
  onClose: () => void;
  /** Reaction check controls. Left out where the camera is not available. */
  reaction?: ReactionPanel;
  /** Gesture reply controls. Left out where the camera is not available. */
  gesture?: GesturePanel;
}

export function SettingsSheet({ prefs, wide, set, onClose, reaction, gesture }: SettingsProps) {
  const first = useRef<HTMLButtonElement>(null);
  const box = useRef<HTMLElement>(null);
  useDialog(box, onClose);
  useEffect(() => first.current?.focus(), []);
  const motionProps = wide
    ? { initial: { x: "100%" }, animate: { x: 0 }, exit: { x: "100%" } }
    : {
        initial: { y: "100%" },
        animate: { y: 0 },
        exit: { y: "100%" },
        drag: "y" as const,
        dragConstraints: { top: 0, bottom: 0 },
        dragElastic: { top: 0, bottom: 0.6 },
        onDragEnd: (_: unknown, info: { offset: { y: number }; velocity: { y: number } }) => {
          if (info.offset.y > 110 || info.velocity.y > 600) onClose();
        },
      };
  return (
    <motion.div className="scrim" onClick={onClose} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }}>
      <motion.aside
        ref={box}
        className="sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby="set-title"
        onClick={(e) => e.stopPropagation()}
        transition={SOFT}
        {...motionProps}
      >
        {!wide && <span className="grabber" aria-hidden="true" />}
        <header className="sheet-head">
          <h2 id="set-title">Settings</h2>
          <button type="button" className="icon-btn" ref={first} onClick={onClose} aria-label="Close settings">
            <IconClose />
          </button>
        </header>

        <div className="group">
          <label className="group-row stack" htmlFor="size">
            <span className="row-label">Caption size</span>
            <input
              id="size"
              type="range"
              min={0}
              max={4}
              step={1}
              value={prefs.size}
              onChange={(e) => set({ size: Number(e.target.value) as SizeStep })}
              aria-valuetext={`${SIZE_STEPS[prefs.size]} pixels`}
            />
            <motion.span
              className="size-preview"
              lang="hi"
              animate={{ fontSize: `${SIZE_STEPS[prefs.size] / 16}rem` }}
              transition={SNAP}
            >
              खाना खा ले, phone रख दे
            </motion.span>
          </label>
        </div>

        <div className="group">
          <Switch label="Tone tags" hint="Turn off for plain captions" on={prefs.tone} flip={() => set({ tone: !prefs.tone })} />
          <Switch label="Always show the reason" hint="Otherwise tap a tag to see why" on={prefs.reasons} flip={() => set({ reasons: !prefs.reasons })} />
          <Switch label="Emoji on tags" on={prefs.emoji} flip={() => set({ emoji: !prefs.emoji })} />
          <Switch label="Calm motion" hint="Turns off glow, orb and movement" on={prefs.calm} flip={() => set({ calm: !prefs.calm })} />
          <Switch
            label="Sign language (ISL) · beta"
            hint="A practice avatar signs a few common words. Captions always stay on."
            on={prefs.sign}
            flip={() => set({ sign: !prefs.sign })}
          />
        </div>

        <div className="group">
          <div className="group-row">
            <span className="row-label">Appearance</span>
            <div className="seg small" role="radiogroup" aria-label="Appearance">
              {[
                { id: false, label: "Light" },
                { id: true, label: "Dark" },
              ].map((o) => (
                <button
                  key={o.label}
                  type="button"
                  role="radio"
                  aria-checked={prefs.dark === o.id}
                  className={`seg-btn ${prefs.dark === o.id ? "is-on" : ""}`}
                  onClick={() => set({ dark: o.id })}
                >
                  {prefs.dark === o.id && <motion.span className="seg-pill" layoutId="theme-pill" transition={SNAP} />}
                  <span className="seg-label">{o.label}</span>
                </button>
              ))}
            </div>
          </div>
        </div>


        {reaction && (
          <div className="group" role="group" aria-labelledby="react-h">
            <div className="group-row stack">
              <span className="row-label" id="react-h">
                Reaction check <span className="beta">experimental</span>
              </span>
              <span className="row-hint">
                Uses the front camera while you read. Lehja notes if you smiled or frowned at a line, to suggest how your reply should sound and to
                learn which tags land. The video stays on this device and is never saved or sent.
              </span>
            </div>
            <Switch
              label="Camera reaction check"
              hint={
                reaction.phase === "off"
                  ? "Off"
                  : reaction.phase === "starting"
                    ? "Starting the camera…"
                    : reaction.phase === "calibrating"
                      ? `Learning your resting face… ${Math.round(reaction.progress * 100)}%`
                      : `Watching. ${reaction.total} reaction${reaction.total === 1 ? "" : "s"} noted so far`
              }
              on={reaction.phase !== "off"}
              flip={reaction.onToggle}
            />
            <Switch label="Suggest a reply tone" hint="Only a suggestion: you tap to use it" on={prefs.reactSuggest} flip={() => set({ reactSuggest: !prefs.reactSuggest })} />
            <Switch label="Show my reaction under lines" on={prefs.reactShow} flip={() => set({ reactShow: !prefs.reactShow })} />
            <Switch
              label="Share anonymous counts"
              hint="Only labels like 'smiled at a caring tag'. No video, no words"
              on={prefs.reactShare}
              flip={() => set({ reactShare: !prefs.reactShare })}
            />
            <div className="group-row react-actions">
              <button type="button" className="btn-quiet key-big small" onClick={reaction.onExport} disabled={reaction.total === 0}>
                Download my counts
              </button>
              <button type="button" className="btn-quiet key-big small" onClick={reaction.onClear} disabled={reaction.total === 0}>
                Delete them
              </button>
            </div>
          </div>
        )}

        {gesture && (
          <div className="group" aria-labelledby="gesture-h">
            <div className="group-row stack">
              <span className="row-label" id="gesture-h">
                Gesture replies <span className="beta">experimental</span>
              </span>
              <span className="row-hint">
                Hold a hand shape up to the camera and Lehja says a ready reply, so you do not have to type. This is not sign language: it is{" "}
                {Object.values(REPLIES).length} simple shortcuts. The video stays on this device.
              </span>
            </div>
            <Switch
              label="Gesture replies"
              hint={gesture.phase === "off" ? "Off" : gesture.phase === "starting" ? "Starting the camera…" : "On. Hold a shape for about a second"}
              on={gesture.phase !== "off"}
              flip={gesture.onToggle}
            />
            <ul className="gesture-list">
              {Object.values(REPLIES).map((r) => (
                <li key={r.text}>
                  <b>{r.look}</b> says “{r.text}”
                </li>
              ))}
            </ul>
          </div>
        )}

        <p className="sheet-note">
          <span className="scribble">kuch save nahi hota.</span> Lehja never saves audio or captions. While listening, speech goes to Sarvam for captions and to Google Gemini for tone.
        </p>
      </motion.aside>
    </motion.div>
  );
}


export interface GesturePanel {
  phase: GesturePhase;
  onToggle: () => void;
}

export interface ReactionPanel {
  phase: ReactionPhase;
  progress: number;
  total: number;
  onToggle: () => void;
  onExport: () => void;
  onClear: () => void;
}

/** Asked once, before the camera is ever opened. Plain words about what it does. */
export function ReactionConsent({ kind = "face", onAllow, onCancel }: { kind?: "face" | "hands"; onAllow: () => void; onCancel: () => void }) {
  const box = useRef<HTMLElement>(null);
  const first = useRef<HTMLButtonElement>(null);
  useDialog(box, onCancel);
  useEffect(() => first.current?.focus(), []);
  return (
    <motion.div className="scrim" onClick={onCancel} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }}>
      <motion.section
        ref={box}
        className="consent"
        role="dialog"
        aria-modal="true"
        aria-labelledby="consent-title"
        onClick={(e) => e.stopPropagation()}
        initial={{ opacity: 0, y: 24 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: 24 }}
        transition={SOFT}
      >
        <h2 id="consent-title">Turn on the camera?</h2>
        {kind === "hands" ? (
          <ul className="consent-list">
            <li>Lehja watches for four hand shapes: thumbs up, thumbs down, open palm and a finger pointing up.</li>
            <li>Hold one for about a second and Lehja says a ready reply out loud: “Yes”, “No”, “Please wait” or “Please say that again”.</li>
            <li>The video stays on this device. It is never saved, uploaded or shown to anyone.</li>
            <li>Turning it on downloads the hand model from Google, and Google's MediaPipe library sends Google usage statistics such as load times. Never video or images.</li>
            <li>It can misread a hand. Replies are only the four short ones, and each one appears on screen as it is said.</li>
            <li>This is not sign language. It is a shortcut for typing.</li>
          </ul>
        ) : (
          <ul className="consent-list">
            <li>While you read, Lehja watches your face for a smile, a frown or surprise.</li>
            <li>It uses that to suggest a tone for your reply. You decide.</li>
            <li>The video stays on this device. It is never saved, uploaded or shown to anyone.</li>
            <li>Turning it on downloads the face model from Google, and Google's MediaPipe library sends Google usage statistics such as load times. Never video or images.</li>
            <li>Only counts such as “smiled at a caring tag” are kept, and sent only if you allow it.</li>
            <li>It can be wrong. A face does not always show a feeling, and signing uses the face for grammar.</li>
          </ul>
        )}
        <p className="consent-note">You can turn it off any time from the camera badge at the top.</p>
        <div className="consent-actions">
          <button type="button" className="btn-quiet key-big" ref={first} onClick={onCancel}>
            Not now
          </button>
          <button type="button" className="btn-primary key-big" onClick={onAllow}>
            Allow the camera
          </button>
        </div>
      </motion.section>
    </motion.div>
  );
}

function Switch({ label, hint, on, flip }: { label: string; hint?: string; on: boolean; flip: () => void }) {
  return (
    <button type="button" role="switch" aria-checked={on} className="group-row switch" onClick={flip}>
      <span>
        <span className="row-label">{label}</span>
        {hint && <span className="row-hint">{hint}</span>}
      </span>
      <span className={`track ${on ? "is-on" : ""}`} aria-hidden="true">
        <motion.span className="thumb" layout transition={SNAP} />
      </span>
    </button>
  );
}
