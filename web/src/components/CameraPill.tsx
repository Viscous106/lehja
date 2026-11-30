import { useEffect, useRef } from "react";
import type { GesturePhase } from "../lib/useGesture";
import type { ReactionPhase } from "../lib/useReaction";
import { REPLIES, type Gesture } from "../lib/gesture";

interface Props {
  phase: ReactionPhase;
  /** 0..1 while learning the resting face. */
  progress: number;
  /** False when no face has been in view for a few seconds. */
  faceInView: boolean;
  /** Gesture replies share the same camera. */
  hands: GesturePhase;
  video: HTMLVideoElement | null;
  onStop: () => void;
}

/** Always visible while the camera is on. Shows a small mirrored preview and turns the camera off in one tap. */
export function CameraPill({ phase, progress, faceInView, hands, video, onStop }: Props) {
  const box = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const el = box.current;
    if (!el || !video) return;
    video.className = "cam-video";
    el.appendChild(video);
    // Moving a playing video between parents pauses it (the face check and gestures share one
    // element, so it is moved when one of them turns off); a paused video gives the trackers no
    // new frames, so start it again.
    void video.play().catch(() => {});
    return () => {
      if (video.parentElement === el) el.removeChild(video);
    };
  }, [video]);

  if (phase === "off" && hands === "off") return null;
  const faceOn = phase !== "off";
  const word =
    phase === "starting" || (!faceOn && hands === "starting")
      ? "Camera starting"
      : !faceOn
        ? "Gestures on"
        : !faceInView
          ? "Can't see your face"
          : phase === "calibrating"
            ? `Learning your face ${Math.round(progress * 100)}%`
            : hands === "on"
              ? "Face and hands on"
              : "Camera on";
  const ready = faceOn ? phase === "on" && faceInView : hands === "on";
  return (
    <button
      type="button"
      className={`cam-pill ${ready ? "is-on" : "is-wait"}`}
      onClick={onStop}
      aria-label={`${word}. Tap to turn the camera off.`}
    >
      <span className="cam-eye" ref={box} aria-hidden="true">
        <span className="cam-dot" />
      </span>
      <span className="cam-word">{word}</span>
      <span className="cam-off" aria-hidden="true">
        off
      </span>
    </button>
  );
}

/** Shown while a hand shape is being held: what it will say, and how long to keep holding. */
export function GestureHold({ gesture, progress }: { gesture: Gesture; progress: number }) {
  const r = REPLIES[gesture];
  return (
    <div className="gesture-hold" role="status">
      <span>
        {r.look}: keep holding to say “{r.text}”
      </span>
      <span className="gesture-bar" aria-hidden="true">
        <span style={{ width: `${Math.round(progress * 100)}%` }} />
      </span>
    </div>
  );
}
