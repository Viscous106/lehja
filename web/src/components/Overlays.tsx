import { useEffect, useRef } from "react";
import type { Prefs, TextSize } from "../lib/prefs";

/** Full-screen reply for the hearing person to read: huge black on white. */
export function FlipScreen({ text, note, onClose }: { text: string; note?: string; onClose: () => void }) {
  const close = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    close.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="flip" role="dialog" aria-modal="true" aria-label="Reply shown big">
      <p className="flip-text">{text}</p>
      {note && <p className="flip-note">{note}</p>}
      <button type="button" className="primary" ref={close} onClick={onClose}>
        Done
      </button>
    </div>
  );
}

const SIZES: { id: TextSize; label: string }[] = [
  { id: "s", label: "Small" },
  { id: "m", label: "Medium" },
  { id: "l", label: "Large" },
  { id: "xl", label: "Huge" },
];

interface SettingsProps {
  prefs: Prefs;
  set: (p: Partial<Prefs>) => void;
  onClose: () => void;
}

export function SettingsSheet({ prefs, set, onClose }: SettingsProps) {
  const first = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    first.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="sheet-wrap" onClick={onClose}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label="Settings" onClick={(e) => e.stopPropagation()}>
        <h2>Settings</h2>
        <fieldset>
          <legend>Caption size</legend>
          <div className="seg">
            {SIZES.map((s, i) => (
              <button
                key={s.id}
                ref={i === 0 ? first : undefined}
                type="button"
                aria-pressed={prefs.size === s.id}
                className={prefs.size === s.id ? "on" : ""}
                onClick={() => set({ size: s.id })}
              >
                {s.label}
              </button>
            ))}
          </div>
        </fieldset>
        <Toggle label="Show tone tags" hint="Turn off for plain captions." on={prefs.tone} flip={() => set({ tone: !prefs.tone })} />
        <Toggle label="Always show the reason" hint="Otherwise tap a tag to see why." on={prefs.reasons} flip={() => set({ reasons: !prefs.reasons })} />
        <Toggle label="Add emoji to tags" on={prefs.emoji} flip={() => set({ emoji: !prefs.emoji })} />
        <Toggle label="White text on black" on={prefs.dark} flip={() => set({ dark: !prefs.dark })} />
        <p className="sheet-privacy">
          Lehja never saves audio or captions. Speech goes to Sarvam for captions and to Google Gemini for tone, only while
          listening is on.
        </p>
        <button type="button" className="primary" onClick={onClose}>
          Done
        </button>
      </div>
    </div>
  );
}

function Toggle({ label, hint, on, flip }: { label: string; hint?: string; on: boolean; flip: () => void }) {
  return (
    <button type="button" role="switch" aria-checked={on} className="toggle" onClick={flip}>
      <span>
        <span className="toggle-label">{label}</span>
        {hint && <span className="toggle-hint">{hint}</span>}
      </span>
      <span className={`knob ${on ? "on" : ""}`} aria-hidden="true">
        {on ? "On" : "Off"}
      </span>
    </button>
  );
}
