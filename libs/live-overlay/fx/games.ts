/**
 * Audience games. Each is played on the stream's live poll, whose votes the
 * server counts, or on the creator's points board. A game keeps no score of
 * its own: what every screen shows follows from those numbers, so all of them
 * agree, and a client that has never heard of games simply shows the poll.
 *
 * Nothing is staked and nothing is paid out.
 */
import { face, figureColor, overPicture } from './alerts';
import type { Game, GameId, Style } from './config';
import type { RoomUser } from './feed';
import type { Kit } from './kit';
import { ease } from './motion';
import { bar, content, plate, unitOf } from './packs';
import { TAU, clamp, clamp01, disc, drawFigure, drawText, figureWidth, hash, lerp, mix, noise, poly, roundRect, tint, vertical, wrapText, type Box } from './pen';
import { crown } from './widgets';

export interface PollLike {
  id: string;
  question: string;
  options: Array<{ text: string; votes: number }>;
  total: number;
  endsAt: string;
  closed: boolean;
}

/** How many answers a game can be played with. */
export const GAME_OPTIONS: Record<Exclude<GameId, 'king'>, { min: number; max: number }> = {
  teams: { min: 2, max: 2 },
  discs: { min: 3, max: 5 },
  predict: { min: 2, max: 5 },
  boss: { min: 2, max: 4 },
  territory: { min: 2, max: 4 },
  race: { min: 2, max: 5 },
};

/** The game this poll is, or null when it is an ordinary poll. */
export function gameOf(game: Game | null, poll: PollLike | null): Game | null {
  if (!game || !poll || game.id === 'king' || !game.poll || game.poll !== poll.id) return null;
  const n = poll.options.length;
  const need = GAME_OPTIONS[game.id];
  return n >= need.min && n <= need.max ? game : null;
}

export const isOver = (poll: PollLike, wall: number) => poll.closed || !(Date.parse(poll.endsAt) > wall);

/** One number every screen works out the same way from a finished poll. */
export const drawOf = (poll: PollLike) => hash(`${poll.id}:${poll.options.map((o) => o.votes).join(',')}`) / 4294967296;

/**
 * Where the disc lands: every vote for a slot widens that slot's chance.
 * With no votes at all, every slot has the same one.
 */
export function discSlot(poll: PollLike): number {
  const weights = poll.total > 0 ? poll.options.map((o) => o.votes) : poll.options.map(() => 1);
  const all = weights.reduce((a, b) => a + b, 0);
  let at = drawOf(poll) * all;
  for (let i = 0; i < weights.length; i++) {
    at -= weights[i];
    if (at < 0) return i;
  }
  return weights.length - 1;
}

export const DISC_ROWS = 7;

/** The disc's place at each row, 0 to 1 across, ending in its slot. */
export function discPath(poll: PollLike): number[] {
  const n = poll.options.length;
  const end = (discSlot(poll) + 0.5) / n;
  const seed = hash(poll.id) % 9973;
  const path = [0.5];
  for (let r = 1; r <= DISC_ROWS; r++) {
    const straight = lerp(0.5, end, r / DISC_ROWS);
    const wander = r === DISC_ROWS ? 0 : (noise(seed + r) - 0.5) * 0.24 * (1 - r / DISC_ROWS);
    path.push(clamp(straight + wander, 0.05, 0.95));
  }
  return path;
}

/** The answers with the most votes. Empty until somebody has voted. */
export function leadersOf(poll: PollLike): number[] {
  const top = Math.max(0, ...poll.options.map((o) => o.votes));
  return top > 0 ? poll.options.flatMap((o, i) => (o.votes === top ? [i] : [])) : [];
}

export const MAP_COLS = 11;
export const MAP_ROWS = 5;

/**
 * Who holds each tile. Tiles are shared out by votes and each side spreads
 * from its own corner, so a growing side pushes its border outwards.
 */
