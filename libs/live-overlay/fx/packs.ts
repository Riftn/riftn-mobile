/**
 * The overlay packs.
 *
 * A pack is a whole look, not a palette: its own typeface, silhouette,
 * material, bar, badge, arrangement and way of moving. The widgets ask a pack
 * for a plate, a bar or a badge and never draw one themselves, so all of them
 * change together.
 */
import type { EaseId, MoveId, ParticleId } from './motion';
import {
  TAU,
  clamp,
  clamp01,
  disc,
  glow,
  horizontal,
  line,
  mix,
  noGlow,
  noise,
  poly,
  roundRect,
  tint,
  vertical,
  type Box,
  type FaceId,
  type FontId,
  type Pen,
} from './pen';

export const PACK_IDS = [
  'blackout',
  'chrome',
  'neon',
  'arcade',
  'gold',
  'cyberpunk',
  'frost',
  'sports',
  'ink',
  'minimal',
  'arena',
  'nightclub',
  'editorial',
] as const;
export type PackId = (typeof PACK_IDS)[number];

/** How an alert is arranged. */
export type Arrangement = 'poster' | 'lens' | 'sign' | 'score' | 'plaque' | 'console' | 'shard' | 'strip' | 'panel' | 'line' | 'banner' | 'pulse' | 'column';

export interface Skin {
  id: PackId;
  /** Names, amounts and titles. */
  display: FaceId;
  /** Small labels and messages. */
  body: FontId;
  bodyWeight: number;
  upper: boolean;
  track: number;
  /** The display face's size against Manrope's, so every pack reads at one size. */
  size: number;
  ink: string;
  soft: string;
  accent: string;
  accent2: string;
  /** Text on the accent colour. */
  onAccent: string;
  /** The plate's main colour, used to check contrast and to paint gaps. */
  base: string;
  arrangement: Arrangement;
  enter: MoveId;
  exit: MoveId;
  ease: EaseId;
  enterMs: number;
  exitMs: number;
  particles: ParticleId;
  /** How opaque the plate is, 0 to 1. */
  solid: number;
}

const skin = (s: Omit<Skin, 'body' | 'bodyWeight' | 'upper' | 'track' | 'size'> & Partial<Skin>): Skin => ({
  body: 'Manrope',
  bodyWeight: 700,
  upper: false,
  track: 0,
  size: 1,
  ...s,
});

export const PACKS: Record<PackId, Skin> = {
  blackout: skin({
    id: 'blackout', display: 'OverlayAnton', upper: true, track: 0.01, size: 1.05,
    ink: '#ffffff', soft: '#b9b9bd', accent: '#ffffff', accent2: '#ff3b2f', onAccent: '#050505', base: '#050505',
    arrangement: 'poster', enter: 'shutter', exit: 'shutter', ease: 'snap', enterMs: 520, exitMs: 320, particles: 'none', solid: 1,
  }),
  chrome: skin({
    id: 'chrome', display: 'OverlayMichroma', size: 0.74,
    ink: '#f7f9fc', soft: '#c2cbd8', accent: '#dfe8f3', accent2: '#8fb7ff', onAccent: '#10141b', base: '#10141b',
    arrangement: 'lens', enter: 'zoom', exit: 'zoom', ease: 'spring', enterMs: 760, exitMs: 360, particles: 'bubbles', solid: 0.94,
  }),
  neon: skin({
    id: 'neon', display: 'OverlayTiltNeon', size: 1.02,
    ink: '#fff4fb', soft: '#a8ecff', accent: '#ff3fa8', accent2: '#29e0ff', onAccent: '#14020c', base: '#0d0716',
    arrangement: 'sign', enter: 'fade', exit: 'fade', ease: 'soft', enterMs: 700, exitMs: 420, particles: 'sparks', solid: 0.62,
  }),
  arcade: skin({
    id: 'arcade', display: 'OverlayPressStart', upper: true, size: 0.62,
    ink: '#ffffff', soft: '#ffe45c', accent: '#ffcf1f', accent2: '#3ce07a', onAccent: '#17123a', base: '#17123a',
    arrangement: 'score', enter: 'steps', exit: 'steps', ease: 'stepped', enterMs: 420, exitMs: 260, particles: 'pixels', solid: 1,
  }),
  gold: skin({
    id: 'gold', display: 'OverlayCinzel', upper: true, track: 0.03, size: 0.88,
    ink: '#fbeecb', soft: '#d6b978', accent: '#e4bd63', accent2: '#fff3cf', onAccent: '#1a1206', base: '#14100a',
    arrangement: 'plaque', enter: 'unfold', exit: 'unfold', ease: 'soft', enterMs: 900, exitMs: 520, particles: 'dust', solid: 0.96,
  }),
  cyberpunk: skin({
    id: 'cyberpunk', display: 'OverlayChakraPetch', upper: true, size: 0.98,
    ink: '#101010', soft: '#3a3608', accent: '#111111', accent2: '#ff2a4d', onAccent: '#fcee0a', base: '#fcee0a',
    arrangement: 'console', enter: 'slice', exit: 'slice', ease: 'snap', enterMs: 460, exitMs: 260, particles: 'streaks', solid: 1,
  }),
  frost: skin({
    id: 'frost', display: 'OverlayJosefinSans', size: 0.98, track: 0.01,
    ink: '#ffffff', soft: '#cfeaff', accent: '#bfe6ff', accent2: '#ffffff', onAccent: '#0b2338', base: '#12304a',
    arrangement: 'shard', enter: 'rise', exit: 'fade', ease: 'smooth', enterMs: 820, exitMs: 480, particles: 'snow', solid: 0.78,
  }),
  sports: skin({
    id: 'sports', display: 'OverlayBarlowCondensed', upper: true, size: 1.18,
    ink: '#ffffff', soft: '#cbd9f5', accent: '#e8182d', accent2: '#ffffff', onAccent: '#ffffff', base: '#0a1f4d',
    arrangement: 'strip', enter: 'slide', exit: 'slide', ease: 'snap', enterMs: 480, exitMs: 300, particles: 'streaks', solid: 1,
  }),
  ink: skin({
    id: 'ink', display: 'OverlayDelaGothicOne', size: 0.86,
    ink: '#0c0c0e', soft: '#55555c', accent: '#0c0c0e', accent2: '#d8232a', onAccent: '#ffffff', base: '#fbfaf5',
    arrangement: 'panel', enter: 'brush', exit: 'fade', ease: 'snap', enterMs: 540, exitMs: 300, particles: 'ink', solid: 1,
  }),
  minimal: skin({
    id: 'minimal', display: 'Manrope', size: 0.96,
    ink: '#ffffff', soft: '#d3d3d8', accent: '#ffffff', accent2: '#ffffff', onAccent: '#111114', base: '#111114',
    arrangement: 'line', enter: 'rise', exit: 'fade', ease: 'smooth', enterMs: 480, exitMs: 260, particles: 'none', solid: 0,
  }),
  arena: skin({
    id: 'arena', display: 'OverlayTeko', upper: true, track: 0.02, size: 1.3,
    ink: '#ffffff', soft: '#c3cbd4', accent: '#ff8a1f', accent2: '#ffd9a8', onAccent: '#1b1006', base: '#1c2127',
    arrangement: 'banner', enter: 'drop', exit: 'drop', ease: 'spring', enterMs: 820, exitMs: 380, particles: 'sparks', solid: 1,
  }),
  nightclub: skin({
    id: 'nightclub', display: 'OverlayUnbounded', size: 0.76,
    ink: '#ffffff', soft: '#e4c8ff', accent: '#ff6a3d', accent2: '#a24bff', onAccent: '#1b0524', base: '#1b0730',
    arrangement: 'pulse', enter: 'pulse', exit: 'zoom', ease: 'soft', enterMs: 640, exitMs: 340, particles: 'confetti', solid: 0.92,
  }),
  editorial: skin({
    id: 'editorial', display: 'OverlayDMSerifDisplay', size: 1.08,
    ink: '#16130f', soft: '#6a6258', accent: '#b3271e', accent2: '#16130f', onAccent: '#ffffff', base: '#f4efe4',
    arrangement: 'column', enter: 'unfold', exit: 'fade', ease: 'soft', enterMs: 760, exitMs: 380, particles: 'none', solid: 1,
  }),
};

