/** Alerts: who did what, arranged and moved the way the pack does it. */
import { poseFor, type Notice, type RoomUser } from './feed';
import type { Style } from './config';
import type { Kit } from './kit';
import { ease } from './motion';
import { badge, content, plate, portrait, unitOf, type Arrangement } from './packs';
import {
  clamp,
  clamp01,
  contain,
  contrast,
  cover,
  drawFigure,
  drawText,
  figureWidth,
  fitText,
  glow,
  noGlow,
  poly,
  roundRect,
  textWidth,
  tint,
  wrapText,
  type Box,
  type Pen,
} from './pen';

interface Layout {
  side: 'left' | 'right';
  align: 'left' | 'center';
  /** The label sits under the name instead of over it. */
  under?: boolean;
  /** The label is a solid tag. */
  tag?: boolean;
  /** How much of the height the portrait takes. */
  face: number;
}

const LAYOUTS: Record<Arrangement, Layout> = {
  poster: { side: 'right', align: 'left', tag: true, face: 0.96 },
  lens: { side: 'left', align: 'center', face: 0.98 },
  sign: { side: 'left', align: 'left', under: true, face: 0.84 },
  score: { side: 'left', align: 'left', face: 0.86 },
  plaque: { side: 'left', align: 'center', under: true, face: 0.84 },
  console: { side: 'right', align: 'left', tag: true, face: 0.92 },
  shard: { side: 'left', align: 'left', face: 0.86 },
  strip: { side: 'left', align: 'left', tag: true, face: 1 },
  panel: { side: 'right', align: 'left', face: 1 },
  line: { side: 'left', align: 'left', face: 0.7 },
  banner: { side: 'left', align: 'center', face: 0.92 },
  pulse: { side: 'left', align: 'left', face: 0.86 },
  column: { side: 'right', align: 'left', face: 0.92 },
};

/** The colour for figures and leaders: the accent, or the second one where the accent would sink into the plate. */
export const figureColor = (s: Style) => {
  const { skin } = s;
  return skin.id === 'cyberpunk' || skin.id === 'ink' || contrast(skin.accent, skin.base) < 3.6 ? skin.accent2 : skin.accent;
};

/** A profile picture cut to the pack's shape, or the first letter of the name on its badge. */
export function face(k: Kit, s: Style, user: RoomUser | undefined, cx: number, cy: number, size: number) {
  const { p } = k;
  const pic = k.avatar(user);
  p.save();
  portrait(p, s.skin, cx, cy, size);
  if (pic) {
    p.save();
    p.clip();
    cover(p, pic, { x: cx - size / 2, y: cy - size / 2, w: size, h: size });
    p.restore();
  } else {
    p.fillStyle = s.skin.accent;
    p.fill();
    const letter = Array.from(k.name(user))[0]?.toLocaleUpperCase() ?? '';
    drawText(p, letter, cx, cy, size * 0.8, { font: s.skin.display, px: size * 0.46 * s.skin.size, color: s.skin.onAccent, align: 'center' });
  }
  portrait(p, s.skin, cx, cy, size);
  p.strokeStyle = s.skin.id === 'ink' || s.skin.id === 'editorial' || s.skin.id === 'cyberpunk' ? s.skin.ink : s.skin.accent2;
  p.lineWidth = Math.max(1, size * 0.045);
  p.stroke();
  p.restore();
}

/** Two arcs circling a new follower's picture, drawn on and then slowly turning. */
function halo(k: Kit, s: Style, cx: number, cy: number, size: number, age: number) {
  const { p } = k;
  const on = k.reduced ? 1 : ease('smooth', age / 900);
  const turn = k.reduced ? 0 : age / 1400;
  p.save();
  p.lineCap = 'round';
  p.lineWidth = Math.max(1, size * 0.045);
  for (const [from, color, r] of [[0, s.skin.accent, 0.6], [Math.PI, s.skin.accent2, 0.6]] as const) {
    p.beginPath();
    p.arc(cx, cy, size * r, from + turn, from + turn + Math.PI * 0.72 * Math.max(0.01, on));
    p.strokeStyle = tint(color, 0.95);
    p.stroke();
  }
  p.restore();
}