export function territory(poll: PollLike): number[] {
  const n = poll.options.length;
  const cells = MAP_COLS * MAP_ROWS;
  const owner = new Array<number>(cells).fill(-1);
  if (!poll.total) return owner;
  const share = poll.options.map((o) => Math.floor((o.votes / poll.total) * cells));
  let left = cells - share.reduce((a, b) => a + b, 0);
  const order = poll.options.map((o, i) => [((o.votes / poll.total) * cells) % 1, i] as const).sort((a, b) => b[0] - a[0] || a[1] - b[1]);
  for (const [, i] of order) {
    if (left <= 0 || poll.options[i].votes <= 0) continue;
    share[i] += 1;
    left -= 1;
  }
  const homes = [[0, 0], [MAP_COLS - 1, MAP_ROWS - 1], [MAP_COLS - 1, 0], [0, MAP_ROWS - 1]];
  const lists = Array.from({ length: n }, (_, i) =>
    Array.from({ length: cells }, (_, c) => c).sort((a, b) => dist(a, homes[i]) - dist(b, homes[i]) || a - b),
  );
  // Sides take turns, nearest tile first; the largest goes first so it is not boxed in.
  const turn = [...share.keys()].sort((a, b) => share[b] - share[a] || a - b);
  let free = cells;
  while (free > 0) {
    let moved = false;
    for (const i of turn) {
      if (share[i] <= 0) continue;
      const cell = lists[i].find((c) => owner[c] < 0);
      if (cell === undefined) break;
      owner[cell] = i;
      share[i] -= 1;
      free -= 1;
      moved = true;
    }
    if (!moved) break;
  }
  return owner;
}
const dist = (c: number, [x, y]: number[]) => ((c % MAP_COLS) - x) ** 2 + ((Math.floor(c / MAP_COLS) - y) * 1.6) ** 2;

/** Colours for sides, told apart by lightness as well as hue. */
export function sides(s: Style): string[] {
  const { skin } = s;
  const second = skin.accent2 === skin.accent || skin.id === 'editorial' || skin.id === 'chrome' ? mix(skin.accent, skin.id === 'chrome' ? '#2f7bff' : '#2a6f97', 0.8) : skin.accent2;
  return [skin.accent, second, mix(skin.accent, skin.ink, 0.55), mix(second, skin.base, 0.5), mix(skin.accent, skin.base, 0.55)];
}

// ─── Laying out ──────────────────────────────────────────────────────────────

export interface GameLayout {
  head: Box;
  field: Box;
  /** One for each answer, for drawing and for the buttons laid over them. */
  choices: Box[];
  foot: Box;
}

export function gameLayout(id: Style['skin']['id'], b: Box, count: number): GameLayout {
  const c = content(id, b);
  const head = c.h * 0.15;
  const foot = c.h * 0.09;
  const wide = c.w > c.h * 1.1 || count <= 2;
  const rows = wide ? 1 : count > 3 ? 2 : 1;
  const cols = Math.ceil(count / rows);
  const choiceH = Math.min(c.h * 0.19, c.w * 0.2) * (rows > 1 ? 0.86 : 1);
  const gap = Math.min(c.w, c.h) * 0.025;
  const choicesH = choiceH * rows + gap * (rows - 1);
  const top = c.y + c.h - foot - choicesH;
  const w = (c.w - gap * (cols - 1)) / cols;
  return {
    head: { x: c.x, y: c.y, w: c.w, h: head },
    field: { x: c.x, y: c.y + head + gap, w: c.w, h: Math.max(4, top - gap - (c.y + head + gap)) },
    choices: Array.from({ length: count }, (_, i) => ({ x: c.x + (i % cols) * (w + gap), y: top + Math.floor(i / cols) * (choiceH + gap), w, h: choiceH })),
    foot: { x: c.x, y: c.y + c.h - foot, w: c.w, h: foot },
  };
}

export interface GameFacts {
  poll: PollLike;
  /** Shares gliding to where the votes are, 0 to 1. */
  shares: number[];
  /** Total votes, gliding. */
  total: number;
  /** Milliseconds since voting stopped, or -1. */
  overAge: number;
  /** Milliseconds since the last vote was in the count, or -1. The server's final word comes a moment after the clock runs out. */
  finalAge: number;
  /** Milliseconds since the last vote came in, or -1. */
  hitAge: number;
  mine: number | null;
  left: string;
}

