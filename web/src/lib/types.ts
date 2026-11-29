// Wire contract with the server (frozen; see README "Message contract").

export type ProviderState = "live" | "off" | "key_not_set";

export interface StatusMsg {
  t: "status";
  mode: "live" | "demo";
  stt: ProviderState;
  tone: ProviderState;
  tts: ProviderState;
  demo_available: boolean;
}

export interface PartialMsg {
  t: "caption_partial";
  text: string;
  ts: number;
}

export interface FinalMsg {
  t: "caption_final";
  id: number;
  text: string;
  unstable: boolean;
  ts: number;
}

export type Surface = "loud" | "soft" | "flat" | "fast" | "excited" | "shaky" | "neutral";
export type Intent = "caring" | "sarcastic" | "teasing" | "angry" | "worried" | "neutral";
export type ReplyTone = "warm" | "neutral" | "urgent";

/** z-scores against this speaker's own voice; null when the server could not measure it. */
export interface Cues {
  loud_z?: number | null;
  pitch_z?: number | null;
  rate_z?: number | null;
}

export interface ToneMsg {
  t: "tone";
  id: number;
  state: "chip" | "unclear" | "cues_only";
  surface?: Surface;
  intent?: Intent;
  conf?: number;
  cues?: Cues;
  why?: string;
}

export type DemoMsg =
  | { t: "demo"; event: "start"; label: string; scenes?: number }
  | { t: "demo"; event: "scene"; title: string; note: string }
  | { t: "demo"; event: "reply"; text: string; tone: ReplyTone }
  | { t: "demo"; event: "audio"; id: number; src: string }
  | { t: "demo"; event: "end" | "stopped" };

export interface ErrorMsg {
  t: "error";
  code: string;
  message: string;
}

export type ServerMsg = StatusMsg | PartialMsg | FinalMsg | ToneMsg | DemoMsg | ErrorMsg | { t: "pong" };

// What the conversation view renders.
export type Item =
  | { kind: "caption"; key: string; id: number; text: string; at: number; tone?: ToneMsg; fromPartial?: boolean }
  | { kind: "scene"; key: string; title: string; note: string }
  | { kind: "reply"; key: string; text: string; tone: ReplyTone; at: number; note?: string; mine?: boolean };
