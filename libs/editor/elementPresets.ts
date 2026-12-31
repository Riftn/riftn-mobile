/**
 * Ready-made elements for the Elements panel. Every preset is an ordinary
 * shape layer (a shape kind plus geometry, paint, rotation, connector style or
 * library symbol), so it saves, syncs and exports exactly like a shape the
 * person drew themselves and opens unchanged in the other app. Keep this file
 * identical in riftn-web (src/lib/editor) and riftn-mobile (libs/editor).
 */
import type { ShapeClip, ShapeKind } from "./types";
import { shapePolygon, type ShapeGeometryOptions } from "./shapeGeometry";
import { connectorGeometry, type ConnectorStyle } from "./connectors";
import { VECTOR_SYMBOLS } from "./vectorSymbols";

export const ELEMENT_CATEGORIES = ["shapes", "lines", "arrows", "frames", "bubbles", "badges", "stickers"] as const;
export type ElementCategory = (typeof ELEMENT_CATEGORIES)[number];
export const ELEMENT_NAMES = ["rectangle", "circle", "triangle", "diamond", "polygon", "star", "heart", "cross", "line", "connector", "arrow", "frame", "speechBubble", "burst", "seal", "ribbon", "sticker"] as const;
export type ElementName = (typeof ELEMENT_NAMES)[number];

export interface ElementPaint { color: string; width: number; dash?: number[] }
export interface ElementPreset {
  id: string;
  category: ElementCategory;
  name: ElementName;
  shape: ShapeKind;
  /** Width over height of the inserted layer, in pixels. */
  ratio: number;
  fill: string | null;
  fillOpacity?: number;
  stroke?: ElementPaint | null;
  /** Corner radius for rectangles, px relative to 1080p. */
  radius?: number;
  geometry?: ShapeGeometryOptions;
  /** Degrees, clockwise. */
  rotation?: number;
  flipH?: boolean;
  flipV?: boolean;
  connector?: ConnectorStyle;
  symbol?: string;
  strokeCap?: "round" | "butt" | "square";
  strokeJoin?: "round" | "bevel" | "miter";
}

const WHITE = "#ffffff", VIOLET = "#7c5cff", YELLOW = "#ffd23f", CORAL = "#ff5a5f", TEAL = "#19c3a6", SKY = "#3ba7ff", PINK = "#ff7ac6", ORANGE = "#ff9f1c", LIME = "#9be15d";
const PALETTE = [WHITE, YELLOW, SKY, CORAL, TEAL, VIOLET, PINK, ORANGE, LIME];
const DASH = [24, 16], LONG_DASH = [40, 20], DOT = [1, 18], DASH_DOT = [30, 14, 2, 14];

type Spec = Omit<ElementPreset, "id" | "category">;
function group(category: ElementCategory, specs: Spec[]): ElementPreset[] {
  return specs.map((spec, index) => ({ ...spec, id: `${category}-${index + 1}`, category }));
}
const solid = (name: ElementName, shape: ShapeKind, fill: string, extra: Partial<Spec> = {}): Spec => ({ name, shape, ratio: 1, fill, ...extra });
const outline = (name: ElementName, shape: ShapeKind, color: string, width: number, extra: Partial<Spec> = {}): Spec => ({ name, shape, ratio: 1, fill: null, stroke: { color, width }, ...extra });
const line = (color: string, width: number, extra: Partial<Spec> = {}): Spec => ({ name: "line", shape: "line", ratio: 16, fill: color, stroke: { color, width }, ...extra });
const arrow = (color: string, width: number, extra: Partial<Spec> = {}): Spec => ({ name: "arrow", shape: "arrow", ratio: 6, fill: color, stroke: { color, width }, ...extra });
const connector = (name: ElementName, route: ConnectorStyle["route"], start: ConnectorStyle["start"], end: ConnectorStyle["end"], color: string, width: number, extra: Partial<Spec> = {}, bend = 0.5): Spec =>
  ({ name, shape: "line", ratio: route === "straight" ? 30 : 2.5, fill: null, stroke: { color, width }, connector: { route, start, end, bend }, ...extra });
