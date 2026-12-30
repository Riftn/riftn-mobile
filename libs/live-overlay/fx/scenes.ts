/**
 * Seven scenes. Four cover the picture (starting soon, intermission, be right
 * back, ending) and three make room around it (chat, gameplay, interview).
 *
 * Everything on them is real: the clock counts from when the creator switched,
 * the names are people who are there, and a line with nothing to say is left out.
 */
import { face, figureColor } from './alerts';
import { defaultSetup, type SceneId, type SceneMove, type SceneSetup, type Style } from './config';
import type { RoomUser } from './feed';
import type { Kit } from './kit';
import { ease } from './motion';
import { badge, content, plate, type PackId } from './packs';
import { TAU, clamp01, disc, drawFigure, drawText, figureWidth, fitText, lerp, mix, noise, poly, tint, vertical, wrapText, type Box, type Pen } from './pen';
import { clockText, paintTimeline, type FeedLine } from './widgets';

export const SCENE_MOVE_MS = 760;

/** Scenes that hide the video entirely. */
export const COVERS: ReadonlySet<SceneId> = new Set(['starting', 'intermission', 'brb', 'ending']);

/** Widgets a scene has no room for, or already shows itself. Alerts and polls always get through. */
export function sceneHides(scene: SceneId | null, kind: string): boolean {
  if (!scene) return false;
  if (/_alert$/.test(kind) || kind === 'poll' || kind === 'spin_wheel' || kind === 'media') return false;
  if (COVERS.has(scene)) return true;
  if (scene === 'chat') return kind === 'chat_box' || kind === 'event_feed' || kind === 'frame';
  if (scene === 'gameplay') return kind === 'frame' || kind === 'stream_timer' || kind === 'text';
  return kind === 'frame' || kind === 'text';
}

/** The parts of the frame a scene leaves open for the video. */
export function windows(scene: SceneId, w: number, h: number, names = 2): Box[] {
  const tall = h > w;
  const m = Math.min(w, h) * 0.035;
  if (scene === 'chat') return [tall ? { x: 0, y: 0, w, h: h * 0.6 } : { x: m, y: m, w: w * 0.68 - m, h: h - m * 2 }];
  if (scene === 'gameplay') return [{ x: 0, y: 0, w, h }];
  if (scene === 'interview') {
    const n = Math.max(1, Math.min(4, names));
    const top = h * 0.12;
    const room = { x: m, y: top, w: w - m * 2, h: h * (tall ? 0.76 : 0.74) };
    const cols = tall ? (n > 2 ? 2 : 1) : n > 2 ? (n === 3 ? 3 : 2) : n;
    const rows = Math.ceil(n / cols);
    const cw = (room.w - m * (cols - 1)) / cols;
    const ch = (room.h - m * (rows - 1)) / rows;
    return Array.from({ length: n }, (_, i) => ({ x: room.x + (i % cols) * (cw + m), y: room.y + Math.floor(i / cols) * (ch + m), w: cw, h: ch }));
  }
  return [];
}

export interface SceneFacts {
  setup: SceneSetup | undefined;
  /** Milliseconds since the scene went up, on the server's kind of clock. */
  elapsed: number;
  /** People who arrived while it was up. */
  people: RoomUser[];
  supporters: Array<{ user: RoomUser; total: number }>;
  feed: FeedLine[];
  chat: FeedLine[];
  /** How long the stream has been live, or -1. */
  live: number;
}

export function paintScene(k: Kit, s: Style, id: SceneId, w: number, h: number, f: SceneFacts) {
  const { p } = k;
  const setup = f.setup ?? defaultSetup();
  const open = windows(id, w, h, setup.names.length || 2);
  p.save();
  if (id !== 'gameplay') {
    p.save();
    if (open.length) {
      p.beginPath();
      // Everything but the windows, as separate pieces, so the video under them is never touched.
      for (const b of outside(w, h, open)) p.rect(b.x, b.y, b.w, b.h);
      p.clip();
    }
    backdrop(k, s, w, h, SEED[id], id === 'chat' || id === 'ending');
    p.restore();
  }
  DRAW[id](k, s, w, h, setup, f, open);
  p.restore();
}

