import { useEffect, useRef } from "react";
import { SIZE_STEPS, type Prefs, type SizeStep } from "../lib/prefs";
import type { ReplyTone } from "../lib/types";
import { IconClose, IconSpeak } from "./Icons";

const SAID = { warm: "said warmly", neutral: "said plainly", urgent: "said urgently" } as const;

function useEscape(onClose: () => void) {
  useEffect(() => {
    const fn = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", fn);
    return () => window.removeEventListener("keydown", fn);
  }, [onClose]);
}

interface FlipProps {
  text: string;
  tone: ReplyTone;
  note?: string;
  onReadAloud: () => void;
  onClose: () => void;
}

/** The reply, huge and plain, for the hearing person to read. */
export function FlipScreen({ text, tone, note, onReadAloud, onClose }: FlipProps) {
  const close = useRef<HTMLButtonElement>(null);
  useEscape(onClose);
  useEffect(() => close.current?.focus(), []);
  return (
    <div className="flip" role="dialog" aria-modal="true" aria-label="Reply shown big">
      <p className="flip-tone">{SAID[tone]}</p>
      <p className="flip-text">{text}</p>
      {note && <p className="flip-note">{note}</p>}
      <div className="flip-actions">
        <button type="button" className="btn-quiet big" onClick={onReadAloud}>
          <IconSpeak />
          <span>Read aloud</span>
        </button>
        <button type="button" className="btn-primary big" ref={close} onClick={onClose}>
          Close
        </button>
      </div>
    </div>
  );
}

interface SettingsProps {
  prefs: Prefs;
  set: (p: Partial<Prefs>) => void;
  onClose: () => void;
}

export function SettingsSheet({ prefs, set, onClose }: SettingsProps) {
  const first = useRef<HTMLButtonElement>(null);
  useEscape(onClose);
  useEffect(() => first.current?.focus(), []);
  return (
    <div className="scrim" onClick={onClose}>
      <aside className="sheet" role="dialog" aria-modal="true" aria-labelledby="set-title" onClick={(e) => e.stopPropagation()}>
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
            <span className="size-preview" lang="hi" style={{ fontSize: `${SIZE_STEPS[prefs.size] / 16}rem` }}>
              खाना खा ले, phone रख दे
            </span>
          </label>
        </div>

        <div className="group">
          <Switch label="Tone tags" hint="Turn off for plain captions" on={prefs.tone} flip={() => set({ tone: !prefs.tone })} />
          <Switch label="Always show the reason" hint="Otherwise tap a tag to see why" on={prefs.reasons} flip={() => set({ reasons: !prefs.reasons })} />
          <Switch label="Emoji on tags" on={prefs.emoji} flip={() => set({ emoji: !prefs.emoji })} />
        </div>

        <div className="group">
          <div className="group-row">
            <span className="row-label">Appearance</span>
            <div className="seg small" role="radiogroup" aria-label="Appearance">
              <button type="button" role="radio" aria-checked={!prefs.dark} className={!prefs.dark ? "is-on" : ""} onClick={() => set({ dark: false })}>
                Light
              </button>
              <button type="button" role="radio" aria-checked={prefs.dark} className={prefs.dark ? "is-on" : ""} onClick={() => set({ dark: true })}>
                Dark
              </button>
            </div>
          </div>
        </div>

        <p className="sheet-note">
          Lehja never saves audio or captions. While listening, speech goes to Sarvam for captions and to Google Gemini for tone.
        </p>
      </aside>
    </div>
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
        <span className="thumb" />
      </span>
    </button>
  );
}