const bubble = (fill: string | null, extra: Partial<Spec> = {}): Spec => ({ name: "speechBubble", shape: "speech-bubble", ratio: 1.3, fill, ...extra });
const burst = (name: ElementName, points: number, innerRatio: number, fill: string | null, extra: Partial<Spec> = {}): Spec => ({ name, shape: "star", ratio: 1, fill, geometry: { points, innerRatio }, ...extra });

export const ELEMENT_PRESETS: ElementPreset[] = [
  ...group("shapes", [
    solid("rectangle", "rect", VIOLET),
    solid("rectangle", "rect", TEAL, { radius: 60 }),
    solid("rectangle", "rect", SKY, { ratio: 1.6 }),
    solid("rectangle", "rect", CORAL, { ratio: 1.6, radius: 40 }),
    solid("rectangle", "rect", YELLOW, { ratio: 3, radius: 540 }),
    solid("rectangle", "rect", WHITE, { ratio: 0.7, radius: 24 }),
    solid("circle", "ellipse", CORAL),
    solid("circle", "ellipse", SKY, { ratio: 1.5 }),
    solid("circle", "ellipse", LIME, { ratio: 0.7 }),
    solid("triangle", "triangle", YELLOW),
    solid("triangle", "triangle", TEAL, { rotation: 180 }),
    solid("triangle", "triangle", VIOLET, { ratio: 1.4 }),
    solid("triangle", "triangle", PINK, { rotation: 90 }),
    solid("diamond", "diamond", SKY),
    solid("diamond", "diamond", PINK, { ratio: 0.7 }),
    solid("polygon", "pentagon", ORANGE),
    solid("polygon", "hexagon", TEAL),
    solid("polygon", "octagon", CORAL),
    solid("polygon", "polygon", VIOLET, { geometry: { sides: 7 } }),
    solid("polygon", "polygon", LIME, { geometry: { sides: 9 } }),
    solid("polygon", "polygon", SKY, { geometry: { sides: 10 } }),
    solid("polygon", "polygon", YELLOW, { geometry: { sides: 12 } }),
    solid("star", "star", YELLOW),
    solid("star", "star", WHITE, { geometry: { points: 4, innerRatio: 0.25 } }),
    solid("star", "star", SKY, { geometry: { points: 4, innerRatio: 0.45 } }),
    solid("star", "star", PINK, { geometry: { points: 6, innerRatio: 0.55 } }),
    solid("star", "star", ORANGE, { geometry: { points: 8, innerRatio: 0.5 } }),
    solid("star", "star", TEAL, { geometry: { points: 5, innerRatio: 0.62 } }),
    solid("heart", "heart", CORAL),
    solid("heart", "heart", PINK, { ratio: 1.2 }),
    solid("cross", "cross", VIOLET),
    solid("cross", "cross", CORAL, { geometry: { armWidth: 0.2 } }),
    solid("cross", "cross", WHITE, { geometry: { armWidth: 0.25 }, rotation: 45 }),
    solid("polygon", "parallelogram", SKY, { ratio: 1.5 }),
    solid("polygon", "trapezoid", LIME, { ratio: 1.4 }),
  ]),
  ...group("lines", [
    line(WHITE, 8),
    line(WHITE, 4),
    line(WHITE, 16),
    line(WHITE, 28, { strokeCap: "round" }),
    line(YELLOW, 8),
    line(CORAL, 12, { strokeCap: "round" }),
    line(WHITE, 8, { stroke: { color: WHITE, width: 8, dash: DASH } }),
    line(SKY, 10, { stroke: { color: SKY, width: 10, dash: LONG_DASH } }),
    line(WHITE, 10, { stroke: { color: WHITE, width: 10, dash: DOT }, strokeCap: "round" }),
    line(TEAL, 8, { stroke: { color: TEAL, width: 8, dash: DASH_DOT } }),
    line(PINK, 14, { stroke: { color: PINK, width: 14, dash: DOT }, strokeCap: "round" }),
    line(WHITE, 8, { rotation: 90 }),
    line(WHITE, 8, { rotation: 45 }),
    line(YELLOW, 8, { rotation: -30, stroke: { color: YELLOW, width: 8, dash: DASH } }),
    connector("connector", "straight", "circle", "circle", WHITE, 6),
    connector("connector", "straight", "diamond", "diamond", YELLOW, 6),
    connector("connector", "straight", "circle", "none", SKY, 6),
    connector("connector", "elbow", "none", "none", WHITE, 6),
    connector("connector", "elbow", "circle", "circle", TEAL, 6),
    connector("connector", "elbow", "none", "none", WHITE, 6, { stroke: { color: WHITE, width: 6, dash: DASH } }),
    connector("connector", "curve", "none", "none", WHITE, 6),
    connector("connector", "curve", "circle", "circle", CORAL, 6),
    connector("connector", "curve", "none", "none", LIME, 6, { stroke: { color: LIME, width: 6, dash: DASH } }),
    connector("connector", "curve", "diamond", "circle", PINK, 6, {}, 0.25),
  ]),
  ...group("arrows", [
    ...[0, 45, 90, 135, 180, 225, 270, 315].map(rotation => arrow(WHITE, 8, rotation ? { rotation } : {})),
    arrow(YELLOW, 16, { ratio: 5 }),
    arrow(CORAL, 8, { stroke: { color: CORAL, width: 8, dash: DASH } }),
    arrow(SKY, 5),
    arrow(TEAL, 24, { ratio: 4, strokeCap: "round", strokeJoin: "round" }),
    connector("arrow", "straight", "none", "arrow", WHITE, 6),
    connector("arrow", "straight", "arrow", "arrow", YELLOW, 6),
    connector("arrow", "straight", "circle", "arrow", TEAL, 6),
    connector("arrow", "straight", "diamond", "arrow", PINK, 6),
    connector("arrow", "straight", "none", "arrow", WHITE, 6, { stroke: { color: WHITE, width: 6, dash: DASH } }),
    connector("arrow", "elbow", "none", "arrow", WHITE, 6),
    connector("arrow", "elbow", "arrow", "arrow", SKY, 6),
    connector("arrow", "elbow", "none", "arrow", CORAL, 6, { stroke: { color: CORAL, width: 6, dash: DASH } }),
    connector("arrow", "elbow", "circle", "arrow", LIME, 6, {}, 0.25),
    connector("arrow", "curve", "none", "arrow", WHITE, 6),
    connector("arrow", "curve", "arrow", "arrow", PINK, 6),
    connector("arrow", "curve", "none", "arrow", LIME, 6, { stroke: { color: LIME, width: 6, dash: DASH } }),
    connector("arrow", "curve", "none", "arrow", YELLOW, 6, {}, 0.2),
    connector("arrow", "curve", "none", "arrow", ORANGE, 6, {}, 0.8),
    solid("arrow", "chevron", YELLOW, { ratio: 1.4, geometry: { inset: 0.5 } }),
    solid("arrow", "chevron", SKY, { ratio: 1.4, geometry: { inset: 0.5 }, rotation: 180 }),
    solid("arrow", "chevron", TEAL, { ratio: 1.4, geometry: { inset: 0.5 }, rotation: 90 }),
    solid("arrow", "chevron", CORAL, { ratio: 1.4, geometry: { inset: 0.5 }, rotation: 270 }),
    solid("arrow", "chevron", VIOLET, { ratio: 1.2, geometry: { inset: 0.7 } }),
    solid("arrow", "chevron", WHITE, { ratio: 2, geometry: { inset: 0.85 } }),
    solid("arrow", "triangle", WHITE, { ratio: 1.1, rotation: 90 }),
  ]),
  ...group("frames", [
    outline("frame", "rect", WHITE, 8),
    outline("frame", "rect", WHITE, 8, { radius: 40 }),
    outline("frame", "rect", WHITE, 8, { radius: 120 }),
    outline("frame", "rect", WHITE, 8, { ratio: 1.6 }),
    outline("frame", "rect", WHITE, 8, { ratio: 0.8 }),
    outline("frame", "rect", YELLOW, 12, { ratio: 1.6, radius: 40 }),
    outline("frame", "rect", WHITE, 6, { stroke: { color: WHITE, width: 6, dash: [30, 18] } }),
    outline("frame", "rect", SKY, 8, { stroke: { color: SKY, width: 8, dash: DOT }, strokeCap: "round", radius: 32 }),
    outline("frame", "rect", VIOLET, 24),
    outline("frame", "rect", WHITE, 3, { ratio: 1.6 }),
    outline("frame", "rect", WHITE, 6, { fill: WHITE, fillOpacity: 0.12, radius: 32 }),
    outline("frame", "rect", CORAL, 10, { ratio: 0.5625, radius: 48 }),
    outline("frame", "ellipse", WHITE, 8),
    outline("frame", "ellipse", WHITE, 6, { stroke: { color: WHITE, width: 6, dash: DASH } }),
    outline("frame", "ellipse", SKY, 10, { ratio: 1.5 }),
    outline("frame", "hexagon", TEAL, 8),
    outline("frame", "octagon", CORAL, 8),
    outline("frame", "diamond", YELLOW, 8),
    outline("frame", "polygon", PINK, 8, { geometry: { sides: 12 } }),
    outline("frame", "heart", CORAL, 8),
    outline("frame", "triangle", LIME, 8),
    outline("frame", "star", YELLOW, 8),
  ]),
  ...group("bubbles", [
    bubble(WHITE),
    bubble(VIOLET),
    bubble(YELLOW),
    bubble(SKY),
    bubble(CORAL),
    bubble(WHITE, { flipH: true }),
    bubble(TEAL, { flipH: true }),
    bubble(null, { stroke: { color: WHITE, width: 8 } }),
    bubble(null, { stroke: { color: WHITE, width: 8, dash: [20, 14] } }),
    bubble(null, { stroke: { color: YELLOW, width: 10 }, flipH: true }),
    bubble(WHITE, { ratio: 2 }),
    bubble(PINK, { ratio: 1 }),
    bubble(WHITE, { stroke: { color: WHITE, width: 28 }, strokeJoin: "round" }),
    bubble(LIME, { stroke: { color: LIME, width: 28 }, strokeJoin: "round", flipH: true }),
    bubble(WHITE, { flipV: true }),
    bubble(SKY, { flipV: true, flipH: true }),
    bubble(WHITE, { stroke: { color: VIOLET, width: 10 } }),
  ]),
  ...group("badges", [
    burst("burst", 12, 0.72, YELLOW),
    burst("burst", 16, 0.78, CORAL),
    burst("burst", 20, 0.8, SKY),
    burst("burst", 24, 0.85, VIOLET),
    burst("burst", 10, 0.6, ORANGE),
    burst("burst", 14, 0.7, PINK),
    burst("burst", 32, 0.88, LIME),
    burst("burst", 8, 0.7, TEAL),
    burst("burst", 16, 0.78, null, { stroke: { color: YELLOW, width: 8 } }),
    burst("burst", 12, 0.72, CORAL, { stroke: { color: WHITE, width: 8 } }),
    burst("seal", 28, 0.9, YELLOW),
    burst("seal", 32, 0.92, TEAL),
    burst("seal", 24, 0.9, CORAL),
    burst("seal", 20, 0.88, WHITE),
    burst("seal", 30, 0.9, null, { stroke: { color: WHITE, width: 6 } }),
    { name: "ribbon", shape: "parallelogram", ratio: 3.5, fill: CORAL, geometry: { inset: 0.2 } },
    { name: "ribbon", shape: "chevron", ratio: 4, fill: YELLOW, geometry: { inset: 0.92 } },
    { name: "ribbon", shape: "trapezoid", ratio: 3, fill: VIOLET, geometry: { inset: 0.15 } },
    { name: "ribbon", shape: "parallelogram", ratio: 3, fill: SKY, geometry: { inset: 0.3 }, flipH: true },
    { name: "ribbon", shape: "chevron", ratio: 4, fill: TEAL, geometry: { inset: 0.92 }, rotation: 180 },
    solid("circle", "ellipse", CORAL, { stroke: { color: WHITE, width: 10 } }),
    solid("rectangle", "rect", YELLOW, { ratio: 2.8, radius: 540 }),
    outline("rectangle", "rect", WHITE, 6, { ratio: 2.8, radius: 540 }),
    solid("polygon", "hexagon", TEAL, { stroke: { color: WHITE, width: 8 } }),
    solid("polygon", "octagon", CORAL, { stroke: { color: WHITE, width: 8 } }),
    solid("polygon", "polygon", VIOLET, { geometry: { sides: 12 }, stroke: { color: YELLOW, width: 8 } }),
  ]),
  ...group("stickers", VECTOR_SYMBOLS.map((symbol, index): Spec => ({ name: "sticker", shape: "rect", ratio: 1, fill: null, stroke: { color: PALETTE[index % PALETTE.length], width: 8 }, symbol: symbol.id }))),
];

