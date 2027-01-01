/** Everything on an overlay that is not an alert, drawn from plain facts. */
import { applyPose, face, figureColor, overPicture } from './alerts';
import type { Style } from './config';
import type { RoomUser } from './feed';
import type { Kit } from './kit';
import { ease } from './motion';
import { badge, bar, content, plate, unitOf } from './packs';
import {
  TAU,
  clamp,
  clamp01,
  contain,
  disc,
  drawFigure,
  drawText,
  figureWidth,
  glow,
  hash,
  horizontal,
  lerp,
  mix,
  noGlow,
  noise,
  poly,
  roundRect,
  textWidth,
  tint,
  vertical,
  type Box,
} from './pen';

const plated = (k: Kit, s: Style, b: Box): Box => {
  plate(k.p, s.skin, b, { solid: s.plate, t: k.drift });
  return content(s.skin.id, b);
};
const caps = (s: Style, v: string) => (s.skin.upper ? v.toLocaleUpperCase() : v);
/** Colour that reads on the plate for figures and leaders. */
const strong = (s: Style) => figureColor(s);

// ─── Goal ────────────────────────────────────────────────────────────────────

export interface GoalFacts {
  title: string;
  /** The value being shown, already gliding. */
  value: number;
  target: number;
  unit: string;
  /** Milliseconds since the target was reached, or -1. */
  reachedAge: number;
}

export function paintGoal(k: Kit, s: Style, b: Box, g: GoalFacts) {
  const { p } = k;
  const { skin } = s;
  const c = plated(k, s, b);
  const u = unitOf(b);
  const share = clamp01(g.value / Math.max(1, g.target));
  const slim = c.w / c.h > 9;
  const now = k.money(Math.floor(g.value));
  const goal = `/ ${k.money(g.target)}${g.unit ? ` ${g.unit}` : ''}`;
  const px = (slim ? c.h * 0.56 : Math.min(c.h * 0.34, c.w * 0.09)) * skin.size;
  const barH = slim ? c.h * 0.16 : Math.min(c.h * 0.26, u * 0.2);
  const textY = slim ? c.y + c.h * 0.36 : c.y + (c.h - barH) * 0.44;
  const big = { font: skin.display, px, color: strong(s), align: 'right' as const };
  const small = { font: skin.body, px: px * 0.56, weight: skin.bodyWeight, color: skin.soft, align: 'right' as const };
  const goalW = Math.min(textWidth(p, goal, small), c.w * 0.34);
  // Room is held for the finished figure, so the title never shifts as it grows.
  const figW = Math.min(figureWidth(p, k.money(Math.max(g.target, Math.floor(g.value))), big), c.w * 0.36);
  overPicture(k, s, u);
  drawText(p, goal, c.x + c.w, textY + px * 0.08, goalW, small);
  drawFigure(p, now, c.x + c.w - goalW - px * 0.2, textY, figW, big);
  drawText(p, caps(s, g.title), c.x, textY, c.w - goalW - figW - px * 0.5, { font: skin.display, px: px * 0.86, color: skin.ink, track: skin.track });
  noGlow(p);
  const track = { x: c.x, y: c.y + c.h - barH, w: c.w, h: barH };
  bar(p, skin, track, share, { solid: s.plate, t: k.drift }, [0.25, 0.5, 0.75], skin.accent);
  if (g.reachedAge >= 0 && g.reachedAge < 2400 && !k.reduced) {
    const at = g.reachedAge / 2400;
    const x = c.x + c.w * at * 1.2;
    p.save();
    p.beginPath();
    p.rect(track.x, track.y, track.w, track.h);
    p.clip();
    p.fillStyle = horizontal(p, x - u, x, [[0, 'rgba(255,255,255,0)'], [1, 'rgba(255,255,255,0.7)']]);
    p.fillRect(x - u, track.y, u, track.h);
    p.restore();
    k.burst(s, b, g.reachedAge, 3);
  }
}

// ─── Rankings ────────────────────────────────────────────────────────────────

export interface RankRow {
  key: string;
  user: RoomUser;
  value: string;
  /** Where the row is drawn, in places from the top. Part-way while it overtakes. */
  place: number;
  rank: number;
  /** Milliseconds since it moved up, or -1. */
  rose: number;
}

/** Where the rows of a ranking sit, for the buttons laid over them. */
export function rankingRows(id: Style['skin']['id'], b: Box, count: number, hasTitle: boolean): Box[] {
  const c = content(id, b);
  const head = hasTitle ? Math.min(c.h * 0.16, c.w * 0.13) : 0;
  const podium = usesPodium(c, count);
  const top = c.y + head + (podium ? (c.h - head) * 0.52 : 0);
  if (!podium) {
    const h = (c.y + c.h - top) / Math.max(1, count);
    return Array.from({ length: count }, (_, i) => ({ x: c.x, y: top + i * h, w: c.w, h }));
  }
  const col = c.w / 3;
  const y = c.y + head;
  const rest = count - 3;
  const h = rest > 0 ? (c.y + c.h - top) / rest : 0;
  return Array.from({ length: count }, (_, i) =>
    i < 3 ? { x: c.x + col * [1, 0, 2][i], y, w: col, h: rest > 0 ? (c.h - head) * 0.5 : c.h - head } : { x: c.x, y: top + (i - 3) * h, w: c.w, h },
  );
}

const usesPodium = (c: Box, count: number) => count >= 3 && c.h > c.w * (count > 3 ? 0.95 : 0.52);

export function paintRanking(k: Kit, s: Style, b: Box, title: string, rows: RankRow[], slots: number) {
  const { p } = k;
  const { skin } = s;
  const c = plated(k, s, b);
  const u = unitOf(b);
  const head = title ? Math.min(c.h * 0.16, c.w * 0.13) : 0;
  overPicture(k, s, u);
  if (title) drawText(p, caps(s, title), c.x, c.y + head * 0.4, c.w, { font: skin.display, px: head * 0.56 * skin.size, color: strong(s), track: skin.track });
  noGlow(p);
  if (!rows.length) {
    drawText(p, k.t('liveOverlay.fx.firstSpot'), c.x + c.w / 2, c.y + head + (c.h - head) / 2, c.w, { font: skin.body, px: Math.min(c.h * 0.1, c.w * 0.07), weight: skin.bodyWeight, color: skin.soft, align: 'center' });
    return;
  }
  const count = Math.max(rows.length, Math.min(slots, 3));
  const cells = rankingRows(skin.id, b, count, !!title);
  const podium = usesPodium(c, count);
  p.save();
  p.beginPath();
  p.rect(c.x - u * 0.1, c.y + head * 0.8, c.w + u * 0.2, c.h - head * 0.8 + u * 0.1);
  p.clip();
  // Rows on their way up are drawn last, so they pass in front.
  for (const row of [...rows].sort((x, y) => (x.rose >= 0 ? 1 : 0) - (y.rose >= 0 ? 1 : 0) || y.place - x.place)) {
    const lo = clamp(Math.floor(row.place), 0, count - 1);
    const hi = clamp(Math.ceil(row.place), 0, count - 1);
    const f = row.place - Math.floor(row.place);
    const cell: Box = {
      x: lerp(cells[lo].x, cells[hi].x, f),
      y: lerp(cells[lo].y, cells[hi].y, f),
      w: lerp(cells[lo].w, cells[hi].w, f),
      h: lerp(cells[lo].h, cells[hi].h, f),
    };
    if (row.place > count - 0.5) continue;
    if (podium && row.place < 2.5) stand(k, s, cell, row);
    else runner(k, s, cell, row);
  }
  p.restore();
}