export function paintGame(k: Kit, s: Style, b: Box, g: Game, f: GameFacts) {
  const { p } = k;
  const { skin } = s;
  plate(p, skin, b, { solid: Math.max(s.plate, skin.id === 'minimal' ? 0.72 : 0.8), t: k.drift });
  const at = gameLayout(skin.id, b, f.poll.options.length);
  const u = unitOf(b);
  const colors = sides(s);
  const up = (v: string) => (skin.upper ? v.toLocaleUpperCase() : v);
  drawText(p, up(f.poll.question), at.head.x, at.head.y + at.head.h * 0.45, at.head.w, { font: skin.display, px: Math.min(at.head.h * 0.66, b.w * 0.075) * skin.size, color: skin.ink, shrink: 0.5 });
  p.save();
  p.beginPath();
  p.rect(at.field.x, at.field.y, at.field.w, at.field.h);
  p.clip();
  FIELD[g.id as Exclude<GameId, 'king'>](k, s, at.field, g, f, colors);
  p.restore();

  const won = new Set(winners(g, f.poll, g.id === 'discs' ? f.finalAge : f.overAge));
  f.poll.options.forEach((o, i) => {
    const c = at.choices[i];
    const lit = won.has(i);
    roundRect(p, c.x, c.y, c.w, c.h, square(skin.id) ? 0 : c.h * 0.2);
    p.fillStyle = lit ? skin.accent : tint(skin.ink, 0.1);
    p.fill();
    if (f.mine === i) {
      p.strokeStyle = skin.ink;
      p.lineWidth = Math.max(1.5, u * 0.012);
      p.stroke();
    }
    const px = Math.min(c.h * 0.34, c.w * 0.16);
    const chip = px * 0.8;
    const ink = lit ? skin.onAccent : skin.ink;
    disc(p, c.x + c.h * 0.22 + chip / 2, c.y + c.h * 0.32, chip / 2);
    p.fillStyle = colors[i];
    p.fill();
    p.strokeStyle = ink;
    p.lineWidth = Math.max(1, chip * 0.1);
    p.stroke();
    const x = c.x + c.h * 0.22 + chip * 1.4;
    drawText(p, o.text, x, c.y + c.h * 0.32, c.x + c.w - x - c.h * 0.12, { font: skin.body, px, weight: 800, color: ink, shrink: 0.72 });
    drawFigure(p, k.count(o.votes), c.x + c.h * 0.22, c.y + c.h * 0.72, c.w - c.h * 0.4, { font: skin.display, px: px * 0.94 * skin.size, color: lit ? skin.onAccent : skin.soft });
  });
  drawText(p, foot(k, g, f, won), at.foot.x, at.foot.y + at.foot.h * 0.62, at.foot.w, { font: skin.body, px: Math.min(at.foot.h * 0.66, b.w * 0.042), weight: skin.bodyWeight, color: skin.soft });
}

const square = (id: string) => id === 'blackout' || id === 'editorial' || id === 'arcade' || id === 'cyberpunk' || id === 'sports';

/** The winning answer or answers, once there are any. A disc is timed from the final count, which it falls by. */
export function winners(g: Game, poll: PollLike, overAge: number): number[] {
  if (g.id === 'boss') return [];
  if (overAge < 0) return [];
  if (g.id === 'predict') return g.answer >= 0 && g.answer < poll.options.length ? [g.answer] : [];
  if (g.id === 'discs') return overAge >= DROP_MS ? [discSlot(poll)] : [];
  return leadersOf(poll);
}

export const DROP_MS = 3800;