export function elementPresetsIn(category: ElementCategory): ElementPreset[] {
  return ELEMENT_PRESETS.filter(preset => preset.category === category);
}

/** Pixel size of a preset's longer side at insertion, relative to the page's shorter side. */
const INSERT_SIZE = 0.32;

/**
 * The layer fields a preset sets, for the store's add-shape action. Sizes are
 * fractions of the page, so the preset keeps its proportions on any page.
 */
export function elementPresetPatch(preset: ElementPreset, pageWidth: number, pageHeight: number): Partial<ShapeClip> {
  const long = Math.min(pageWidth, pageHeight) * INSERT_SIZE;
  const pixelWidth = preset.ratio >= 1 ? long : long * preset.ratio, pixelHeight = pixelWidth / preset.ratio;
  const patch: Partial<ShapeClip> = { w: pixelWidth / pageWidth, h: pixelHeight / pageHeight, fill: preset.fill, stroke: preset.stroke ? { color: preset.stroke.color, width: preset.stroke.width, ...(preset.stroke.dash ? { dash: [...preset.stroke.dash] } : {}) } : null };
  if (preset.fillOpacity !== undefined) patch.fillOpacity = preset.fillOpacity;
  if (preset.radius !== undefined) patch.radius = preset.radius;
  if (preset.geometry) patch.geometry = { ...preset.geometry };
  if (preset.connector) patch.connector = { ...preset.connector };
  if (preset.symbol) patch.symbol = preset.symbol;
  if (preset.strokeCap) patch.strokeCap = preset.strokeCap;
  if (preset.strokeJoin) patch.strokeJoin = preset.strokeJoin;
  if (preset.rotation || preset.flipH || preset.flipV) patch.transform = { x: 0.5, y: 0.5, scale: 1, rotation: preset.rotation ?? 0, ...(preset.flipH ? { flipH: true } : {}), ...(preset.flipV ? { flipV: true } : {}) };
  return patch;
}