/** A subscriber's pass: a card on a cord that swings to a stop. */
function pass(k: Kit, s: Style, user: RoomUser | undefined, cx: number, top: number, h: number, age: number) {
  const { p } = k;
  const t = age / 1000;
  const swing = k.reduced ? 0 : 0.34 * s.power * Math.exp(-t * 1.25) * Math.cos(t * 4.4);
  p.save();
  p.translate(cx, top);
  p.rotate(swing);
  const cardH = h * 0.8;
  const cardW = cardH * 0.76;
  const y = h * 0.2;
  p.strokeStyle = s.skin.accent2;
  p.lineWidth = Math.max(1, h * 0.03);
  p.beginPath();
  p.moveTo(-cardW * 0.26, 0);
  p.lineTo(0, y);
  p.lineTo(cardW * 0.26, 0);
  p.stroke();
  roundRect(p, -cardW / 2, y, cardW, cardH, s.skin.id === 'blackout' || s.skin.id === 'editorial' || s.skin.id === 'arcade' ? 0 : cardH * 0.1);
  p.fillStyle = s.skin.accent;
  p.fill();
  roundRect(p, -cardW * 0.16, y + cardH * 0.05, cardW * 0.32, cardH * 0.06, cardH * 0.03);
  p.fillStyle = tint(s.skin.onAccent, 0.55);
  p.fill();
  face(k, s, user, 0, y + cardH * 0.46, cardW * 0.62);
  p.fillStyle = tint(s.skin.onAccent, 0.85);
  p.fillRect(-cardW * 0.31, y + cardH * 0.79, cardW * 0.62, cardH * 0.05);
  p.fillStyle = tint(s.skin.onAccent, 0.45);
  p.fillRect(-cardW * 0.31, y + cardH * 0.88, cardW * 0.4, cardH * 0.04);
  p.restore();
}

/** Portraits overlapping like a hand of cards, each arriving after the last. */
function group(k: Kit, s: Style, users: RoomUser[], x: number, cy: number, size: number, age: number, max: number): number {
  const step = size * 0.62;
  const shown = users.slice(0, max);
  for (let i = shown.length - 1; i >= 0; i--) {
    const on = k.reduced ? 1 : ease('smooth', (age - i * 90) / 420);
    if (on <= 0) continue;
    k.p.save();
    k.p.globalAlpha *= clamp01(on * 1.4);
    face(k, s, shown[i], x + size / 2 + i * step * on, cy, size);
    k.p.restore();
  }
  return size + step * (shown.length - 1);
}

/** Text over bare picture gets a soft dark edge; on a plate it needs none. */
export function overPicture(k: Kit, s: Style, u: number) {
  if (s.plate < 0.35) glow(k.p, 'rgba(0,0,0,0.75)', u * 0.12);
}

/** Apply a pose to everything drawn after it. Returns false when there is nothing to draw. */
export function applyPose(p: Pen, b: Box, s: Style, t: number, leaving: boolean, reduced: boolean): boolean {
  const q = poseFor(s, t, leaving, reduced);
  if (q.alpha <= 0.004 || q.x1 - q.x0 <= 0.001) return false;
  p.globalAlpha *= q.alpha * s.opacity;
  const cx = b.x + b.w / 2;
  const cy = b.y + b.h / 2;
  p.translate(cx + (q.dx + s.shiftX) * b.w, cy + (q.dy + s.shiftY) * b.h);
  if (q.turn) p.rotate(q.turn);
  p.scale(Math.max(0.001, q.sx * s.scale), Math.max(0.001, q.sy * s.scale));
  p.translate(-cx, -cy);
  if (q.x0 > -0.5 || q.x1 < 1.5) {
    p.beginPath();
    p.rect(b.x + b.w * q.x0, b.y - b.h, b.w * (q.x1 - q.x0), b.h * 3);
    p.clip();
  }
  return true;
}