function foot(k: Kit, g: Game, f: GameFacts, won: Set<number>): string {
  const names = [...won].map((i) => f.poll.options[i].text);
  if (g.id === 'boss') {
    const left = Math.max(0, g.hits - f.poll.total);
    if (!left) return k.t('liveOverlay.fx.game.bossDown');
    if (f.overAge >= 0) return k.t('liveOverlay.fx.game.bossAway');
    return `${k.t('liveOverlay.fx.game.hitsLeft', { count: left, n: k.count(left) })}  ${f.left}`;
  }
  if (f.overAge < 0) return `${k.t('liveOverlay.fx.game.vote')}  ${f.left}`;
  if (g.id === 'predict') {
    if (!names.length) return k.t('liveOverlay.fx.game.locked');
    const right = f.poll.options[g.answer].votes;
    return k.t('liveOverlay.fx.game.right', { count: right, n: k.count(right) });
  }
  if (g.id === 'discs' && !names.length) return k.t('liveOverlay.fx.game.dropping');
  if (!names.length) return k.t('liveOverlay.fx.game.noVotes');
  return names.length > 1 ? k.t('liveOverlay.fx.game.draw') : k.t('liveOverlay.fx.game.wins', { name: names[0] });
}

type Field = (k: Kit, s: Style, b: Box, g: Game, f: GameFacts, colors: string[]) => void;