export interface ElementPreviewPart { d: string; fill: string | null; fillOpacity?: number; stroke: string | null; width: number; dash?: number[]; cap: "round" | "butt" | "square"; join: "round" | "bevel" | "miter" }
interface RawPart { points: number[][]; closed: boolean; fill: string | null; stroke: string | null }

function ellipsePoints(cx: number, cy: number, rx: number, ry: number, steps = 40): number[][] {
  return Array.from({ length: steps }, (_, index) => { const angle = index / steps * Math.PI * 2; return [cx + Math.cos(angle) * rx, cy + Math.sin(angle) * ry]; });
}
function cubic(from: number[], a: number[], b: number[], to: number[], steps = 16): number[][] {
  return Array.from({ length: steps }, (_, index) => {
    const t = (index + 1) / steps, u = 1 - t;
    return [0, 1].map(axis => u * u * u * from[axis] + 3 * u * u * t * a[axis] + 3 * u * t * t * b[axis] + t * t * t * to[axis]);
  });
}
function roundRect(width: number, height: number, radius: number): number[][] {
  const x = width / 2, y = height / 2, r = Math.max(0, Math.min(radius, x, y));
  if (!r) return [[-x, -y], [x, -y], [x, y], [-x, y]];
  const corner = (cx: number, cy: number, from: number) => Array.from({ length: 7 }, (_, index) => { const angle = (from + index * 15) * Math.PI / 180; return [cx + Math.cos(angle) * r, cy + Math.sin(angle) * r]; });
  return [...corner(x - r, -y + r, -90), ...corner(x - r, y - r, 0), ...corner(-x + r, y - r, 90), ...corner(-x + r, -y + r, 180)];
}

