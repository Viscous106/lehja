// Microphone capture: 16 kHz mono PCM16, 100 ms frames, for the /ws relay.
// `?url&no-inline` makes Vite emit the worklet as its own file. It is small
// enough that Vite would otherwise inline it as a data: URL, which
// audioWorklet.addModule() rejects in some browsers.
import workletUrl from "./pcm-worklet.js?url&no-inline";

export interface Mic {
  /** Pause or resume sending frames. The mic stays open (no new permission prompt). */
  setSending(on: boolean): void;
  /** 0..1 loudness right now, for the orb and level bars. */
  level(): number;
  stop(): Promise<void>;
}

export type MicProblem = "insecure" | "denied" | "no_device" | "busy" | "failed";

export class MicError extends Error {
  constructor(public problem: MicProblem, message: string) {
    super(message);
  }
}

const PROBLEM_TEXT: Record<MicProblem, string> = {
  insecure: "The mic only works on https:// or localhost. Open Lehja on one of those.",
  denied: "Mic access is blocked. Allow the microphone for this site in your browser, then tap Listen again.",
  no_device: "No microphone found. Plug one in or try another device.",
  busy: "Another app is using the microphone. Close it and tap Listen again.",
  failed: "Could not start the microphone. Reload the page and try again.",
};

function toMicError(err: unknown): MicError {
  if (err instanceof MicError) return err;
  const name = (err as { name?: string } | null)?.name;
  const problem: MicProblem =
    name === "NotAllowedError" || name === "PermissionDeniedError"
      ? "denied"
      : name === "NotFoundError" || name === "OverconstrainedError"
        ? "no_device"
        : name === "NotReadableError" || name === "AbortError"
          ? "busy"
          : name === "SecurityError"
            ? "insecure"
            : "failed";
  return new MicError(problem, PROBLEM_TEXT[problem]);
}

let sessionUsers = 0;

/** Map RMS (0..1 full scale) to a 0..1 level on a dB scale: -60 dB is silence, -12 dB is loud. */
export function levelFromRms(rms: number): number {
  if (rms <= 0) return 0;
  const db = 20 * Math.log10(rms);
  return Math.min(1, Math.max(0, (db + 60) / 48));
}

/**
 * Call straight from a click handler. Nothing is awaited before the
 * AudioContext is created and resume() is called; otherwise iOS keeps the
 * context suspended.
 */
export async function startMic(onFrame: (pcm16: ArrayBuffer) => void, onEnded: () => void): Promise<Mic> {
  if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
    throw new MicError("insecure", PROBLEM_TEXT.insecure);
  }
  const ctx = new AudioContext({ latencyHint: "interactive" }); // native rate; the worklet resamples
  const resumed = ctx.resume();

  // Safari 16.4+: declare a call-style audio session before capture. Counted, so a
  // cancelled start that finishes late does not reset the session of a newer one.
  const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession;
  sessionUsers++;
  if (session) session.type = "play-and-record";
  let released = false;
  const endSession = () => {
    if (released) return;
    released = true;
    sessionUsers--;
    if (session && sessionUsers === 0) session.type = "auto";
  };

  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: { channelCount: { ideal: 1 }, echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    });
  } catch (err) {
    await ctx.close().catch(() => undefined);
    endSession();
    throw toMicError(err);
  }
  const release = async () => {
    stream.getTracks().forEach((t) => t.stop()); // releases the mic and the browser's mic indicator
    await ctx.close().catch(() => undefined);
    endSession();
  };
  try {
    await resumed;
    await ctx.audioWorklet.addModule(workletUrl);
    return build(ctx, stream, release, onFrame, onEnded);
  } catch (err) {
    await release();
    throw toMicError(err);
  }
}

function build(
  ctx: AudioContext,
  stream: MediaStream,
  release: () => Promise<void>,
  onFrame: (pcm16: ArrayBuffer) => void,
  onEnded: () => void,
): Mic {
  const src = ctx.createMediaStreamSource(stream);
  const lp = ctx.createBiquadFilter(); // anti-alias before dropping to 16 kHz
  lp.type = "lowpass";
  lp.frequency.value = 7000;
  lp.Q.value = Math.SQRT1_2;
  const node = new AudioWorkletNode(ctx, "pcm-downsampler", {
    numberOfInputs: 1,
    numberOfOutputs: 1,
    outputChannelCount: [1],
    channelCount: 1,
    channelCountMode: "explicit", // down-mix to mono before the worklet
    processorOptions: { targetRate: 16000, frameSamples: 1600 },
  });
  node.port.onmessage = (e: MessageEvent<ArrayBuffer>) => onFrame(e.data);
  const sink = ctx.createGain();
  sink.gain.value = 0; // keeps the graph running (Safari) while outputting silence
  src.connect(lp).connect(node).connect(sink).connect(ctx.destination);

  const analyser = ctx.createAnalyser();
  analyser.fftSize = 1024;
  analyser.smoothingTimeConstant = 0;
  src.connect(analyser);
  const buf = new Float32Array(analyser.fftSize);

  // iOS moves the context to "interrupted" on calls, lock screen or tab switch.
  const revive = () => {
    if (document.visibilityState === "visible" && ctx.state !== "running" && ctx.state !== "closed") {
      ctx.resume().catch(() => undefined); // retried on the next visibility change
    }
  };
  document.addEventListener("visibilitychange", revive);
  ctx.onstatechange = revive;

  let stopped = false;
  // Unplugged, permission revoked, or the OS took the input: the stream goes silent for good.
  const track = stream.getAudioTracks()[0];
  if (track) track.onended = () => !stopped && onEnded();

  return {
    setSending: (on) => node.port.postMessage({ on }),
    level() {
      if (stopped) return 0;
      analyser.getFloatTimeDomainData(buf);
      let sum = 0;
      for (let i = 0; i < buf.length; i++) sum += buf[i] * buf[i];
      return levelFromRms(Math.sqrt(sum / buf.length));
    },
    async stop() {
      if (stopped) return;
      stopped = true;
      document.removeEventListener("visibilitychange", revive);
      ctx.onstatechange = null;
      if (track) track.onended = null;
      node.port.onmessage = null;
      src.disconnect();
      node.disconnect();
      await release();
    },
  };
}