function stand(k: Kit, s: Style, b: Box, r: RankRow) {
  const { p } = k;
  const { skin } = s;
  const blockH = b.h * [0.36, 0.23, 0.14][Math.min(2, r.rank)];
  const y = b.y + b.h - blockH;
  const w = b.w * 0.92;
  const x = b.x + (b.w - w) / 2;
  p.fillStyle = vertical(p, y, y + blockH, [[0, skin.accent], [1, mix(skin.accent, skin.base, 0.55)]]);
  if (skin.id === 'nightclub' || skin.id === 'chrome') roundRect(p, x, y, w, blockH + b.h * 0.1, w * 0.1);
  else poly(p, [[x, y], [x + w, y], [x + w, y + blockH], [x, y + blockH]]);
  p.fill();
  drawText(p, String(r.rank + 1), b.x + b.w / 2, y + blockH / 2, w, { font: skin.display, px: Math.min(blockH * 0.7, w * 0.4) * skin.size, color: skin.onAccent, align: 'center' });
  const textPx = Math.min(b.h * 0.1, b.w * 0.17);
  const size = Math.min(b.w * 0.6, y - b.y - textPx * 2.7);
  const fy = y - textPx * 2.6 - size / 2;
  if (size > 4) {
    if (r.rank === 0) crown(k, b.x + b.w / 2, fy - size * 0.52, size * 0.5);
    face(k, s, r.user, b.x + b.w / 2, fy, size * 0.94);
  }
  overPicture(k, s, textPx * 4);
  drawText(p, caps(s, k.name(r.user)), b.x + b.w / 2, y - textPx * 1.8, b.w * 0.94, { font: skin.body, px: textPx * 0.92, weight: skin.bodyWeight, color: skin.ink, align: 'center', shrink: 0.75 });
  drawFigure(p, r.value, b.x + b.w / 2, y - textPx * 0.7, b.w * 0.9, { font: skin.display, px: textPx * skin.size, color: strong(s), align: 'center' });
  noGlow(p);
}

export function crown(k: Kit, cx: number, base: number, w: number) {
  const { p } = k;
  const h = w * 0.55;
  poly(p, [[cx - w / 2, base - h], [cx - w * 0.24, base - h * 0.45], [cx, base - h * 1.15], [cx + w * 0.24, base - h * 0.45], [cx + w / 2, base - h], [cx + w * 0.4, base], [cx - w * 0.4, base]]);
  p.fillStyle = '#f7c843';
  p.fill();
  p.strokeStyle = 'rgba(60,36,0,0.6)';
  p.lineWidth = Math.max(1, w * 0.03);
  p.stroke();
}

function runner(k: Kit, s: Style, b: Box, r: RankRow) {
  const { p } = k;
  const { skin } = s;
  const h = Math.min(b.h, b.w * 0.2);
  const cy = b.y + b.h / 2;
  if (r.rose >= 0 && r.rose < 1600 && !k.reduced) {
    const a = 1 - r.rose / 1600;
    p.fillStyle = horizontal(p, b.x, b.x + b.w, [[0, tint(skin.accent, 0.5 * a)], [1, tint(skin.accent, 0)]]);
    p.fillRect(b.x, cy - h * 0.46, b.w, h * 0.92);
  }
  const mark = h * 0.56;
  badge(p, skin, b.x + mark / 2, cy, mark, r.rank === 0 ? skin.accent : tint(skin.accent, 0.3));
  drawText(p, String(r.rank + 1), b.x + mark / 2, cy, mark * 0.8, { font: skin.display, px: mark * 0.52 * skin.size, color: r.rank === 0 ? skin.onAccent : skin.ink, align: 'center' });
  const size = h * 0.72;
  face(k, s, r.user, b.x + mark + h * 0.2 + size / 2, cy, size);
  const x = b.x + mark + size + h * 0.4;
  const st = { font: skin.display, px: h * 0.4 * skin.size, color: strong(s), align: 'right' as const };
  const vw = Math.min(figureWidth(p, r.value, st), b.w * 0.36);
  overPicture(k, s, h * 2);
  drawFigure(p, r.value, b.x + b.w, cy, vw, st);
  drawText(p, k.name(r.user), x, cy, b.x + b.w - vw - h * 0.2 - x, { font: skin.body, px: h * 0.36, weight: skin.bodyWeight, color: skin.ink, shrink: 0.8 });
  noGlow(p);
}

// ─── Small counters ──────────────────────────────────────────────────────────

/** An icon drawn from strokes, so it takes the pack's colour and any size. */
export function icon(k: Kit, name: 'eye' | 'heart' | 'clock' | 'flame' | 'plus', cx: number, cy: number, size: number, color: string, turn = 0) {
  const { p } = k;
  const r = size / 2;
  p.save();
  p.strokeStyle = color;
  p.fillStyle = color;
  p.lineWidth = Math.max(1, size * 0.1);
  p.lineCap = 'round';
  p.lineJoin = 'round';
  if (name === 'eye') {
    p.beginPath();
    p.moveTo(cx - r, cy);
    p.quadraticCurveTo(cx, cy - r * 1.25, cx + r, cy);
    p.quadraticCurveTo(cx, cy + r * 1.25, cx - r, cy);
    p.closePath();
    p.stroke();
    disc(p, cx, cy, r * 0.3);
    p.fill();
  } else if (name === 'heart') {
    heart(k, cx, cy, size, color);
  } else if (name === 'clock') {
    disc(p, cx, cy, r * 0.9);
    p.stroke();
    p.beginPath();
    p.moveTo(cx, cy);
    p.lineTo(cx + Math.sin(turn) * r * 0.62, cy - Math.cos(turn) * r * 0.62);
    p.moveTo(cx, cy);
    p.lineTo(cx, cy - r * 0.38);
    p.stroke();
  } else if (name === 'plus') {
    p.beginPath();
    p.moveTo(cx - r * 0.7, cy);
    p.lineTo(cx + r * 0.7, cy);
    p.moveTo(cx, cy - r * 0.7);
    p.lineTo(cx, cy + r * 0.7);
    p.stroke();
  } else {
    p.beginPath();
    p.moveTo(cx, cy - r);
    p.quadraticCurveTo(cx + r * 1.1, cy - r * 0.05, cx + r * 0.62, cy + r * 0.66);
    p.quadraticCurveTo(cx, cy + r * 1.25, cx - r * 0.62, cy + r * 0.66);
    p.quadraticCurveTo(cx - r * 0.95, cy + r * 0.1, cx - r * 0.25, cy - r * 0.2);
    p.quadraticCurveTo(cx - r * 0.05, cy - r * 0.5, cx, cy - r);
    p.fill();
  }
  p.restore();
}