/** Pixel size the preview geometry is built at; matches a 1080p insertion. */
const PREVIEW_LONG = 100, INSERT_PIXELS = 1080 * INSERT_SIZE;

function rawParts(preset: ElementPreset): RawPart[] {
  const width = preset.ratio >= 1 ? PREVIEW_LONG : PREVIEW_LONG * preset.ratio, height = width / preset.ratio, x = width / 2, y = height / 2;
  const unit = PREVIEW_LONG / INSERT_PIXELS, colour = preset.stroke?.color ?? null;
  const body = (points: number[][], closed = true): RawPart[] => [{ points, closed, fill: closed ? preset.fill : null, stroke: colour }];
  if (preset.symbol) {
    const symbol = VECTOR_SYMBOLS.find(item => item.id === preset.symbol);
    const sx = (value: number) => (value / 24 - 0.5) * width, sy = (value: number) => (value / 24 - 0.5) * height;
    return (symbol?.parts ?? []).map(part => part.ellipse
      ? { points: ellipsePoints(sx(part.ellipse[0]), sy(part.ellipse[1]), part.ellipse[2] / 24 * width, (part.ellipse[3] ?? part.ellipse[2]) / 24 * height, 20), closed: true, fill: null, stroke: colour }
      : { points: (part.points ?? []).map(([px, py]) => [sx(px), sy(py)]), closed: !!part.closed, fill: null, stroke: colour });
  }
  if (preset.connector) {
    const geometry = connectorGeometry(width, height, preset.connector), points = geometry.points, controls = geometry.controls;
    const path = controls ? [points[0], ...cubic(points[0], controls[0], controls[1], points[1], 24)] : points;
    const lineWidth = (preset.stroke?.width ?? 6) * unit, size = Math.min(width / 5, Math.max(lineWidth * 3.5, width / 35));
    const parts: RawPart[] = [{ points: path, closed: false, fill: null, stroke: colour }];
    for (const end of [false, true]) {
      const cap = end ? preset.connector.end : preset.connector.start;
      if (cap === "none") continue;
      const tip = end ? points[points.length - 1] : points[0];
      const from = controls ? controls[end ? 1 : 0] : points[end ? points.length - 2 : 1];
      const angle = Math.atan2(tip[1] - from[1], tip[0] - from[0]), dx = Math.cos(angle), dy = Math.sin(angle), cx = tip[0] - dx * size / 2, cy = tip[1] - dy * size / 2;
      const head = cap === "circle" ? ellipsePoints(cx, cy, size / 2, size / 2, 16)
        : [tip, [cx - dy * size / 2, cy + dx * size / 2], cap === "diamond" ? [tip[0] - dx * size, tip[1] - dy * size] : [tip[0] - dx * size * 0.85, tip[1] - dy * size * 0.85], [cx + dy * size / 2, cy - dx * size / 2]];
      parts.push({ points: head, closed: true, fill: colour, stroke: null });
    }
    return parts;
  }
  const polygon = shapePolygon(preset.shape, width, height, preset.geometry);
  if (polygon) return body(polygon);
  switch (preset.shape) {
    case "rect": return body(roundRect(width, height, (preset.radius ?? 0) * unit));
    case "ellipse": return body(ellipsePoints(0, 0, x, y));
    case "triangle": return body([[0, -y], [x, y], [-x, y]]);
    case "hexagon": return body(Array.from({ length: 6 }, (_, index) => [Math.cos(Math.PI / 3 * index) * x, Math.sin(Math.PI / 3 * index) * y]));
    case "heart": return body([[0, y], ...cubic([0, y], [-x * 1.1, y * 0.1], [-x * 0.9, -y * 1.1], [0, -y * 0.45]), ...cubic([0, -y * 0.45], [x * 0.9, -y * 1.1], [x * 1.1, y * 0.1], [0, y])]);
    case "line": return body([[-x, 0], [x, 0]], false);
    case "arrow": {
      const head = Math.min(width * 0.3, Math.max(height * 1.5, 12 * unit));
      return [...body([[-x, 0], [x, 0]], false), ...body([[x - head, -head * 0.6], [x, 0], [x - head, head * 0.6]], false)];
    }
    default: return body(roundRect(width, height, 0));
  }
}

