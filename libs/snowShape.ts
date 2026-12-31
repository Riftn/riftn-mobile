/**
 * The outline of a strip of snow lying on a box's top edge, drawn to the box's
 * own width and corners. Web's strips (src/assets/christmas) use the same shape.
 */

type Point = readonly [number, number];
export interface SnowShape {
  /** The whole strip, closed. */
  body: string;
  /** Its shaded underside, closed. */
  under: string;
  /** How far the strip reaches over the box's top edge. */
  above: number;
  height: number;
}

/** The pattern repeats every this many points. */
const REPEAT = 160;
const STEP = 2;

function randoms(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Smooth bumps from 0 to 1, `cells` of them in every repeat. */
function bumps(seed: number, cells: number): (x: number) => number {
  const next = randoms(seed);
  const values = Array.from({ length: cells }, next);
  return (x) => {
    const at = ((((x / REPEAT) % 1) + 1) % 1) * cells;
    const i = Math.floor(at);
    const f = (at - i) * (at - i) * (3 - 2 * (at - i));
    return values[i % cells] * (1 - f) + values[(i + 1) % cells] * f;
  };
}

const n = (value: number) => String(Math.round(value * 100) / 100);

/** A soft line through the points: each one bends the curve, none makes a corner. */
function through(points: Point[]): string {
  let path = `${n(points[0][0])} ${n(points[0][1])}`;
  for (let i = 1; i < points.length - 1; i++) {
    const [x, y] = points[i];
    path += `Q${n(x)} ${n(y)} ${n((x + points[i + 1][0]) / 2)} ${n((y + points[i + 1][1]) / 2)}`;
  }
  const last = points[points.length - 1];
  return `${path}L${n(last[0])} ${n(last[1])}`;
}

/** `depth` is roughly how thick the snow lies. */
export function snowShape(width: number, radius: number, depth: number, seed: number): SnowShape {
  const big = bumps(seed, Math.max(3, Math.round(REPEAT / (depth * 4.2))));
  const fine = bumps(seed + 9, Math.round(REPEAT / (depth * 1.6)));
  const drip = bumps(seed + 5, Math.round(REPEAT / (depth * 2.1)));
  const above = depth + 4;
  const inset = radius * (radius > 20 ? 0.35 : 0.18);
  const edge = (x: number) => {
    const fromSide = Math.min(x, width - x);
    return fromSide >= radius ? above : above + radius - Math.sqrt(Math.max(0, radius ** 2 - (radius - fromSide) ** 2));
  };
  const top: Point[] = [];
  const bottom: Point[] = [];
  const steps = Math.max(8, Math.ceil((width - inset * 2) / STEP));
  for (let i = 0; i <= steps; i++) {
    const x = inset + ((width - inset * 2) * i) / steps;
    // Thin out towards rounded ends; a square box is covered to its sides.
    const near = radius > 0 ? Math.min(1, Math.max(0, Math.min(x - inset, width - inset - x)) / (depth * 2.4)) : 1;
    const full = Math.sqrt(1 - (1 - near) ** 2);
    const y = edge(x);
    top.push([x, y - depth * (0.62 + 0.3 * big(x) + 0.22 * fine(x)) * full]);
    bottom.push([x, y + depth * (0.1 + 0.63 * Math.max(0, drip(x) - 0.42)) * full]);
  }
  const back = through([...bottom].reverse());
  const shade = bottom.map(([x, y], i): Point => [x, Math.max(top[i][1], y - depth * 0.24)]);
  return {
    body: `M${through(top)}L${back}Z`,
    under: `M${through(shade)}L${back}Z`,
    above,
    height: above + radius + 4,
  };
}
