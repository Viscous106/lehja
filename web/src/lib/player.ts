// One <audio> element for everything Lehja says out loud (replies and demo clips).
// iOS only lets a page play sound it started inside a tap. prime() runs in the
// tap; the element then stays allowed for the play() that comes after the fetch.

/** 50 ms of silent 8 kHz PCM as a WAV blob URL: real samples, so Safari counts it as playback. */
function silence(): string {
  const n = 400;
  const v = new DataView(new ArrayBuffer(44 + n * 2));
  const str = (o: number, t: string) => [...t].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  str(0, "RIFF");
  v.setUint32(4, 36 + n * 2, true);
  str(8, "WAVEfmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true); // PCM
  v.setUint16(22, 1, true); // mono
  v.setUint32(24, 8000, true);
  v.setUint32(28, 16000, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  str(36, "data");
  v.setUint32(40, n * 2, true);
  return URL.createObjectURL(new Blob([v.buffer], { type: "audio/wav" }));
}

export type PlayResult = "ended" | "stopped" | "blocked" | "failed";

export class Player {
  private el: HTMLAudioElement;
  private hooks: { onStart?: () => void; onEnd?: () => void };
  private primed = false;
  private done: ((r: PlayResult) => void) | null = null;

  constructor(hooks: { onStart?: () => void; onEnd?: () => void } = {}) {
    this.hooks = hooks;
    this.el = new Audio();
    this.el.preload = "auto";
    this.el.onended = () => this.finish("ended");
    this.el.onerror = () => this.finish("failed");
  }

  /** Call synchronously inside a click/tap handler, before any await. */
  prime(): void {
    if (this.primed) return;
    this.primed = true;
    const el = this.el;
    if (!el.src) {
      el.src = silence();
      el.play().then(
        () => el.pause(),
        () => (this.primed = false), // try again on the next tap
      );
    }
  }

  get playing(): boolean {
    return this.done !== null;
  }

  /** Plays src to the end. Starting a new clip stops the current one. */
  play(src: string): Promise<PlayResult> {
    this.finish("stopped");
    return new Promise((resolve) => {
      this.done = resolve;
      this.el.src = src;
      this.hooks.onStart?.();
      this.el.play().catch((err: unknown) => {
        const name = (err as { name?: string } | null)?.name;
        // AbortError means a newer play()/stop() replaced this one; that path already resolved.
        if (name !== "AbortError") this.finish(name === "NotAllowedError" ? "blocked" : "failed");
      });
    });
  }

  stop(): void {
    if (!this.done) return;
    this.el.pause();
    this.finish("stopped");
  }

  private finish(r: PlayResult): void {
    const done = this.done;
    if (!done) return;
    this.done = null;
    this.hooks.onEnd?.();
    done(r);
  }
}