export const isPack = (v: unknown): v is PackId => typeof v === 'string' && (PACK_IDS as readonly string[]).includes(v);

// ─── The plate ───────────────────────────────────────────────────────────────

/** What a pack is painted at: the plate's opacity (null keeps the pack's own) and the clock in seconds. */
export interface Finish {
  solid: number;
  /** Seconds, for slow surface motion. Held still under reduced motion. */
  t: number;
}

/** The unit every inset and stroke is a share of, so a tall list and a thin bar wear the same weight. */
export const unitOf = (b: Box) => Math.min(b.h, b.w * 0.42, Math.max(b.w, b.h) * 0.3);

const chamfer = (b: Box, k: number): Array<[number, number]> => [
  [b.x, b.y],
  [b.x + b.w - k, b.y],
  [b.x + b.w, b.y + k],
  [b.x + b.w, b.y + b.h],
  [b.x + k, b.y + b.h],
  [b.x, b.y + b.h - k],
];

const slant = (b: Box, k: number): Array<[number, number]> => [
  [b.x + k, b.y],
  [b.x + b.w, b.y],
  [b.x + b.w - k, b.y + b.h],
  [b.x, b.y + b.h],
];

function pixelShape(b: Box, s: number): Array<[number, number]> {
  const { x, y, w, h } = b;
  return [
    [x + 2 * s, y], [x + w - 2 * s, y], [x + w - 2 * s, y + s], [x + w - s, y + s], [x + w - s, y + 2 * s], [x + w, y + 2 * s],
    [x + w, y + h - 2 * s], [x + w - s, y + h - 2 * s], [x + w - s, y + h - s], [x + w - 2 * s, y + h - s], [x + w - 2 * s, y + h],
    [x + 2 * s, y + h], [x + 2 * s, y + h - s], [x + s, y + h - s], [x + s, y + h - 2 * s], [x, y + h - 2 * s],
    [x, y + 2 * s], [x + s, y + 2 * s], [x + s, y + s], [x + 2 * s, y + s],
  ];
}

function brushShape(b: Box, u: number, seed: number): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  const steps = 14;
  for (let i = 0; i <= steps; i++) out.push([b.x + u * 0.1 + ((b.w - u * 0.2) * i) / steps, b.y + u * 0.09 * noise(seed + i)]);
  out.push([b.x + b.w, b.y + b.h * 0.3], [b.x + b.w - u * 0.12, b.y + b.h * 0.52], [b.x + b.w - u * 0.02, b.y + b.h * 0.74]);
  for (let i = steps; i >= 0; i--) out.push([b.x + u * 0.1 + ((b.w - u * 0.2) * i) / steps, b.y + b.h - u * 0.09 * noise(seed + 40 + i)]);
  out.push([b.x + u * 0.03, b.y + b.h * 0.7], [b.x + u * 0.14, b.y + b.h * 0.46], [b.x, b.y + b.h * 0.2]);
  return out;
}