const FIELD: Record<Exclude<GameId, 'king'>, Field> = {
  /** A rope with a flag on it, pulled towards whoever has more. */
  teams(k, s, b, _g, f, colors) {
    const { p } = k;
    const { skin } = s;
    const pull = f.total > 0 ? f.shares[0] - f.shares[1] : 0;
    const cy = b.y + b.h * 0.5;
    const sway = k.still || f.overAge >= 0 ? 0 : Math.sin(k.now / 260) * b.w * 0.006;
    const x = b.x + b.w * (0.5 - pull * 0.34) + sway;
    const half = b.h * 0.3;
    p.fillStyle = tint(colors[0], 0.9);
    p.fillRect(b.x, cy - half, x - b.x, half * 2);
    p.fillStyle = tint(colors[1], 0.9);
    p.fillRect(x, cy - half, b.x + b.w - x, half * 2);
    // The middle stays marked, so the lead can be read at a glance.
    p.fillStyle = skin.ink;
    for (let i = 0; i < 5; i++) p.fillRect(b.x + b.w / 2 - b.w * 0.003, cy - half + (half * 2 * i) / 5, b.w * 0.006, (half * 2) / 9);
    poly(p, [[x, cy - half * 1.45], [x + b.h * 0.2, cy - half * 1.2], [x, cy - half * 0.95]]);
    p.fillStyle = skin.ink;
    p.fill();
    p.fillRect(x - b.w * 0.004, cy - half * 1.45, b.w * 0.008, half * 2.9);
    const px = Math.min(half * 1.1, b.w * 0.13) * skin.size;
    f.shares.slice(0, 2).forEach((v, i) => {
      const ink = i ? inkOn(colors[1]) : inkOn(colors[0]);
      drawFigure(p, `${Math.round(v * 100)}%`, i ? b.x + b.w - b.w * 0.03 : b.x + b.w * 0.03, cy, b.w * 0.13 + px, { font: skin.display, px: px * 0.72, color: ink, align: i ? 'right' : 'left' });
    });
  },

  /** Pegs, slots, and one disc once the voting stops. */
  discs(k, s, b, _g, f, colors) {
    const { p } = k;
    const { skin } = s;
    const n = f.poll.options.length;
    const slotH = b.h * 0.15;
    const w = Math.min(b.w, b.h * 1.9);
    const x0 = b.x + (b.w - w) / 2;
    const top = b.y + b.h * 0.05;
    const drop = b.h - slotH - b.h * 0.05;
    const r = Math.min(w * 0.035, drop / DISC_ROWS / 2.6);
    p.fillStyle = tint(skin.ink, 0.55);
    for (let row = 0; row < DISC_ROWS; row++) {
      const count = 9 + (row % 2);
      for (let i = 0; i < count; i++) {
        disc(p, x0 + (w * (i + 0.5 + (row % 2 ? 0 : 0.5))) / 10, top + (drop * (row + 0.7)) / DISC_ROWS, r * 0.26);
        p.fill();
      }
    }
    const slot = discSlot(f.poll);
    for (let i = 0; i < n; i++) {
      const x = x0 + (w * i) / n;
      const hit = f.finalAge >= DROP_MS && i === slot;
      p.fillStyle = hit ? colors[i] : tint(colors[i], 0.55);
      p.fillRect(x + w * 0.004, b.y + b.h - slotH, w / n - w * 0.008, slotH);
    }
    if (f.finalAge < 0) {
      const bob = k.still ? 0 : Math.sin(k.now / 500) * w * 0.03;
      token(k, s, x0 + w / 2 + bob, top + r, r);
      return;
    }
    const path = discPath(f.poll);
    const t = k.reduced ? DISC_ROWS : clamp01(f.finalAge / DROP_MS) * DISC_ROWS;
    const i = Math.min(DISC_ROWS - 1, Math.floor(t));
    const q = clamp01(t - i);
    const x = x0 + w * lerp(path[i], path[i + 1], ease('smooth', q));
    const from = top + (drop * i) / DISC_ROWS;
    const y = lerp(from, i === DISC_ROWS - 1 ? b.y + b.h - slotH / 2 : top + (drop * (i + 1)) / DISC_ROWS, q * q) - Math.sin(q * Math.PI) * r * 0.5 * (i > 0 ? 1 : 0);
    token(k, s, x, y, r);
  },

  /** Doors that open on what happened. */
  predict(k, s, b, g, f, colors) {
    const { p } = k;
    const { skin } = s;
    const n = f.poll.options.length;
    const gap = b.w * 0.03;
    const w = (b.w - gap * (n - 1)) / n;
    const known = f.overAge >= 0 && g.answer >= 0;
    f.poll.options.forEach((_, i) => {
      const x = b.x + i * (w + gap);
      const right = known && g.answer === i;
      const full = Math.max(b.h * 0.06, b.h * 0.86 * f.shares[i]);
      p.fillStyle = tint(skin.ink, 0.12);
      p.fillRect(x, b.y, w, b.h);
      p.save();
      if (known && !right) p.globalAlpha *= 0.4;
      p.fillStyle = vertical(p, b.y + b.h - full, b.y + b.h, [[0, colors[i]], [1, mix(colors[i], skin.base, 0.45)]]);
      p.fillRect(x, b.y + b.h - full, w, full);
      p.restore();
      const px = Math.min(b.h * 0.24, w * 0.34) * skin.size;
      drawFigure(p, `${Math.round(f.shares[i] * 100)}%`, x + w / 2, Math.max(b.y + px * 0.8, b.y + b.h - full - px * 0.7), w * 0.92, { font: skin.display, px, color: right ? figureColor(s) : skin.ink, align: 'center' });
      if (right) crown(k, x + w / 2, b.y + b.h - b.h * 0.08, Math.min(w * 0.4, b.h * 0.3));
      else if (f.overAge >= 0 && !known) lock(k, x + w / 2, b.y + b.h * 0.84, Math.min(w, b.h) * 0.16, skin.ink);
    });
  },

  /** One boss, one health bar, everybody's votes. */
  boss(k, s, b, g, f, colors) {
    const { p } = k;
    const { skin } = s;
    const health = clamp01(1 - f.total / g.hits);
    const beaten = f.poll.total >= g.hits;
    const barH = b.h * 0.13;
    const hit = f.hitAge >= 0 && f.hitAge < 420 && !k.reduced ? Math.sin((f.hitAge / 420) * Math.PI) : 0;
    const h = b.h - barH * 1.7;
    const size = Math.min(h, b.w * 0.6);
    const float = k.still || beaten ? 0 : Math.sin(k.now / 700) * size * 0.025;
    p.save();
    p.translate(b.x + b.w / 2 + hit * size * 0.05, b.y + barH * 1.7 + h / 2 + float + (beaten ? size * 0.16 : 0));
    if (beaten) p.rotate(0.16);
    p.scale(1 + hit * 0.05, 1 - hit * 0.07);
    monster(k, s, size * 0.92, health, beaten, hit, colors);
    p.restore();
    bar(p, skin, { x: b.x, y: b.y + barH * 0.2, w: b.w, h: barH }, health, { solid: s.plate, t: k.drift }, [0.25, 0.5, 0.75], figureColor(s));
  },

  territory(k, s, b, _g, f, colors) {
    const { p } = k;
    const { skin } = s;
    const owner = territory(f.poll);
    const r = Math.min(b.w / (MAP_COLS + 0.5) / Math.sqrt(3), b.h / (MAP_ROWS * 1.5 + 0.5));
    const cw = r * Math.sqrt(3);
    const x0 = b.x + (b.w - cw * (MAP_COLS + 0.5)) / 2 + cw / 2;
    const y0 = b.y + (b.h - r * (MAP_ROWS * 1.5 + 0.5)) / 2 + r;
    owner.forEach((who, i) => {
      const col = i % MAP_COLS;
      const row = Math.floor(i / MAP_COLS);
      const x = x0 + col * cw + (row % 2 ? cw / 2 : 0);
      const y = y0 + row * r * 1.5;
      poly(p, Array.from({ length: 6 }, (_, j) => [x + Math.cos((j / 6) * TAU + Math.PI / 6) * r * 0.93, y + Math.sin((j / 6) * TAU + Math.PI / 6) * r * 0.93] as [number, number]));
      p.fillStyle = who < 0 ? tint(skin.ink, 0.12) : colors[who];
      p.fill();
      if (who >= 0 && noise(i * 7) > 0.72) {
        // A few tiles have something built on them.
        p.fillStyle = tint(inkOn(colors[who]), 0.55);
        poly(p, [[x - r * 0.32, y + r * 0.3], [x - r * 0.32, y - r * 0.05], [x, y - r * 0.36], [x + r * 0.32, y - r * 0.05], [x + r * 0.32, y + r * 0.3]]);
        p.fill();
      }
    });
  },

  race(k, s, b, g, f, colors) {
    const { p } = k;
    const { skin } = s;
    const n = f.poll.options.length;
    const lane = b.h / n;
    const finish = Math.max(g.hits, ...f.poll.options.map((o) => o.votes));
    const size = Math.min(lane * 0.8, b.w * 0.12);
    const end = b.x + b.w - size * 0.5;
    const start = b.x + size * 0.55;
    const q = Math.min(lane / 4, size * 0.4);
    for (let i = 0; i < Math.ceil(b.h / q); i++) {
      for (let j = 0; j < 2; j++) {
        p.fillStyle = (i + j) % 2 ? '#ffffff' : '#111114';
        p.fillRect(end - size * 0.9 + j * q, b.y + i * q, q, q);
      }
    }
    f.poll.options.forEach((_, i) => {
      const cy = b.y + lane * (i + 0.5);
      if (i) {
        p.fillStyle = tint(skin.ink, 0.22);
        p.fillRect(b.x, b.y + lane * i - 0.5, b.w, 1);
      }
      const at = clamp01((f.shares[i] * f.total) / Math.max(1, finish));
      const x = lerp(start, end - size * 0.5, at);
      p.fillStyle = tint(colors[i], 0.35);
      p.fillRect(b.x, cy - lane * 0.16, x - b.x, lane * 0.32);
      runner(k, s, x, cy, size, colors[i], f.overAge >= 0);
    });
  },
};

