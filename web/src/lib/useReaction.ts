import { useCallback, useEffect, useRef, useState } from "react";
import { FaceError, startFace, type FaceTracker } from "./face";
import { ReactionEngine, ReactionLog, suggestTone, type LogEvent, type Meta, type Reaction, type Suggestion } from "./reaction";
import { apiBase } from "./socket";

export type ReactionPhase = "off" | "starting" | "calibrating" | "on";

/** What the screen shows next to a line. */
export interface Seen {
  reaction: Reaction;
  confidence: number;
}

const STORE = "lehja.reactions.v1";
const SHARE_EVERY_MS = 30_000;
const SHARE_AT = 20;
// A phone that goes to the background stops sending camera frames anyway; release the camera.
const HIDDEN_STOP_MS = 15_000;
const SUGGESTION_MS = 45_000;
const FACE_LOST_MS = 4000;

function loadLog(): ReactionLog {
  try {
    const raw = window.localStorage.getItem(STORE);
    if (raw) return ReactionLog.fromJSON(JSON.parse(raw));
  } catch {
    // private window or bad data: start empty
  }
  return new ReactionLog();
}

interface Options {
  /** Tell the user something (the app shows it as a notice). */
  notify: (text: string) => void;
  /** Send anonymous counts to the server. */
  share: boolean;
  /** Offer a reply tone from the face. */
  suggest: boolean;
}