const shardShape = (b: Box, u: number): Array<[number, number]> => [
  [b.x + u * 0.22, b.y],
  [b.x + b.w * 0.62, b.y + u * 0.05],
  [b.x + b.w - u * 0.1, b.y],
  [b.x + b.w, b.y + Math.min(b.h * 0.42, u * 0.5)],
  [b.x + b.w - u * 0.24, b.y + b.h],
  [b.x + b.w * 0.34, b.y + b.h - u * 0.05],
  [b.x + u * 0.08, b.y + b.h],
  [b.x, b.y + b.h - Math.min(b.h * 0.42, u * 0.5)],
];

const crestShape = (b: Box, u: number): Array<[number, number]> => {
  const k = u * 0.2;
  return [
    [b.x + k, b.y], [b.x + b.w - k, b.y], [b.x + b.w, b.y + k], [b.x + b.w - k * 0.35, b.y + b.h - k],
    [b.x + b.w - k * 1.5, b.y + b.h], [b.x + k * 1.5, b.y + b.h], [b.x + k * 0.35, b.y + b.h - k], [b.x, b.y + k],
  ];
};

/** Trace a pack's silhouette. Filling, stroking or clipping it is up to the caller. */
export function silhouette(p: Pen, id: PackId, b: Box) {
  const u = unitOf(b);
  switch (id) {
    case 'blackout':
      return poly(p, [[b.x, b.y], [b.x + b.w, b.y], [b.x + b.w, b.y + b.h - u * 0.3], [b.x + b.w - u * 0.3, b.y + b.h - u * 0.3], [b.x + b.w - u * 0.3, b.y + b.h], [b.x, b.y + b.h]]);
    case 'chrome':
      return roundRect(p, b.x, b.y, b.w, b.h, u * 0.5);
    case 'neon':
      return roundRect(p, b.x, b.y, b.w, b.h, u * 0.2);
    case 'arcade':
      return poly(p, pixelShape(b, Math.max(1, Math.round(u * 0.055))));
    case 'gold':
      return poly(p, notched(b, u * 0.15));
    case 'cyberpunk':
      return poly(p, chamfer(b, u * 0.26));
    case 'frost':
      return poly(p, shardShape(b, u));
    case 'sports':
      return poly(p, slant(b, u * 0.22));
    case 'ink':
      return poly(p, brushShape(b, u, 11));
    case 'minimal':
      return roundRect(p, b.x, b.y, b.w, b.h, u * 0.14);
    case 'arena':
      return poly(p, crestShape(b, u));
    case 'nightclub':
      return roundRect(p, b.x, b.y, b.w, b.h, u * 0.34);
    default:
      return poly(p, [[b.x, b.y], [b.x + b.w, b.y], [b.x + b.w, b.y + b.h], [b.x, b.y + b.h]]);
  }
}

/** Corners cut inwards in a step, as an engraved plaque has. */
function notched(b: Box, k: number): Array<[number, number]> {
  const { x, y, w, h } = b;
  return [
    [x + k, y], [x + w - k, y], [x + w - k, y + k * 0.5], [x + w - k * 0.5, y + k * 0.5], [x + w - k * 0.5, y + k], [x + w, y + k],
    [x + w, y + h - k], [x + w - k * 0.5, y + h - k], [x + w - k * 0.5, y + h - k * 0.5], [x + w - k, y + h - k * 0.5], [x + w - k, y + h],
    [x + k, y + h], [x + k, y + h - k * 0.5], [x + k * 0.5, y + h - k * 0.5], [x + k * 0.5, y + h - k], [x, y + h - k],
    [x, y + k], [x + k * 0.5, y + k], [x + k * 0.5, y + k * 0.5], [x + k, y + k * 0.5],
  ];
}

const inset = (b: Box, k: number): Box => ({ x: b.x + k, y: b.y + k, w: Math.max(0, b.w - k * 2), h: Math.max(0, b.h - k * 2) });

/**
 * The part of a plate words and pictures may use. Every widget lays out inside
 * this one rectangle, which is what keeps names clear of slanted ends, cut
 * corners and frames.
 */
export function content(id: PackId, b: Box): Box {
  const u = unitOf(b);
  const pad = (l: number, t: number, r = l, bt = t): Box => ({
    x: b.x + u * l,
    y: b.y + u * t,
    w: Math.max(1, b.w - u * (l + r)),
    h: Math.max(1, b.h - u * (t + bt)),
  });
  switch (id) {
    case 'blackout':
      return pad(0.2, 0.14, 0.34, 0.2);
    case 'chrome':
      return pad(0.3, 0.2);
    case 'neon':
      return pad(0.26, 0.2);
    case 'arcade':
      return pad(0.24, 0.22);
    case 'gold':
      return pad(0.32, 0.2);
    case 'cyberpunk':
      return pad(0.28, 0.16, 0.24, 0.2);
    case 'frost':
      return pad(0.3, 0.17);
    case 'sports':
      return pad(0.58, 0.14, 0.42);
    case 'ink':
      return pad(0.26, 0.2);
    case 'minimal':
      return pad(0.06, 0.14);
    case 'arena':
      return pad(0.28, 0.22, 0.28, 0.18);
    case 'nightclub':
      return pad(0.28, 0.18);
    default:
      return pad(0.24, 0.2);
  }
}