const inkOn = (c: string) => (hexLight(c) ? '#111114' : '#ffffff');
const hexLight = (c: string) => {
  const m = /^#(..)(..)(..)$/.exec(c) ?? /(\d+)\D+(\d+)\D+(\d+)/.exec(c);
  if (!m) return false;
  const [r, g, b] = m.slice(1, 4).map((v) => (c.startsWith('#') ? parseInt(v, 16) : Number(v)));
  return r * 0.299 + g * 0.587 + b * 0.114 > 140;
};

function token(k: Kit, s: Style, x: number, y: number, r: number) {
  const { p } = k;
  disc(p, x, y, r);
  p.fillStyle = s.skin.ink;
  p.fill();
  disc(p, x, y, r * 0.72);
  p.fillStyle = figureColor(s);
  p.fill();
  disc(p, x, y, r * 0.3);
  p.fillStyle = s.skin.ink;
  p.fill();
}

function lock(k: Kit, x: number, y: number, size: number, color: string) {
  const { p } = k;
  p.strokeStyle = color;
  p.fillStyle = color;
  p.lineWidth = size * 0.16;
  p.beginPath();
  p.arc(x, y - size * 0.1, size * 0.3, Math.PI, TAU);
  p.stroke();
  roundRect(p, x - size * 0.46, y - size * 0.08, size * 0.92, size * 0.66, size * 0.12);
  p.fill();
}