/** Draw `paint` in slices pushed apart sideways, for a glitching entrance. */
function sliced(p: Pen, b: Box, amount: number, paint: () => void) {
  if (amount <= 0.01) return paint();
  const n = 5;
  for (let i = 0; i < n; i++) {
    p.save();
    p.translate((i % 2 ? 1 : -1) * amount * b.w * (0.1 + 0.06 * i), 0);
    p.beginPath();
    p.rect(b.x - b.w, b.y + (b.h * i) / n, b.w * 3, b.h / n + 0.5);
    p.clip();
    paint();
    p.restore();
  }
}

export function paintNotice(k: Kit, s: Style, b: Box, n: Notice, t: number, leaving: boolean, startedAt: number) {
  const { p } = k;
  const age = Math.max(0, k.now - startedAt);
  p.save();
  if (applyPose(p, b, s, t, leaving, k.reduced)) {
    const q = poseFor(s, t, leaving, k.reduced);
    sliced(p, b, q.slices, () => body(k, s, b, n, age));
  }
  p.restore();
  if (!k.reduced && !leaving) k.burst(s, b, age);
}

function wording(k: Kit, n: Notice): { eyebrow: string; title: string; detail: string } {
  const first = k.name(n.users[0]);
  const more = n.count - 1;
  const title = more > 0 ? k.t('liveOverlay.fx.andMore', { name: first, count: more, n: k.count(more) }) : first;
  switch (n.moment) {
    case 'tip':
      return { eyebrow: k.t('liveOverlay.fx.gift'), title, detail: n.message ?? '' };
    case 'subscribe':
      return { eyebrow: n.plan ? k.t('liveOverlay.eyebrow.subscribedTo', { plan: n.plan }) : k.t('liveOverlay.eyebrow.subscribe'), title, detail: '' };
    case 'giftSub':
      return { eyebrow: k.t('liveOverlay.eyebrow.gifted', { count: n.count }), title: first, detail: n.plan ?? '' };
    case 'rule':
      return { eyebrow: '', title: n.text ?? '', detail: '' };
    case 'arrival':
      return { eyebrow: k.t(`liveOverlay.fx.tier.${n.tier ?? 'supporter'}`), title, detail: '' };
    case 'share':
      return { eyebrow: k.t('liveOverlay.eyebrow.share'), title, detail: '' };
    case 'follow':
      return { eyebrow: k.t('liveOverlay.eyebrow.follow'), title, detail: '' };
    default:
      return { eyebrow: k.t('liveOverlay.eyebrow.join'), title, detail: '' };
  }
}