const SEED: Record<SceneId, number> = { starting: 3, chat: 11, gameplay: 17, interview: 23, intermission: 31, brb: 41, ending: 53 };

export function outside(w: number, h: number, open: readonly Box[]): Box[] {
  const ys = [...new Set([0, h, ...open.flatMap((b) => [b.y, b.y + b.h])])].sort((a, b) => a - b);
  const out: Box[] = [];
  for (let i = 0; i < ys.length - 1; i++) {
    const top = ys[i];
    const bh = ys[i + 1] - top;
    let x = 0;
    for (const b of open.filter((o) => o.y < top + bh && o.y + o.h > top).sort((a, c) => a.x - c.x)) {
      if (b.x > x) out.push({ x, y: top, w: b.x - x, h: bh });
      x = b.x + b.w;
    }
    if (x < w) out.push({ x, y: top, w: w - x, h: bh });
  }
  return out;
}

/** A ground of its own for each pack, slowly moving. A quiet one keeps clear of the places a list is read. */
function backdrop(k: Kit, s: Style, w: number, h: number, seed: number, quiet: boolean) {
  const { p } = k;
  const { skin } = s;
  const t = k.reduced ? 0 : k.wall / 1000;
  const u = Math.min(w, h);
  const id: PackId = skin.id;
  p.fillStyle = skin.base;
  p.fillRect(0, 0, w, h);
  const pool = (cx: number, cy: number, r: number, color: string, a: number) => {
    const g = p.createRadialGradient(cx, cy, 0, cx, cy, r);
    g.addColorStop(0, tint(color, a));
    g.addColorStop(1, tint(color, 0));
    p.fillStyle = g;
    p.fillRect(0, 0, w, h);
  };
  switch (id) {
    case 'blackout':
      p.fillStyle = skin.accent2;
      if (quiet) p.fillRect(w - u * 0.012, 0, u * 0.012, h);
      else p.fillRect(w * 0.78, h * (0.5 + 0.02 * Math.sin(t * 0.4)) - u * 0.36, w, u * 0.72);
      p.fillStyle = '#ffffff';
      if (!quiet) p.fillRect(0, h - u * 0.03, w * 0.78, u * 0.03);
      break;
    case 'chrome':
      for (let i = 0; i < 6; i++) {
        const y = h * (0.1 + i * 0.17);
        p.beginPath();
        p.moveTo(0, y);
        for (let j = 0; j <= 10; j++) p.lineTo((w * j) / 10, y + Math.sin(j * 0.9 + i + t * 0.35) * u * 0.06);
        p.lineTo(w, y + u * 0.13);
        for (let j = 10; j >= 0; j--) p.lineTo((w * j) / 10, y + u * 0.1 + Math.sin(j * 0.9 + i * 1.3 + t * 0.35) * u * 0.05);
        p.closePath();
        p.fillStyle = vertical(p, y - u * 0.06, y + u * 0.16, [[0, 'rgba(223,232,243,0.30)'], [0.5, 'rgba(70,84,104,0.22)'], [1, 'rgba(143,183,255,0.03)']]);
        p.fill();
      }
      break;
    case 'neon': {
      pool(w * 0.2, h * 0.15, u * 0.9, skin.accent, 0.3);
      pool(w * 0.85, h * 0.7, u * 0.9, skin.accent2, 0.22);
      const horizon = h * 0.66;
      p.lineWidth = Math.max(1, u * 0.0022);
      p.strokeStyle = tint(skin.accent2, 0.5);
      p.beginPath();
      for (let i = -9; i <= 9; i++) {
        p.moveTo(w / 2 + (i * w) / 18, horizon);
        p.lineTo(w / 2 + (i * w) / 4, h);
      }
      for (let i = 0; i < 8; i++) {
        const q = ((i + ((t * 0.25) % 1)) / 8) ** 2.2;
        p.moveTo(0, horizon + (h - horizon) * q);
        p.lineTo(w, horizon + (h - horizon) * q);
      }
      p.stroke();
      break;
    }
    case 'arcade': {
      const q = Math.max(3, Math.round(u / 90));
      for (let i = 0; i < 70; i++) {
        const depth = 1 + Math.floor(noise(seed + i) * 3);
        const x = (noise(seed + i + 100) * w - t * depth * q * 3) % w;
        p.fillStyle = i % 7 === 0 ? skin.accent : i % 5 === 0 ? skin.accent2 : 'rgba(255,255,255,0.7)';
        p.fillRect(Math.round(((x + w) % w) / q) * q, Math.round((noise(seed + i + 200) * h) / q) * q, depth === 3 ? q : q / 2, depth === 3 ? q : q / 2);
      }
      for (let i = 0; i < w / (q * 6); i++) {
        const tall = Math.round(2 + noise(seed + i) * 7) * q * 1.6;
        p.fillStyle = mix(skin.base, '#5b48c8', 0.55);
        p.fillRect(i * q * 6, h - tall, q * 6, tall);
      }
      break;
    }
    case 'gold':
      pool(w / 2, h * 1.05, h * 0.9, skin.accent, 0.22);
      p.strokeStyle = tint(skin.accent, 0.32);
      p.lineWidth = Math.max(1, u * 0.0022);
      for (let i = 0; i < 27; i++) {
        const a = Math.PI + (i / 26) * Math.PI;
        p.beginPath();
        p.moveTo(w / 2 + Math.cos(a) * u * 0.14, h * 1.02 + Math.sin(a) * u * 0.14);
        p.lineTo(w / 2 + Math.cos(a) * Math.hypot(w, h), h * 1.02 + Math.sin(a) * Math.hypot(w, h));
        p.stroke();
      }
      p.strokeStyle = tint(skin.accent, 0.8);
      p.lineWidth = Math.max(1, u * 0.004);
      p.beginPath();
      p.rect(u * 0.04, u * 0.04, w - u * 0.08, h - u * 0.08);
      p.stroke();
      break;
    case 'cyberpunk':
      p.fillStyle = 'rgba(17,17,17,0.09)';
      for (let y = 0; y < h; y += u * 0.022) p.fillRect(0, y, w, u * 0.007);
      if (quiet) break;
      p.fillStyle = '#111111';
      poly(p, [[0, h * 0.86], [w * 0.4, h * 0.86], [w * 0.4 + u * 0.05, h * 0.86 + u * 0.05], [w, h * 0.86 + u * 0.05], [w, h], [0, h]]);
      p.fill();
      p.fillStyle = skin.accent2;
      p.fillRect(((t * 0.05) % 1.2) * w - w * 0.2, h - u * 0.03, w * 0.2, u * 0.012);
      break;
    case 'frost':
      p.fillStyle = vertical(p, 0, h, [[0, '#0a1d30'], [1, '#3a6d93']]);
      p.fillRect(0, 0, w, h);
      for (let i = 0; i < 9; i++) {
        const x = w * (i / 8);
        const top = h * (0.42 + noise(seed + i) * 0.34);
        poly(p, [[x - w * 0.14, h], [x, top], [x + w * 0.05, top + h * 0.12], [x + w * 0.15, h]]);
        p.fillStyle = `rgba(190,228,250,${0.1 + noise(seed + i + 9) * 0.13})`;
        p.fill();
      }
      flakes(p, w, h, t, 40, seed);
      break;
    case 'sports':
      p.fillStyle = vertical(p, 0, h, [[0, '#173a86'], [1, '#050f2a']]);
      p.fillRect(0, 0, w, h);
      for (let i = 0; i < 6; i++) {
        const x = ((((i * 0.21 + t * 0.012) % 1.3) + 1.3) % 1.3) * w - w * 0.15;
        poly(p, [[x + u * 0.36, 0], [x + u * (0.42 + (i % 3) * 0.06), 0], [x + u * ((i % 3) * 0.06 - 0.3), h], [x - u * 0.36, h]]);
        p.fillStyle = i % 3 ? 'rgba(255,255,255,0.05)' : tint(skin.accent, 0.5);
        p.fill();
      }
      break;
    case 'ink':
      p.fillStyle = quiet ? tint(skin.ink, 0.1) : skin.ink;
      for (let i = 0; i < 46; i++) {
        const a = (i / 46) * TAU + noise(seed + i) * 0.08;
        const far = Math.hypot(w, h);
        const half = 0.006 + noise(seed + i + 70) * 0.012;
        const near = u * (0.62 + noise(seed + i + 30) * 0.3);
        poly(p, [[w / 2 + Math.cos(a) * near, h / 2 + Math.sin(a) * near], [w / 2 + Math.cos(a - half) * far, h / 2 + Math.sin(a - half) * far], [w / 2 + Math.cos(a + half) * far, h / 2 + Math.sin(a + half) * far]]);
        p.fill();
      }
      break;
    case 'minimal':
      pool(w * (0.3 + 0.04 * Math.sin(t * 0.2)), h * 0.2, Math.max(w, h) * 0.8, '#3a3a42', 0.7);
      break;
    case 'arena':
      p.fillStyle = vertical(p, 0, h, [[0, '#2b323a'], [1, '#0c0f12']]);
      p.fillRect(0, 0, w, h);
      for (let i = 0; i < 5; i++) {
        const x = w * (0.1 + i * 0.2);
        const lean = Math.sin(t * 0.5 + i * 1.7) * w * 0.07;
        p.fillStyle = vertical(p, 0, h * 0.85, [[0, tint(i % 2 ? skin.accent2 : skin.accent, 0.42)], [1, tint(skin.accent, 0)]]);
        poly(p, [[x - u * 0.012, 0], [x + u * 0.012, 0], [x + lean + u * 0.16, h * 0.85], [x + lean - u * 0.16, h * 0.85]]);
        p.fill();
      }
      break;
    case 'nightclub':
      pool(w * (0.25 + 0.05 * Math.sin(t * 0.5)), h * 0.3, u * 0.95, skin.accent2, 0.5);
      pool(w * (0.8 + 0.05 * Math.cos(t * 0.4)), h * 0.75, u * 0.95, skin.accent, 0.4);
      for (let i = 0; i < (quiet ? 0 : 40); i++) {
        const tall = u * (0.03 + 0.12 * Math.abs(Math.sin(t * 1.4 + i * 0.7) * noise(seed + i)));
        p.fillStyle = tint(mix(skin.accent2, skin.accent, i / 39), 0.75);
        p.fillRect((w * i) / 40, h - tall, (w / 40) * 0.62, tall);
      }
      break;
    default:
      p.fillStyle = skin.ink;
      p.fillRect(u * 0.05, u * 0.05, w - u * 0.1, u * 0.008);
      p.fillRect(u * 0.05, u * 0.066, w - u * 0.1, u * 0.002);
      p.fillStyle = skin.accent;
      p.fillRect(u * 0.05, h - u * 0.058, w * 0.2, u * 0.008);
  }
}