export function plate(p: Pen, s: Skin, b: Box, f: Finish) {
  if (b.w < 2 || b.h < 2) return;
  const u = unitOf(b);
  const hair = Math.max(1, u * 0.018);
  const a = clamp01(f.solid);
  p.save();
  p.lineJoin = 'miter';
  switch (s.id) {
    case 'blackout': {
      silhouette(p, s.id, b);
      p.fillStyle = tint(s.base, a);
      p.fill();
      p.fillStyle = s.accent;
      p.fillRect(b.x, b.y + b.h - u * 0.07, b.w - u * 0.3, u * 0.07);
      p.fillStyle = s.accent2;
      p.fillRect(b.x + b.w - u * 0.24, b.y + b.h - u * 0.24, u * 0.24, u * 0.24);
      break;
    }
    case 'chrome': {
      const sweep = (Math.sin(f.t * 0.5) + 1) / 2;
      silhouette(p, s.id, b);
      p.fillStyle = vertical(p, b.y, b.y + b.h, [[0, '#ffffff'], [0.22, '#aeb9c7'], [0.46, '#e9f0f8'], [0.52, '#5d6877'], [0.74, '#c6d1de'], [1, '#7f8b9b']]);
      p.fill();
      p.save();
      p.clip();
      const at = b.x + b.w * (sweep * 1.3 - 0.15);
      p.fillStyle = horizontal(p, at - u, at + u, [[0, 'rgba(255,255,255,0)'], [0.5, 'rgba(255,255,255,0.85)'], [1, 'rgba(255,255,255,0)']]);
      p.fillRect(b.x, b.y, b.w, b.h);
      p.restore();
      const lens = inset(b, u * 0.085);
      roundRect(p, lens.x, lens.y, lens.w, lens.h, u * 0.42);
      p.fillStyle = vertical(p, lens.y, lens.y + lens.h, [[0, tint('#2a323d', a)], [0.45, tint(s.base, a)], [1, tint('#1d2530', a)]]);
      p.fill();
      p.strokeStyle = 'rgba(10,14,20,0.8)';
      p.lineWidth = hair;
      p.stroke();
      p.save();
      p.clip();
      p.fillStyle = 'rgba(255,255,255,0.09)';
      p.beginPath();
      p.moveTo(lens.x, lens.y);
      p.lineTo(lens.x + lens.w, lens.y);
      p.lineTo(lens.x + lens.w, lens.y + lens.h * 0.28);
      p.quadraticCurveTo(lens.x + lens.w / 2, lens.y + lens.h * 0.5, lens.x, lens.y + lens.h * 0.28);
      p.closePath();
      p.fill();
      p.restore();
      break;
    }
    case 'neon': {
      silhouette(p, s.id, b);
      p.fillStyle = tint(s.base, a);
      p.fill();
      const hum = 0.86 + 0.14 * Math.sin(f.t * 1.6);
      const tube = Math.max(1.5, u * 0.035);
      const i = u * 0.09;
      const x0 = b.x + i;
      const x1 = b.x + b.w - i;
      const y0 = b.y + i;
      const y1 = b.y + b.h - i;
      const r = u * 0.14;
      p.lineCap = 'round';
      p.lineWidth = tube;
      // Two bent tubes that do not meet, as a sign maker leaves them.
      const bend = (color: string, path: () => void) => {
        p.beginPath();
        path();
        p.strokeStyle = tint(color, hum);
        glow(p, color, u * 0.2);
        p.stroke();
        noGlow(p);
        p.strokeStyle = 'rgba(255,255,255,0.75)';
        p.lineWidth = tube * 0.34;
        p.stroke();
        p.lineWidth = tube;
      };
      bend(s.accent, () => {
        p.moveTo(x1 - u * 0.5, y0);
        p.lineTo(x0 + r, y0);
        p.quadraticCurveTo(x0, y0, x0, y0 + r);
        p.lineTo(x0, y1 - r);
        p.quadraticCurveTo(x0, y1, x0 + r, y1);
        p.lineTo(x0 + Math.min(b.w * 0.36, u * 1.6), y1);
      });
      bend(s.accent2, () => {
        p.moveTo(x0 + Math.min(b.w * 0.36, u * 1.6) + u * 0.18, y1);
        p.lineTo(x1 - r, y1);
        p.quadraticCurveTo(x1, y1, x1, y1 - r);
        p.lineTo(x1, y0 + r);
        p.quadraticCurveTo(x1, y0, x1 - r, y0);
        p.lineTo(x1 - u * 0.32, y0);
      });
      break;
    }
    case 'arcade': {
      const px = Math.max(1, Math.round(u * 0.055));
      poly(p, pixelShape(b, px));
      p.fillStyle = '#05041a';
      p.fill();
      const face = inset(b, px);
      poly(p, pixelShape(face, px));
      p.fillStyle = tint(s.base, a);
      p.fill();
      p.fillStyle = s.accent;
      p.fillRect(face.x + 2 * px, face.y, face.w - 4 * px, px);
      p.fillRect(face.x, face.y + 2 * px, px, face.h - 4 * px);
      p.fillStyle = '#c4572b';
      p.fillRect(face.x + 2 * px, face.y + face.h - px, face.w - 4 * px, px);
      p.fillRect(face.x + face.w - px, face.y + 2 * px, px, face.h - 4 * px);
      p.fillStyle = 'rgba(255,255,255,0.045)';
      for (let y = face.y + 3 * px; y < face.y + face.h - 2 * px; y += px * 2) p.fillRect(face.x + 2 * px, y, face.w - 4 * px, px * 0.8);
      break;
    }
    case 'gold': {
      silhouette(p, s.id, b);
      p.fillStyle = vertical(p, b.y, b.y + b.h, [[0, tint('#2b2113', a)], [0.5, tint(s.base, a)], [1, tint('#0a0704', a)]]);
      p.fill();
      const foil = horizontal(p, b.x, b.x + b.w, [[0, '#8a6427'], [0.22, '#ffe9ad'], [0.5, '#c79843'], [0.78, '#fff1c4'], [1, '#8a6427']]);
      p.strokeStyle = foil;
      p.lineWidth = hair * 1.6;
      p.stroke();
      poly(p, notched(inset(b, u * 0.07), u * 0.13));
      p.lineWidth = hair * 0.8;
      p.stroke();
      // A fan at the middle of each short side.
      for (const side of [-1, 1]) {
        const cx = side < 0 ? b.x + u * 0.07 : b.x + b.w - u * 0.07;
        const cy = b.y + b.h / 2;
        for (let i = -2; i <= 2; i++) {
          const ang = (i * Math.PI) / 11;
          line(p, cx, cy, cx - side * Math.cos(ang) * u * 0.15, cy + Math.sin(ang) * u * 0.2);
        }
      }
      break;
    }
    case 'cyberpunk': {
      const k = u * 0.26;
      p.fillStyle = tint(s.accent2, a);
      poly(p, chamfer({ x: b.x + u * 0.05, y: b.y + u * 0.05, w: b.w - u * 0.05, h: b.h - u * 0.05 }, k));
      p.fill();
      const face = { x: b.x, y: b.y, w: b.w - u * 0.05, h: b.h - u * 0.05 };
      poly(p, chamfer(face, k));
      p.fillStyle = tint(s.base, a);
      p.fill();
      p.save();
      p.clip();
      p.fillStyle = 'rgba(0,0,0,0.9)';
      p.fillRect(face.x, face.y, u * 0.09, face.h);
      const bars = Math.min(26, Math.floor((u * 1.1) / (hair * 2.4)));
      for (let i = 0; i < bars; i++) {
        const w = hair * (0.7 + noise(i + 5) * 1.3);
        p.fillRect(face.x + face.w - u * 0.18 - i * hair * 2.4, face.y + face.h - u * 0.12, w, u * 0.07);
      }
      p.fillStyle = 'rgba(0,0,0,0.05)';
      for (let y = face.y; y < face.y + face.h; y += hair * 4) p.fillRect(face.x, y, face.w, hair);
      p.restore();
      break;
    }
    case 'frost': {
      silhouette(p, s.id, b);
      p.fillStyle = vertical(p, b.y, b.y + b.h, [[0, tint('#3f7ba6', a * 0.92)], [0.6, tint(s.base, a)], [1, tint('#1d4666', a)]]);
      p.fill();
      p.save();
      p.clip();
      const facets: Array<[number, number, number, number, number, number, number]> = [
        [0, 0, 0.3, 0, 0.12, 1, 0.17], [0.3, 0, 0.44, 1, 0.12, 1, 0.07], [0.62, 0, 1, 0, 0.8, 0.7, 0.13], [1, 0, 1, 1, 0.8, 0.7, 0.2], [0.44, 1, 0.8, 0.7, 1, 1, 0.09],
      ];
      for (const [ax, ay, bx, by, cx, cy, o] of facets) {
        poly(p, [[b.x + ax * b.w, b.y + ay * b.h], [b.x + bx * b.w, b.y + by * b.h], [b.x + cx * b.w, b.y + cy * b.h]]);
        p.fillStyle = `rgba(255,255,255,${o})`;
        p.fill();
      }
      p.restore();
      silhouette(p, s.id, b);
      p.strokeStyle = vertical(p, b.y, b.y + b.h, [[0, 'rgba(255,255,255,0.95)'], [0.5, 'rgba(255,255,255,0.35)'], [1, 'rgba(255,255,255,0.8)']]);
      p.lineWidth = hair * 1.5;
      p.stroke();
      break;
    }
    case 'sports': {
      const k = u * 0.22;
      poly(p, slant(b, k));
      p.fillStyle = vertical(p, b.y, b.y + b.h, [[0, tint('#173a86', a)], [0.52, tint(s.base, a)], [1, tint('#061336', a)]]);
      p.fill();
      p.save();
      p.clip();
      p.fillStyle = 'rgba(255,255,255,0.05)';
      p.fillRect(b.x, b.y, b.w, b.h * 0.46);
      p.restore();
      const w = u * 0.13;
      const bar = (x: number, color: string) => {
        poly(p, [[x + k, b.y], [x + k + w, b.y], [x + w, b.y + b.h], [x, b.y + b.h]]);
        p.fillStyle = color;
        p.fill();
      };
      bar(b.x, s.accent);
      bar(b.x + w * 1.35, s.accent2);
      bar(b.x + b.w - k - w, s.accent);
      break;
    }
    case 'ink': {
      p.save();
      p.translate(u * 0.035, u * 0.045);
      poly(p, brushShape(b, u, 71));
      p.fillStyle = s.ink;
      p.fill();
      p.restore();
      poly(p, brushShape(b, u, 11));
      p.fillStyle = tint(s.base, a);
      p.fill();
      p.save();
      p.clip();
      p.fillStyle = tint(s.ink, 0.16);
      const dot = u * 0.075;
      for (let i = 0; i < 6; i++) {
        for (let j = 0; j * dot < b.h; j++) {
          disc(p, b.x + b.w - u * 0.08 - i * dot, b.y + j * dot + (i % 2) * dot * 0.5, dot * 0.34 * (1 - i / 6));
          p.fill();
        }
      }
      p.restore();
      poly(p, brushShape(b, u, 11));
      p.strokeStyle = s.ink;
      p.lineWidth = hair * 2;
      p.lineJoin = 'round';
      p.stroke();
      break;
    }
    case 'minimal': {
      if (a > 0) {
        silhouette(p, s.id, b);
        p.fillStyle = tint(s.base, a * 0.72);
        p.fill();
      }
      p.fillStyle = 'rgba(0,0,0,0.25)';
      p.fillRect(b.x, b.y + b.h - hair * 2, b.w, hair * 2);
      p.fillStyle = 'rgba(255,255,255,0.9)';
      p.fillRect(b.x, b.y + b.h - hair * 2, b.w, hair);
      break;
    }
    case 'arena': {
      poly(p, crestShape(b, u));
      p.fillStyle = vertical(p, b.y, b.y + b.h, [[0, '#7d8792'], [0.08, '#e3e9ef'], [0.16, '#5c6570'], [1, '#2a3037']]);
      p.fill();
      const face = inset(b, u * 0.075);
      poly(p, crestShape(face, u * 0.92));
      p.fillStyle = vertical(p, face.y, face.y + face.h, [[0, tint('#333b44', a)], [0.5, tint(s.base, a)], [1, tint('#0f1216', a)]]);
      p.fill();
      p.save();
      p.clip();
      p.fillStyle = vertical(p, face.y, face.y + face.h, [[0, tint(s.accent, 0.3)], [0.7, tint(s.accent, 0)]]);
      for (const at of [0.16, 0.5, 0.84]) {
        const x = face.x + face.w * at;
        poly(p, [[x - u * 0.05, face.y], [x + u * 0.05, face.y], [x + u * 0.42, face.y + face.h], [x - u * 0.42, face.y + face.h]]);
        p.fill();
      }
      p.restore();
      p.fillStyle = '#aeb7c0';
      for (const [cx, cy] of [[b.x + u * 0.25, b.y + u * 0.037], [b.x + b.w - u * 0.25, b.y + u * 0.037]]) {
        disc(p, cx, cy, u * 0.022);
        p.fill();
      }
      p.fillStyle = s.accent;
      p.fillRect(b.x + b.w / 2 - Math.min(b.w * 0.2, u), b.y + b.h - u * 0.05, Math.min(b.w * 0.4, u * 2), u * 0.05);
      break;
    }
    case 'nightclub': {
      silhouette(p, s.id, b);
      p.fillStyle = horizontal(p, b.x, b.x + b.w, [[0, tint('#3a0c56', a)], [0.55, tint(s.base, a)], [1, tint('#4b1230', a)]]);
      p.fill();
      p.save();
      p.clip();
      const n = Math.max(8, Math.min(48, Math.round(b.w / (u * 0.13))));
      const step = b.w / n;
      for (let i = 0; i < n; i++) {
        const v = 0.35 + 0.65 * Math.abs(Math.sin(f.t * (1.1 + noise(i) * 1.3) + i * 0.7));
        const h = u * 0.2 * v;
        p.fillStyle = tint(mix(s.accent2, s.accent, i / n), 0.75);
        p.fillRect(b.x + i * step + step * 0.2, b.y + b.h - h, step * 0.6, h);
      }
      const g = p.createRadialGradient(b.x + b.w * 0.1, b.y, 0, b.x + b.w * 0.1, b.y, Math.max(b.w * 0.5, u));
      g.addColorStop(0, tint(s.accent2, 0.5));
      g.addColorStop(1, tint(s.accent2, 0));
      p.fillStyle = g;
      p.fillRect(b.x, b.y, b.w, b.h);
      p.restore();
      silhouette(p, s.id, inset(b, hair));
      p.strokeStyle = horizontal(p, b.x, b.x + b.w, [[0, s.accent2], [1, s.accent]]);
      p.lineWidth = hair * 1.4;
      p.stroke();
      break;
    }
    default: {
      p.fillStyle = 'rgba(0,0,0,0.22)';
      p.fillRect(b.x + u * 0.03, b.y + u * 0.04, b.w - u * 0.03, b.h - u * 0.04);
      p.fillStyle = tint(s.base, a);
      p.fillRect(b.x, b.y, b.w - u * 0.03, b.h - u * 0.04);
      p.fillStyle = s.ink;
      p.fillRect(b.x + u * 0.12, b.y + u * 0.08, b.w - u * 0.27, hair * 2.6);
      p.fillRect(b.x + u * 0.12, b.y + u * 0.08 + hair * 4, b.w - u * 0.27, hair * 0.8);
      p.fillStyle = s.accent;
      p.fillRect(b.x + u * 0.12, b.y + u * 0.08, u * 0.3, hair * 2.6);
    }
  }
  p.restore();
}

