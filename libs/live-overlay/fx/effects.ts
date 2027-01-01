/**
 * Effects over the whole picture. Each is worked out from its age and a seed
 * alone, so every screen shows the same one and nothing is left behind.
 *
 * Nothing here blinks: brightness only ever rises and falls once, over at
 * least a quarter of a second, and the stage leaves a gap between bright ones.
 */
import type { EffectId } from './config';
import type { Kit } from './kit';
import { ease } from './motion';
import { TAU, clamp01, disc, horizontal, lerp, noise, poly, tint, vertical, type Box, type Pen } from './pen';

export const EFFECT_MS: Record<EffectId, number> = {
  freeze: 5200,
  shatter: 2600,
  lightning: 2800,
  distortion: 2600,
  snow: 8000,
  fireworks: 4600,
  emotes: 4200,
  spotlight: 4200,
  shake: 900,
  stars: 3600,
};

/** Effects that brighten the picture, kept apart from each other. */
export const BRIGHT: ReadonlySet<EffectId> = new Set(['lightning', 'fireworks', 'shatter', 'stars']);

/** The strip along the bottom where a player keeps its captions and controls. */
export const CONTROLS = 0.12;

/** What is left of an area once some boxes are kept clear, as boxes that do not overlap. */
export function around(area: Box, keep: readonly Box[]): Box[] {
  const boxes = keep.filter((b) => b.w > 0 && b.h > 0 && b.x < area.x + area.w && b.x + b.w > area.x && b.y < area.y + area.h && b.y + b.h > area.y);
  if (!boxes.length) return [area];
  const bottom = area.y + area.h;
  const right = area.x + area.w;
  const ys = [...new Set([area.y, bottom, ...boxes.flatMap((b) => [Math.max(area.y, b.y), Math.min(bottom, b.y + b.h)])])].sort((a, b) => a - b);
  const out: Box[] = [];
  for (let i = 0; i < ys.length - 1; i++) {
    const y = ys[i];
    const h = ys[i + 1] - y;
    const row = boxes.filter((b) => b.y < y + h && b.y + b.h > y).sort((a, b) => a.x - b.x);
    let x = area.x;
    for (const b of row) {
      if (b.x > x) out.push({ x, y, w: b.x - x, h });
      x = Math.max(x, b.x + b.w);
    }
    if (x < right) out.push({ x, y, w: right - x, h });
  }
  return out;
}

export interface EffectLook {
  power: number;
  colors: readonly string[];
  /** Where a spotlight falls. */
  target: Box;
}

const rise = (t: number, up: number, down: number) => ease('smooth', t / up) * (1 - ease('smooth', (t - (1 - down)) / down));

export function paintEffect(k: Kit, id: EffectId, age: number, seed: number, w: number, h: number, look: EffectLook, keep: readonly Box[]) {
  const t = age / EFFECT_MS[id];
  if (t < 0 || t >= 1 || w < 2 || h < 2) return;
  const { p } = k;
  p.save();
  if (k.reduced) {
    // Reduced motion: a still tint at the edges that comes and goes, never anything that moves.
    edges(p, w, h, look.colors[0], 0.35 * rise(t, 0.3, 0.4) * look.power);
    p.restore();
    return;
  }
  if (id !== 'spotlight') {
    p.beginPath();
    for (const b of around({ x: 0, y: 0, w, h: h * (1 - CONTROLS) }, keep)) p.rect(b.x, b.y, b.w, b.h);
    p.clip();
  }
  PAINT[id](p, t, age, seed, w, h, look);
  p.restore();
}

function edges(p: Pen, w: number, h: number, color: string, a: number) {
  const d = Math.min(w, h) * 0.16;
  p.fillStyle = vertical(p, 0, d, [[0, tint(color, a)], [1, tint(color, 0)]]);
  p.fillRect(0, 0, w, d);
  p.fillStyle = horizontal(p, 0, d, [[0, tint(color, a)], [1, tint(color, 0)]]);
  p.fillRect(0, 0, d, h);
  p.fillStyle = horizontal(p, w - d, w, [[0, tint(color, 0)], [1, tint(color, a)]]);
  p.fillRect(w - d, 0, d, h);
}

type Paint = (p: Pen, t: number, age: number, seed: number, w: number, h: number, look: EffectLook) => void;

