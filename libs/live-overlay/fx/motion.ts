/** Easing, entrances and exits. Pure: time comes in, a pose comes out. */
import { clamp, clamp01, lerp } from './pen';

export const EASES = ['smooth', 'soft', 'snap', 'spring', 'steady', 'stepped'] as const;
export type EaseId = (typeof EASES)[number];

export const MOVES = ['fade', 'rise', 'slide', 'drop', 'zoom', 'shutter', 'unfold', 'brush', 'slice', 'swing', 'steps', 'pulse'] as const;
export type MoveId = (typeof MOVES)[number];

export const PARTICLES = ['none', 'dust', 'pixels', 'sparks', 'snow', 'petals', 'streaks', 'ink', 'bubbles', 'confetti'] as const;
export type ParticleId = (typeof PARTICLES)[number];

export function ease(id: EaseId, t: number): number {
  const k = clamp01(t);
  switch (id) {
    case 'soft':
      return k < 0.5 ? 4 * k * k * k : 1 - (-2 * k + 2) ** 3 / 2;
    case 'snap':
      return k === 1 ? 1 : 1 - 2 ** (-10 * k);
    case 'spring':
      return k === 0 || k === 1 ? k : 1 - Math.exp(-6 * k) * Math.cos(k * 9.4);
    case 'steady':
      return k;
    case 'stepped':
      return Math.ceil(k * 6) / 6;
    default:
      return 1 - (1 - k) ** 3;
  }
}

/** Where a widget is in its arrival or departure. All zero-cost defaults mean "at rest". */
export interface Pose {
  alpha: number;
  /** Shift as a share of the widget's own box. */
  dx: number;
  dy: number;
  sx: number;
  sy: number;
  turn: number;
  /** The part of the box showing, as fractions of it. */
  x0: number;
  x1: number;
  y0: number;
  y1: number;
  /** Horizontal slices pushed apart, 0 when whole. */
  slices: number;
}

export const REST: Pose = { alpha: 1, dx: 0, dy: 0, sx: 1, sy: 1, turn: 0, x0: -0.5, x1: 1.5, y0: -0.5, y1: 1.5, slices: 0 };

/**
 * The pose for a move at `t` from hidden (0) to in place (1). An exit is the
 * same move run backwards, so any arrival can be turned round part-way without
 * a jump.
 */
export function pose(move: MoveId, t: number, easing: EaseId, power = 1, reduced = false): Pose {
  const k = clamp01(t);
  if (k >= 1) return REST;
  if (reduced) return { ...REST, alpha: k };
  const e = ease(easing, k);
  const fade = clamp01(k * 2.2);
  const away = (1 - e) * power;
  switch (move) {
    case 'rise':
      return { ...REST, alpha: fade, dy: away * 0.45 };
    case 'slide':
      return { ...REST, alpha: fade, dx: -away * 0.35 };
    case 'drop':
      return { ...REST, alpha: fade, dy: -away * 0.9, sy: 1 + clamp(away, -0.12, 0.12) };
    case 'zoom':
      return { ...REST, alpha: fade, sx: 1 - away * 0.35, sy: 1 - away * 0.35 };
    case 'shutter':
      return { ...REST, x0: -0.02, x1: lerp(-0.02, 1.02, clamp01(e)) };
    case 'unfold': {
      const half = clamp01(e) * 0.54;
      return { ...REST, x0: 0.5 - half, x1: 0.5 + half, alpha: clamp01(k * 4) };
    }
    case 'brush':
      return { ...REST, x0: -0.05, x1: lerp(-0.05, 1.05, clamp01(e)), dx: -away * 0.05, turn: -away * 0.02 };
    case 'slice':
      return { ...REST, alpha: clamp01(k * 3), slices: clamp01(1 - e) * power };
    case 'swing':
      return { ...REST, alpha: fade, turn: -away * 0.42, dy: -away * 0.15 };
    case 'steps': {
      const s = Math.ceil(k * 5) / 5;
      return { ...REST, alpha: s > 0 ? 1 : 0, sx: 0.4 + 0.6 * s, sy: 0.4 + 0.6 * s };
    }
    case 'pulse': {
      const beat = Math.sin(k * Math.PI * 2) * 0.06 * power * (1 - k);
      return { ...REST, alpha: fade, sx: 1 - away * 0.2 + beat, sy: 1 - away * 0.2 + beat };
    }
    default:
      return { ...REST, alpha: e };
  }
}

/** A value that glides to each new target from wherever it is now. */
export class Glide {
  private from: number;
  private to: number;
  private at = -Infinity;

  constructor(
    value: number,
    private ms = 700,
    private easing: EaseId = 'smooth',
  ) {
    this.from = value;
    this.to = value;
  }

  set(target: number, now: number) {
    if (target === this.to) return;
    this.from = this.get(now);
    this.to = target;
    this.at = now;
  }

  get(now: number): number {
    const k = (now - this.at) / this.ms;
    return k >= 1 ? this.to : lerp(this.from, this.to, ease(this.easing, k));
  }

  moving(now: number): boolean {
    return now - this.at < this.ms;
  }

  get target() {
    return this.to;
  }
}