function heart(k: Kit, cx: number, cy: number, size: number, color: string) {
  const { p } = k;
  const r = size / 2;
  p.beginPath();
  p.moveTo(cx, cy + r * 0.86);
  p.quadraticCurveTo(cx - r * 1.2, cy + r * 0.02, cx - r * 0.86, cy - r * 0.5);
  p.quadraticCurveTo(cx - r * 0.4, cy - r * 1.05, cx, cy - r * 0.38);
  p.quadraticCurveTo(cx + r * 0.4, cy - r * 1.05, cx + r * 0.86, cy - r * 0.5);
  p.quadraticCurveTo(cx + r * 1.2, cy + r * 0.02, cx, cy + r * 0.86);
  p.closePath();
  p.fillStyle = color;
  p.fill();
}

export function paintCount(k: Kit, s: Style, b: Box, value: number, name: 'eye' | 'heart', hearts: Array<{ age: number; seed: number }> = []) {
  const { p } = k;
  const { skin } = s;
  const text = k.count(Math.round(value));
  // The plate is only as wide as the number needs, held for its widest digits.
  const px = Math.min(b.h * 0.46, b.w * 0.28) * skin.size;
  const st = { font: skin.display, px, color: skin.ink };
  const w = figureWidth(p, text, st);
  const mark = b.h * 0.42;
  const u = b.h;
  const pw = Math.min(b.w, Math.max(b.h * 1.7, w + mark + u * 0.98));
  const box = { ...b, w: pw };
  const c = plated(k, s, box);
  const gap = u * 0.16;
  const used = Math.min(c.w, mark + gap + w);
  const x = c.x + (c.w - used) / 2;
  const cy = c.y + c.h / 2;
  overPicture(k, s, u);
  icon(k, name, x + mark / 2, cy, mark, strong(s));
  drawFigure(p, text, x + mark + gap, cy, c.x + c.w - x - mark - gap, st);
  noGlow(p);
  if (k.reduced) return;
  for (const h of hearts) {
    const t = clamp01(h.age / 1700);
    if (t >= 1) continue;
    const r = (n: number) => noise(h.seed * 31 + n);
    p.save();
    p.globalAlpha *= t < 0.1 ? t * 10 : 1 - (t - 0.1) / 0.9;
    const hx = x + mark / 2 + Math.sin(t * 5 + r(1) * TAU) * u * 0.22 + (r(2) - 0.5) * u * 0.7 * t;
    const hy = cy - ease('smooth', t) * u * (0.55 + r(3) * 0.4);
    heart(k, hx, hy, mark * (0.35 + r(4) * 0.35), r(5) < 0.5 ? skin.accent : skin.accent2);
    p.restore();
  }
}

// ─── Clocks ──────────────────────────────────────────────────────────────────

export const clockText = (ms: number): string => {
  const n = Math.max(0, Math.floor(ms / 1000));
  const two = (v: number) => String(v).padStart(2, '0');
  const h = Math.floor(n / 3600);
  return h ? `${h}:${two(Math.floor(n / 60) % 60)}:${two(n % 60)}` : `${two(Math.floor(n / 60))}:${two(n % 60)}`;
};

export interface ClockFacts {
  ms: number;
  label: string;
  over?: string;
  /** Time just added: how much, and how long ago. */
  added?: { seconds: number; age: number } | null;
}

/** How long an added stretch of time takes to fly into the clock. */
export const LAND_MS = 900;

export function paintClock(k: Kit, s: Style, b: Box, f: ClockFacts) {
  const { p } = k;
  const { skin } = s;
  const c = plated(k, s, b);
  const u = unitOf(b);
  const text = clockText(f.ms);
  const r = Math.min(c.h * 0.42, c.w * 0.16);
  const cx = c.x + r;
  const cy = c.y + c.h / 2;
  const turn = ((Math.floor(f.ms / 1000) % 60) / 60) * TAU;
  const part = k.still ? 0 : ((f.ms % 1000) / 1000) * (TAU / 60);
  // The ring sweeps once a minute.
  p.save();
  p.lineWidth = Math.max(1, r * 0.16);
  p.strokeStyle = tint(skin.ink, 0.22);
  disc(p, cx, cy, r * 0.86);
  p.stroke();
  p.beginPath();
  p.arc(cx, cy, r * 0.86, -Math.PI / 2, -Math.PI / 2 + Math.max(0.02, turn + part));
  p.strokeStyle = strong(s);
  p.stroke();
  p.lineCap = 'round';
  p.beginPath();
  p.moveTo(cx, cy);
  p.lineTo(cx + Math.sin(turn + part) * r * 0.56, cy - Math.cos(turn + part) * r * 0.56);
  p.stroke();
  p.restore();
  const x = cx + r + u * 0.16;
  const w = c.x + c.w - x;
  const landed = f.added && f.added.age >= LAND_MS && f.added.age < LAND_MS + 420 && !k.reduced ? 1 + 0.1 * Math.sin(((f.added.age - LAND_MS) / 420) * Math.PI) : 1;
  const label = f.label;
  const px = Math.min(c.h * (label ? 0.54 : 0.7), w * 0.3) * skin.size * landed;
  const top = label ? c.y + c.h * 0.17 : cy;
  overPicture(k, s, u);
  if (label) drawText(p, caps(s, label), x, top, w, { font: skin.body, px: c.h * 0.21, weight: skin.bodyWeight, color: skin.soft });
  const ty = label ? c.y + c.h * 0.66 : cy;
  if (f.over) drawText(p, caps(s, f.over), x, ty, w, { font: skin.display, px, color: skin.ink });
  else drawFigure(p, text, x, ty, w, { font: skin.display, px, color: skin.ink });
  if (f.added && f.added.age >= 0 && f.added.age < LAND_MS + 260) {
    const t = clamp01(f.added.age / LAND_MS);
    const e = ease('soft', t);
    const plus = `+${clockText(f.added.seconds * 1000)}`;
    p.save();
    p.globalAlpha *= k.reduced ? 1 - clamp01((f.added.age - LAND_MS) / 260) : clamp01(t * 5) * (1 - clamp01((f.added.age - LAND_MS) / 260));
    const size = px * lerp(0.95, 0.6, e);
    drawFigure(p, plus, x + w, k.reduced ? c.y + c.h * 0.17 : lerp(c.y + c.h * 0.12, ty, e), w * 0.6, { font: skin.display, px: size, color: strong(s), align: 'right' });
    p.restore();
  }
  noGlow(p);
}

