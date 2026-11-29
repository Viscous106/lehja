import type { Sheet, Tone } from "./content";

/** Canvas size of one sheet. The 3D plane has the same 1.6 aspect. */
export const ART_W = 2048;
export const ART_H = 1280;

export const INK = "#1a1714";
export const MUTED = "#5f574e";
export const MARIGOLD = "#ffb627";
const HALO = "#ffffff";

/** Sticker colours, the same as the app's tone stickers. */
const STICKER: Record<Tone, string> = {
  caring: "#ffb627",
  worried: "#ffd98a",
  sarcastic: "#b79cff",
  teasing: "#dcd0ff",
  neutral: "#7be0ad",
  unclear: "#d9d4c7",
};

const TIRO = `"Tiro Devanagari Hindi", "Noto Sans Devanagari Variable", serif`;
const ANEK = `"Anek Devanagari Variable", "Noto Sans Devanagari Variable", sans-serif`;
const BALOO = `"Baloo 2", "Anek Devanagari Variable", sans-serif`;
const BRICOLAGE = `"Bricolage Grotesque Variable", "Anek Devanagari Variable", sans-serif`;

export interface SheetArt {
  /** White where the footage shows through (the letters, or the window). */
  mask: HTMLCanvasElement;
  /** Printed ink: labels, the English sense, the tone tag. */
  ink: HTMLCanvasElement;
  /** Where the footage sits, in canvas pixels: x, y, w, h. */
  media: [number, number, number, number];
}

function canvas(w: number, h: number) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
}

/** Break a line into at most `max` rows that fit `width` at the current font. */
function wrap(ctx: CanvasRenderingContext2D, text: string, width: number): string[] {
  const words = text.split(" ");
  const rows: string[] = [];
  let row = "";
  for (const w of words) {
    const next = row ? `${row} ${w}` : w;
    if (ctx.measureText(next).width > width && row) {
      rows.push(row);
      row = w;
    } else row = next;
  }
  if (row) rows.push(row);
  return rows;
}