function body(k: Kit, s: Style, b: Box, n: Notice, age: number) {
  const { p } = k;
  const { skin } = s;
  plate(p, skin, b, { solid: s.plate, t: k.reduced ? 0 : k.now / 1000 });
  const c = content(skin.id, b);
  const u = unitOf(b);
  const words = wording(k, n);
  const up = (v: string) => (skin.upper ? v.toLocaleUpperCase() : v);
  const layout = LAYOUTS[skin.arrangement];
  const tall = c.w < c.h * 1.7;
  const grouped = n.users.length > 1 && (n.moment === 'join' || n.moment === 'follow' || n.moment === 'share' || n.moment === 'arrival');

  // ── The person ──
  const size = tall ? Math.min(c.h * 0.42, c.w * 0.5) : Math.min(c.h * layout.face, c.w * 0.3);
  const art = s.image ? k.media(s.image) : null;
  const max = tall ? 3 : clamp(Math.floor((c.w * 0.4) / (size * 0.62)), 1, 5);
  const faces = Math.min(n.users.length, max);
  let faceW = n.moment === 'rule' && !art ? 0 : grouped && !art ? size + size * 0.62 * (faces - 1) : size;
  const left = tall ? c.x + (c.w - faceW) / 2 : layout.side === 'left' ? c.x : c.x + c.w - faceW;
  const fx = left + size / 2;
  const fy = tall ? c.y + size / 2 : c.y + c.h / 2;
  if (faceW > 0) {
    if (art) contain(p, art, { x: left, y: fy - size / 2, w: size, h: size });
    else if (grouped) group(k, s, n.users, left, fy, size * 0.92, age, max);
    else if (n.moment === 'subscribe' || n.moment === 'giftSub') pass(k, s, n.users[0], fx, fy - size * 0.56, size * 1.1, age);
    else {
      const d = n.moment === 'follow' ? size * 0.8 : size * 0.92;
      face(k, s, n.users[0], fx, fy, d);
      if (n.moment === 'follow') halo(k, s, fx, fy, d, age);
    }
    if (n.moment === 'share' && (n.streak ?? 0) > 1) {
      const r = size * 0.42;
      const bx = left + faceW - r * 0.3;
      const by = fy + size * 0.32;
      badge(p, skin, bx, by, r * 1.16, skin.base);
      badge(p, skin, bx, by, r, skin.ink);
      drawText(p, k.count(n.streak ?? 0), bx, by, r * 0.8, { font: skin.display, px: r * 0.52 * skin.size, color: skin.base, align: 'center' });
    }
  } else faceW = 0;

  // ── The words ──
  const gap = u * 0.16;
  const box: Box = tall
    ? { x: c.x, y: c.y + size + gap * 0.7, w: c.w, h: c.h - size - gap * 0.7 }
    : { x: layout.side === 'left' && faceW ? c.x + faceW + gap : c.x, y: c.y, w: c.w - (faceW ? faceW + gap : 0), h: c.h };
  if (box.w < 4 || box.h < 4) return;

  // The figure takes what it needs at the trailing end; the words get the rest.
  const figure = n.amount ? k.money(n.amount) : '';
  if (figure) {
    const px = Math.min(box.h * 0.44, u * 0.4) * skin.size;
    const st = { font: skin.display, px, color: figureColor(s) } as const;
    const unit = k.tokens();
    const unitPx = px * 0.4;
    const natural = figureWidth(p, figure, st);
    const unitW = textWidth(p, unit, { font: skin.body, px: unitPx, weight: skin.bodyWeight });
    const roll = k.reduced ? 1 : clamp01((age - 160) / 1100);
    overPicture(k, s, u);
    if (tall) {
      const w = Math.min(natural, box.w);
      drawFigure(p, figure, box.x + box.w / 2, box.y + box.h - px * 0.7, w, { ...st, align: 'center' }, roll);
      box.h -= px * 1.2;
    } else {
      const w = Math.min(Math.max(natural, unitW), box.w * 0.46);
      drawFigure(p, figure, box.x + box.w, box.y + box.h / 2 - unitPx * 0.45, w, { ...st, align: 'right' }, roll);
      drawText(p, unit, box.x + box.w, box.y + box.h / 2 + px * 0.52, w, { font: skin.body, px: unitPx, weight: skin.bodyWeight, color: skin.soft, align: 'right' });
      box.w -= w + gap;
    }
    noGlow(p);
  }
  if (box.w < 4) return;

  const align = tall ? 'center' : layout.align;
  const ax = align === 'center' ? box.x + box.w / 2 : box.x;
  const title = up(words.title);
  const eyebrow = skin.id === 'editorial' || skin.id === 'chrome' || skin.id === 'nightclub' || skin.id === 'frost' || skin.id === 'neon' ? words.eyebrow : words.eyebrow.toLocaleUpperCase();
  const eyePx = eyebrow ? clamp(box.h * 0.17, 0, u * 0.17) : 0;
  const detail = words.detail;
  const titlePx = Math.min(box.h * (detail ? 0.36 : eyebrow ? 0.5 : 0.6), u * 0.46) * skin.size;
  const msgPx = detail ? Math.min(box.h * 0.17, u * 0.17) : 0;
  const titleStyle = { font: skin.display, px: titlePx, color: skin.ink, align, track: skin.track, shrink: 0.62 } as const;

  if (n.moment === 'rule') {
    // Words come up one after another, in up to two lines.
    let px = titlePx * 0.82;
    let lines = wrapText(p, title, box.w, { ...titleStyle, px }, 2);
    if (lines.length > 1) {
      px = Math.min(px, box.h * 0.4 * Math.min(1, skin.size));
      lines = wrapText(p, title, box.w, { ...titleStyle, px }, 2);
    }
    const lh = Math.min(box.h * 0.5, px * 1.2);
    overPicture(k, s, u);
    lines.forEach((text, i) => {
      const on = k.reduced ? 1 : ease('smooth', (age - 180 - i * 200) / 620);
      if (on <= 0) return;
      const cy = box.y + box.h / 2 + (i - (lines.length - 1) / 2) * lh;
      p.save();
      p.beginPath();
      p.rect(box.x - u * 0.05, cy - lh * 0.52, box.w * on + u * 0.1, lh * 1.04);
      p.clip();
      drawText(p, text, ax, cy + (1 - on) * lh * 0.4, box.w, { ...titleStyle, px, shrink: 1 });
      p.restore();
    });
    noGlow(p);
    return;
  }

  const lines = detail ? wrapText(p, detail, box.w, { font: skin.body, px: msgPx, weight: 600, color: skin.soft }, 2) : [];
  const eyeH = eyePx ? eyePx * 1.5 : 0;
  const total = eyeH + titlePx * 0.95 + (lines.length ? msgPx * 1.35 * lines.length + msgPx * 0.3 : 0);
  let y = box.y + (box.h - total) / 2;

  const drawEyebrow = () => {
    if (!eyePx) return;
    const st = { font: skin.body, px: eyePx * 0.86, weight: skin.bodyWeight, color: skin.soft, align, track: 0.03 } as const;
    const cy = y + eyeH / 2;
    if (layout.tag) {
      const f = fitText(p, eyebrow, box.w - eyePx, st);
      const x = align === 'center' ? ax - f.width / 2 : ax;
      const pad = eyePx * 0.4;
      const h = eyePx * 1.34;
      const box2 = { x: align === 'center' ? x - pad : x, y: cy - h / 2, w: f.width + pad * 2, h };
      if (skin.id === 'sports') poly(p, [[box2.x + h * 0.2, box2.y], [box2.x + box2.w + h * 0.2, box2.y], [box2.x + box2.w, box2.y + h], [box2.x, box2.y + h]]);
      else poly(p, [[box2.x, box2.y], [box2.x + box2.w, box2.y], [box2.x + box2.w, box2.y + h], [box2.x, box2.y + h]]);
      p.fillStyle = skin.id === 'sports' ? skin.accent : skin.id === 'blackout' ? skin.accent2 : skin.accent;
      p.fill();
      drawText(p, f.text, align === 'center' ? ax : x + pad, cy, f.width + 1, { ...st, px: f.px, align: align === 'center' ? 'center' : 'left', color: skin.id === 'blackout' ? '#ffffff' : skin.onAccent });
    } else {
      overPicture(k, s, u);
      drawText(p, eyebrow, ax, cy, box.w, st);
      noGlow(p);
    }
    y += eyeH;
  };

  if (!layout.under) drawEyebrow();
  const f = fitText(p, title, box.w, titleStyle);
  const cy = y + titlePx * 0.475;
  if (n.moment === 'follow' && f.width > 0) {
    // The ribbon unrolls behind the name first, then the name crosses it.
    const on = k.reduced ? 1 : ease('smooth', (age - 120) / 560);
    const x = align === 'center' ? ax - f.width / 2 : ax;
    p.fillStyle = tint(skin.accent, skin.id === 'neon' || skin.id === 'chrome' || skin.id === 'frost' || skin.id === 'minimal' ? 0.24 : 0.3);
    const h = f.px * 0.34;
    poly(p, [[x, cy + h * 0.55], [x + (f.width + h) * on, cy + h * 0.55], [x + (f.width + h * 0.4) * on, cy + h * 1.05], [x + (f.width + h) * on, cy + h * 1.55], [x, cy + h * 1.55]]);
    p.fill();
  }
  overPicture(k, s, u);
  if (skin.id === 'neon') glow(p, skin.accent, u * 0.14);
  drawText(p, f.text, ax, cy, f.width + 1, { ...titleStyle, px: f.px });
  noGlow(p);
  y += titlePx * 0.95;
  if (layout.under) {
    y += eyePx * 0.1;
    drawEyebrow();
  }
  if (lines.length) {
    y += msgPx * 0.3;
    overPicture(k, s, u);
    for (const text of lines) {
      drawText(p, text, ax, y + msgPx * 0.68, box.w, { font: skin.body, px: msgPx, weight: 600, color: skin.soft, align, shrink: 1 });
      y += msgPx * 1.35;
    }
    noGlow(p);
  }
}