// ─── Lines: activity and chat ────────────────────────────────────────────────

export interface FeedLine {
  key: string;
  user: RoomUser;
  text: string;
  /** Milliseconds since it arrived. */
  age: number;
  /** 0 to 1 once it is on its way out. */
  gone: number;
}

export function paintTimeline(k: Kit, s: Style, b: Box, title: string, lines: FeedLine[], slots: number) {
  const { p } = k;
  const { skin } = s;
  const c = plated(k, s, b);
  const u = unitOf(b);
  const head = title ? Math.min(c.h * 0.17, c.w * 0.12) : 0;
  overPicture(k, s, u);
  if (title) drawText(p, caps(s, title), c.x, c.y + head * 0.4, c.w, { font: skin.display, px: head * 0.56 * skin.size, color: strong(s), track: skin.track });
  noGlow(p);
  const row = (c.h - head) / Math.max(1, slots);
  const h = Math.min(row, c.w * 0.2);
  const size = h * 0.64;
  const railX = c.x + size / 2;
  if (!lines.length) {
    drawText(p, k.t('liveOverlay.fx.waiting'), c.x + c.w / 2, c.y + head + (c.h - head) / 2, c.w, { font: skin.body, px: Math.min(h * 0.4, c.w * 0.07), weight: skin.bodyWeight, color: skin.soft, align: 'center' });
    return;
  }
  p.save();
  p.beginPath();
  p.rect(c.x - u * 0.1, c.y + head * 0.9, c.w + u * 0.2, c.h - head * 0.9 + u * 0.06);
  p.clip();
  const slide = k.reduced ? 0 : 1 - ease('smooth', lines[0].age / 420);
  p.fillStyle = tint(skin.ink, 0.25);
  const shown = Math.min(lines.length, slots);
  p.fillRect(railX - Math.max(0.5, u * 0.006), c.y + head + row * 0.5, Math.max(1, u * 0.012), row * (shown - 1 + slide));
  lines.slice(0, slots + 1).forEach((l, i) => {
    const cy = c.y + head + row * (i + 0.5 - slide);
    const on = i === 0 ? 1 - slide : 1;
    p.save();
    p.globalAlpha *= clamp01(on) * (i >= slots ? slide : 1);
    face(k, s, l.user, railX, cy, size);
    const x = c.x + size + h * 0.22;
    overPicture(k, s, h * 2);
    drawText(p, k.name(l.user), x, cy - h * 0.18, c.x + c.w - x, { font: skin.body, px: h * 0.32, weight: 800, color: skin.ink, shrink: 0.8 });
    drawText(p, l.text, x, cy + h * 0.2, c.x + c.w - x, { font: skin.body, px: h * 0.27, weight: 600, color: skin.soft, shrink: 0.85 });
    noGlow(p);
    p.restore();
  });
  p.restore();
}

export function paintChat(k: Kit, s: Style, b: Box, lines: FeedLine[], slots: number, avatars: boolean) {
  const { p } = k;
  const { skin } = s;
  const row = b.h / Math.max(1, slots);
  const h = Math.min(row, b.w * 0.16);
  const newest = lines[lines.length - 1];
  const slide = newest && !k.reduced ? 1 - ease('smooth', newest.age / 320) : 0;
  p.save();
  p.beginPath();
  p.rect(b.x, b.y, b.w, b.h);
  p.clip();
  lines.slice(-slots - 1).forEach((l, i, all) => {
    const back = all.length - 1 - i;
    const y = b.y + b.h - row * (back + 1 - slide) + (row - h) / 2;
    // Older lines fade towards the top of the box, and each one goes when its time is up.
    const depth = clamp01((y + h - b.y) / (row * 1.2));
    p.save();
    p.globalAlpha *= depth * (1 - l.gone);
    const name = k.name(l.user);
    const px = h * 0.42;
    const nameSt = { font: skin.body, px, weight: 800, color: strong(s), shrink: 0.9 };
    const textSt = { font: skin.body, px, weight: 600, color: skin.ink, shrink: 0.9 };
    const pad = h * 0.34;
    const pic = avatars ? h * 0.66 : 0;
    const nameW = Math.min(textWidth(p, name, nameSt), b.w * 0.36);
    const want = pad * 2 + pic + (pic ? h * 0.18 : 0) + nameW + h * 0.2 + textWidth(p, l.text, textSt);
    const w = Math.min(b.w, want);
    const bubble = { x: b.x, y: y + h * 0.05, w, h: h * 0.9 };
    if (s.plate > 0) {
      if (skin.id === 'sports' || skin.id === 'blackout' || skin.id === 'editorial' || skin.id === 'arcade' || skin.id === 'cyberpunk') poly(p, [[bubble.x, bubble.y], [bubble.x + w, bubble.y], [bubble.x + w - (skin.id === 'sports' ? h * 0.2 : 0), bubble.y + bubble.h], [bubble.x, bubble.y + bubble.h]]);
      else roundRect(p, bubble.x, bubble.y, w, bubble.h, bubble.h * 0.34);
      p.fillStyle = tint(skin.base, s.plate * 0.9);
      p.fill();
    }
    let x = bubble.x + pad;
    const cy = y + h / 2;
    if (pic) {
      face(k, s, l.user, x + pic / 2, cy, pic);
      x += pic + h * 0.18;
    }
    overPicture(k, s, h * 2);
    drawText(p, name, x, cy, nameW, nameSt);
    x += nameW + h * 0.2;
    drawText(p, l.text, x, cy, bubble.x + w - pad - x + 1, textSt);
    noGlow(p);
    p.restore();
  });
  p.restore();
}

// ─── Words on the picture ────────────────────────────────────────────────────

export function paintLowerThird(k: Kit, s: Style, b: Box, title: string, sub: string, plain: boolean, shownFor: number) {
  const { p } = k;
  const { skin } = s;
  if (!title && !sub) return;
  p.save();
  const t = clamp01(shownFor / s.enterMs);
  if (applyPose(p, b, s, t, false, k.reduced)) {
    const u = unitOf(b);
    const c = plain ? b : plated(k, s, b);
    const px = Math.min(c.h * (sub ? 0.5 : 0.66), u * 0.62) * skin.size;
    const subPx = Math.min(c.h * 0.24, u * 0.24);
    const total = px * 0.9 + (sub ? subPx * 1.5 : 0);
    const y = c.y + (c.h - total) / 2;
    if (plain || s.plate < 0.35) glow(p, 'rgba(0,0,0,0.75)', u * 0.12);
    const titleColor = plain && skin.ink === '#0c0c0e' ? '#ffffff' : plain && (skin.id === 'cyberpunk' || skin.id === 'editorial') ? skin.base : skin.ink;
    drawText(p, caps(s, title), c.x, y + px * 0.45, c.w, { font: skin.display, px, color: titleColor, track: skin.track, shrink: 0.55 });
    if (sub) drawText(p, sub, c.x, y + px * 0.9 + subPx * 0.85, c.w, { font: skin.body, px: subPx, weight: skin.bodyWeight, color: plain ? '#ffffff' : skin.soft });
    noGlow(p);
  }
  p.restore();
}

