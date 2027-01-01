/**
 * The drawing surface every overlay pack paints on.
 *
 * This folder is shared word for word between the web client
 * (src/lib/live-overlay/fx) and the mobile client (libs/live-overlay/fx).
 * Change one, copy it to the other: that is what keeps the preview, a viewer's
 * player, the replay, the broadcast and OBS drawing the same picture.
 *
 * `Pen` is the slice of the canvas 2D API the packs use. The web hands over a
 * real `CanvasRenderingContext2D`; the phone hands over the same calls on Skia.
 */

export interface Gradient {
  addColorStop(offset: number, color: string): void;
}

export interface Pen {
  fillStyle: unknown;
  strokeStyle: unknown;
  lineWidth: number;
  lineCap: string;
  lineJoin: string;
  globalAlpha: number;
  font: string;
  shadowBlur: number;
  shadowColor: string;
  save(): void;
  restore(): void;
  translate(x: number, y: number): void;
  rotate(a: number): void;
  scale(x: number, y: number): void;
  beginPath(): void;
  moveTo(x: number, y: number): void;
  lineTo(x: number, y: number): void;
  arc(x: number, y: number, r: number, a0: number, a1: number, ccw?: boolean): void;
  quadraticCurveTo(cx: number, cy: number, x: number, y: number): void;
  closePath(): void;
  rect(x: number, y: number, w: number, h: number): void;
  fill(): void;
  stroke(): void;
  clip(): void;
  fillRect(x: number, y: number, w: number, h: number): void;
  createLinearGradient(x0: number, y0: number, x1: number, y1: number): Gradient;
  createRadialGradient(x0: number, y0: number, r0: number, x1: number, y1: number, r1: number): Gradient;
  measureText(text: string): { width: number };
  fillText(text: string, x: number, y: number): void;
  drawImage(image: unknown, x: number, y: number, w: number, h: number): void;
}

/** A decoded picture and its natural size. `source` is whatever the surface's drawImage takes. */
export interface Picture {
  source: unknown;
  width: number;
  height: number;
  /** Set when `source` is a sheet of frames: which one is up. `width` and `height` are one frame's. */
  sheet?: { columns: number; rows: number; frame: number };
}

/**
 * Pictures by address. Null while one is loading, or when it could not be loaded.
 * `sheet` holds a moving picture's frames side by side, for a screen that cannot play the original.
 */
