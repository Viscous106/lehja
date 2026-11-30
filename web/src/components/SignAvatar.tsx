import { useEffect, useMemo, useState } from "react";
import type { ToneMsg } from "../lib/types";
import { SHOULDERS, frameAt, signFace, type Arm, type Frame, type Gloss, type Pt } from "../lib/sign";
import { signsFor } from "../lib/signWords";
import { Face } from "./Faces";
import { useCalm } from "./feel";

/** What the window signs: the newest caption's text and tone. `text` is "" before any caption. */
export interface SignFeed {
  text: string;
  /** Changes with every new caption, so signing restarts and the newest line wins. */
  key: string;
  tone?: ToneMsg;
  line: number;
}

const NOTE = "Practice avatar, not checked by an ISL signer. Read the caption for the exact words.";
const SHOW_MISSED = 6;

// Drawing constants from the approved mockup: a slim sticker avatar with five-finger hands.
const INK = "#141414";
const SKIN = "#ffd9b8";
const SHIRT = "#ffb627";
const HAND = 1.28;

const pol = (x: number, y: number, deg: number, len: number): Pt => {
  const r = ((deg - 90) * Math.PI) / 180;
  return [x + Math.cos(r) * len, y + Math.sin(r) * len];
};
const rotPt = (cx: number, cy: number, dx: number, dy: number, deg: number): Pt => {
  const r = (deg * Math.PI) / 180;
  return [cx + dx * Math.cos(r) - dy * Math.sin(r), cy + dx * Math.sin(r) + dy * Math.cos(r)];
};

interface Stroke {
  from: Pt;
  to: Pt;
  ink: number;
  skin: number;
}

/** One hand, palm toward the viewer, thumb on the side facing the body. */
function Hand({ arm, thumb }: { arm: Arm; thumb: 1 | -1 }) {
  const s = HAND;
  const rot = arm.rot;
  const pc = pol(arm.w[0], arm.w[1], rot, 13 * s);
  const lens = [26, 30, 28, 22].map((v) => v * s);
  const xs = [-8.5, -2.8, 2.8, 8.5].map((v) => v * s);
  const order = thumb > 0 ? [3, 2, 1, 0] : [0, 1, 2, 3];
  const strokes: Stroke[] = order.map((slot, i) => {
    const from = rotPt(pc[0], pc[1], xs[slot], -9 * s, rot);
    const ang = rot + arm.spread * (slot - 1.5) * (thumb > 0 ? -1 : 1);
    return { from, to: pol(from[0], from[1], ang, lens[i] * (0.28 + 0.72 * arm.ext[i + 1])), ink: 10.5 * s, skin: 5.6 * s };
  });
  const tb = rotPt(pc[0], pc[1], 10 * s * thumb, 2 * s, rot);
  strokes.push({ from: tb, to: pol(tb[0], tb[1], rot + 58 * thumb, 22 * s * (0.3 + 0.7 * arm.ext[0])), ink: 11 * s, skin: 6.1 * s });
  const palm = (r: number, fill: string) => (
    <ellipse cx={pc[0]} cy={pc[1]} rx={r} ry={r + 1.5} transform={`rotate(${rot} ${pc[0]} ${pc[1]})`} fill={fill} />
  );
  const line = (g: Stroke, w: number, stroke: string) => (
    <line x1={g.from[0]} y1={g.from[1]} x2={g.to[0]} y2={g.to[1]} stroke={stroke} strokeWidth={w} strokeLinecap="round" />
  );
  return (
    <g>
      {strokes.map((g, i) => <g key={`i${i}`}>{line(g, g.ink, INK)}</g>)}
      {palm(15.5 * s, INK)}
      {strokes.map((g, i) => <g key={`s${i}`}>{line(g, g.skin, SKIN)}</g>)}
      {palm(12.8 * s, SKIN)}
    </g>
  );
}

function ArmShape({ shoulder, arm }: { shoulder: Pt; arm: Arm }) {
  const d = `M${shoulder[0]} ${shoulder[1]} Q${arm.e[0]} ${arm.e[1]} ${arm.w[0]} ${arm.w[1]}`;
  return (
    <g>
      <path d={d} fill="none" stroke={INK} strokeWidth={17} strokeLinecap="round" />
      <path d={d} fill="none" stroke={SHIRT} strokeWidth={11.5} strokeLinecap="round" />
      <circle cx={arm.w[0]} cy={arm.w[1]} r={6} fill={SKIN} stroke={INK} strokeWidth={2.6} />
    </g>
  );
}