/** Corner pieces only: the middle of the picture is never covered. */
export function paintFrame(k: Kit, s: Style, b: Box, thickness: number) {
  const { p } = k;
  const { skin } = s;
  const u = Math.min(b.w, b.h);
  const w = clamp(u * thickness * 0.0016, 1, u * 0.05);
  const arm = u * 0.16;
  const m = w * 1.4;
  const t = k.drift;
  p.save();
  for (const [sx, sy, turn] of [[0, 0, 0], [1, 0, 1], [1, 1, 2], [0, 1, 3]] as const) {
    p.save();
    p.translate(b.x + (sx ? b.w - m : m), b.y + (sy ? b.h - m : m));
    p.rotate((turn * Math.PI) / 2);
    p.lineWidth = w;
    p.strokeStyle = skin.accent;
    p.fillStyle = skin.accent;
    switch (skin.id) {
      case 'neon':
        p.lineCap = 'round';
        glow(p, turn % 2 ? skin.accent2 : skin.accent, w * 4);
        p.strokeStyle = turn % 2 ? skin.accent2 : skin.accent;
        p.beginPath();
        p.moveTo(0, arm);
        p.lineTo(0, w * 4);
        p.quadraticCurveTo(0, 0, w * 4, 0);
        p.lineTo(arm * (1.3 + 0.1 * Math.sin(t + turn)), 0);
        p.stroke();
        noGlow(p);
        break;
      case 'gold':
        p.strokeStyle = horizontal(p, 0, arm, [[0, '#fff1c4'], [1, '#a87a34']]);
        for (const o of [0, w * 2.2]) {
          p.lineWidth = o ? w * 0.5 : w;
          p.beginPath();
          p.moveTo(o, arm);
          p.lineTo(o, w * 5);
          p.lineTo(w * 5, w * 5);
          p.lineTo(w * 5, o);
          p.lineTo(arm, o);
          p.stroke();
        }
        break;
      case 'arcade':
        for (let i = 0; i < 6; i++) {
          p.fillStyle = i % 2 ? skin.accent2 : skin.accent;
          p.fillRect(i * w * 2, 0, w * 2, w * 2);
          p.fillRect(0, i * w * 2, w * 2, w * 2);
        }
        break;
      case 'frost':
        for (let i = 0; i < 5; i++) {
          p.fillStyle = `rgba(255,255,255,${0.75 - i * 0.12})`;
          poly(p, [[0, 0], [arm * (0.95 - i * 0.17), 0], [arm * (0.1 + i * 0.07), arm * (0.1 + i * 0.07)], [0, arm * (0.95 - i * 0.17)]]);
          p.fill();
        }
        break;
      case 'cyberpunk':
        poly(p, [[0, 0], [arm, 0], [arm - w * 2, w * 2], [w * 4, w * 2], [w * 2, w * 4], [w * 2, arm], [0, arm + w * 2]]);
        p.fillStyle = skin.base;
        p.fill();
        p.fillStyle = skin.accent2;
        p.fillRect(arm + w, 0, w * 3, w * 2);
        break;
      case 'ink':
        p.strokeStyle = skin.ink;
        p.lineCap = 'round';
        for (let i = 0; i < 4; i++) {
          p.lineWidth = w * (1.6 - i * 0.35);
          p.beginPath();
          p.moveTo(i * w * 1.4, arm * (1 - noise(i + turn * 9) * 0.4));
          p.quadraticCurveTo(0, 0, arm * (1.2 - noise(i + 30 + turn * 9) * 0.4), i * w * 1.4);
          p.stroke();
        }
        break;
      case 'sports':
        poly(p, [[0, 0], [arm * 1.4, 0], [arm * 1.4 - w * 3, w * 3], [0, w * 3]]);
        p.fill();
        poly(p, [[0, w * 4], [arm * 0.7, w * 4], [arm * 0.7 - w * 1.5, w * 5.5], [0, w * 5.5]]);
        p.fillStyle = skin.accent2;
        p.fill();
        break;
      case 'arena':
        poly(p, [[0, 0], [arm * 1.2, 0], [arm, w * 3], [w * 5, w * 3], [w * 3, w * 5], [w * 3, arm], [0, arm * 1.2]]);
        p.fillStyle = vertical(p, 0, arm, [[0, '#e3e9ef'], [0.3, '#5c6570'], [1, '#2a3037']]);
        p.fill();
        p.fillStyle = skin.accent;
        disc(p, w * 2.6, w * 2.6, w);
        p.fill();
        break;
      case 'nightclub':
        for (let i = 0; i < 4; i++) {
          p.beginPath();
          p.arc(0, 0, arm * (0.35 + i * 0.2) + (k.still ? 0 : Math.sin(t * 2 + i) * w), 0, Math.PI / 2);
          p.strokeStyle = tint(mix(skin.accent, skin.accent2, i / 3), 0.95 - i * 0.18);
          p.stroke();
        }
        break;
      case 'chrome':
        p.lineCap = 'round';
        p.lineWidth = w * 1.8;
        p.strokeStyle = horizontal(p, 0, arm, [[0, '#ffffff'], [0.35, '#7d899a'], [0.6, '#f2f7fd'], [1, '#8b97a7']]);
        p.beginPath();
        p.moveTo(w, arm);
        p.quadraticCurveTo(w, w, arm, w);
        p.stroke();
        break;
      case 'editorial':
        p.fillStyle = skin.base;
        p.fillRect(0, 0, arm * 1.2, w * 0.7);
        p.fillRect(0, 0, w * 0.7, arm * 1.2);
        p.fillRect(w * 1.6, w * 1.6, arm * 0.9, w * 0.3);
        p.fillRect(w * 1.6, w * 1.6, w * 0.3, arm * 0.9);
        break;
      default:
        p.fillRect(0, 0, arm, skin.id === 'blackout' ? w * 2.4 : w * 0.7);
        p.fillRect(0, 0, skin.id === 'blackout' ? w * 2.4 : w * 0.7, arm);
    }
    p.restore();
  }
  p.restore();
}

const PAGE_MS = 6000;

/** A long line in as few parts as fit, broken between words. */
export function pagesOf(text: string, fits: (line: string) => boolean): string[] {
  const out: string[] = [];
  for (const word of text.trim().split(/\s+/)) {
    const longer = out.length ? `${out[out.length - 1]} ${word}` : word;
    if (out.length && fits(longer)) out[out.length - 1] = longer;
    else out.push(word);
  }
  return out;
}

