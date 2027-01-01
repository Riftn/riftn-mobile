/**
 * Draws the New Year fireworks and the logo's lift-off with Skia, on the UI
 * thread. Every picture follows from the time alone. Web draws the same show
 * on a 2D canvas (riftn-web src/components/app/new-year/fireworks.ts): change
 * both together. Only require this behind optionalSkia (libs/skia).
 */
import { BlendMode, ClipOp, PaintStyle, Skia, StrokeCap, TileMode, type SkCanvas, type SkPaint, type SkPath, type SkPicture } from '@shopify/react-native-skia';
import { DEHUB_MARK_PATH } from '../Halloween/dehubMarkPath';
import { WORDMARK_PARTS, WORDMARK_ROCKET } from './newYearArtwork';

const TAU = Math.PI * 2;

/** Spark colours per look; the first one also lights the logo. */
const COLOURS: Record<string, string[]> = {
  system: ['#ffd27a', '#ffffff', '#ff8fa3', '#8fc7ff'],
  'system-light': ['#d98a00', '#e0355a', '#2f6fe0', '#8a45d6'],
  colourful: ['#ffd24a', '#ff5fa2', '#5fd0ff', '#9dff7a'],
  minimal: ['#ffffff', '#cfcfcf'],
  'minimal-light': ['#111111', '#666666'],
  glass: ['#ffe6b0', '#ffffff', '#bff6ff'],
  cosmic: ['#b8c8ff', '#ffffff', '#ffe2ad', '#e09cff'],
  hazy: ['#f39bff', '#b9a5ff', '#ffd3a0', '#ffffff'],
  swarms: ['#5fd0ff', '#c9f3ff', '#ffd98a'],
  lavalamp: ['#ffd24a', '#fff0c8', '#ff9ab0'],
  winter: ['#ffe0a6', '#ffffff', '#9fe0ff', '#7dffd6'],
  war: ['#7dffcf', '#ffc46b', '#d8fff0'],
  osaka: ['#ff9cc8', '#7fe3e0', '#ffd79a', '#ffffff'],
  jungle: ['#ffe68a', '#d8ff6a', '#ffb0c8', '#ffffff'],
  island: ['#ffd27a', '#ff9d7b', '#7ff0e8', '#ffffff'],
  hacker: ['#39ff88', '#baffd4'],
  horror: ['#ff6a5a', '#ff9a6a', '#ffd0c8'],
};

/** The colours and brushes of one theme, made once and used for every frame. */
export type Kit = { light: boolean; colours: Float32Array[]; glows: SkPaint[]; line: SkPaint; fill: SkPaint; paths: SkPath[]; tails: SkPath[] };

export function makeKit(choice: string, theme: string, light: boolean): Kit {
  const names = COLOURS[choice] ?? (light ? COLOURS['system-light'] : COLOURS[theme] ?? COLOURS.system);
  const colours = names.map(name => Skia.Color(name));
  const line = Skia.Paint();
  line.setStyle(PaintStyle.Stroke);
  line.setStrokeCap(StrokeCap.Round);
  line.setAntiAlias(true);
  const fill = Skia.Paint();
  fill.setAntiAlias(true);
  return {
    light, colours, line, fill,
    // A round light of radius 1 around the origin, scaled into place.
    glows: colours.map(([r, g, b]) => {
      const paint = Skia.Paint();
      paint.setShader(Skia.Shader.MakeRadialGradient(
        { x: 0, y: 0 }, 1,
        [Float32Array.of(r, g, b, 1), Float32Array.of(r, g, b, 0.32), Float32Array.of(r, g, b, 0)],
        [0, 0.35, 1], TileMode.Clamp,
      ));
      return paint;
    }),
    paths: [0, 1, 2, 3].map(() => Skia.Path.Make()),
    tails: [0, 1, 2, 3].map(() => Skia.Path.Make()),
  };
}

function rand(n: number) {
  'worklet';
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}
function ease(from: number, to: number, x: number) {
  'worklet';
  const p = Math.min(1, Math.max(0, (x - from) / (to - from)));
  return p * p * (3 - 2 * p);
}
function blend(a: Float32Array, b: Float32Array, p: number, alpha = 1) {
  'worklet';
  return Float32Array.of(a[0] + (b[0] - a[0]) * p, a[1] + (b[1] - a[1]) * p, a[2] + (b[2] - a[2]) * p, alpha);
}
function glow(c: SkCanvas, kit: Kit, colour: number, x: number, y: number, r: number, alpha: number) {
  'worklet';
  const paint = kit.glows[colour];
  paint.setAlphaf(alpha);
  c.save();
  c.translate(x, y);
  c.scale(r, r);
  c.drawCircle(0, 0, 1, paint);
  c.restore();
}

const PEONY = 0;
const WILLOW = 1;
const RING = 2;
const LIFE = 2.2;

type Burst = { x: number; y: number; radius: number; seed: number; kind: number; scale: number; };