// ─── Bars ────────────────────────────────────────────────────────────────────

/** A progress bar in the pack's own construction. `marks` are milestones as fractions. */
export function bar(p: Pen, s: Skin, b: Box, value: number, f: Finish, marks: readonly number[] = [], color = s.accent) {
  if (b.w <= 0 || b.h <= 0) return;
  const v = clamp01(value);
  const h = b.h;
  const fillW = b.w * v;
  const dark = s.id === 'cyberpunk' || s.id === 'ink' || s.id === 'editorial';
  const track = dark ? 'rgba(0,0,0,0.16)' : 'rgba(255,255,255,0.16)';
  const cells = (n: number, gap: number, draw: (x: number, w: number, on: number, i: number) => void) => {
    const w = (b.w - gap * (n - 1)) / n;
    for (let i = 0; i < n; i++) draw(b.x + i * (w + gap), w, clamp01(v * n - i), i);
  };
  const count = (size: number) => clamp(Math.round(b.w / (h * size)), 6, 40);
  p.save();
  switch (s.id) {
    case 'blackout':
      p.fillStyle = track;
      p.fillRect(b.x, b.y + h * 0.42, b.w, h * 0.16);
      p.fillStyle = color;
      p.fillRect(b.x, b.y, fillW, h);
      break;
    case 'chrome': {
      roundRect(p, b.x, b.y, b.w, h, h / 2);
      p.fillStyle = 'rgba(0,0,0,0.55)';
      p.fill();
      p.save();
      p.clip();
      if (fillW > 0) {
        roundRect(p, b.x, b.y, Math.max(h, fillW), h, h / 2);
        p.fillStyle = vertical(p, b.y, b.y + h, [[0, '#ffffff'], [0.4, mix(color, '#9fb0c4', 0.5)], [0.5, mix(color, '#56657a', 0.7)], [1, '#dbe6f2']]);
        p.fill();
      }
      p.restore();
      break;
    }
    case 'neon': {
      p.lineCap = 'round';
      p.lineWidth = h * 0.34;
      p.strokeStyle = 'rgba(255,255,255,0.14)';
      line(p, b.x + h * 0.2, b.y + h / 2, b.x + b.w - h * 0.2, b.y + h / 2);
      if (v > 0) {
        p.strokeStyle = color;
        glow(p, color, h * 0.9);
        line(p, b.x + h * 0.2, b.y + h / 2, b.x + Math.max(h * 0.3, fillW - h * 0.2), b.y + h / 2);
        noGlow(p);
        p.strokeStyle = 'rgba(255,255,255,0.85)';
        p.lineWidth = h * 0.1;
        p.stroke();
      }
      break;
    }
    case 'arcade':
      cells(count(0.9), Math.max(1, h * 0.14), (x, w, on) => {
        p.fillStyle = on >= 0.5 ? color : 'rgba(255,255,255,0.13)';
        p.fillRect(x, b.y, w, h);
        if (on >= 0.5) {
          p.fillStyle = 'rgba(255,255,255,0.5)';
          p.fillRect(x, b.y, w, h * 0.22);
        }
      });
      break;
    case 'gold': {
      const cy = b.y + h / 2;
      p.fillStyle = tint(color, 0.28);
      p.fillRect(b.x, cy - h * 0.07, b.w, h * 0.14);
      p.fillStyle = horizontal(p, b.x, b.x + b.w, [[0, '#9a7130'], [0.5, '#ffe9ad'], [1, color]]);
      p.fillRect(b.x, cy - h * 0.16, fillW, h * 0.32);
      const x = clamp(b.x + fillW, b.x + h * 0.4, b.x + b.w - h * 0.4);
      poly(p, [[x, cy - h * 0.5], [x + h * 0.4, cy], [x, cy + h * 0.5], [x - h * 0.4, cy]]);
      p.fillStyle = s.accent2;
      p.fill();
      break;
    }
    case 'cyberpunk':
      p.fillStyle = track;
      p.fillRect(b.x, b.y, b.w, h);
      p.save();
      p.beginPath();
      p.rect(b.x, b.y, fillW, h);
      p.clip();
      p.fillStyle = color;
      p.fillRect(b.x, b.y, b.w, h);
      p.fillStyle = s.accent2;
      for (let x = b.x - h; x < b.x + fillW + h; x += h * 1.6) {
        poly(p, [[x, b.y + h], [x + h * 0.7, b.y], [x + h * 1.05, b.y], [x + h * 0.35, b.y + h]]);
        p.fill();
      }
      p.restore();
      break;
    case 'frost': {
      poly(p, [[b.x, b.y + h * 0.5], [b.x + h * 0.4, b.y], [b.x + b.w - h * 0.4, b.y], [b.x + b.w, b.y + h * 0.5], [b.x + b.w - h * 0.4, b.y + h], [b.x + h * 0.4, b.y + h]]);
      p.fillStyle = 'rgba(255,255,255,0.16)';
      p.fill();
      p.save();
      p.clip();
      const edge = b.x + fillW;
      poly(p, [[b.x, b.y], [edge, b.y], [edge - h * 0.4, b.y + h * 0.4], [edge + h * 0.1, b.y + h * 0.6], [edge - h * 0.25, b.y + h], [b.x, b.y + h]]);
      p.fillStyle = vertical(p, b.y, b.y + h, [[0, '#ffffff'], [0.5, color], [1, mix(color, '#4b9ed0', 0.5)]]);
      if (v > 0) p.fill();
      p.restore();
      break;
    }
    case 'sports':
      cells(count(0.62), h * 0.14, (x, w, on) => {
        const k = Math.min(w * 0.45, h * 0.4);
        poly(p, [[x + k, b.y], [x + w + k * 0.5, b.y], [x + w - k * 0.5, b.y + h], [x, b.y + h]]);
        p.fillStyle = on >= 0.5 ? color : 'rgba(255,255,255,0.18)';
        p.fill();
      });
      break;
    case 'ink': {
      p.fillStyle = track;
      p.fillRect(b.x, b.y + h * 0.38, b.w, h * 0.24);
      if (v > 0) {
        const stroke = { x: b.x, y: b.y, w: Math.max(h * 0.6, fillW), h };
        poly(p, brushShape(stroke, h, 23));
        p.fillStyle = color;
        p.fill();
      }
      break;
    }
    case 'minimal':
      p.fillStyle = 'rgba(255,255,255,0.3)';
      p.fillRect(b.x, b.y + h * 0.4, b.w, h * 0.2);
      p.fillStyle = color;
      p.fillRect(b.x, b.y + h * 0.3, fillW, h * 0.4);
      break;
    case 'arena': {
      p.fillStyle = '#0b0d10';
      p.fillRect(b.x, b.y, b.w, h);
      const m = h * 0.14;
      p.fillStyle = vertical(p, b.y, b.y + h, [[0, mix(color, '#ffffff', 0.5)], [0.5, color], [1, mix(color, '#000000', 0.35)]]);
      p.fillRect(b.x + m, b.y + m, Math.max(0, fillW - m * 2), h - m * 2);
      p.fillStyle = '#0b0d10';
      for (let i = 1; i < 10; i++) p.fillRect(b.x + (b.w * i) / 10 - m * 0.4, b.y + m, m * 0.8, (h - m * 2) * (i === 5 ? 1 : 0.45));
      break;
    }
    case 'nightclub':
      cells(count(0.5), h * 0.14, (x, w, on, i) => {
        const beat = on > 0 ? 0.62 + 0.38 * Math.abs(Math.sin(f.t * 2.1 + i * 0.8)) : 0.3;
        roundRect(p, x, b.y + (h * (1 - beat)) / 2, w, h * beat, w / 2);
        p.fillStyle = on >= 0.5 ? mix(s.accent2, color, i / 24) : 'rgba(255,255,255,0.2)';
        p.fill();
      });
      break;
    default: {
      p.fillStyle = s.ink;
      p.fillRect(b.x, b.y + h * 0.78, b.w, Math.max(1, h * 0.06));
      for (let i = 0; i <= 20; i++) p.fillRect(b.x + ((b.w - 1) * i) / 20, b.y + h * (i % 5 ? 0.6 : 0.4), Math.max(1, h * 0.05), h * (i % 5 ? 0.2 : 0.4));
      p.fillStyle = color;
      p.fillRect(b.x, b.y, fillW, h * 0.34);
    }
  }
  for (const m of marks) {
    if (m <= 0 || m >= 1) continue;
    const reached = v >= m;
    p.fillStyle = reached ? s.accent2 : s.soft;
    p.fillRect(b.x + b.w * m - h * 0.05, b.y - h * 0.22, h * 0.1, h * 1.44);
  }
  p.restore();
}