function flakes(p: Pen, w: number, h: number, t: number, n: number, seed: number) {
  p.fillStyle = 'rgba(255,255,255,0.8)';
  for (let i = 0; i < n; i++) {
    const near = noise(seed + i);
    disc(p, ((noise(seed + i + 40) + Math.sin(t * 0.6 + i) * 0.01 + 1) % 1) * w, ((noise(seed + i + 80) + t * (0.02 + near * 0.03)) % 1) * h, Math.min(w, h) * (0.002 + near * 0.004));
    p.fill();
  }
}

type Draw = (k: Kit, s: Style, w: number, h: number, setup: SceneSetup, f: SceneFacts, open: Box[]) => void;

/** What stands on this ground: cyberpunk and editorial grounds are light, so their own ink works. */
const big = (k: Kit, s: Style, text: string, x: number, y: number, w: number, px: number, align: 'left' | 'center' | 'right' = 'left', lines = 1): number => {
  const st = { font: s.skin.display, px: px * s.skin.size, color: s.skin.ink, align, track: s.skin.track, shrink: 0.45 } as const;
  const value = s.skin.upper ? text.toLocaleUpperCase() : text;
  if (lines === 1) {
    drawText(k.p, value, x, y, w, st);
    return 1;
  }
  // Fit the longest word first, so nothing is broken in the middle.
  const longest = value.split(/\s+/).reduce((a, b) => (b.length > a.length ? b : a), '');
  const fitted = Math.min(st.px, fitText(k.p, longest, w, { ...st, shrink: 0.3 }).px);
  const rows = wrapText(k.p, value, w, { ...st, px: fitted }, lines);
  rows.forEach((r, i) => drawText(k.p, r, x, y + i * fitted * 1.06, w, { ...st, px: fitted, shrink: 0.8 }));
  return (rows.length * fitted * 1.06) / (px * s.skin.size * 1.06);
};
const small = (k: Kit, s: Style, text: string, x: number, y: number, w: number, px: number, align: 'left' | 'center' | 'right' = 'left', color = s.skin.soft) =>
  drawText(k.p, text, x, y, w, { font: s.skin.body, px, weight: s.skin.bodyWeight, color, align });