function Avatar({ frame, mood }: { frame: Frame; mood: ReturnType<typeof signFace> }) {
  return (
    <svg className="sign-svg" viewBox="62 58 196 272" preserveAspectRatio="xMidYMax meet" role="img" aria-label="Sign language avatar">
      <path d="M100 330 Q102 238 136 214 L184 214 Q218 238 220 330 Z" fill={SHIRT} stroke={INK} strokeWidth={3.2} />
      <path d="M148 214 L160 230 L172 214" fill="none" stroke={INK} strokeWidth={3} />
      <rect x={151} y={176} width={18} height={40} rx={7} fill={SKIN} stroke={INK} strokeWidth={3} />
      <g className="sign-head" transform="translate(160 116) scale(2.05) translate(-20 -20)">
        <path d="M3.4 20.5 q-2.6 .2 -2.4 3 q.3 2.6 3 2.4" fill={SKIN} stroke={INK} strokeWidth={1.2} />
        <path d="M36.6 20.5 q2.6 .2 2.4 3 q-.3 2.6 -3 2.4" fill={SKIN} stroke={INK} strokeWidth={1.2} />
        <Face mood={mood} size={40} />
        <path d="M5 15 Q7 2 20 2.4 Q33 2 35.4 15 Q30 8 20 9 Q10 8 5 15Z" fill={INK} />
      </g>
      <ArmShape shoulder={SHOULDERS.b} arm={frame.b} />
      <ArmShape shoulder={SHOULDERS.a} arm={frame.a} />
      <Hand arm={frame.b} thumb={-1} />
      <Hand arm={frame.a} thumb={1} />
    </svg>
  );
}

/** Plays the signs from the start every time `runKey` changes, so the newest caption wins. */
function useFrame(signs: readonly Gloss[], runKey: string, calm: boolean): Frame {
  const [frame, setFrame] = useState<Frame>(() => frameAt(signs, 0, calm));
  useEffect(() => {
    let raf = 0;
    const t0 = performance.now();
    const step = (now: number) => {
      const f = frameAt(signs, now - t0, calm);
      // Same sign and same arms (a held pose, or calm motion): keep the old frame so React skips the redraw.
      setFrame((prev) => (prev.index === f.index && prev.a === f.a && prev.b === f.b ? prev : f));
      if (!f.done) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [signs, runKey, calm]);
  return frame;
}

interface WindowProps {
  feed: SignFeed;
  /** Short layout: avatar beside the text, no sign chips. For phones and narrow desktops. */
  compact?: boolean;
}

/** The signing window: a practice avatar that signs the words it knows from the newest caption. */
export function SignWindow({ feed, compact }: WindowProps) {
  const calm = useCalm();
  const result = useMemo(() => signsFor(feed.text), [feed.text]);
  const frame = useFrame(result.signs, feed.key, calm);
  const shown = result.missed.slice(0, SHOW_MISSED);
  const hidden = result.missed.length - shown.length;
  const waiting = feed.text.trim() === "";
  const showKeys = !compact && !waiting && result.signs.length > 0;

  return (
    <section className={`sign-win ${compact ? "is-compact" : ""}`} aria-label="Sign language, beta">
      <header className="sign-top">
        <span className="sign-title">Sign language</span>
        <span className="sign-beta">beta</span>
        {!waiting && <span className="sign-line">line {feed.line}</span>}
      </header>
      <Avatar frame={frame} mood={signFace(feed.tone)} />
      {showKeys && (
        <div className="sign-keys">
          {result.signs.map((g, i) => (
            <span key={`${i}-${g}`} className={`sign-key ${frame.index === i ? "on" : ""}`}>
              {g}
            </span>
          ))}
        </div>
      )}
      <div className="sign-lines">
        {waiting ? (
          <p>Signs appear here when someone speaks.</p>
        ) : (
          <>
            {/* The chips already list the signs; the text line is for when they are not shown. */}
            {!showKeys && (
              <p>
                <b>Signed:</b> {result.signs.length ? result.signs.join(" · ") : "none"}
              </p>
            )}
            {(shown.length > 0 || result.more > 0) && (
              <p>
                <b>Not signed:</b>
                {shown.length > 0 && ` ${shown.join(", ")}`}
                {hidden > 0 && ` +${hidden} more`}
                {result.more > 0 && ` · +${result.more} more words not signed`}
              </p>
            )}
          </>
        )}
      </div>
      <p className="sign-note">{NOTE}</p>
    </section>
  );
}