// ─── Badges ──────────────────────────────────────────────────────────────────

/** The shape behind a rank, a level or an initial. `size` is its full width. */
export function badge(p: Pen, s: Skin, cx: number, cy: number, size: number, fill: unknown = s.accent) {
  const r = size / 2;
  p.save();
  p.fillStyle = fill;
  switch (s.id) {
    case 'arcade':
      poly(p, pixelShape({ x: cx - r, y: cy - r, w: size, h: size }, size * 0.1));
      break;
    case 'gold':
    case 'arena':
      poly(p, Array.from({ length: s.id === 'gold' ? 8 : 6 }, (_, i, n = s.id === 'gold' ? 8 : 6) => [cx + Math.sin((i / n) * TAU) * r, cy - Math.cos((i / n) * TAU) * r] as [number, number]));
      break;
    case 'cyberpunk':
      poly(p, chamfer({ x: cx - r, y: cy - r, w: size, h: size }, size * 0.26));
      break;
    case 'frost':
      poly(p, [[cx, cy - r], [cx + r, cy - r * 0.2], [cx + r * 0.6, cy + r], [cx - r * 0.6, cy + r], [cx - r, cy - r * 0.2]]);
      break;
    case 'sports':
      poly(p, slant({ x: cx - r * 1.1, y: cy - r, w: size * 1.1, h: size }, size * 0.24));
      break;
    case 'blackout':
    case 'editorial':
      poly(p, [[cx - r, cy - r], [cx + r, cy - r], [cx + r, cy + r], [cx - r, cy + r]]);
      break;
    case 'ink':
      poly(p, brushShape({ x: cx - r, y: cy - r, w: size, h: size }, size, 31));
      break;
    default:
      disc(p, cx, cy, r);
  }
  p.fill();
  p.restore();
}

