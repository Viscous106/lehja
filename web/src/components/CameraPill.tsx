import { useEffect, useRef } from "react";
import type { ReactionPhase } from "../lib/useReaction";

interface Props {
  phase: ReactionPhase;
  /** 0..1 while learning the resting face. */
  progress: number;
  /** False when no face has been in view for a few seconds. */
  faceInView: boolean;
  video: HTMLVideoElement | null;
  onStop: () => void;
}

/** Always visible while the camera is on. Shows a small mirrored preview and turns the camera off in one tap. */
export function CameraPill({ phase, progress, faceInView, video, onStop }: Props) {
  const box = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const el = box.current;
    if (!el || !video) return;
    video.className = "cam-video";
    el.appendChild(video);
    return () => {
      if (video.parentElement === el) el.removeChild(video);
    };
  }, [video]);

  if (phase === "off") return null;
  const word =
    phase === "starting"
      ? "Camera starting"
      : !faceInView
        ? "Can't see your face"
        : phase === "calibrating"
          ? `Learning your face ${Math.round(progress * 100)}%`
          : "Camera on";
  return (
    <button
      type="button"
      className={`cam-pill ${phase === "on" && faceInView ? "is-on" : "is-wait"}`}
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