export function paintTicker(k: Kit, s: Style, b: Box, text: string, speed: number) {
  const { p } = k;
  const { skin } = s;
  if (!text.trim()) return;
  const c = plated(k, s, b);
  const px = Math.min(c.h * 0.66, b.h * 0.5) * skin.size;
  const st = { font: skin.display, px, color: skin.ink, shrink: 1 };
  const gap = px * 2.2;
  const w = textWidth(p, caps(s, text), st) + gap;
  const cy = c.y + c.h / 2;
  p.save();
  p.beginPath();
  p.rect(c.x, b.y, c.w, b.h);
  p.clip();
  if (k.still) {
    // Held still, it turns its pages instead, so nothing written on it is lost.
    const pages = pagesOf(caps(s, text), (line) => textWidth(p, line, st) <= c.w);
    drawText(p, pages[Math.floor(k.wall / PAGE_MS) % pages.length], c.x, cy, c.w, { ...st, shrink: 0.6 });
  } else {
    const at = ((k.wall / 1000) * speed * b.h) % w;
    overPicture(k, s, b.h);
    for (let x = c.x - at; x < c.x + c.w; x += w) {
      drawText(p, caps(s, text), x, cy, w, st);
      badge(p, skin, x + w - gap / 2, cy, px * 0.3, strong(s));
    }
    noGlow(p);
  }
  p.restore();
}

// ─── Poll ────────────────────────────────────────────────────────────────────

export interface PollFacts {
  question: string;
  options: Array<{ text: string; share: number; percent: number; votes: number }>;
  leaders: ReadonlySet<number>;
  mine: number | null;
  foot: string;
  closed: boolean;
}

/** Where the answers sit, for drawing and for the buttons laid over them. */
export function pollRows(id: Style['skin']['id'], b: Box, count: number): { head: Box; rows: Box[]; foot: Box } {
  const c = content(id, b);
  const head = c.h * (count > 3 ? 0.22 : 0.26);
  const foot = c.h * 0.11;
  const gap = c.h * 0.025;
  const h = (c.h - head - foot - gap * count) / Math.max(1, count);
  return {
    head: { x: c.x, y: c.y, w: c.w, h: head },
    rows: Array.from({ length: count }, (_, i) => ({ x: c.x, y: c.y + head + i * (h + gap), w: c.w, h })),
    foot: { x: c.x, y: c.y + c.h - foot, w: c.w, h: foot },
  };
}

export function paintPoll(k: Kit, s: Style, b: Box, f: PollFacts) {
  const { p } = k;
  const { skin } = s;
  plated(k, s, b);
  const u = unitOf(b);
  const at = pollRows(skin.id, b, f.options.length);
  const qpx = Math.min(at.head.h * 0.42, b.w * 0.085) * skin.size;
  overPicture(k, s, u);
  drawText(p, caps(s, f.question), at.head.x, at.head.y + at.head.h * 0.42, at.head.w, { font: skin.display, px: qpx, color: skin.ink, shrink: 0.55 });
  noGlow(p);
  f.options.forEach((o, i) => {
    const r = at.rows[i];
    const lead = f.leaders.has(i);
    const barH = r.h * 0.28;
    const px = Math.min(r.h * 0.42, b.w * 0.06);
    const pct = `${o.percent}%`;
    const st = { font: skin.display, px: px * skin.size, color: lead ? strong(s) : skin.ink, align: 'right' as const };
    const pw = figureWidth(p, '100%', st);
    const ty = r.y + (r.h - barH) * 0.46;
    const mark = f.mine === i ? px * 0.95 : 0;
    overPicture(k, s, u);
    if (mark) {
      badge(p, skin, r.x + mark / 2, ty, mark);
      p.strokeStyle = skin.onAccent;
      p.lineWidth = Math.max(1, mark * 0.13);
      p.beginPath();
      p.moveTo(r.x + mark * 0.26, ty);
      p.lineTo(r.x + mark * 0.44, ty + mark * 0.17);
      p.lineTo(r.x + mark * 0.74, ty - mark * 0.17);
      p.stroke();
    }
    drawText(p, o.text, r.x + (mark ? mark + px * 0.35 : 0), ty, r.w - pw - px * 0.6 - mark, { font: skin.body, px, weight: 800, color: skin.ink, shrink: 0.75 });
    drawFigure(p, pct, r.x + r.w, ty, pw, st);
    noGlow(p);
    bar(p, skin, { x: r.x, y: r.y + r.h - barH, w: r.w, h: barH }, o.share, { solid: s.plate, t: k.drift }, [], lead ? skin.accent : mix(skin.accent, skin.base, f.closed ? 0.6 : 0.42));
  });
  drawText(p, f.foot, at.foot.x, at.foot.y + at.foot.h * 0.6, at.foot.w, { font: skin.body, px: Math.min(at.foot.h * 0.66, b.w * 0.045), weight: skin.bodyWeight, color: skin.soft });
}

// ─── Wheel ───────────────────────────────────────────────────────────────────

/**
 * The angle a wheel has turned to. It always stops with the middle of the
 * chosen segment under the pointer, whatever it is asked to do on the way.
 */
export function wheelAngle(segments: number, result: number, t: number): number {
  const slice = TAU / segments;
  const stop = -(result + 0.5) * slice;
  const k = clamp01(t);
  return stop - (1 - k) ** 3.2 * TAU * 6;
}

