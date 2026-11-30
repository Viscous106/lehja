import { useCallback, useEffect, useRef, useState } from "react";
import { CameraError } from "./camera";
import { GestureEngine, type Gesture } from "./gesture";
import { startHands, type HandTracker } from "./hands";

export type GesturePhase = "off" | "starting" | "on";

/** A hand shape being held, for the progress ring. */
export interface Holding {
  gesture: Gesture;
  progress: number;
}

// A phone that goes to the background stops sending camera frames anyway; release the camera.
const HIDDEN_STOP_MS = 15_000;

interface Options {
  /** Tell the user something (the app shows it as a notice). */
  notify: (text: string) => void;
  /** A hold finished: say this reply. */
  onGesture: (g: Gesture) => void;
}

export function useGesture({ notify, onGesture }: Options) {
  const [phase, setPhase] = useState<GesturePhase>("off");
  const [video, setVideo] = useState<HTMLVideoElement | null>(null);
  const [holding, setHolding] = useState<Holding | null>(null);

  const tracker = useRef<HandTracker | null>(null);
  const abort = useRef<AbortController | null>(null);
  const engine = useRef(new GestureEngine());
  const run = useRef(0); // bumped on every stop so a late start is closed, not used
  const phaseRef = useRef<GesturePhase>("off");
  const opts = useRef({ notify, onGesture });
  opts.current = { notify, onGesture };

  const setPhaseBoth = (p: GesturePhase) => {
    phaseRef.current = p;
    setPhase(p);
  };

  const stop = useCallback(() => {
    run.current++;
    abort.current?.abort(); // releases a camera that is still waiting for the model
    abort.current = null;
    tracker.current?.stop();
    tracker.current = null;
    setVideo(null);
    setHolding(null);
    setPhaseBoth("off");
    engine.current.reset();
  }, []);

  const start = useCallback(async () => {
    if (phaseRef.current !== "off") return;
    const id = ++run.current;
    const ctl = new AbortController();
    abort.current = ctl;
    setPhaseBoth("starting");
    engine.current.reset();
    try {
      const t = await startHands(
        (seen, at) => {
          if (id !== run.current) return;
          const step = engine.current.feed(at, seen);
          setHolding((cur) => {
            if (!step.candidate) return cur === null ? cur : null;
            // Redraw the ring in tenths, not on every frame.
            const p = Math.round(step.progress * 10) / 10;
            return cur && cur.gesture === step.candidate && cur.progress === p ? cur : { gesture: step.candidate, progress: p };
          });
          if (step.fire) opts.current.onGesture(step.fire);
        },
        () => {
          // The camera was taken away.
          if (id !== run.current) return;
          stop();
          opts.current.notify("The camera stopped, so gesture replies are off.");
        },
        ctl.signal,
      );
      if (id !== run.current) {
        t.stop(); // the user turned it off while the model was loading
        return;
      }
      tracker.current = t;
      setVideo(t.video);
      setPhaseBoth("on");
    } catch (err) {
      if (id !== run.current) return;
      abort.current = null;
      setPhaseBoth("off");
      opts.current.notify(err instanceof CameraError ? err.message : "Could not start the camera.");
    }
  }, [stop]);

  // Release the camera when the page has been in the background for a while.
  useEffect(() => {
    let timer = 0;
    const onVis = () => {
      window.clearTimeout(timer);
      if (document.hidden && phaseRef.current !== "off") {
        timer = window.setTimeout(() => {
          if (document.hidden && phaseRef.current !== "off") {
            stop();
            opts.current.notify("The camera was released while Lehja was in the background. Turn gesture replies on again to use them.");
          }
        }, HIDDEN_STOP_MS);
      }
    };
    document.addEventListener("visibilitychange", onVis);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [stop]);

  // Leaving the page releases the camera.
  useEffect(() => () => {
    run.current++;
    abort.current?.abort();
    tracker.current?.stop();
    tracker.current = null;
  }, []);

  return { phase, video, holding, start, stop };
}