const DRAW: Record<SceneId, Draw> = {
  /** The clock is the picture: huge, low and left, with whoever is already here. */
  starting(k, s, w, h, setup, f) {
    const { p } = k;
    const u = Math.min(w, h);
    const m = u * 0.09;
    const tall = h > w;
    const left = setup.minutes * 60_000 - f.elapsed;
    const title = setup.title || k.t('liveOverlay.fx.scene.starting');
    big(k, s, title, m, h * (tall ? 0.24 : 0.2), w * (tall ? 1 : 0.72) - m * 2, u * 0.105, 'left', 2);
    if (setup.subtitle) small(k, s, setup.subtitle, m, h * (tall ? 0.39 : 0.44), w * (tall ? 1 : 0.72) - m * 2, u * 0.038);
    const y = h * (tall ? 0.56 : 0.68);
    const px = Math.min(u * (tall ? 0.24 : 0.32), (w - m * 2) * 0.24) * s.skin.size;
    if (setup.minutes > 0 && left > 0) drawFigure(p, clockText(left + 999), m, y, w * (tall ? 1 : 0.72) - m * 2, { font: s.skin.display, px, color: figureColor(s) });
    else big(k, s, k.t('liveOverlay.fx.scene.anyMoment'), m, y, w * (tall ? 1 : 0.72) - m * 2, u * 0.1);
    faces(k, s, f.people, tall ? m : w - m, h * (tall ? 0.76 : 0.88), u * 0.1, tall ? 'left' : 'right');
  },

  /** The video on one side, the conversation on the other. */
  chat(k, s, w, h, setup, f, [win]) {
    const u = Math.min(w, h);
    const m = u * 0.035;
    const tall = h > w;
    const side: Box = tall ? { x: m, y: win.h + m, w: w - m * 2, h: h - win.h - m * 2 } : { x: win.x + win.w + m, y: m, w: w - win.x - win.w - m * 2, h: h - m * 2 };
    const head = tall ? side.h * 0.2 : side.h * 0.16;
    big(k, s, setup.title || k.t('liveOverlay.fx.scene.chat'), side.x, side.y + head * 0.36, side.w, u * 0.058);
    if (setup.subtitle) small(k, s, setup.subtitle, side.x, side.y + head * 0.78, side.w, u * 0.026);
    const body = { x: side.x, y: side.y + head, w: side.w, h: side.h - head };
    if (f.chat.length) paintMessages(k, s, body, f.chat, u * (tall ? 0.036 : 0.03));
    else small(k, s, k.t('liveOverlay.fx.scene.sayHi'), body.x, body.y + body.h / 2, body.w, u * 0.032);
  },

  /** Almost nothing: a tab at the top with what is on, and a hairline that ties the corners together. */
  gameplay(k, s, w, h, setup, f) {
    const { p } = k;
    const u = Math.min(w, h);
    const m = u * 0.03;
    const tabH = u * 0.075;
    const title = setup.title || k.t('liveOverlay.fx.scene.gameplay');
    const time = f.live >= 0 ? clockText(f.live) : '';
    const st = { font: s.skin.display, px: tabH * 0.42 * s.skin.size, color: s.skin.ink };
    const tw = time ? figureWidth(p, time, st) : 0;
    const inner = Math.min(w * 0.5, fitText(p, title, w * 0.36, { ...st, shrink: 0.6 }).width + tw + tabH * 2);
    const box = { x: (w - inner) / 2, y: m, w: inner, h: tabH };
    plate(p, s.skin, box, { solid: Math.max(s.plate, 0.7), t: k.reduced ? 0 : k.now / 1000 });
    const c = content(s.skin.id, box);
    drawText(p, s.skin.upper ? title.toLocaleUpperCase() : title, c.x, c.y + c.h / 2, c.w - tw - tabH * 0.3, { ...st, shrink: 0.5 });
    if (time) drawFigure(p, time, c.x + c.w, c.y + c.h / 2, tw, { ...st, color: figureColor(s), align: 'right' });
    if (setup.subtitle) {
      const b = { x: m, y: h - m - tabH * 2.1, w: Math.min(w * 0.34, u * 0.8), h: tabH * 0.86 };
      plate(p, s.skin, b, { solid: Math.max(s.plate, 0.7), t: 0 });
      const d = content(s.skin.id, b);
      small(k, s, setup.subtitle, d.x, d.y + d.h / 2, d.w, tabH * 0.32, 'left', s.skin.ink);
    }
    p.strokeStyle = tint(s.skin.accent, 0.8);
    p.lineWidth = Math.max(1, u * 0.003);
    p.beginPath();
    p.moveTo(m, m + tabH);
    p.lineTo(m, m + tabH / 2);
    p.lineTo(box.x - m, m + tabH / 2);
    p.moveTo(box.x + box.w + m, m + tabH / 2);
    p.lineTo(w - m, m + tabH / 2);
    p.lineTo(w - m, m + tabH);
    p.stroke();
  },

  /** A window for each person, with a name plate on its lower edge. */
  interview(k, s, w, h, setup, _f, open) {
    const { p } = k;
    const u = Math.min(w, h);
    big(k, s, setup.title || k.t('liveOverlay.fx.scene.interview'), w / 2, h * 0.06, w * 0.84, u * 0.062, 'center');
    open.forEach((b, i) => {
      p.strokeStyle = i % 2 ? s.skin.accent2 : s.skin.accent;
      p.lineWidth = Math.max(1.5, u * 0.006);
      p.beginPath();
      p.rect(b.x, b.y, b.w, b.h);
      p.stroke();
      const name = setup.names[i];
      if (!name) return;
      const ph = Math.min(u * 0.095, b.h * 0.2);
      const plateBox = { x: b.x + b.w * 0.07, y: b.y + b.h - ph * 0.62, w: b.w * 0.86, h: ph };
      plate(p, s.skin, plateBox, { solid: Math.max(s.plate, 0.92), t: 0 });
      const c = content(s.skin.id, plateBox);
      drawText(p, s.skin.upper ? name.toLocaleUpperCase() : name, c.x + c.w / 2, c.y + c.h / 2, c.w, { font: s.skin.display, px: c.h * 0.68 * s.skin.size, color: s.skin.ink, align: 'center', shrink: 0.5 });
    });
    if (setup.subtitle) small(k, s, setup.subtitle, w / 2, h * 0.935, w * 0.84, u * 0.03, 'center', s.skin.id === 'cyberpunk' ? s.skin.base : s.skin.soft);
  },

  /** A programme: what is coming, line by line, beside a clock ring. */
  intermission(k, s, w, h, setup, f) {
    const { p } = k;
    const u = Math.min(w, h);
    const tall = h > w;
    const m = u * 0.09;
    const r = u * (tall ? 0.24 : 0.27);
    const cx = tall ? w / 2 : w - m - r;
    const cy = tall ? h * 0.24 : h * 0.5;
    const total = setup.minutes * 60_000;
    const left = total - f.elapsed;
    const share = total > 0 ? clamp01(left / total) : 0;
    p.lineWidth = r * 0.12;
    p.strokeStyle = tint(s.skin.ink, 0.18);
    disc(p, cx, cy, r);
    p.stroke();
    if (share > 0) {
      p.strokeStyle = figureColor(s);
      p.beginPath();
      p.arc(cx, cy, r, -Math.PI / 2, -Math.PI / 2 + TAU * share);
      p.stroke();
    }
    if (left > 0) drawFigure(p, clockText(left + 999), cx, cy, r * 1.5, { font: s.skin.display, px: r * 0.46 * s.skin.size, color: s.skin.ink, align: 'center' });
    else big(k, s, k.t('liveOverlay.fx.scene.soon'), cx, cy, r * 1.6, r * 0.32, 'center');
    const x = m;
    const tw = tall ? w - m * 2 : w - m * 3 - r * 2;
    const top = tall ? h * 0.47 : h * 0.24;
    big(k, s, setup.title || k.t('liveOverlay.fx.scene.intermission'), x, top, tw, u * 0.1);
    if (setup.subtitle) small(k, s, setup.subtitle, x, top + u * 0.09, tw, u * 0.036);
    setup.names.forEach((line, i) => {
      const y = top + u * (0.19 + i * 0.1);
      badge(p, s.skin, x + u * 0.025, y, u * 0.05);
      drawText(p, String(i + 1), x + u * 0.025, y, u * 0.045, { font: s.skin.display, px: u * 0.026 * s.skin.size, color: s.skin.onAccent, align: 'center' });
      small(k, s, line, x + u * 0.075, y, tw - u * 0.075, u * 0.042, 'left', s.skin.ink);
    });
  },

  /** Two words right across the middle, and how long it has been. */
  brb(k, s, w, h, setup, f) {
    const { p } = k;
    const u = Math.min(w, h);
    const tall = h > w;
    const title = setup.title || k.t('liveOverlay.fx.scene.brb');
    const band = u * (tall ? 0.52 : 0.42);
    const y = h / 2 - band / 2;
    plate(p, s.skin, { x: -u * 0.1, y, w: w + u * 0.2, h: band }, { solid: 1, t: k.reduced ? 0 : k.now / 1000 });
    big(k, s, title, w / 2, h / 2 - (tall ? band * 0.14 : 0) - band * 0.08, w * 0.8, band * (tall ? 0.24 : 0.36), 'center', tall ? 2 : 1);
    small(k, s, `${setup.subtitle ? `${setup.subtitle}  ` : ''}${k.t('liveOverlay.fx.scene.away', { time: clockText(f.elapsed) })}`, w / 2, h / 2 + band * 0.28, w * 0.7, u * 0.036, 'center');
    if (f.feed.length) paintTimeline(k, { ...s, plate: Math.max(s.plate, 0.85) }, { x: w / 2 - Math.min(w * 0.4, u * 0.4), y: y + band + u * 0.05, w: Math.min(w * 0.8, u * 0.8), h: tall ? h - y - band - u * 0.1 : u * 0.17 }, '', f.feed, tall ? 3 : 1);
  },

  /** Credits: a thank you, and the people who made the stream. */
  ending(k, s, w, h, setup, f) {
    const u = Math.min(w, h);
    const tall = h > w;
    const m = u * 0.09;
    const col = tall ? w - m * 2 : w * 0.46 - m;
    const x = m;
    const rows = big(k, s, setup.title || k.t('liveOverlay.fx.scene.ending'), x, h * (tall ? 0.16 : 0.34), col, u * 0.115, 'left', 3);
    const under = h * (tall ? 0.16 : 0.34) + rows * u * 0.122 * s.skin.size;
    if (setup.subtitle) small(k, s, setup.subtitle, x, under, col, u * 0.036);
    if (f.live > 0) small(k, s, k.t('liveOverlay.fx.scene.liveFor', { time: clockText(f.live) }), x, under + u * (setup.subtitle ? 0.06 : 0), col, u * 0.032);
    const list = f.supporters.slice(0, tall ? 5 : 6);
    if (!list.length) return;
    const lx = tall ? m : w * 0.54;
    const lw = w - m - lx;
    const ly = h * (tall ? 0.5 : 0.18);
    const row = Math.min(u * 0.105, (h * (tall ? 0.42 : 0.66)) / (list.length + 1));
    small(k, s, k.t('liveOverlay.fx.scene.thanks'), lx, ly, lw, row * 0.38);
    list.forEach((r, i) => {
      const y = ly + row * (i + 1);
      const on = k.reduced ? 1 : ease('smooth', (f.elapsed - 300 - i * 160) / 600);
      if (on <= 0) return;
      k.p.save();
      k.p.globalAlpha *= on;
      const size = row * 0.74;
      face(k, s, r.user, lx + size / 2, y, size);
      const st = { font: s.skin.display, px: row * 0.4 * s.skin.size, color: figureColor(s), align: 'right' as const };
      const value = k.count(r.total);
      const vw = figureWidth(k.p, value, st);
      drawFigure(k.p, value, lx + lw, y, vw, st);
      drawText(k.p, k.name(r.user), lx + size * 1.3 + (1 - on) * row * 0.4, y, lw - size * 1.4 - vw, { font: s.skin.body, px: row * 0.4, weight: 800, color: s.skin.ink, shrink: 0.7 });
      k.p.restore();
    });
  },
};