export function paintWheel(k: Kit, s: Style, b: Box, segments: string[], result: number, t: number, who: string) {
  const { p } = k;
  const { skin } = s;
  const foot = b.h * 0.18;
  const r = Math.min(b.w, b.h - foot) * 0.46;
  const cx = b.x + b.w / 2;
  const cy = b.y + (b.h - foot) / 2 + r * 0.05;
  const n = segments.length;
  const slice = TAU / n;
  const turn = wheelAngle(n, result, k.reduced ? 1 : t);
  const done = t >= 1 || k.reduced;
  p.save();
  disc(p, cx, cy, r * 1.06);
  p.fillStyle = skin.id === 'editorial' || skin.id === 'ink' || skin.id === 'cyberpunk' ? skin.ink : vertical(p, cy - r, cy + r, [[0, skin.accent2], [0.5, skin.accent], [1, mix(skin.accent, '#000000', 0.4)]]);
  p.fill();
  for (let i = 0; i < n; i++) {
    const from = turn - Math.PI / 2 + i * slice;
    p.beginPath();
    p.moveTo(cx, cy);
    p.arc(cx, cy, r, from, from + slice);
    p.closePath();
    const alt = n % 2 && i === n - 1 ? 2 : i % 2;
    const fill = [skin.base, mix(skin.base, skin.accent, 0.42), mix(skin.base, skin.accent2, 0.3)][alt];
    p.fillStyle = done && i === result ? skin.accent : fill;
    p.fill();
    p.strokeStyle = tint(skin.ink, 0.35);
    p.lineWidth = Math.max(1, r * 0.008);
    p.stroke();
    p.save();
    p.translate(cx, cy);
    p.rotate(from + slice / 2);
    const px = Math.min(r * 0.13, r * slice * 0.36);
    drawText(p, segments[i], r * 0.92, 0, r * 0.62, { font: skin.body, px, weight: 800, color: done && i === result ? skin.onAccent : skin.ink, align: 'right', shrink: 0.7 });
    p.restore();
  }
  badge(p, skin, cx, cy, r * 0.34, skin.accent);
  // The pointer flicks as each edge passes under it.
  const edge = Math.abs((((turn / slice) % 1) + 1) % 1);
  const flick = done ? 0 : Math.max(0, 0.3 - edge) * 1.1;
  p.save();
  p.translate(cx, cy - r * 1.1);
  p.rotate(-flick);
  poly(p, [[-r * 0.075, -r * 0.05], [r * 0.075, -r * 0.05], [0, r * 0.17]]);
  p.fillStyle = skin.id === 'cyberpunk' || skin.id === 'ink' ? skin.accent2 : '#ffffff';
  p.fill();
  p.strokeStyle = 'rgba(0,0,0,0.6)';
  p.lineWidth = Math.max(1, r * 0.015);
  p.stroke();
  p.restore();
  if (done) {
    const strip = { x: b.x + b.w * 0.06, y: b.y + b.h - foot, w: b.w * 0.88, h: foot * 0.96 };
    const c = plated(k, s, strip);
    drawText(p, caps(s, k.t('liveOverlay.wheelLanded', { name: who, result: segments[result] })), c.x + c.w / 2, c.y + c.h / 2, c.w, { font: skin.display, px: Math.min(c.h * 0.62, b.w * 0.07) * skin.size, color: skin.ink, align: 'center', shrink: 0.5 });
  }
  p.restore();
}

// ─── Level ───────────────────────────────────────────────────────────────────

export function paintLevel(k: Kit, s: Style, b: Box, level: number, share: number, streak: string) {
  const { p } = k;
  const { skin } = s;
  const c = plated(k, s, b);
  const u = unitOf(b);
  const tall = c.w < c.h * 1.7;
  const r = Math.min(tall ? c.h * 0.34 : c.h * 0.5, c.w * (tall ? 0.42 : 0.24));
  const cx = tall ? c.x + c.w / 2 : c.x + r;
  const cy = tall ? c.y + r : c.y + c.h / 2;
  p.save();
  p.lineWidth = r * 0.2;
  p.strokeStyle = tint(skin.ink, 0.18);
  disc(p, cx, cy, r * 0.88);
  p.stroke();
  // The ring is cut into tenths, and lit as far as the level has got.
  for (let i = 0; i < 10; i++) {
    const on = clamp01(share * 10 - i);
    if (on <= 0) break;
    const from = -Math.PI / 2 + (i / 10) * TAU + 0.05;
    p.beginPath();
    p.arc(cx, cy, r * 0.88, from, from + (TAU / 10 - 0.1) * on);
    p.strokeStyle = strong(s);
    p.stroke();
  }
  p.restore();
  drawFigure(p, String(level), cx, cy, r * 1.2, { font: skin.display, px: r * 0.86 * skin.size, color: skin.ink, align: 'center' });
  const x = tall ? c.x + c.w / 2 : cx + r + u * 0.16;
  const w = tall ? c.w : c.x + c.w - x;
  const align = tall ? 'center' : 'left';
  const mid = tall ? c.y + r * 2 + (c.h - r * 2) * 0.5 : cy;
  const px = (tall ? (c.h - r * 2) * 0.34 : c.h * 0.34) * skin.size;
  overPicture(k, s, u);
  drawText(p, caps(s, k.t('liveOverlay.level', { level })), x, streak ? mid - px * 0.52 : mid, w, { font: skin.display, px, color: skin.ink, align });
  if (streak) drawText(p, streak, x, mid + px * 0.62, w, { font: skin.body, px: px * 0.66, weight: skin.bodyWeight, color: skin.soft, align });
  noGlow(p);
}

// ─── Jar ─────────────────────────────────────────────────────────────────────