const PAINT: Record<EffectId, Paint> = {
  /** Ice grows in from the top and sides, holds, then thins away. */
  freeze(p, t, _age, seed, w, h, { power }) {
    const u = Math.min(w, h);
    const on = ease('smooth', t / 0.3);
    p.globalAlpha *= 1 - ease('smooth', (t - 0.72) / 0.28);
    edges(p, w, h, '#d9f1ff', 0.55 * power * on);
    const shard = (x: number, y: number, dir: number, i: number) => {
      const low = clamp01((h * (1 - CONTROLS) - y) / (h * 0.22));
      const len = u * (0.09 + noise(seed + i) * 0.2) * power * low * ease('smooth', on * 1.3 - noise(seed + i + 50) * 0.3);
      if (len < 1) return;
      p.save();
      p.translate(x, y);
      p.rotate(dir + (noise(seed + i + 90) - 0.5) * 0.9);
      const half = len * 0.16;
      poly(p, [[0, -half], [len * 0.62, -half * 0.5], [len, 0], [len * 0.5, half * 0.8], [0, half]]);
      p.fillStyle = horizontal(p, 0, len, [[0, 'rgba(235,248,255,0.72)'], [1, 'rgba(160,214,245,0.12)']]);
      p.fill();
      p.strokeStyle = 'rgba(255,255,255,0.7)';
      p.lineWidth = Math.max(0.6, u * 0.0014);
      p.beginPath();
      p.moveTo(0, 0);
      p.lineTo(len * 0.94, 0);
      for (const f of [0.35, 0.6]) {
        p.moveTo(len * f, 0);
        p.lineTo(len * (f + 0.12), -half * 0.7);
        p.moveTo(len * f, 0);
        p.lineTo(len * (f + 0.12), half * 0.7);
      }
      p.stroke();
      p.restore();
    };
    for (let i = 0; i < 26; i++) shard((w * (i + noise(seed + i + 7))) / 26, 0, Math.PI / 2, i);
    for (let i = 0; i < 14; i++) {
      const y = (h * (i + noise(seed + i + 13))) / 14;
      shard(0, y, 0, 100 + i);
      shard(w, y, Math.PI, 200 + i);
    }
  },

  /** Cracks run out from one point, then the loose pieces fall. */
  shatter(p, t, _age, seed, w, h, { power }) {
    const cx = w * (0.3 + noise(seed) * 0.4);
    const cy = h * (0.22 + noise(seed + 1) * 0.3);
    const reach = Math.hypot(w, h) * 0.62 * power;
    const rays = 15;
    const rings = 4;
    const at = (i: number, j: number): [number, number] => {
      const n = noise(seed + (i % rays) * 7 + j * 31);
      const a = ((i % rays) + (noise(seed + (i % rays) * 3) - 0.5) * 0.7) * (TAU / rays) + (n - 0.5) * 0.12;
      const r = j ? reach * (j / rings) ** 1.5 * (0.8 + n * 0.4) : 0;
      return [cx + Math.cos(a) * r, cy + Math.sin(a) * r];
    };
    const crack = ease('snap', t / 0.16);
    const fall = clamp01((t - 0.3) / 0.7);
    for (let i = 0; i < rays; i++) {
      for (let j = 0; j < rings; j++) {
        if (crack < (j + 0.3) / rings) continue;
        const n = noise(seed + i * 17 + j * 5 + 400);
        const f = clamp01((fall - n * 0.3) / 0.7);
        if (f >= 1) continue;
        const a = at(i, j);
        const b = at(i, j + 1);
        const c = at(i + 1, j + 1);
        const d = at(i + 1, j);
        const mx = (a[0] + b[0] + c[0] + d[0]) / 4;
        const my = (a[1] + b[1] + c[1] + d[1]) / 4;
        p.save();
        p.globalAlpha *= 1 - f;
        p.translate(mx, my + f * f * h * 0.7);
        p.rotate(f * (n - 0.5) * 2.4);
        poly(p, [a, b, c, d].map(([x, y]) => [x - mx, y - my] as [number, number]));
        p.fillStyle = n > 0.5 ? `rgba(255,255,255,${0.05 + n * 0.12})` : `rgba(12,18,28,${0.05 + n * 0.16})`;
        p.fill();
        p.strokeStyle = 'rgba(255,255,255,0.75)';
        p.lineWidth = Math.max(0.7, Math.min(w, h) * 0.0018 * (1 + n));
        p.stroke();
        p.restore();
      }
    }
  },

  /** Two forked bolts, one after the other, each fading like an afterimage. */
  lightning(p, _t, age, seed, w, h, { power, colors }) {
    const u = Math.min(w, h);
    for (let b = 0; b < 2; b++) {
      const at = age - b * 1300;
      if (at < 0 || at > 1500) continue;
      const on = ease('smooth', at / 280);
      const a = Math.min(1, at / 250) * (1 - ease('smooth', (at - 280) / 1220)) * power;
      let x = w * (0.18 + b * 0.5 + noise(seed + b) * 0.16);
      let y = 0;
      const main: Array<[number, number]> = [[x, y]];
      const forks: Array<Array<[number, number]>> = [];
      for (let i = 0; i < 13; i++) {
        x += (noise(seed + b * 60 + i) - 0.5) * u * 0.17;
        y += h * 0.064;
        main.push([x, y]);
        if (i % 4 === 2) {
          const side = noise(seed + b * 60 + i + 30) < 0.5 ? -1 : 1;
          forks.push([[x, y], [x + side * u * 0.07, y + h * 0.045], [x + side * u * 0.09, y + h * 0.1], [x + side * u * 0.17, y + h * 0.14]]);
        }
      }
      const draw = (points: Array<[number, number]>, width: number) => {
        const n = Math.max(2, Math.ceil(points.length * on));
        for (const [grow, color, alpha] of [[7, colors[0], 0.16], [3, colors[0], 0.4], [1, '#ffffff', 0.95]] as const) {
          p.beginPath();
          points.slice(0, n).forEach(([px, py], i) => (i ? p.lineTo(px, py) : p.moveTo(px, py)));
          p.strokeStyle = tint(color, alpha * a);
          p.lineWidth = width * grow;
          p.stroke();
        }
      };
      p.lineCap = 'round';
      p.lineJoin = 'round';
      draw(main, u * 0.0045);
      forks.forEach((f) => draw(f, u * 0.0022));
    }
  },

  /** Rings of light and shade that read as the picture bending. */
  distortion(p, t, _age, seed, w, h, { power }) {
    const u = Math.min(w, h);
    const cx = w * (0.35 + noise(seed) * 0.3);
    const cy = h * (0.3 + noise(seed + 1) * 0.2);
    for (let i = 0; i < 4; i++) {
      const r = clamp01((t - i * 0.12) / 0.64);
      if (r <= 0 || r >= 1) continue;
      const radius = ease('smooth', r) * Math.hypot(w, h) * 0.6;
      const thick = u * 0.05 * (1 - r * 0.4);
      const a = Math.sin(r * Math.PI) * power;
      p.lineWidth = thick;
      p.strokeStyle = `rgba(0,0,0,${0.16 * a})`;
      disc(p, cx, cy, radius + thick * 0.55);
      p.stroke();
      p.strokeStyle = `rgba(255,255,255,${0.2 * a})`;
      disc(p, cx, cy, radius);
      p.stroke();
      p.lineWidth = Math.max(1, u * 0.002);
      p.strokeStyle = `rgba(90,230,255,${0.45 * a})`;
      disc(p, cx - thick * 0.16, cy, radius);
      p.stroke();
      p.strokeStyle = `rgba(255,70,150,${0.45 * a})`;
      disc(p, cx + thick * 0.16, cy, radius);
      p.stroke();
    }
  },

  snow(p, t, age, seed, w, h, { power }) {
    const u = Math.min(w, h);
    p.globalAlpha *= rise(t, 0.12, 0.2);
    p.fillStyle = '#ffffff';
    const n = Math.round(46 + power * 44);
    for (let i = 0; i < n; i++) {
      const near = noise(seed + i);
      const speed = 0.07 + near * 0.12;
      const y = ((noise(seed + i + 200) + (age / 1000) * speed) % 1.05) * h;
      const x = (((noise(seed + i + 400) + Math.sin(age / 1300 + i) * 0.014) % 1) + 1) % 1;
      p.save();
      p.globalAlpha *= 0.35 + near * 0.6;
      disc(p, x * w, y, u * (0.003 + near * near * 0.0105));
      p.fill();
      p.restore();
    }
  },

  fireworks(p, _t, age, seed, w, h, { power, colors }) {
    const u = Math.min(w, h);
    for (let b = 0; b < 5; b++) {
      const at = age - b * 640;
      if (at < 0 || at > 2000) continue;
      const cx = w * (0.14 + ((b * 0.37 + noise(seed + b) * 0.2) % 0.74));
      const top = h * (0.16 + noise(seed + b + 9) * 0.26);
      const color = colors[b % colors.length];
      if (at < 480) {
        const f = ease('smooth', at / 480);
        const y = lerp(h * 0.86, top, f);
        p.strokeStyle = tint(color, 0.8 * (1 - f * 0.4));
        p.lineWidth = u * 0.007;
        p.lineCap = 'round';
        p.beginPath();
        p.moveTo(cx, y);
        p.lineTo(cx, y + u * 0.05 * (1 - f));
        p.stroke();
        continue;
      }
      const f = (at - 480) / 1520;
      const go = 1 - (1 - f) ** 3;
      const n = 26;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * TAU + noise(seed + b * 9 + i) * 0.2;
        const r = u * (0.24 + noise(seed + b * 31 + i) * 0.1) * (i % 2 ? 0.62 : 1) * power * go;
        const x = cx + Math.cos(a) * r;
        const y = top + Math.sin(a) * r + f * f * u * 0.09;
        p.strokeStyle = tint(i % 3 ? color : '#ffffff', clamp01((at - 480) / 260) * (1 - f));
        p.lineWidth = u * 0.0085 * (1 - f * 0.5);
        p.lineCap = 'round';
        p.beginPath();
        p.moveTo(x, y);
        p.lineTo(x - Math.cos(a) * r * 0.34 * (1 - f), y - Math.sin(a) * r * 0.34 * (1 - f));
        p.stroke();
      }
    }
  },

  emotes(p, _t, age, seed, w, h, { power, colors }) {
    const u = Math.min(w, h);
    const n = Math.round(12 + power * 14);
    for (let i = 0; i < n; i++) {
      const f = clamp01((age - noise(seed + i) * 1500) / 2600);
      if (f <= 0 || f >= 1) continue;
      const size = u * (0.045 + noise(seed + i + 60) * 0.045);
      const x = w * (0.06 + noise(seed + i + 20) * 0.88) + Math.sin(f * 6 + i) * size * 0.5;
      const y = lerp(h * 0.9, h * (0.1 + noise(seed + i + 40) * 0.3), ease('smooth', f * 0.8));
      p.save();
      p.globalAlpha *= f < 0.1 ? f * 10 : 1 - ease('smooth', (f - 0.6) / 0.4);
      p.translate(x, y);
      p.rotate(Math.sin(f * 7 + i) * 0.22);
      const pop = f < 0.12 ? ease('spring', f / 0.12) : 1;
      p.scale(pop, pop);
      emote(p, i % 4, size, colors[i % colors.length]);
      p.restore();
    }
  },

  /** Two beams swing in and meet; everything outside the pool of light dims. */
  spotlight(p, t, _age, seed, w, h, { power, target }) {
    const on = rise(t, 0.24, 0.26);
    const cx = target.x + target.w / 2;
    const cy = target.y + target.h / 2;
    const r = Math.max(target.w, target.h) * 0.72;
    const far = Math.hypot(w, h);
    const g = p.createRadialGradient(cx, cy, r * 0.55, cx, cy, Math.max(r * 1.7, r + 1));
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(1, `rgba(4,5,10,${0.66 * power * on})`);
    p.fillStyle = g;
    p.fillRect(0, 0, w, h);
    const settle = ease('smooth', t / 0.34);
    for (const side of [-1, 1]) {
      const x0 = cx + side * w * 0.36;
      const swing = (1 - settle) * side * w * (0.22 + noise(seed) * 0.1);
      const tx = cx + swing;
      p.fillStyle = vertical(p, 0, Math.max(1, cy), [[0, `rgba(255,246,222,${0.3 * on * power})`], [1, 'rgba(255,246,222,0)']]);
      poly(p, [[x0 - far * 0.006, 0], [x0 + far * 0.006, 0], [tx + r * 0.62, cy], [tx - r * 0.62, cy]]);
      p.fill();
    }
  },

  /** Streaks of impact at the edges. The jolt itself moves the overlay, not the video. */
  shake(p, t, _age, seed, w, h, { power }) {
    const cx = w / 2;
    const cy = h * 0.44;
    const a = (1 - t) * 0.5 * power * ease('smooth', t / 0.28);
    for (let i = 0; i < 30; i++) {
      const ang = (i / 30) * TAU + noise(seed + i) * 0.16;
      const c = Math.cos(ang);
      const s = Math.sin(ang);
      const edge = Math.min(Math.abs(c) > 0.001 ? cx / Math.abs(c) : 1e9, Math.abs(s) > 0.001 ? cy / Math.abs(s) : 1e9);
      const inner = edge * (0.76 + noise(seed + i + 40) * 0.16 + t * 0.1);
      const half = 0.008 + noise(seed + i + 80) * 0.012;
      poly(p, [[cx + c * inner, cy + s * inner], [cx + Math.cos(ang - half) * edge * 1.5, cy + Math.sin(ang - half) * edge * 1.5], [cx + Math.cos(ang + half) * edge * 1.5, cy + Math.sin(ang + half) * edge * 1.5]]);
      p.fillStyle = i % 3 ? `rgba(255,255,255,${a})` : `rgba(0,0,0,${a})`;
      p.fill();
    }
  },

  stars(p, _t, age, seed, w, h, { power, colors }) {
    const u = Math.min(w, h);
    for (let i = 0; i < 9; i++) {
      const f = clamp01((age - i * 270 - noise(seed + i) * 160) / 1100);
      if (f <= 0 || f >= 1) continue;
      const go = ease('smooth', f);
      const x = w * (0.1 + noise(seed + i + 20)) - go * w * 0.42;
      const y = h * (noise(seed + i + 40) * 0.34) + go * h * 0.32;
      const len = u * (0.16 + noise(seed + i + 60) * 0.18) * power * Math.sin(f * Math.PI);
      if (len < 1) continue;
      p.save();
      p.translate(x, y);
      p.rotate(Math.PI - Math.atan2(h * 0.32, w * 0.42));
      const a = Math.sin(f * Math.PI);
      const thick = u * 0.0065;
      p.rotate(Math.PI);
      p.fillStyle = horizontal(p, 0, len, [[0, tint('#ffffff', a)], [0.2, tint(colors[i % colors.length], a * 0.8)], [1, tint(colors[i % colors.length], 0)]]);
      poly(p, [[0, -thick], [len, 0], [0, thick]]);
      p.fill();
      star(p, 0, 0, thick * 3.4, 4, 0.3);
      p.fillStyle = tint('#ffffff', a);
      p.fill();
      p.restore();
    }
  },
};