export interface Pictures {
  get(url: string, sheet?: string): Picture | null;
}

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export const TAU = Math.PI * 2;
export const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
export const clamp01 = (v: number) => clamp(v, 0, 1);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** A repeatable number from 0 to 1 for a seed, so every screen draws the same scatter. */
export function noise(seed: number): number {
  let n = (Math.imul(seed | 0, 374761393) + 668265263) | 0;
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

/** The same number for the same words on every device. */
export function hash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

// ─── Colour ──────────────────────────────────────────────────────────────────

const rgbCache = new Map<string, [number, number, number]>();

export function rgb(hex: string): [number, number, number] {
  const hit = rgbCache.get(hex);
  if (hit) return hit;
  const full = hex.length === 4 ? hex.slice(1).replace(/./g, '$&$&') : hex.slice(1, 7);
  const n = parseInt(full, 16);
  const out: [number, number, number] = Number.isFinite(n) ? [(n >> 16) & 255, (n >> 8) & 255, n & 255] : [255, 255, 255];
  if (rgbCache.size > 400) rgbCache.clear();
  rgbCache.set(hex, out);
  return out;
}

/** A hex colour at an opacity. */
export function tint(hex: string, alpha: number): string {
  const [r, g, b] = rgb(hex);
  return `rgba(${r},${g},${b},${Math.round(clamp01(alpha) * 1000) / 1000})`;
}

/** Blend two hex colours. */
export function mix(a: string, b: string, t: number): string {
  const x = rgb(a);
  const y = rgb(b);
  return `#${x.map((v, i) => Math.round(lerp(v, y[i], t)).toString(16).padStart(2, '0')).join('')}`;
}

/** Contrast between two hex colours, 1 to 21. */
export function contrast(a: string, b: string): number {
  const lum = (hex: string) => {
    const [r, g, b2] = rgb(hex).map((v) => {
      const c = v / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b2;
  };
  const [hi, lo] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (hi + 0.05) / (lo + 0.05);
}

// ─── Shapes ──────────────────────────────────────────────────────────────────

export function roundRect(p: Pen, x: number, y: number, w: number, h: number, r: number) {
  const k = Math.max(0, Math.min(r, w / 2, h / 2));
  p.beginPath();
  p.moveTo(x + k, y);
  p.lineTo(x + w - k, y);
  p.arc(x + w - k, y + k, k, -Math.PI / 2, 0);
  p.lineTo(x + w, y + h - k);
  p.arc(x + w - k, y + h - k, k, 0, Math.PI / 2);
  p.lineTo(x + k, y + h);
  p.arc(x + k, y + h - k, k, Math.PI / 2, Math.PI);
  p.lineTo(x, y + k);
  p.arc(x + k, y + k, k, Math.PI, Math.PI * 1.5);
  p.closePath();
}

export function poly(p: Pen, points: ReadonlyArray<readonly [number, number]>, close = true) {
  p.beginPath();
  points.forEach(([x, y], i) => (i ? p.lineTo(x, y) : p.moveTo(x, y)));
  if (close) p.closePath();
}

export function disc(p: Pen, x: number, y: number, r: number) {
  p.beginPath();
  p.arc(x, y, Math.max(0, r), 0, TAU);
}

export function line(p: Pen, x0: number, y0: number, x1: number, y1: number) {
  p.beginPath();
  p.moveTo(x0, y0);
  p.lineTo(x1, y1);
  p.stroke();
}

export function vertical(p: Pen, y0: number, y1: number, stops: ReadonlyArray<readonly [number, string]>) {
  const g = p.createLinearGradient(0, y0, 0, y1);
  for (const [at, c] of stops) g.addColorStop(at, c);
  return g;
}

export function horizontal(p: Pen, x0: number, x1: number, stops: ReadonlyArray<readonly [number, string]>) {
  const g = p.createLinearGradient(x0, 0, x1, 0);
  for (const [at, c] of stops) g.addColorStop(at, c);
  return g;
}

export function glow(p: Pen, color: string, blur: number) {
  p.shadowColor = color;
  p.shadowBlur = blur;
}

export function noGlow(p: Pen) {
  p.shadowBlur = 0;
  p.shadowColor = 'rgba(0,0,0,0)';
}

/** Draw a picture inside a box without stretching it. */
export function contain(p: Pen, pic: Picture, b: Box) {
  const k = Math.min(b.w / pic.width, b.h / pic.height);
  place(p, pic, b, k);
}

/** Fill the current box with a picture, cropping the overflow. The caller clips. */
export function cover(p: Pen, pic: Picture, b: Box) {
  place(p, pic, b, Math.max(b.w / pic.width, b.h / pic.height));
}

function place(p: Pen, pic: Picture, b: Box, k: number) {
  const w = pic.width * k;
  const h = pic.height * k;
  const x = b.x + (b.w - w) / 2;
  const y = b.y + (b.h - h) / 2;
  if (!pic.sheet) return p.drawImage(pic.source, x, y, w, h);
  const { columns, rows, frame } = pic.sheet;
  // The whole sheet is moved until the frame sits in the box. Half a pixel is
  // cut all round, or the frame beside it would show along the edge.
  const edge = k / 2;
  p.save();
  p.beginPath();
  p.rect(x + edge, y + edge, w - edge * 2, h - edge * 2);
  p.clip();
  p.drawImage(pic.source, x - (frame % columns) * w, y - Math.floor(frame / columns) * h, w * columns, h * rows);
  p.restore();
}

/** What a sheet's own name says about it: `…-320x180-6-30-66.webp` is 30 frames in 6 columns, 66 ms each. */
export interface SheetFacts {
  width: number;
  height: number;
  columns: number;
  rows: number;
  frames: number;
  frameMs: number;
}
export function sheetFacts(url: string): SheetFacts | null {
  const m = /-(\d{1,4})x(\d{1,4})-(\d{1,2})-(\d{1,2})-(\d{1,5})\.webp$/.exec(url);
  if (!m) return null;
  const [width, height, columns, frames, frameMs] = m.slice(1).map(Number);
  if (!width || !height || !columns || !frames || !frameMs) return null;
  return { width, height, columns, rows: Math.ceil(frames / columns), frames, frameMs };
}

// ─── Type ────────────────────────────────────────────────────────────────────

export const FONTS = {
  Manrope: { weight: 800, cap: 0.72 },
  OverlayAnton: { weight: 400, cap: 0.859 },
  OverlayMichroma: { weight: 400, cap: 0.75 },
  OverlayTiltNeon: { weight: 400, cap: 0.691 },
  OverlayCinzel: { weight: 400, cap: 0.7 },
  OverlayChakraPetch: { weight: 400, cap: 0.7 },
  OverlayJosefinSans: { weight: 400, cap: 0.736 },
  OverlayBarlowCondensed: { weight: 400, cap: 0.7 },
  OverlayDelaGothicOne: { weight: 400, cap: 0.726 },
  OverlayTeko: { weight: 400, cap: 0.636 },
  OverlayUnbounded: { weight: 400, cap: 0.75 },
  OverlayDMSerifDisplay: { weight: 400, cap: 0.66 },
  OverlayPressStart: { weight: 400, cap: 0.875 },
} as const;
export type FontId = keyof typeof FONTS;
export const FONT_IDS = Object.keys(FONTS) as FontId[];
export const FONT_NAMES: Record<FontId, string> = {
  Manrope: 'Manrope',
  OverlayAnton: 'Anton',
  OverlayMichroma: 'Michroma',
  OverlayTiltNeon: 'Tilt Neon',
  OverlayCinzel: 'Cinzel',
  OverlayChakraPetch: 'Chakra Petch',
  OverlayJosefinSans: 'Josefin Sans',
  OverlayBarlowCondensed: 'Barlow Condensed',
  OverlayDelaGothicOne: 'Dela Gothic One',
  OverlayTeko: 'Teko',
  OverlayUnbounded: 'Unbounded',
  OverlayDMSerifDisplay: 'DM Serif Display',
  OverlayPressStart: 'Press Start 2P',
};

/** A typeface the creator brought, and the one that stands in until it is here: `own:<id>/OverlayAnton`. */
export type OwnFace = `own:${string}/${FontId}`;
export type FaceId = FontId | OwnFace;
const ownCaps = new Map<string, number>();

/** What a creator's typeface is called where text is drawn. */
export const ownFamily = (id: string) => `Own${id}`;

/** A creator's typeface can be written with from now on. `cap` is how tall its capitals are, in ems. */
export function ownFaceReady(id: string, cap: number) {
  ownCaps.set(id, cap > 0.3 && cap < 1.4 ? cap : 0.7);
  forgetWidths();
}

interface Face {
  family: string;
  weight: number;
  cap: number;
  /** A creator's typeface is sized until its capitals are as tall as the stand-in's. */
  fit: number;
}
function faceOf(font: FaceId): Face {
  const cut = font.indexOf('/');
  if (cut < 0) return { family: font, ...FONTS[font as FontId], fit: 1 };
  const spare = font.slice(cut + 1) as FontId;
  const cap = ownCaps.get(font.slice(4, cut));
  if (!cap) return { family: spare, ...FONTS[spare], fit: 1 };
  return { family: ownFamily(font.slice(4, cut)), weight: 400, cap: FONTS[spare].cap, fit: FONTS[spare].cap / cap };
}

export interface TextStyle {
  font: FaceId;
  px: number;
  color: unknown;
  weight?: number;
  align?: 'left' | 'center' | 'right';
  /** Extra space between letters, in ems. */
  track?: number;
  /** Shrink to this share of `px` before the text is cut with an ellipsis. */
  shrink?: number;
}

const setFont = (p: Pen, font: FaceId, px: number, weight?: number) => {
  const f = faceOf(font);
  p.font = `${weight ?? f.weight} ${Math.round(px * f.fit * 100) / 100}px "${f.family}", Manrope, sans-serif`;
};

const widths = new Map<string, number>();
/** Widths taken before a typeface arrived belong to its stand-in: forget them once it lands. */
export const forgetWidths = () => widths.clear();

const JOINED = /[\u0590-\u08ff\u0900-\u0dff\u0e00-\u0fff\ufb1d-\ufefc]/;

/** Measured at 100px and scaled, so an animated size does not measure on every frame. */
export function textWidth(p: Pen, text: string, s: Pick<TextStyle, 'font' | 'px' | 'weight' | 'track'>): number {
  if (!text) return 0;
  const key = `${s.font}|${s.weight ?? 0}|${text}`;
  let w = widths.get(key);
  if (w === undefined) {
    setFont(p, s.font, 100, s.weight);
    w = p.measureText(text).width / 100;
    if (widths.size > 3000) widths.clear();
    widths.set(key, w);
  }
  const letters = s.track && !JOINED.test(text) ? (Array.from(text).length - 1) * s.track : 0;
  return (w + letters) * s.px;
}

/** The size and wording that fit a width: smaller first, then cut with an ellipsis. */
export function fitText(p: Pen, text: string, maxW: number, s: TextStyle): { text: string; px: number; width: number } {
  const full = textWidth(p, text, s);
  if (full <= maxW) return { text, px: s.px, width: full };
  const px = Math.max(s.px * (s.shrink ?? 0.7), Math.min(s.px, (s.px * maxW) / full));
  const at = { ...s, px };
  const w = textWidth(p, text, at);
  if (w <= maxW + 0.5) return { text, px, width: Math.min(w, maxW) };
  const letters = Array.from(text);
  let lo = 0;
  let hi = letters.length;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (textWidth(p, `${letters.slice(0, mid).join('').trimEnd()}…`, at) <= maxW) lo = mid;
    else hi = mid - 1;
  }
  const cut = lo ? `${letters.slice(0, lo).join('').trimEnd()}…` : '';
  return { text: cut, px, width: textWidth(p, cut, at) };
}

/** Draw one line with its capitals centred on `cy`. Returns the width used. */
export function drawText(p: Pen, text: string, x: number, cy: number, maxW: number, s: TextStyle): number {
  if (!text || maxW <= 0) return 0;
  const f = fitText(p, text, maxW, s);
  if (!f.text) return 0;
  const left = s.align === 'center' ? x - f.width / 2 : s.align === 'right' ? x - f.width : x;
  setFont(p, s.font, f.px, s.weight);
  p.fillStyle = s.color;
  const base = cy + (faceOf(s.font).cap * f.px) / 2;
  if (s.track && !JOINED.test(f.text)) {
    let at = left;
    for (const ch of Array.from(f.text)) {
      setFont(p, s.font, f.px, s.weight);
      p.fillText(ch, at, base);
      at += textWidth(p, ch, { font: s.font, px: f.px, weight: s.weight }) + s.track * f.px;
    }
  } else {
    p.fillText(f.text, left, base);
  }
  return f.width;
}

const DIGIT = /[0-9]/;

/** The width of a figure with every digit in a slot of the same width. */
export function figureWidth(p: Pen, value: string, s: Pick<TextStyle, 'font' | 'px' | 'weight'>): number {
  const slot = digitSlot(p, s);
  let w = 0;
  for (const ch of value) w += DIGIT.test(ch) ? slot : textWidth(p, ch, s);
  return w;
}

function digitSlot(p: Pen, s: Pick<TextStyle, 'font' | 'px' | 'weight'>): number {
  let w = 0;
  for (let d = 0; d < 10; d++) w = Math.max(w, textWidth(p, String(d), s));
  return w;
}

/**
 * A figure whose digits never shift sideways. `roll` from 0 to 1 slides each
 * digit up into place, the last ones latest.
 */
export function drawFigure(p: Pen, value: string, x: number, cy: number, maxW: number, s: TextStyle, roll = 1): number {
  if (!value || maxW <= 0) return 0;
  const natural = figureWidth(p, value, s);
  const px = natural > maxW ? (s.px * maxW) / natural : s.px;
  const at = { ...s, px };
  const slot = digitSlot(p, at);
  const total = Math.min(natural, maxW);
  let left = s.align === 'center' ? x - total / 2 : s.align === 'right' ? x - total : x;
  const cap = faceOf(s.font).cap * px;
  const base = cy + cap / 2;
  const chars = Array.from(value);
  const rolling = roll < 1;
  if (rolling) {
    p.save();
    p.beginPath();
    p.rect(left - px * 0.1, cy - cap * 0.72, total + px * 0.2, cap * 1.44);
    p.clip();
  }
  chars.forEach((ch, i) => {
    const digit = DIGIT.test(ch);
    const w = textWidth(p, ch, at);
    const cell = digit ? slot : w;
    const dx = left + (cell - w) / 2;
    p.fillStyle = s.color;
    if (digit && rolling) {
      const from = (i / chars.length) * 0.45;
      const k = clamp01((roll - from) / (1 - from));
      const e = 1 - (1 - k) ** 3;
      const steps = 6 + i;
      const pos = steps * (1 - e);
      const whole = Math.floor(pos);
      const part = pos - whole;
      for (const n of [whole, whole + 1]) {
        const face = String((((Number(ch) - n) % 10) + 10) % 10);
        setFont(p, s.font, px, s.weight);
        p.fillText(face, left + (cell - textWidth(p, face, at)) / 2, base + (part - (n - whole)) * cap * 1.5);
      }
    } else {
      setFont(p, s.font, px, s.weight);
      p.fillText(ch, dx, base);
    }
    left += cell;
  });
  if (rolling) p.restore();
  return total;
}

/** Break text into at most `max` lines; the last one is cut if there is more. */
export function wrapText(p: Pen, text: string, maxW: number, s: TextStyle, max: number): string[] {
  const words = text.replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
  const lines: string[] = [];
  let i = 0;
  while (i < words.length && lines.length < max) {
    let cur = words[i++];
    if (lines.length === max - 1) cur = [cur, ...words.slice(i)].join(' ');
    else while (i < words.length && textWidth(p, `${cur} ${words[i]}`, s) <= maxW) cur += ` ${words[i++]}`;
    lines.push(fitText(p, cur, maxW, { ...s, shrink: 1 }).text);
    if (lines.length === max) break;
  }
  return lines;
}