function burst(c: SkCanvas, kit: Kit, b: Burst, u: number) {
  'worklet';
  if (u < 0 || u > LIFE) return;
  const { light, colours, line, paths, tails } = kit;
  const colour = b.seed % colours.length;
  const other = (b.seed + 1) % colours.length;
  const swell = ease(0, 0.22, u);
  const fade = 1 - ease(LIFE * 0.35, LIFE, u);
  const count = b.kind === RING ? 32 : b.kind === WILLOW ? 40 : 52;
  const drop = (b.kind === WILLOW ? 22 : 13) * b.scale;
  const before = Math.max(0, u - (b.kind === WILLOW ? 0.44 : 0.34));
  glow(c, kit, colour, b.x, b.y, b.radius * 1.1, (light ? 0.1 : 0.28) * swell * (1 - ease(0.1, 1.3, u)));
  // Four groups twinkle on their own; the last one has the second colour.
  for (let i = 0; i < 4; i++) { paths[i].reset(); tails[i].reset(); }
  for (let i = 0; i < count; i++) {
    const n = b.seed * 91 + i;
    const angle = (i / count) * TAU + (b.kind === RING ? 0 : rand(n) * 0.5);
    const speed = b.radius * (b.kind === RING ? 0.92 : Math.sqrt(0.12 + 0.88 * rand(n + 7)));
    const out = (1 - Math.exp(-2 * u)) * speed;
    const was = (1 - Math.exp(-2 * before)) * speed;
    const x = b.x + Math.cos(angle) * out;
    const y = b.y + Math.sin(angle) * out + drop * u * u;
    const px = b.x + Math.cos(angle) * was;
    const py = b.y + Math.sin(angle) * was + drop * before * before;
    const group = i % 5 === 0 ? 3 : i % 3;
    tails[group].moveTo(px, py).lineTo((px + x) / 2, (py + y) / 2);
    paths[group].moveTo((px + x) / 2, (py + y) / 2).lineTo(x, y);
  }
  line.setStrokeWidth((light ? 2 : 1.9) * b.scale * (1 - (0.45 * u) / LIFE));
  for (let i = 0; i < 4; i++) {
    const alpha = swell * fade * (0.76 + 0.24 * Math.sin(u * 9 + i * 1.6)) * (light ? 0.8 : 0.95);
    line.setColor(colours[i === 3 ? other : colour]);
    line.setAlphaf(alpha * 0.4);
    c.drawPath(tails[i], line);
    line.setAlphaf(alpha);
    c.drawPath(paths[i], line);
  }
}

const RISE = 1.15;

/** The sky at `t` seconds: one rocket every `gap` seconds, placed by its number. All of it bursts below `top`, where the bars end. */
export function skyPicture(kit: Kit, w: number, h: number, t: number, gap: number, top: number): SkPicture {
  'worklet';
  const recorder = Skia.PictureRecorder();
  const c = recorder.beginRecording(Skia.XYWHRect(0, 0, w, h));
  for (let n = Math.floor(t / gap); n >= 0 && t - n * gap < RISE + LIFE; n--) {
    const u = t - n * gap;
    // Every other one goes up around the stories, where no post or glass covers
    // it; the rest keep to the sides.
    const x = w * (n % 2 === 0 ? 0.12 + 0.76 * rand(n + 5) : n % 4 === 1 ? 0.76 + 0.18 * rand(n) : 0.06 + 0.18 * rand(n));
    const radius = (n % 2 ? 130 : 90) * (0.8 + 0.5 * rand(n + 3));
    const y = Math.max(top + radius * 1.1, h * (n % 2 === 0 ? 0.1 + 0.12 * rand(n + 60) : 0.08 + 0.62 * rand(n + 60)));
    const seed = n % 997;
    if (u < RISE) {
      const p = 1 - Math.pow(1 - u / RISE, 2.2);
      const from = Math.min(h + 20, y + h * 0.42);
      const head = from + (y - from) * p;
      kit.line.setColor(kit.colours[seed % kit.colours.length]);
      kit.line.setAlphaf(0.6 * ease(0, 0.25, u) * (1 - ease(0.85, 1, u / RISE)));
      kit.line.setStrokeWidth(1.6);
      c.drawLine(x, head + 46 * (1 - u / RISE) + 8, x, head, kit.line);
    }
    burst(c, kit, { x, y, radius, seed, kind: [PEONY, WILLOW, RING][n % 3], scale: 1 }, u - RISE + 0.06);
  }
  return recorder.finishRecordingAsPicture();
}

/** Seconds the logo takes from the first spark until it is whole again. */
export const LOGO_SECONDS = 4.4;
const LIFT = 1;
const POP = 1.62;
const BACK = 2.7;

type Box = { x: number; y: number; width: number; height: number };
export type LogoArt = { parts: SkPath[]; rocket: number; box: Box; rocketBox: Box };

function makeArt(paths: string[], rocket: number, box?: Box): LogoArt {
  const parts = paths.map(d => Skia.Path.MakeFromSVGString(d)!);
  const whole = Skia.Path.Make();
  parts.forEach(part => whole.addPath(part));
  const plain = ({ x, y, width, height }: Box) => ({ x, y, width, height });
  return { parts, rocket, box: box ?? plain(whole.getBounds()), rocketBox: plain(parts[rocket].getBounds()) };
}