export function star(p: Pen, cx: number, cy: number, r: number, points = 5, inner = 0.46) {
  poly(p, Array.from({ length: points * 2 }, (_, i) => {
    const a = (i / (points * 2)) * TAU - Math.PI / 2;
    const q = i % 2 ? r * inner : r;
    return [cx + Math.cos(a) * q, cy + Math.sin(a) * q] as [number, number];
  }));
}

/** Four small characters of our own, so they look the same on every device. */
function emote(p: Pen, kind: number, size: number, color: string) {
  const r = size / 2;
  p.lineWidth = size * 0.07;
  p.lineCap = 'round';
  p.lineJoin = 'round';
  p.strokeStyle = 'rgba(20,14,26,0.85)';
  if (kind === 0) {
    p.beginPath();
    p.moveTo(0, r * 0.9);
    p.quadraticCurveTo(-r * 1.3, 0, -r * 0.9, -r * 0.5);
    p.quadraticCurveTo(-r * 0.42, -r * 1.1, 0, -r * 0.36);
    p.quadraticCurveTo(r * 0.42, -r * 1.1, r * 0.9, -r * 0.5);
    p.quadraticCurveTo(r * 1.3, 0, 0, r * 0.9);
    p.closePath();
    p.fillStyle = '#ff4f7b';
  } else if (kind === 1) {
    star(p, 0, 0, r, 5, 0.52);
    p.fillStyle = '#ffd23f';
  } else if (kind === 2) {
    p.beginPath();
    p.moveTo(0, -r);
    p.quadraticCurveTo(r * 1.15, -r * 0.1, r * 0.66, r * 0.62);
    p.quadraticCurveTo(0, r * 1.25, -r * 0.66, r * 0.62);
    p.quadraticCurveTo(-r, r * 0.05, -r * 0.3, -r * 0.24);
    p.quadraticCurveTo(-r * 0.08, -r * 0.56, 0, -r);
    p.closePath();
    p.fillStyle = '#ff8a1f';
  } else {
    disc(p, 0, 0, r * 0.94);
    p.fillStyle = color === '#050505' || color === '#111111' ? '#7ce0ff' : color;
  }
  p.fill();
  p.stroke();
  // Every one of them has a face.
  p.fillStyle = 'rgba(20,14,26,0.9)';
  for (const side of [-1, 1]) {
    disc(p, side * r * 0.27, -r * 0.02, r * 0.09);
    p.fill();
  }
  p.lineWidth = size * 0.05;
  p.beginPath();
  p.arc(0, r * 0.1, r * 0.24, 0.15 * Math.PI, 0.85 * Math.PI);
  p.stroke();
}

/** How far the overlay is knocked, as a share of its size. Never more than 1.2%. */
export function jolt(age: number, seed: number, power: number): { dx: number; dy: number } {
  const t = age / EFFECT_MS.shake;
  if (t < 0 || t >= 1) return { dx: 0, dy: 0 };
  const a = 0.012 * Math.min(1, power) * (1 - t) ** 2;
  return { dx: Math.sin(age / 34 + seed) * a, dy: Math.cos(age / 41 + seed * 2) * a };
}
