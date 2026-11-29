// Small hand-drawn faces for the tone stickers. Drawn as SVG strokes on a
// slightly lumpy head so they feel inked by hand, never an emoji font.
// Decorative: the sticker always writes its meaning out in words.

export type Mood =
  | "caring"
  | "sarcastic"
  | "teasing"
  | "angry"
  | "worried"
  | "neutral"
  | "unclear"
  | "cues"
  | "urgent"
  | "blank";

const HEAD = "M20 3.6c9.3-.2 16.5 7 16.4 16.5-.1 9.2-7.3 16.4-16.5 16.3C10.7 36.3 3.5 29.3 3.7 20 3.9 10.8 11 3.8 20 3.6z";

const FEATURES: Record<Mood, React.ReactNode> = {
  caring: (
    <>
      <path d="M11.5 17.2q3-3.4 6 0M22.5 17.2q3-3.4 6 0" />
      <path d="M13 24.5q7 7 14.2-.2" />
      <ellipse cx="10.5" cy="23" rx="2.4" ry="1.5" className="blush" />
      <ellipse cx="29.6" cy="23" rx="2.4" ry="1.5" className="blush" />
    </>
  ),
  sarcastic: (
    <>
      <path d="M10.8 15.6l7.2.4M22 16l7.4-.5" />
      <circle cx="16.4" cy="18.4" r="1.7" className="dot" />
      <circle cx="27.6" cy="18.3" r="1.7" className="dot" />
      <path d="M14.6 27.4q6.4.4 11.6-3.6" />
    </>
  ),
  teasing: (
    <>
      <path d="M11.4 17.6q3 2.4 6.2 0" />
      <circle cx="26" cy="16.8" r="1.9" className="dot" />
      <path d="M13.4 24.2q6.8 5.4 13.4-.2" />
      <path d="M18.6 26.6q2.6 5.6 5.2-.2" className="tongue" />
    </>
  ),
  angry: (
    <>
      <path d="M10.6 12.8l7.4 3.4M29.6 12.6l-7.4 3.6" />
      <circle cx="15.2" cy="19" r="1.8" className="dot" />
      <circle cx="25" cy="19" r="1.8" className="dot" />
      <path d="M13.8 28.8q6.4-6.2 12.8.1z" className="mouth" />
    </>
  ),
  worried: (
    <>
      <path d="M11 14.8l6.2-2.6M29.2 14.6l-6.2-2.5" />
      <circle cx="15" cy="18.6" r="1.8" className="dot" />
      <circle cx="25.2" cy="18.6" r="1.8" className="dot" />
      <path d="M12.8 27.4q2-2.4 4 0t4 0 4 0 3.6-.2" />
    </>
  ),
  neutral: (
    <>
      <circle cx="14.6" cy="17.4" r="1.8" className="dot" />
      <circle cx="25.6" cy="17.2" r="1.8" className="dot" />
      <path d="M13.6 25.8l13-.4" />
    </>
  ),
  unclear: (
    <>
      <circle cx="14.6" cy="17.6" r="1.8" className="dot" />
      <path d="M22.4 17.4h5.8" />
      <path d="M13 26.6q2.2-2.6 4.4 0t4.4 0 4.6-.4" />
      <path d="M30.4 6.2q3.2-2.6 5.6.2.8 2.6-2.4 3.8-.9.6-.8 2.2" className="thin" />
      <circle cx="33" cy="15.4" r=".9" className="dot" />
    </>
  ),
  cues: (
    <>
      <circle cx="14.8" cy="16.4" r="1.8" className="dot" />
      <circle cx="25.4" cy="16.2" r="1.8" className="dot" />
      <ellipse cx="20" cy="26" rx="2.6" ry="2.2" />
    </>
  ),
  urgent: (
    <>
      <circle cx="14.6" cy="17" r="2.6" />
      <circle cx="25.6" cy="17" r="2.6" />
      <circle cx="14.6" cy="17.2" r=".9" className="dot" />
      <circle cx="25.6" cy="17.2" r=".9" className="dot" />
      <ellipse cx="20" cy="27" rx="3.6" ry="3" className="mouth" />
    </>
  ),
  blank: (
    <>
      <circle cx="14.8" cy="17.4" r="1.7" className="dot" />
      <circle cx="25.4" cy="17.4" r="1.7" className="dot" />
      <path d="M15 25.4q5 3 10 0" />
    </>
  ),
};

export function Face({ mood, size = 34 }: { mood: Mood; size?: number }) {
  return (
    <svg className={`face face-${mood}`} width={size} height={size} viewBox="0 0 40 40" aria-hidden="true">
      <path d={HEAD} className="head" />
      <g className="feat">{FEATURES[mood]}</g>
    </svg>
  );
}

/** Which face a reply tone wears. */
export const REPLY_MOOD = { warm: "caring", neutral: "neutral", urgent: "urgent" } as const;