/** Chat in a narrow column: who, then what they said over as many as three lines, newest at the bottom. */
function paintMessages(k: Kit, s: Style, b: Box, lines: FeedLine[], px: number) {
  const { p } = k;
  const size = px * 1.9;
  const st = { font: s.skin.body, px, weight: 600, color: s.skin.ink } as const;
  let y = b.y + b.h;
  p.save();
  p.beginPath();
  p.rect(b.x, b.y, b.w, b.h);
  p.clip();
  for (let i = lines.length - 1; i >= 0 && y > b.y; i--) {
    const l = lines[i];
    const x = b.x + size * 1.3;
    const words = wrapText(p, l.text, b.w - size * 1.3, st, 3);
    const tall = px * (1.55 + words.length * 1.32) + px * 0.75;
    const come = i === lines.length - 1 && !k.reduced ? ease('smooth', l.age / 320) : 1;
    y -= tall * come;
    p.save();
    p.globalAlpha *= (1 - l.gone) * clamp01((y - b.y + tall * 0.6) / (tall * 0.6)) * come;
    face(k, s, l.user, b.x + size / 2, y + size * 0.55, size);
    drawText(p, k.name(l.user), x, y + px * 0.6, b.x + b.w - x, { font: s.skin.body, px: px * 0.9, weight: 800, color: figureColor(s) });
    words.forEach((t, j) => drawText(p, t, x, y + px * (1.95 + j * 1.32), b.x + b.w - x, { ...st, shrink: 1 }));
    p.restore();
  }
  p.restore();
}