export function useReaction({ notify, share, suggest }: Options) {
  const [phase, setPhase] = useState<ReactionPhase>("off");
  const [progress, setProgress] = useState(0);
  const [video, setVideo] = useState<HTMLVideoElement | null>(null);
  const [seen, setSeen] = useState<Record<number, Seen>>({});
  const [suggestion, setSuggestion] = useState<Suggestion | null>(null);
  const [total, setTotal] = useState(() => loadLog().total);
  // False when the camera is on but no face has been in view for a few seconds.
  const [faceInView, setFaceInView] = useState(true);
  const lastFace = useRef(0);

  const tracker = useRef<FaceTracker | null>(null);
  const engine = useRef(new ReactionEngine());
  const log = useRef<ReactionLog | null>(null);
  if (!log.current) log.current = loadLog();
  const abort = useRef<AbortController | null>(null);
  const run = useRef(0); // bumped on every stop so a late start is closed, not used
  const phaseRef = useRef<ReactionPhase>("off");
  const opts = useRef({ notify, share, suggest });
  opts.current = { notify, share, suggest };

  const setPhaseBoth = (p: ReactionPhase) => {
    phaseRef.current = p;
    setPhase(p);
  };

  const save = useCallback(() => {
    try {
      window.localStorage.setItem(STORE, JSON.stringify(log.current));
    } catch {
      // ignore: counts are a convenience
    }
  }, []);

  /** Sends not-yet-shared counts. Only labels and counts leave the device: no image, no text. */
  const flush = useCallback(async () => {
    const l = log.current!;
    if (!opts.current.share || l.pending === 0) return;
    const batch: LogEvent[] = l.take(50);
    try {
      const r = await fetch(`${apiBase()}/api/feedback`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ events: batch }),
      });
      if (!r.ok && r.status !== 422) l.giveBack(batch); // 422 = none of them were valid labels: resending cannot help. Mixed batches come back 200.
    } catch {
      l.giveBack(batch);
    }
  }, []);

  const stop = useCallback(() => {
    run.current++;
    abort.current?.abort(); // releases a camera that is still waiting for the model
    abort.current = null;
    tracker.current?.stop();
    tracker.current = null;
    setVideo(null);
    setPhaseBoth("off");
    setProgress(0);
    engine.current.reset();
    void flush();
    save();
  }, [flush, save]);

  const start = useCallback(async () => {
    if (phaseRef.current !== "off") return;
    const id = ++run.current;
    const ctl = new AbortController();
    abort.current = ctl;
    setPhaseBoth("starting");
    engine.current.reset();
    lastFace.current = Date.now();
    setFaceInView(true);
    try {
      const t = await startFace(
        (blend, at) => {
          const e = engine.current;
          const was = e.ready;
          if (blend) lastFace.current = at;
          e.feed(at, blend);
          if (!was && e.ready) {
            setProgress(1);
            setPhaseBoth("on");
          } else if (!e.ready) {
            setProgress(e.progress);
          }
        },
        () => {
          // The camera was taken away.
          if (id !== run.current) return;
          stop();
          opts.current.notify("The camera stopped, so the reaction check is off.");
        },
        ctl.signal,
      );
      if (id !== run.current) {
        t.stop(); // the user turned it off while the model was loading
        return;
      }
      tracker.current = t;
      setVideo(t.video);
      setPhaseBoth("calibrating");
    } catch (err) {
      if (id !== run.current) return;
      setPhaseBoth("off");
      setProgress(0);
      opts.current.notify(err instanceof FaceError ? err.message : "Could not start the camera.");
    }
  }, [stop]);

  /** Call when a line's tone tag appears: the next two seconds of the face are its reaction. */
  const watch = useCallback((id: number, meta: Meta) => {
    if (phaseRef.current === "on") engine.current.watch(id, Date.now(), meta);
  }, []);

  // Tell the user when the camera cannot see a face (looking away, too dark, phone down).
  useEffect(() => {
    if (phase !== "calibrating" && phase !== "on") return;
    let told = false;
    const timer = window.setInterval(() => {
      const inView = Date.now() - lastFace.current < FACE_LOST_MS;
      setFaceInView(inView);
      // Say it once per loss, in words, since the badge text is hidden on narrow screens.
      if (!inView && !told) opts.current.notify("The camera can't see your face. Look at the screen, with some light on your face.");
      told = !inView;
    }, 1000);
    return () => window.clearInterval(timer);
  }, [phase]);

  // Read finished windows twice a second.
  useEffect(() => {
    if (phase === "off" || phase === "starting") return;
    const timer = window.setInterval(() => {
      const results = engine.current.poll(Date.now());
      if (!results.length) return;
      const l = log.current!;
      const add: Record<number, Seen> = {};
      for (const r of results) {
        l.add(r);
        if (!opts.current.share) l.discardUnsent(); // counts made before the user agreed to share are never sent
        if (r.reaction !== "no_face") add[r.id] = { reaction: r.reaction, confidence: r.confidence };
        const s = opts.current.suggest ? suggestTone(r) : null;
        if (s) setSuggestion(s);
      }
      setSeen((cur) => ({ ...cur, ...add }));
      setTotal(l.total);
      save();
      if (l.pending >= SHARE_AT) void flush();
    }, 500);
    return () => window.clearInterval(timer);
  }, [phase, save, flush]);

  // Share what is left every so often.
  useEffect(() => {
    if (!share) {
      log.current?.discardUnsent();
      return;
    }
    const timer = window.setInterval(() => void flush(), SHARE_EVERY_MS);
    return () => window.clearInterval(timer);
  }, [share, flush]);

  // Old suggestions fade away by themselves.
  useEffect(() => {
    if (!suggestion) return;
    const timer = window.setTimeout(() => setSuggestion(null), SUGGESTION_MS);
    return () => window.clearTimeout(timer);
  }, [suggestion]);

  // Release the camera when the page has been in the background for a while.
  useEffect(() => {
    let timer = 0;
    const onVis = () => {
      window.clearTimeout(timer);
      if (document.hidden && phaseRef.current !== "off") {
        timer = window.setTimeout(() => {
          if (document.hidden && phaseRef.current !== "off") {
            stop();
            opts.current.notify("The camera was released while Lehja was in the background. Turn the reaction check on again to use it.");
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

  // Closing the tab: hand over what is left, since a normal request may be cut off.
  useEffect(() => {
    const onHide = () => {
      const l = log.current!;
      if (!opts.current.share || l.pending === 0) return;
      const batch = l.take(50);
      let sent = false;
      try {
        const body = new Blob([JSON.stringify({ events: batch })], { type: "application/json" });
        sent = navigator.sendBeacon?.(`${apiBase()}/api/feedback`, body) ?? false;
      } catch {
        // fall through: the events go back in the queue
      }
      if (!sent) l.giveBack(batch);
    };
    window.addEventListener("pagehide", onHide);
    return () => window.removeEventListener("pagehide", onHide);
  }, []);

  // Leaving the page releases the camera.
  useEffect(() => () => {
    run.current++;
    abort.current?.abort();
    tracker.current?.stop();
    tracker.current = null;
  }, []);

  /** Drop shown labels: one line (its id is being reused) or all of them (a new run). */
  const forget = useCallback((id?: number) => {
    setSeen((cur) => {
      if (id === undefined) return {};
      if (!(id in cur)) return cur;
      const { [id]: _gone, ...rest } = cur;
      return rest;
    });
  }, []);

  const dismissSuggestion = useCallback(() => setSuggestion(null), []);

  /** The counts as a JSON file for the user, to keep or give to the team. Contains no text or images. */
  const exportJson = useCallback(() => JSON.stringify({ ...log.current!.toJSON(), agreement: log.current!.agreement() }, null, 2), []);

  const clearData = useCallback(() => {
    log.current!.clear();
    setSeen({});
    setTotal(0);
    setSuggestion(null);
    try {
      window.localStorage.removeItem(STORE);
    } catch {
      // ignore
    }
  }, []);

  return { phase, progress, faceInView, video, seen, suggestion, dismissSuggestion, total, start, stop, watch, forget, exportJson, clearData };
}