function monster(k: Kit, s: Style, size: number, health: number, beaten: boolean, hit: number, colors: string[]) {
  const { p } = k;
  const { skin } = s;
  const r = size / 2;
  const skinTone = mix(colors[1], '#ffffff', hit * 0.35);
  const dark = mix(colors[1], '#000000', 0.45);
  for (const side of [-1, 1]) {
    poly(p, [[side * r * 0.5, -r * 0.45], [side * r * 0.98, -r * 0.98], [side * r * 0.82, -r * 0.18]]);
    p.fillStyle = skin.id === 'editorial' || skin.id === 'ink' ? skin.ink : '#f3e6c4';
    p.fill();
  }
  p.beginPath();
  p.moveTo(-r * 0.82, r * 0.62);
  p.quadraticCurveTo(-r * 1.02, -r * 0.62, 0, -r * 0.66);
  p.quadraticCurveTo(r * 1.02, -r * 0.62, r * 0.82, r * 0.62);
  for (let i = 0; i < 6; i++) p.quadraticCurveTo(r * (0.82 - (i + 0.5) * 0.273), r * (i % 2 ? 0.5 : 0.98), r * (0.82 - (i + 1) * 0.273), r * 0.62);
  p.closePath();
  p.fillStyle = vertical(p, -r * 0.66, r * 0.9, [[0, skinTone], [1, dark]]);
  p.fill();
  p.strokeStyle = 'rgba(8,6,12,0.85)';
  p.lineWidth = size * 0.022;
  p.lineJoin = 'round';
  p.stroke();
  // It gets angrier as it loses.
  const angry = 1 - health;
  for (const side of [-1, 1]) {
    const ex = side * r * 0.32;
    const ey = -r * 0.14;
    if (beaten) {
      p.lineWidth = size * 0.035;
      p.beginPath();
      p.moveTo(ex - r * 0.12, ey - r * 0.12);
      p.lineTo(ex + r * 0.12, ey + r * 0.12);
      p.moveTo(ex + r * 0.12, ey - r * 0.12);
      p.lineTo(ex - r * 0.12, ey + r * 0.12);
      p.stroke();
      continue;
    }
    disc(p, ex, ey, r * 0.2);
    p.fillStyle = '#fffdf2';
    p.fill();
    disc(p, ex - side * r * 0.03, ey + r * 0.03, r * 0.09);
    p.fillStyle = angry > 0.5 ? '#c4121f' : '#14101c';
    p.fill();
    poly(p, [[ex - side * r * 0.24, ey - r * (0.12 - angry * 0.14)], [ex + side * r * 0.26, ey - r * 0.3], [ex + side * r * 0.2, ey - r * 0.36], [ex - side * r * 0.26, ey - r * (0.24 - angry * 0.1)]]);
    p.fillStyle = dark;
    p.fill();
  }
  const mw = r * 0.46;
  const mh = r * (0.1 + (beaten ? 0 : hit * 0.16));
  p.fillStyle = 'rgba(8,6,12,0.9)';
  roundRect(p, -mw, r * 0.2, mw * 2, mh * 2, mh);
  p.fill();
  p.fillStyle = '#fffdf2';
  for (let i = 0; i < 4; i++) {
    const x = -mw * 0.76 + i * mw * 0.44;
    poly(p, [[x, r * 0.21], [x + mw * 0.24, r * 0.21], [x + mw * 0.12, r * 0.21 + mh * 1.1]]);
    p.fill();
  }
}