/** Trace the outline a profile picture is cut to. */
export function portrait(p: Pen, s: Skin, cx: number, cy: number, size: number) {
  const r = size / 2;
  switch (s.id) {
    case 'blackout':
    case 'editorial':
      return poly(p, [[cx - r, cy - r], [cx + r, cy - r], [cx + r, cy + r], [cx - r, cy + r]]);
    case 'arcade':
      return poly(p, pixelShape({ x: cx - r, y: cy - r, w: size, h: size }, size * 0.06));
    case 'cyberpunk':
      return poly(p, chamfer({ x: cx - r, y: cy - r, w: size, h: size }, size * 0.2));
    case 'arena':
      return poly(p, Array.from({ length: 6 }, (_, i) => [cx + Math.sin((i / 6) * TAU) * r, cy - Math.cos((i / 6) * TAU) * r] as [number, number]));
    case 'sports':
      return poly(p, slant({ x: cx - r, y: cy - r, w: size, h: size }, size * 0.16));
    default:
      return disc(p, cx, cy, r);
  }
}

/** What the packs are called, the same in every language. */
export const PACK_NAMES: Record<PackId, string> = {
  blackout: 'Blackout',
  chrome: 'Liquid Chrome',
  neon: 'Neon Tokyo',
  arcade: 'Arcade',
  gold: 'Luxury Gold',
  cyberpunk: 'Cyberpunk',
  frost: 'Frost',
  sports: 'Sports Broadcast',
  ink: 'Anime Ink',
  minimal: 'Minimal',
  arena: 'Arena',
  nightclub: 'Nightclub',
  editorial: 'Editorial',
};