function faces(k: Kit, s: Style, people: RoomUser[], x: number, cy: number, size: number, align: 'left' | 'right') {
  const list = people.slice(-6);
  if (!list.length) return;
  const step = size * 0.74;
  const w = size + step * (list.length - 1);
  const from = align === 'left' ? x : x - w;
  list.forEach((u, i) => face(k, s, u, from + size / 2 + i * step, cy, size));
  small(k, s, k.t('liveOverlay.fx.scene.here'), align === 'left' ? from : x, cy - size * 0.78, w * 2, size * 0.3, align);
}

/** Clip to how much of a scene has arrived, 0 to 1. Returns false when none of it has. */
export function revealScene(p: Pen, move: SceneMove, t: number, w: number, h: number, reduced: boolean): boolean {
  if (t <= 0) return false;
  if (t >= 1) return true;
  const e = ease('smooth', t);
  if (reduced || move === 'fade') {
    p.globalAlpha *= e;
    return true;
  }
  p.beginPath();
  if (move === 'wipe') {
    const lean = h * 0.3;
    const x = lerp(-lean, w + lean, e);
    p.moveTo(0, 0);
    p.lineTo(x + lean / 2, 0);
    p.lineTo(x - lean / 2, h);
    p.lineTo(0, h);
    p.closePath();
  } else if (move === 'iris') {
    p.arc(w / 2, h / 2, Math.max(1, (Math.hypot(w, h) / 2) * e), 0, TAU);
  } else {
    const n = h > w ? 6 : 9;
    for (let i = 0; i < n; i++) {
      const own = clamp01(e * 1.6 - (i / n) * 0.6);
      p.rect((w * i) / n, 0, (w / n) * own + (own >= 1 ? 1 : 0), h);
    }
  }
  p.clip();
  return true;
}