function runner(k: Kit, s: Style, x: number, cy: number, size: number, color: string, still: boolean) {
  const { p } = k;
  const step = still || k.reduced ? 0 : Math.sin(k.now / 90 + cy) * 0.5;
  const r = size / 2;
  p.save();
  p.translate(x, cy + Math.abs(step) * -r * 0.16);
  p.strokeStyle = s.skin.ink;
  p.lineCap = 'round';
  p.lineWidth = size * 0.11;
  p.beginPath();
  p.moveTo(-r * 0.2, r * 0.35);
  p.lineTo(-r * 0.2 + step * r * 0.8, r * 0.86);
  p.moveTo(r * 0.2, r * 0.35);
  p.lineTo(r * 0.2 - step * r * 0.8, r * 0.86);
  p.stroke();
  roundRect(p, -r * 0.62, -r * 0.62, r * 1.24, r * 1.06, r * 0.42);
  p.fillStyle = color;
  p.fill();
  p.strokeStyle = 'rgba(8,6,12,0.8)';
  p.lineWidth = size * 0.05;
  p.stroke();
  p.fillStyle = '#ffffff';
  disc(p, r * 0.2, -r * 0.16, r * 0.2);
  p.fill();
  p.fillStyle = '#111114';
  disc(p, r * 0.27, -r * 0.14, r * 0.09);
  p.fill();
  p.restore();
}

// ─── King of the Stream ──────────────────────────────────────────────────────

export interface KingFacts {
  king: { user: RoomUser; points: number } | null;
  next: { user: RoomUser; points: number } | null;
  /** Milliseconds since the crown changed heads, or -1. */
  crownedAge: number;
}

export function paintKing(k: Kit, s: Style, b: Box, f: KingFacts) {
  const { p } = k;
  const { skin } = s;
  plate(p, skin, b, { solid: s.plate, t: k.drift });
  const c = content(skin.id, b);
  const u = unitOf(b);
  const up = (v: string) => (skin.upper ? v.toLocaleUpperCase() : v);
  overPicture(k, s, u);
  const title = up(k.t('liveOverlay.fx.game.king'));
  const wide = c.w > c.h * 1.5;
  const size = wide ? c.h * 0.7 : Math.min(c.h * 0.4, c.w * 0.5);
  const cx = wide ? c.x + size / 2 : c.x + c.w / 2;
  const cy = wide ? c.y + c.h - size / 2 : c.y + c.h * 0.17 + size * 0.68;
  const x = wide ? c.x + size * 1.22 : c.x + c.w / 2;
  const w = wide ? c.x + c.w - x : c.w;
  const align = wide ? ('left' as const) : ('center' as const);
  const line = Math.min(wide ? c.h * 0.2 : c.h * 0.1, w * 0.11);
  drawText(p, title, x, wide ? c.y + line * 0.6 : c.y + line * 0.55, w, { font: skin.body, px: line * 0.8, weight: skin.bodyWeight, color: skin.soft, align });
  if (!f.king) {
    drawText(p, k.t('liveOverlay.fx.firstSpot'), x, c.y + c.h * 0.55, w, { font: skin.display, px: line * 1.2 * skin.size, color: skin.ink, align });
    return;
  }
  const land = f.crownedAge >= 0 && !k.reduced ? ease('spring', f.crownedAge / 900) : 1;
  face(k, s, f.king.user, cx, cy, size * 0.86);
  crown(k, cx, cy - size * 0.4 - (1 - land) * size * 0.7, size * 0.6);
  const y = wide ? c.y + c.h * 0.42 : cy + size * 0.62;
  drawText(p, up(k.name(f.king.user)), x, y, w, { font: skin.display, px: line * 1.35 * skin.size, color: skin.ink, align, shrink: 0.6 });
  const pts = k.count(f.king.points);
  const st = { font: skin.display, px: line * skin.size, color: figureColor(s), align };
  drawFigure(p, pts, x, y + line * 1.45, figureWidth(p, pts, st), st);
  if (f.next) {
    const gap = Math.max(1, f.king.points - f.next.points + 1);
    const st2 = { font: skin.body, px: line * 0.74, weight: skin.bodyWeight, color: skin.soft, align } as const;
    wrapText(p, k.t('liveOverlay.fx.game.behind', { name: k.name(f.next.user), count: gap, n: k.count(gap) }), w, st2, 2).forEach((t, i) => drawText(p, t, x, y + line * (2.7 + i * 0.98), w, { ...st2, shrink: 0.8 }));
  }
  if (f.crownedAge >= 0) k.burst(s, b, f.crownedAge, 7);
}