const previews = new Map<string, ElementPreviewPart[]>();

/**
 * Preview paths for a preset, fitted inside a box of `size` centred on 0,0
 * (use viewBox "-20 -20 40 40" with the default size).
 */
export function elementPreview(preset: ElementPreset, size = 32): ElementPreviewPart[] {
  const key = `${preset.id}:${size}`, cached = previews.get(key);
  if (cached) return cached;
  const angle = (preset.rotation ?? 0) * Math.PI / 180, cos = Math.cos(angle), sin = Math.sin(angle);
  const parts = rawParts(preset).map(part => ({ ...part, points: part.points.map(([px, py]) => { const fx = preset.flipH ? -px : px, fy = preset.flipV ? -py : py; return [fx * cos - fy * sin, fx * sin + fy * cos]; }) }));
  const all = parts.flatMap(part => part.points);
  const xs = all.map(point => point[0]), ys = all.map(point => point[1]);
  const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
  const scale = size / Math.max(maxX - minX, maxY - minY, 1e-6), midX = (minX + maxX) / 2, midY = (minY + maxY) / 2;
  const strokePixels = preset.stroke?.width ?? 8, width = Math.max(1, Math.min(4.5, strokePixels / 4)), ratio = width / strokePixels;
  const dash = preset.stroke?.dash?.map(value => Math.max(0.5, value * ratio));
  const n = (value: number) => Math.round(value * 100) / 100;
  const result = parts.filter(part => part.points.length).map((part): ElementPreviewPart => ({
    d: part.points.map((point, index) => `${index ? "L" : "M"}${n((point[0] - midX) * scale)} ${n((point[1] - midY) * scale)}`).join(" ") + (part.closed ? " Z" : ""),
    fill: part.fill,
    ...(part.fill && preset.fillOpacity !== undefined ? { fillOpacity: preset.fillOpacity } : {}),
    stroke: part.stroke,
    width,
    ...(dash && part.stroke ? { dash } : {}),
    cap: preset.strokeCap ?? (preset.symbol || preset.connector ? "round" : "butt"),
    join: preset.strokeJoin ?? (preset.symbol || preset.connector ? "round" : "miter"),
  }));
  previews.set(key, result);
  return result;
}