let mark: LogoArt | undefined;
let word: LogoArt | undefined;
/** Left arm, right arm, bar. */
export const markArt = () => (mark ??= makeArt(DEHUB_MARK_PATH.split(/(?=M)/), 2));
export const wordArt = () => (word ??= makeArt(WORDMARK_PARTS, WORDMARK_ROCKET, { x: 0, y: 0, width: 720, height: 213 }));

/** The logo at `u` seconds: its bar (or the I) lifts off, bursts, and sparks build it again. `roof` is the room above it. */
export function logoPicture(kit: Kit, art: LogoArt, at: Box, ink: Float32Array, u: number, size: { width: number; height: number }, roof: number): SkPicture {
  'worklet';
  const recorder = Skia.PictureRecorder();
  const c = recorder.beginRecording(Skia.XYWHRect(0, 0, size.width, size.height));
  const { fill, light } = kit;
  const colour = kit.colours[0];
  const s = at.width / art.box.width;
  const bar = {
    x: at.x + (art.rocketBox.x + art.rocketBox.width / 2 - art.box.x) * s,
    y: at.y + (art.rocketBox.y - art.box.y) * s,
    w: art.rocketBox.width * s,
    h: art.rocketBox.height * s,
  };
  const scale = Math.max(0.8, at.height / 40);
  const part = (i: number, paint: Float32Array, dx: number, dy: number) => {
    'worklet';
    c.save();
    c.translate(at.x + dx, at.y + dy);
    c.scale(s, s);
    c.translate(-art.box.x, -art.box.y);
    fill.setColor(paint);
    c.drawPath(art.parts[i], fill);
    c.restore();
  };
  fill.setBlendMode(BlendMode.SrcOver);

  const lit = ease(POP, POP + 0.25, u) * (1 - ease(POP + 0.4, POP + 2.2, u));
  for (let i = 0; i < art.parts.length; i++) if (i !== art.rocket) part(i, blend(ink, colour, lit * 0.75), 0, 0);

  const lift = u < LIFT ? 0 : Math.pow(Math.min(1, (u - LIFT) / (POP - LIFT)), 2);
  const ceiling = at.y - roof;
  const dy = -lift * Math.min(bar.h * 0.6, bar.y - ceiling);
  const gone = ease(POP - 0.12, POP + 0.06, u);
  if (gone < 1) {
    const shake = u > 0.4 && u < LIFT ? Math.sin(u * 60) * 0.35 * scale * ease(0.4, 0.9, u) : 0;
    part(art.rocket, blend(ink, colour, ease(0.3, LIFT, u) * 0.8, 1 - gone), shake, dy);
  }
  const built = ease(BACK, BACK + 1, u);
  if (built > 0) {
    c.save();
    c.clipRect(Skia.XYWHRect(bar.x - bar.w, bar.y + bar.h * (1 - built), bar.w * 2, bar.h * built + 1), ClipOp.Intersect, true);
    part(art.rocket, blend(colour, ink, ease(BACK + 0.7, BACK + 1.6, u)), 0, 0);
    c.restore();
  }

  fill.setBlendMode(light ? BlendMode.SrcOver : BlendMode.Plus);
  const flame = ease(0.25, 0.7, u) * (1 - gone);
  if (flame > 0) {
    const foot = bar.y + bar.h + dy;
    glow(c, kit, 0, bar.x, foot, 9 * scale, 0.5 * flame);
    for (let i = 0; i < 24; i++) {
      const f = (rand(i) + u * 2.6) % 1;
      const angle = TAU / 4 + (rand(i + 5) - 0.5) * 1.9;
      const d = f * (7 + 7 * rand(i + 9)) * scale;
      fill.setColor(i % 3 ? colour : kit.colours[1]);
      fill.setAlphaf((1 - f) * flame);
      c.drawCircle(bar.x + Math.cos(angle) * d * 0.8, foot + Math.sin(angle) * d, 0.75 * scale * (1 - f * 0.5), fill);
    }
  }
  if (built > 0 && built < 1) {
    fill.setColor(colour);
    for (let i = 0; i < 16; i++) {
      const f = (rand(i) + u * 2) % 1;
      const angle = rand(i + 3) * TAU;
      const d = (1 - f) * 9 * scale;
      fill.setAlphaf(f * (1 - built * 0.5));
      c.drawCircle(bar.x + Math.cos(angle) * d, bar.y + bar.h * (1 - built) + Math.sin(angle) * d, 0.7 * scale, fill);
    }
  }
  // Under a low ceiling it opens further down and smaller, so no spark is cut.
  const reach = 30 * scale;
  const y = Math.max(bar.y + dy + bar.h * 0.45, Math.min(at.y + at.height / 2, ceiling + reach));
  burst(c, kit, { x: bar.x, y, radius: Math.min(reach, y - ceiling), seed: 0, kind: PEONY, scale: 0.62 * scale }, u - POP + 0.04);
  return recorder.finishRecordingAsPicture();
}