function fitRows(ctx: CanvasRenderingContext2D, text: string, family: string, width: number, start: number, maxRows: number, weight: number | string = 400) {
  let size = start;
  for (; size > 40; size -= 6) {
    ctx.font = `${weight} ${size}px ${family}`;
    const rows = wrap(ctx, text, width);
    if (rows.length <= maxRows && rows.every((r) => ctx.measureText(r).width <= width)) return { size, rows };
  }
  ctx.font = `${weight} ${size}px ${family}`;
  return { size, rows: wrap(ctx, text, width) };
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

/** The tone tag as a die-cut sticker: ink edge, white halo, hard shadow, a slight tilt. */
function tag(ctx: CanvasRenderingContext2D, s: Sheet, x: number, y: number) {
  const top = `Sounds ${s.sound}`;
  const lead = "Means ";
  ctx.font = `800 40px ${BALOO}`;
  const topW = ctx.measureText(top).width;
  ctx.font = `800 62px ${BALOO}`;
  const leadW = ctx.measureText(lead).width;
  const meanW = ctx.measureText(s.mean).width;
  const padX = 34;
  const w = Math.max(topW, leadW + meanW) + padX * 2;
  const h = 150;
  const r = 34;
  const halo = 10;
  ctx.save();
  ctx.translate(x + w / 2, y + h / 2);
  ctx.rotate((-2.5 * Math.PI) / 180);
  ctx.translate(-w / 2, -h / 2);
  // Shadow, then halo, then the sticker itself.
  ctx.fillStyle = INK;
  roundRect(ctx, 10 - halo, 12 - halo, w + halo * 2, h + halo * 2, r + halo);
  ctx.fill();
  ctx.fillStyle = HALO;
  roundRect(ctx, -halo, -halo, w + halo * 2, h + halo * 2, r + halo);
  ctx.fill();
  ctx.fillStyle = STICKER[s.tone];
  ctx.strokeStyle = INK;
  ctx.lineWidth = 6;
  roundRect(ctx, 0, 0, w, h, r);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = INK;
  ctx.textBaseline = "alphabetic";
  ctx.font = `800 40px ${BALOO}`;
  ctx.fillText(top, padX, 58);
  ctx.font = `800 62px ${BALOO}`;
  ctx.fillText(lead, padX, 122);
  ctx.fillText(s.mean, padX + leadW, 122);
  ctx.restore();
}

/** The page number on a small marigold sticker. */
function pageNo(ctx: CanvasRenderingContext2D, n: string, x: number, y: number) {
  ctx.font = `800 38px ${BALOO}`;
  const w = ctx.measureText(n).width + 30;
  const h = 54;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate((-5 * Math.PI) / 180);
  ctx.fillStyle = INK;
  roundRect(ctx, 5, 6, w, h, 12);
  ctx.fill();
  ctx.fillStyle = MARIGOLD;
  ctx.strokeStyle = INK;
  ctx.lineWidth = 5;
  roundRect(ctx, 0, 0, w, h, 12);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = INK;
  ctx.textBaseline = "alphabetic";
  ctx.fillText(n, 15, 42);
  ctx.restore();
  return w;
}

export function drawSheet(s: Sheet, index: number, total: number): SheetArt {
  const mask = canvas(ART_W, ART_H);
  const ink = canvas(ART_W, ART_H);
  const m = mask.getContext("2d")!;
  const k = ink.getContext("2d")!;
  m.fillStyle = "#000";
  m.fillRect(0, 0, ART_W, ART_H);
  m.fillStyle = "#fff";
  const pad = 128;

  // Header: page number, who is speaking, a hairline.
  k.textBaseline = "alphabetic";
  const nw = pageNo(k, String(index + 1).padStart(2, "0"), pad, pad - 22);
  k.fillStyle = MUTED;
  k.font = `300 40px ${ANEK}`;
  k.fillText(s.who, pad + nw + 28, pad + 20);
  const right = `${index + 1} / ${total}`;
  k.fillText(right, ART_W - pad - k.measureText(right).width, pad + 20);
  k.fillStyle = "rgba(26,23,20,0.18)";
  k.fillRect(pad, pad + 56, ART_W - pad * 2, 2);

  if (s.window) {
    const w = 1300;
    const h = Math.round((w * 800) / 1280);
    const x = pad;
    const y = 248;
    m.fillRect(x, y, w, h);
    // A printed frame around the window so it reads as cut paper.
    k.strokeStyle = "rgba(26,23,20,0.35)";
    k.lineWidth = 3;
    k.strokeRect(x - 1.5, y - 1.5, w + 3, h + 3);
    const cx = x + w + 84;
    const cw = ART_W - pad - cx;
    k.fillStyle = INK;
    const head = fitRows(k, "The real app, mid conversation.", BRICOLAGE, cw, 92, 4, "800 condensed");
    k.font = `800 condensed ${head.size}px ${BRICOLAGE}`;
    head.rows.forEach((r, i) => k.fillText(r, cx, y + 70 + i * head.size * 1.02));
    k.fillStyle = MUTED;
    k.font = `300 40px ${ANEK}`;
    const by = y + 100 + head.rows.length * head.size * 1.02;
    wrap(k, s.gloss, cw).forEach((r, i) => k.fillText(r, cx, by + i * 56));
    k.fillStyle = MUTED;
    k.font = `300 34px ${ANEK}`;
    k.fillText("Screen recording", cx, y + h - 6);
    return { mask, ink, media: [x, y, w, h] };
  }

  // The line itself is cut out of the paper; the scene shows through.
  const fit = fitRows(m, s.line, TIRO, ART_W - pad * 2, 236, 2);
  m.font = `400 ${fit.size}px ${TIRO}`;
  m.textBaseline = "alphabetic";
  const lh = fit.size * 1.22;
  const blockH = lh * fit.rows.length;
  const top = 300 + (560 - blockH) / 2;
  fit.rows.forEach((r, i) => m.fillText(r, pad - 6, top + fit.size * 0.92 + i * lh));

  // English sense under it, then the tag on the bottom rule.
  k.fillStyle = MUTED;
  k.font = `300 48px ${ANEK}`;
  k.fillText(`“${s.gloss}”`, pad, Math.min(top + blockH + 96, 1010));
  k.fillStyle = "rgba(26,23,20,0.18)";
  k.fillRect(pad, 1062, ART_W - pad * 2, 2);
  tag(k, s, pad, 1068);
  k.fillStyle = MUTED;
  k.font = `300 32px ${ANEK}`;
  const note = "Illustrative scene";
  k.fillText(note, ART_W - pad - k.measureText(note).width, 1146);
  return { mask, ink, media: [0, 0, ART_W, ART_H] };
}
