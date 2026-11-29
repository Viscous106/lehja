import type { ServerMsg } from "./types";

// One base URL for everything. In the browser it is the page's own origin;
// the Android build sets VITE_API_BASE to the hosted HTTPS server.
export function apiBase(): string {
  const fromEnv = import.meta.env.VITE_API_BASE as string | undefined;
  return (fromEnv || window.location.origin).replace(/\/$/, "");
}

export function wsUrl(): string {
  const base = new URL(apiBase());
  const proto = base.protocol === "https:" ? "wss:" : "ws:";
  return `${proto}//${base.host}/ws`;
}

export type SocketState = "connecting" | "open" | "closed";

interface Handlers {
  onMessage: (msg: ServerMsg) => void;
  onState: (state: SocketState) => void;
}

/** WebSocket with reconnect and backoff. Messages sent while closed are dropped
 * except control messages, which are queued until the socket opens. */
export class LehjaSocket {
  private ws: WebSocket | null = null;
  private retry = 0;
  private timer: number | undefined;
  private queue: string[] = [];
  private stopped = false;

  constructor(private handlers: Handlers) {}

  connect(): void {
    this.stopped = false;
    this.handlers.onState("connecting");
    const ws = new WebSocket(wsUrl());
    this.ws = ws;
    ws.onopen = () => {
      this.retry = 0;
      this.handlers.onState("open");
      for (const m of this.queue.splice(0)) ws.send(m);
    };
    ws.onmessage = (ev) => {
      if (typeof ev.data !== "string") return;
      try {
        this.handlers.onMessage(JSON.parse(ev.data) as ServerMsg);
      } catch {
        // A malformed message drops that enhancement; it never breaks the session.
      }
    };
    ws.onclose = () => {
      // Taps made while disconnected must not replay on the next connection.
      this.queue = [];
      this.handlers.onState("closed");
      if (this.stopped) return;
      const delay = Math.min(8000, 500 * 2 ** this.retry++);
      this.timer = window.setTimeout(() => this.connect(), delay);
    };
  }

  send(msg: object): void {
    const text = JSON.stringify(msg);
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(text);
    else this.queue.push(text);
  }

  sendAudio(chunk: ArrayBuffer): void {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(chunk);
  }

  close(): void {
    this.stopped = true;
    window.clearTimeout(this.timer);
    this.ws?.close();
  }
}