export function paintJar(k: Kit, s: Style, b: Box, title: string, value: number, target: number, drops: Array<{ age: number; seed: number }>) {
  const { p } = k;
  const { skin } = s;
  const capH = Math.min(b.h * 0.24, b.w * 0.46);
  const j = { x: b.x + b.w * 0.12, y: b.y + b.h * 0.05, w: b.w * 0.76, h: b.h - capH - b.h * 0.07 };
  const neck = j.w * 0.12;
  const lid = Math.min(j.h * 0.12, j.w * 0.2);
  const square = skin.id === 'arcade' || skin.id === 'blackout' || skin.id === 'editorial' || skin.id === 'cyberpunk';
  const outline = () => {
    const r = square ? j.w * 0.02 : j.w * 0.2;
    p.beginPath();
    p.moveTo(j.x + neck, j.y + lid);
    p.lineTo(j.x + j.w - neck, j.y + lid);
    p.quadraticCurveTo(j.x + j.w, j.y + lid + r * 0.4, j.x + j.w, j.y + lid + r * 1.2);
    p.lineTo(j.x + j.w, j.y + j.h - r);
    p.quadraticCurveTo(j.x + j.w, j.y + j.h, j.x + j.w - r, j.y + j.h);
    p.lineTo(j.x + r, j.y + j.h);
    p.quadraticCurveTo(j.x, j.y + j.h, j.x, j.y + j.h - r);
    p.lineTo(j.x, j.y + lid + r * 1.2);
    p.quadraticCurveTo(j.x, j.y + lid + r * 0.4, j.x + neck, j.y + lid);
    p.closePath();
  };
  const share = clamp01(value / Math.max(1, target));
  const inner = j.h - lid;
  const top = j.y + j.h - inner * share * 0.96;
  const recent = drops.reduce((m, d) => Math.max(m, 1 - clamp01((d.age - 620) / 1500)), 0);
  const amp = k.reduced ? 0 : j.w * (0.012 + recent * 0.03);
  const t = k.drift;
  p.save();
  outline();
  p.fillStyle = tint(skin.id === 'editorial' || skin.id === 'ink' ? '#ffffff' : skin.base, 0.42);
  p.fill();
  p.save();
  p.clip();
  if (share > 0) {
    const wave = (phase: number, lift: number, fill: unknown) => {
      p.beginPath();
      p.moveTo(j.x, j.y + j.h + 2);
      for (let i = 0; i <= 12; i++) p.lineTo(j.x + (j.w * i) / 12, top - lift + Math.sin((i / 12) * TAU * 1.5 + t * 2.4 + phase) * amp);
      p.lineTo(j.x + j.w, j.y + j.h + 2);
      p.closePath();
      p.fillStyle = fill;
      p.fill();
    };
    wave(2, amp * 0.8, tint(mix(skin.accent, '#ffffff', 0.35), 0.55));
    wave(0, 0, vertical(p, top, j.y + j.h, [[0, mix(skin.accent, '#ffffff', 0.18)], [1, mix(skin.accent, '#000000', 0.3)]]));
  }
  if (!k.reduced) {
    for (const d of drops) {
      const fall = clamp01(d.age / 620);
      const x = j.x + j.w * (0.28 + noise(d.seed) * 0.44);
      if (fall < 1) coin(k, x, lerp(j.y - j.w * 0.05, Math.min(top, j.y + j.h - j.w * 0.1), fall * fall), j.w * 0.17, d.age / 90);
      else if (d.age < 1400) {
        const ring = (d.age - 620) / 780;
        p.strokeStyle = `rgba(255,255,255,${0.7 * (1 - ring)})`;
        p.lineWidth = Math.max(1, j.w * 0.012);
        p.save();
        p.translate(x, top);
        p.scale(1, 0.28);
        disc(p, 0, 0, j.w * 0.3 * ring);
        p.stroke();
        p.restore();
      }
    }
  }
  p.fillStyle = 'rgba(255,255,255,0.22)';
  p.fillRect(j.x + j.w * 0.1, j.y + lid + inner * 0.12, j.w * 0.07, inner * 0.66);
  p.restore();
  outline();
  p.strokeStyle = skin.id === 'editorial' || skin.id === 'ink' ? skin.ink : tint('#ffffff', 0.85);
  p.lineWidth = Math.max(1, j.w * 0.028);
  p.stroke();
  if (skin.id === 'neon') {
    glow(p, skin.accent, j.w * 0.12);
    p.strokeStyle = skin.accent;
    p.stroke();
    noGlow(p);
  }
  if (square) poly(p, [[j.x + neck * 0.7, j.y], [j.x + j.w - neck * 0.7, j.y], [j.x + j.w - neck * 0.7, j.y + lid], [j.x + neck * 0.7, j.y + lid]]);
  else roundRect(p, j.x + neck * 0.7, j.y, j.w - neck * 1.4, lid, lid * 0.4);
  p.fillStyle = strong(s);
  p.fill();
  p.restore();
  const cap = { x: b.x, y: b.y + b.h - capH, w: b.w, h: capH };
  const c = plated(k, s, cap);
  overPicture(k, s, capH);
  drawText(p, caps(s, title), c.x + c.w / 2, c.y + c.h * 0.26, c.w, { font: skin.body, px: Math.min(c.h * 0.32, b.w * 0.12), weight: skin.bodyWeight, color: skin.soft, align: 'center' });
  drawFigure(p, k.money(Math.floor(value)), c.x + c.w / 2, c.y + c.h * 0.7, c.w, { font: skin.display, px: Math.min(c.h * 0.48, b.w * 0.17) * skin.size, color: skin.ink, align: 'center' });
  noGlow(p);
}

function coin(k: Kit, x: number, y: number, size: number, spin: number) {
  const { p } = k;
  p.save();
  p.translate(x, y);
  p.scale(Math.max(0.12, Math.abs(Math.cos(spin))), 1);
  disc(p, 0, 0, size / 2);
  p.fillStyle = '#e0a11b';
  p.fill();
  disc(p, 0, 0, size * 0.38);
  p.fillStyle = '#ffd75e';
  p.fill();
  p.restore();
}

// ─── Hype train ──────────────────────────────────────────────────────────────

export interface HypeFacts {
  level: number;
  share: number;
  left: string;
  /** Milliseconds since the last level was finished, or -1. */
  upAge: number;
  title: string;
}

export function paintHype(k: Kit, s: Style, b: Box, f: HypeFacts) {
  const { p } = k;
  const { skin } = s;
  const c = plated(k, s, b);
  const u = unitOf(b);
  const size = Math.min(c.h, c.w * 0.16);
  badge(p, skin, c.x + size / 2, c.y + c.h / 2, size);
  const bump = f.upAge >= 0 && f.upAge < 700 && !k.reduced ? 1 + 0.25 * Math.sin((f.upAge / 700) * Math.PI) : 1;
  drawFigure(p, String(f.level), c.x + size / 2, c.y + c.h / 2, size * 0.8, { font: skin.display, px: size * 0.56 * skin.size * bump, color: skin.onAccent, align: 'center' });
  const x = c.x + size + u * 0.16;
  const w = c.x + c.w - x;
  const barH = Math.min(c.h * 0.34, u * 0.26);
  const px = Math.min(c.h * 0.4, u * 0.36) * skin.size;
  const ty = c.y + (c.h - barH) * 0.42;
  const st = { font: skin.display, px, color: strong(s), align: 'right' as const };
  const vw = figureWidth(p, '100%', st);
  overPicture(k, s, u);
  const leftSt = { font: skin.body, px: px * 0.62, weight: skin.bodyWeight, color: skin.soft, align: 'right' as const };
  const lw = f.left ? figureWidth(p, f.left, leftSt) : 0;
  drawFigure(p, `${Math.floor(f.share * 100)}%`, c.x + c.w, ty, vw, st);
  if (f.left) drawFigure(p, f.left, c.x + c.w - vw - px * 0.4, ty, lw, leftSt);
  drawText(p, caps(s, f.title), x, ty, w - vw - lw - px * 0.9, { font: skin.display, px: px * 0.92, color: skin.ink, track: skin.track });
  noGlow(p);
  const track = { x, y: c.y + c.h - barH, w, h: barH };
  bar(p, skin, track, f.share, { solid: s.plate, t: k.drift });
  if (!k.still && f.share > 0) {
    // Lights run along the filled part, faster the fuller it is.
    p.save();
    p.beginPath();
    p.rect(track.x, track.y, track.w * f.share, track.h);
    p.clip();
    const speed = 0.35 + f.share * 0.75;
    for (let i = 0; i < 5; i++) {
      const at = ((k.now / 1000) * speed + i / 5) % 1;
      const lx = track.x + track.w * at;
      const len = track.w * 0.13;
      p.fillStyle = horizontal(p, lx - len, lx, [[0, 'rgba(255,255,255,0)'], [1, 'rgba(255,255,255,0.8)']]);
      p.fillRect(lx - len, track.y + track.h * 0.3, len, track.h * 0.4);
    }
    p.restore();
  }
  if (f.upAge >= 0) k.burst(s, b, f.upAge, f.level);
}

// ─── The creator's own picture ───────────────────────────────────────────────

export function paintMedia(k: Kit, s: Style | null, b: Box, url: string, sheet?: string) {
  const pic = k.media(url, sheet);
  if (!pic) return;
  k.p.save();
  k.p.globalAlpha *= s?.opacity ?? 1;
  contain(k.p, pic, b);
  k.p.restore();
}

export const colourFor = (key: string, colors: readonly string[]) => colors[hash(key) % colors.length];
