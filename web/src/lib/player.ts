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

// A clip that has not moved for this long is treated as failed (stalled network, no event fired).
const STALL_MS = 8000;

export class Player {
  private el: HTMLAudioElement;
  private hooks: { onStart?: () => void; onEnd?: () => void };
  private silenceUrl = "";
  private done: ((r: PlayResult) => void) | null = null;
  private watch = 0;

  constructor(hooks: { onStart?: () => void; onEnd?: () => void } = {}) {
    this.hooks = hooks;
    this.el = new Audio();
    this.el.preload = "auto";
    this.el.onended = () => this.finish("ended");
    this.el.onerror = () => this.finish("failed");
  }

  /** Call synchronously inside a click/tap handler, before any await.
   *  Safe to call on every tap; a failed unlock is retried on the next one. */
  prime(): void {
    if (this.done) return; // a real clip is playing: the element is already allowed
    const el = this.el;
    if (!this.silenceUrl) this.silenceUrl = silence();
    el.src = this.silenceUrl;
    el.play().then(
      () => {
        if (el.src === this.silenceUrl) el.pause(); // never pause a real clip that replaced it
      },
      () => undefined,
    );
  }

  get playing(): boolean {
    return this.done !== null;
  }

  /** The clip playing now, if any (so callers do not revoke it). */
  get current(): string | null {
    return this.done ? this.el.src : null;
  }

  /** Seconds played and the clip's length (NaN until loaded) while a clip plays; null otherwise.
   *  Read-only, for showing which word is being spoken. */
  get progress(): { t: number; d: number } | null {
    return this.done ? { t: this.el.currentTime, d: this.el.duration } : null;
  }

  /** Plays src to the end. Starting a new clip stops the current one. */
  play(src: string): Promise<PlayResult> {
    this.finish("stopped");
    return new Promise((resolve) => {
      this.done = resolve;
      const el = this.el;
      el.src = src;
      this.hooks.onStart?.();
      el.play().catch((err: unknown) => {
        if (this.done !== resolve) return; // replaced or stopped already
        const name = (err as { name?: string } | null)?.name;
        this.finish(name === "NotAllowedError" ? "blocked" : name === "AbortError" ? "stopped" : "failed");
      });
      // Phones can pause audio without an "ended" or "error" (a call, the lock screen),
      // and a stalled load fires nothing. Either would leave the app "speaking" forever.
      let last = -1;
      let still = 0;
      this.watch = setInterval(() => {
        if (this.done !== resolve) return;
        if (el.paused && !el.ended) return this.finish("stopped");
        if (el.currentTime === last) {
          still += 500;
          if (still >= STALL_MS) {
            el.pause();
            this.finish("failed");
          }
        } else {
          last = el.currentTime;
          still = 0;
        }
      }, 500);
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
    clearInterval(this.watch);
    this.hooks.onEnd?.();
    done(r);
  }
}
