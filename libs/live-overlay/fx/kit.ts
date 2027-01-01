/** What a widget is handed to draw with. */
import type { Style } from './config';
import type { RoomUser } from './feed';
import type { ParticleId } from './motion';
import { TAU, clamp01, disc, noise, type Box, type Pen, type Picture, type Pictures } from './pen';

export type Translate = (key: string, options?: Record<string, unknown>) => string;

/** What the client supplies: its words, its number formats, its pictures. */
export interface Host {
  t: Translate;
  /** Short counters: 1.2K. */
  count: (n: number) => string;
  /** Amounts in full. */
  money: (n: number) => string;
  /** What our token is called after an amount. */
  tokens: () => string;
  /** What a person is called, where the client has its own rules for that. */
  name?: (user: RoomUser | undefined) => string;
  avatarUrl: (user: RoomUser | undefined) => string | null;
  pictures: Pictures;
  reduced: () => boolean;
  /** Hold what never stops moving (sheens, tickers, sweeping hands) but let things arrive and land. */
  still?: () => boolean;
  /** Play a built-in sound by name, or one of the creator's own by address. */
  play?: (sound: string, volume: number) => void;
}

export class Kit {
  p!: Pen;
  now = 0;
  wall = 0;
  reduced = false;
  still = false;

  constructor(readonly host: Host) {}

  /** Seconds, for what moves all the time. Stands at nought when that is not wanted. */
  get drift(): number {
    return this.still ? 0 : this.now / 1000;
  }

  t = (key: string, options?: Record<string, unknown>) => this.host.t(key, options);
  count = (n: number) => this.host.count(n);
  money = (n: number) => this.host.money(n);
  tokens = () => this.host.tokens();

  name(user: RoomUser | undefined): string {
    if (this.host.name) return this.host.name(user);
    return user?.displayName?.trim() || (user?.username ? `@${user.username}` : '') || this.host.t('liveOverlay.fx.viewer');
  }

  avatar(user: RoomUser | undefined): Picture | null {
    const url = this.host.avatarUrl(user);
    return url ? this.host.pictures.get(url) : null;
  }

  media(url: string, sheet?: string): Picture | null {
    return this.host.pictures.get(url, sheet);
  }

  /** The pack's particles, once, as something lands. */
  burst(s: Style, b: Box, age: number, seed = 1) {
    if (s.particles === 'none' || s.density <= 0 || this.reduced) return;
    particles(this.p, s.particles, b, age, Math.round(6 + s.density * MAX_PARTICLES), [s.skin.accent, s.skin.accent2, s.skin.ink], s.power, seed);
  }
}

/** Never more than this from one widget, whatever a creator sets. */
export const MAX_PARTICLES = 26;
const LIFE = 1700;

/** Particles worked out from the clock alone: nothing to store, nothing to clean up. */
export function particles(p: Pen, kind: ParticleId, b: Box, age: number, n: number, colors: readonly string[], power = 1, seed = 1) {
  if (kind === 'none' || age < 0 || age > LIFE) return;
  const total = Math.min(n, MAX_PARTICLES + 6);
  const u = Math.min(b.h, b.w * 0.4);
  p.save();
  for (let i = 0; i < total; i++) {
    const r = (k: number) => noise(seed * 977 + i * 13 + k);
    const t = clamp01((age - r(0) * 420) / (LIFE - 420));
    if (t <= 0 || t >= 1) continue;
    const fade = t < 0.12 ? t / 0.12 : 1 - (t - 0.12) / 0.88;
    const side = r(1);
    const x0 = b.x + side * b.w;
    const y0 = b.y + (r(2) < 0.5 ? 0 : b.h);
    const out = y0 === b.y ? -1 : 1;
    const go = (1 - (1 - t) ** 2) * u * power;
    const color = colors[i % colors.length];
    let x = x0 + (r(3) - 0.5) * go * 1.2;
    let y = y0 + out * go * (0.15 + r(4) * 0.5);
    const size = u * (0.02 + r(5) * 0.035);
    p.globalAlpha = fade;
    p.fillStyle = color;
    p.strokeStyle = color;
    switch (kind) {
      case 'pixels': {
        const q = Math.max(1, Math.round(size * 1.6));
        p.fillRect(Math.round(x / q) * q, Math.round(y / q) * q, q, q);
        break;
      }
      case 'streaks':
        x = x0 + go * (r(3) < 0.5 ? -1 : 1) * 0.9;
        p.fillRect(x, b.y + r(6) * b.h, u * 0.3 * (1 - t), Math.max(1, size * 0.5));
        break;
      case 'snow':
      case 'dust':
      case 'bubbles':
        y = kind === 'bubbles' ? b.y + b.h - go * (0.4 + r(4)) : y + (kind === 'snow' ? t * u * 0.2 : 0);
        disc(p, x + Math.sin(t * 5 + i) * size, y, size * (kind === 'dust' ? 0.55 : 0.8));
        if (kind === 'bubbles') {
          p.lineWidth = Math.max(1, size * 0.25);
          p.stroke();
        } else p.fill();
        break;
      case 'ink':
        disc(p, x, y, size * (0.5 + r(6)));
        p.fill();
        break;
      default: {
        p.save();
        p.translate(x, y + (kind === 'confetti' || kind === 'petals' ? t * t * u * 0.4 : 0));
        p.rotate(r(6) * TAU + t * (r(7) - 0.5) * 8);
        if (kind === 'sparks') p.fillRect(-size * 1.6, -size * 0.18, size * 3.2, size * 0.36);
        else if (kind === 'petals') {
          p.beginPath();
          p.moveTo(-size, 0);
          p.quadraticCurveTo(0, -size, size, 0);
          p.quadraticCurveTo(0, size, -size, 0);
          p.fill();
        } else p.fillRect(-size, -size * 0.45, size * 2, size * 0.9);
        p.restore();
      }
    }
  }
  p.restore();
}
