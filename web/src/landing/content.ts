export type Tone = "caring" | "worried" | "sarcastic" | "teasing" | "neutral" | "unclear";

export interface Clip {
  /** Timed playback file. */
  src: string;
  /** Short-GOP copy for scroll scrubbing (desktop, not Safari). */
  scrub?: string;
  poster: string;
  w: number;
  h: number;
}

export const CLIPS = {
  family: { src: "/media/hero-family.mp4", scrub: "/media/hero-family-scrub.mp4", poster: "/media/hero-family.jpg", w: 1280, h: 720 },
  familyTall: { src: "/media/hero-family-tall.mp4", scrub: "/media/hero-family-tall-scrub.mp4", poster: "/media/hero-family-tall.jpg", w: 720, h: 1280 },
  market: { src: "/media/market.mp4", scrub: "/media/market-scrub.mp4", poster: "/media/market.jpg", w: 1280, h: 720 },
  grandma: { src: "/media/grandma.mp4", scrub: "/media/grandma-scrub.mp4", poster: "/media/grandma.jpg", w: 1280, h: 720 },
  app: { src: "/media/app-demo.mp4", poster: "/media/app-demo.jpg", w: 1280, h: 800 },
} satisfies Record<string, Clip>;

export interface Sheet {
  who: string;
  line: string;
  /** English sense of the line, for readers who don't read Hindi. */
  gloss: string;
  /** The reason behind the tag, as the app's "why" panel would put it. */
  why: string;
  sound: string;
  mean: string;
  tone: Tone;
  clip: Clip;
  /** Paper the line is written on: the tone shows in the paper, not the words. */
  paper: string;
  /** 0 flat, 1 a lifted corner. */
  curl: number;
  /** 0 still, 1 a ripple through the sheet. */
  wave: number;
  /** A sheet with a window onto the real app instead of letters. */
  window?: boolean;
}

/** One illustrative conversation, page by page. */
export const SHEETS: Sheet[] = [
  {
    who: "Maa, from the kitchen",
    line: "खाना खा ले! दस बज गए हैं।",
    gloss: "Eat something! It's already ten.",
    why: "Loud and quick, but the pitch stays warm. Caring, not angry.",
    sound: "loud",
    mean: "caring",
    tone: "caring",
    clip: CLIPS.grandma,
    paper: "#fff4de",
    curl: 0.15,
    wave: 0,
  },
  {
    who: "Papa, at the door",
    line: "इतनी रात तक phone पे क्यों हो?",
    gloss: "Why are you on the phone so late?",
    why: "Fast, with the pitch rising at the end. Worry, not a telling-off.",
    sound: "fast",
    mean: "worried",
    tone: "worried",
    clip: CLIPS.family,
    paper: "#fbf3e3",
    curl: 0.1,
    wave: 1,
  },
  {
    who: "The shopkeeper, no change in hand",
    line: "वाह, बहुत अच्छा किया।",
    gloss: "Wow, well done.",
    why: "Praise words said flat and slow. It most likely means the opposite.",
    sound: "flat",
    mean: "sarcastic",
    tone: "sarcastic",
    clip: CLIPS.market,
    paper: "#f8f1e6",
    curl: 0.85,
    wave: 0,
  },
  {
    who: "A friend, seeing the new shirt",
    line: "अरे वाह, आज तो hero लग रहा है!",
    gloss: "Wow, looking like a hero today!",
    why: "Bright and bouncy, with a grin in the voice. Teasing, not mean.",
    sound: "excited",
    mean: "teasing",
    tone: "teasing",
    clip: CLIPS.familyTall,
    paper: "#fff0e2",
    curl: 0.35,
    wave: 0.6,
  },
  {
    who: "Didi, on her way out",
    line: "Okay, कल मिलते हैं then.",
    gloss: "Okay, see you tomorrow then.",
    why: "Even voice, plain words, nothing pushed. Just information.",
    sound: "even",
    mean: "just information",
    tone: "neutral",
    clip: CLIPS.family,
    paper: "#fbf6e4",
    curl: 0.25,
    wave: 0,
  },
  {
    who: "The real app",
    line: "",
    gloss: "Lehja playing its demo: each line as it is spoken, the tag a moment later.",
    why: "The real app, playing its demo conversation.",
    sound: "",
    mean: "",
    tone: "caring",
    clip: CLIPS.app,
    paper: "#fff6e5",
    curl: 0.05,
    wave: 0,
    window: true,
  },
];

// Illustrative lines over the hero clip, timed to its 12 seconds.
export const HERO_CUES = [
  { s: 0.4, e: 3.6, line: "बेटा, खाना खा लिया?", sound: "loud", mean: "caring" },
  { s: 4.1, e: 7.6, line: "इतनी रात तक phone पे क्यों हो?", sound: "fast", mean: "worried" },
  { s: 8.1, e: 11.6, line: "अच्छा, अब जल्दी सो जाना।", sound: "soft", mean: "caring" },
];

export const READINGS = [
  { who: "Maa, from the kitchen", line: "खाना खा ले! दस बज गए हैं।", sounded: "Loud and fast", meant: "caring", tone: "caring" as Tone, cues: [0.9, 0.6, 0.65] },
  { who: "The shopkeeper, no change in hand", line: "वाह, बहुत अच्छा किया।", sounded: "Flat and low, a bit slow", meant: "sarcastic", tone: "sarcastic" as Tone, cues: [0.2, 0.75, 0.35] },
  { who: "A short, quiet answer", line: "हाँ… देखते हैं।", sounded: "Quiet and short", meant: "", tone: "unclear" as Tone, cues: [0.15, 0.3, 0.3] },
];

export const VOICES = [
  { id: "warm", name: "Warm", how: "A softer voice, a little slower.", rate: 0.8 },
  { id: "plain", name: "Plain", how: "The default voice, nothing added.", rate: 1 },
  { id: "urgent", name: "Urgent", how: "A firmer voice, quicker and louder.", rate: 1.35 },
] as const;

export const REPLY = "हाँ माँ, अभी आता हूँ। Two minutes.";
