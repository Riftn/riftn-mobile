/**
 * How each pet moves. Every pet is one painting per stage; the shader bends that
 * painting: wings beat, tails sway, flames flicker, ears and heads nod. The shader text
 * and the numbers are the same as web's pet-rigs.ts.
 *
 * Distances are in pet boxes: the longer side of the painting is 1, y points down
 * and the feet are on the bottom edge. The canvas is PET_FRAME boxes wide, with
 * room at PET_PAD for wings and tails that swing out.
 */
import type { PetLook } from "../../services/stream-pet.service";

export const PET_FRAME = 1.3;
export const PET_PAD = { x: 0.15, y: 0.22 };
/** Seconds after which every movement starts over. */
export const PET_LOOP = 3;

const PARTS = 7;
const MOTES = 7;

/** What moves, its root, its tip, half its width, and how far (degrees; a flame's strength; a swim's width). */
type Part = [kind: "wing" | "tail" | "flame" | "nod" | "leg" | "swim", rootX: number, rootY: number, tipX: number, tipY: number, half: number, amount: number];

/** By look, then by stage. An egg has no parts: it wobbles as a whole. */
const RIGS: Record<PetLook, Part[][]> = {
  halo: [
    [],
    [
      ["nod", 0.22, 0.2, 0.17, 0.06, 0.12, 5],
      ["nod", 0.77, 0.16, 0.8, 0.04, 0.1, -5],
    ],
    [
      ["tail", 0.27, 0.72, 0.1, 0.42, 0.14, 9],
      ["nod", 0.45, 0.28, 0.41, 0.05, 0.13, 4],
      ["nod", 0.86, 0.35, 0.95, 0.2, 0.11, -4],
      ["leg", 0.42, 0.66, 0.52, 0.57, 0.1, 8],
      ["leg", 0.78, 0.73, 0.92, 0.7, 0.1, -9],
    ],
    [
      ["tail", 0.34, 0.44, 0.16, 0.08, 0.24, 9],
      ["leg", 0.6, 0.66, 0.87, 0.94, 0.13, -6],
      ["leg", 0.78, 0.66, 0.96, 0.8, 0.1, -7],
      ["leg", 0.28, 0.6, 0.08, 0.74, 0.15, 7],
      ["nod", 0.62, 0.2, 0.54, 0.04, 0.12, 4],
    ],
    [
      ["tail", 0.42, 0.54, 0.12, 0.3, 0.32, 7],
      ["nod", 0.72, 0.46, 0.82, 0.12, 0.3, 2.5],
    ],
    [
      ["wing", 0.6, 0.42, 0.12, 0.12, 0.27, 12],
      ["wing", 0.62, 0.3, 0.47, 0.09, 0.09, 10],
      ["tail", 0.42, 0.56, 0.03, 0.62, 0.36, 8],
      ["tail", 0.42, 0.78, 0.57, 0.97, 0.09, 9],
      ["leg", 0.7, 0.6, 0.84, 0.74, 0.1, 6],
    ],
  ],
  dragon: [
    [],
    [
      ["tail", 0.72, 0.82, 0.9, 0.35, 0.18, 5],
      ["flame", 0.87, 0.62, 0.9, 0.28, 0.1, 1],
      ["wing", 0.68, 0.6, 0.78, 0.55, 0.08, 9],
    ],
    [
      ["wing", 0.42, 0.55, 0.02, 0.42, 0.15, 16],
      ["wing", 0.68, 0.53, 0.89, 0.45, 0.09, 15],
      ["tail", 0.6, 0.88, 0.93, 0.7, 0.13, 7],
      ["flame", 0.89, 0.76, 0.9, 0.5, 0.1, 1],
      ["nod", 0.55, 0.45, 0.6, 0.05, 0.4, 3],
    ],
    [
      ["wing", 0.6, 0.52, 0.1, 0.08, 0.27, 14],
      ["tail", 0.35, 0.68, 0.07, 0.68, 0.12, 8],
      ["flame", 0.09, 0.62, 0.1, 0.36, 0.1, 1],
      ["nod", 0.72, 0.55, 0.88, 0.25, 0.22, 3],
      ["leg", 0.74, 0.62, 0.9, 0.9, 0.12, 8],
      ["leg", 0.32, 0.72, 0.23, 0.97, 0.13, -8],
    ],
    [
      ["wing", 0.5, 0.48, 0.06, 0.35, 0.32, 9],
      ["wing", 0.76, 0.5, 0.93, 0.42, 0.18, -9],
      ["tail", 0.22, 0.88, 0.05, 0.8, 0.1, 5],
      ["flame", 0.1, 0.82, 0.13, 0.62, 0.11, 1],
      ["nod", 0.65, 0.42, 0.72, 0.08, 0.22, 3],
      ["flame", 0.55, 0.2, 0.6, 0.02, 0.13, 0.6],
    ],
    [
      ["wing", 0.5, 0.45, 0.05, 0.2, 0.32, 15],
      ["wing", 0.78, 0.36, 0.95, 0.12, 0.18, -15],
      ["tail", 0.33, 0.7, 0.88, 0.8, 0.28, 9],
      ["flame", 0.62, 0.8, 0.95, 0.7, 0.18, 1],
      ["nod", 0.68, 0.38, 0.7, 0.08, 0.13, 4],
    ],
  ],
  serpent: [
    [],
    [
      ["nod", 0.18, 0.32, 0.12, 0.05, 0.17, 7],
      ["nod", 0.62, 0.47, 0.85, 0.4, 0.28, -6],
      ["tail", 0.7, 0.78, 0.95, 0.4, 0.15, 10],
    ],
    [
      ["nod", 0.35, 0.27, 0.05, 0.22, 0.24, 8],
      ["nod", 0.75, 0.35, 0.9, 0.35, 0.2, -8],
      ["tail", 0.6, 0.75, 0.93, 0.8, 0.27, 13],
      ["leg", 0.3, 0.55, 0.12, 0.58, 0.08, 10],
    ],
    [
      ["tail", 0.4, 0.58, 0.85, 0.85, 0.33, 16],
      ["nod", 0.22, 0.42, 0.7, 0.2, 0.25, 5],
      ["swim", 0, 0, 0, 1, 1, 0.018],
    ],
    [
      ["nod", 0.62, 0.4, 0.66, 0.08, 0.32, 5],
      ["wing", 0.5, 0.3, 0.05, 0.2, 0.22, 9],
      ["tail", 0.35, 0.82, 0.8, 0.95, 0.2, 8],
      ["nod", 0.82, 0.5, 0.95, 0.5, 0.13, 9],
      ["swim", 0, 0, 0, 1, 1, 0.022],
    ],
    [
      ["nod", 0.56, 0.42, 0.62, 0.08, 0.26, 5],
      ["tail", 0.28, 0.35, 0.05, 0.12, 0.24, 8],
      ["tail", 0.75, 0.35, 0.92, 0.12, 0.22, -8],
      ["tail", 0.4, 0.78, 0.85, 0.92, 0.25, 8],
      ["swim", 0, 0, 0, 1, 1, 0.022],
    ],
  ],
  wolf: [
    [],
    [
      ["tail", 0.65, 0.75, 0.92, 0.6, 0.24, 9],
      ["nod", 0.2, 0.42, 0.15, 0.13, 0.12, 4],
      ["nod", 0.6, 0.45, 0.76, 0.27, 0.14, -4],
      ["flame", 0.4, 0.25, 0.48, 0.03, 0.14, 1],
    ],
    [
      ["tail", 0.72, 0.5, 0.82, 0.18, 0.22, 9],
      ["nod", 0.2, 0.38, 0.13, 0.15, 0.11, 4],
      ["nod", 0.48, 0.32, 0.46, 0.05, 0.1, -4],
      ["leg", 0.3, 0.72, 0.15, 0.92, 0.11, 8],
      ["leg", 0.78, 0.65, 0.85, 0.88, 0.1, -8],
    ],
    [
      ["tail", 0.36, 0.44, 0.2, 0.08, 0.27, 10],
      ["leg", 0.3, 0.5, 0.1, 0.72, 0.13, 10],
      ["leg", 0.7, 0.6, 0.95, 0.96, 0.14, -8],
      ["flame", 0.1, 0.5, 0.03, 0.42, 0.1, 0.8],
    ],
    [
      ["tail", 0.42, 0.6, 0.06, 0.4, 0.45, 6],
      ["nod", 0.72, 0.42, 0.82, 0.08, 0.22, 3],
      ["flame", 0.68, 0.35, 0.48, 0.25, 0.12, 0.6],
    ],
    [
      ["tail", 0.42, 0.5, 0.03, 0.45, 0.48, 7],
      ["flame", 0.6, 0.35, 0.4, 0.05, 0.25, 0.6],
      ["leg", 0.68, 0.62, 0.9, 0.9, 0.16, 7],
      ["leg", 0.32, 0.6, 0.23, 0.97, 0.1, -6],
    ],
  ],
};

/** The teen dragon's tail flame sits under its wing. The wing leaves this circle alone. */
const DRAGON_FLAME = [0.07, 0.54, 0.13];

/** Stages that fly or float. The rest run and leap. */
const FLOATS: Record<PetLook, number[]> = { halo: [5], dragon: [3, 5], serpent: [2, 3, 4, 5], wolf: [] };
/** Paintings that look to the left; every other one looks to the right. */
const LOOKS_LEFT: Record<PetLook, number[]> = { halo: [], dragon: [1], serpent: [1], wolf: [1, 2] };
const BEATS: Record<PetLook, number> = { halo: 3, dragon: 3, serpent: 2, wolf: 3 };
const GLINT: Record<PetLook, [number, number, number]> = { halo: [1, 0.91, 0.66], dragon: [1, 0.6, 0.2], serpent: [0.8, 0.98, 1], wolf: [1, 0.93, 0.55] };

export function petFloats(look: PetLook, stage: number): boolean {
  "worklet";
  return FLOATS[look].includes(stage);
}

/** 1 when the painting looks right, -1 when it looks left. */
export function petFaces(look: PetLook, stage: number): 1 | -1 {
  "worklet";
  return LOOKS_LEFT[look].includes(stage) ? -1 : 1;
}

export const PET_SHADER = `
uniform vec2 uSize;
uniform vec4 uA[7];
uniform vec4 uB[7];
uniform vec4 uC[7];
uniform vec4 uBody;
uniform vec3 uKeep;
uniform vec4 uM[7];
uniform vec3 uGlint;
uniform vec2 uFace;
float ramp(float a, float b, float x) { float t = clamp((x - a) / (b - a), 0., 1.); return t * t * (3. - 2. * t); }
vec2 bend(vec2 p) {
  vec2 d = vec2(sin(uBody.x + p.y * 7.), sin(uBody.x + p.x * 5.) * .6) * uBody.y;
  for (int i = 0; i < 7; i++) {
    float len = uB[i].x;
    if (len <= 0.) continue;
    vec2 r = p - uA[i].xy;
    vec2 dir = uA[i].zw;
    float s = dot(r, dir) / len;
    if (s <= 0. || s >= 1.7) continue;
    float w = uB[i].y;
    float hold = 1. - ramp(w * .8, w * 1.45, abs(r.y * dir.x - r.x * dir.y));
    if (i == 0 && uKeep.z > 0.) hold *= ramp(uKeep.z * .8, uKeep.z * 1.5, distance(p, uKeep.xy));
    if (hold <= 0.) continue;
    hold *= ramp(0., .55, s) * (1. - ramp(1.25, 1.7, s));
    s = min(s, 1.25);
    float k = uB[i].w;
    float a = (uB[i].z * sin(uC[i].x - s * k) + uC[i].y * sin(uC[i].z - s * k * 1.55)) * (.55 + .45 * s) * hold;
    float c = 1. - a * a * .5;
    float n = a * (1. - a * a / 6.);
    d += vec2(r.x * c - r.y * n, r.x * n + r.y * c) - r + dir * (uC[i].w * len * s * hold);
  }
  return d;
}
vec2 unbend(vec2 p) {
  p.y = uSize.y - (uSize.y - p.y) * (1. - uBody.z);
  p.x += (p.x - uSize.x * .5) * uBody.z * .6;
  vec2 q = p - bend(p);
  q = p - bend(q);
  q = p - bend(mix(q, p - bend(q), .7));
  return q;
}
vec4 motes(vec2 p) {
  vec4 o = vec4(0.);
  for (int i = 0; i < 7; i++) {
    if (uM[i].w <= 0.) continue;
    vec2 r = (p - uM[i].xy) / uM[i].z;
    float d = dot(r, r);
    float g = exp(-d * 1.4) * uM[i].w;
    vec3 c = mix(uGlint, vec3(1.), exp(-d * 7.));
    o = vec4(c * g, g) + o * (1. - g);
  }
  return o;
}
`;

export interface PetUniforms {
  uSize: number[];
  uA: number[];
  uB: number[];
  uC: number[];
  uBody: number[];
  uKeep: number[];
  uM: number[];
  uGlint: number[];
  uFace: number[];
}

/** The shader's numbers for a pet at a moment, given its painting's shape. */
export function petUniforms(look: PetLook, stage: number, width: number, height: number, seconds: number, asleep: boolean): PetUniforms {
  "worklet";
  const long = Math.max(width, height) || 1;
  const ax = width / long;
  const ay = height / long;
  const t = seconds % PET_LOOP;
  const turn = (t / PET_LOOP) * Math.PI * 2;
  const flying = FLOATS[look].includes(stage);
  const beats = BEATS[look];
  const wing = asleep ? 0 : flying ? 1 : stage >= 4 ? 0.45 : 0.6;
  const leg = asleep ? 0 : flying || stage === 3 ? 0.8 : 0.45;
  const sway = asleep || stage >= 4 ? 1 : 2;

  const uA: number[] = [];
  const uB: number[] = [];
  const uC: number[] = [];
  let swim = 0;
  for (const [kind, rootX, rootY, tipX, tipY, half, amount] of RIGS[look][stage] ?? []) {
    if (kind === "swim") {
      swim = amount;
      continue;
    }
    const x = rootX * ax;
    const y = rootY * ay;
    const dx = tipX * ax - x;
    const dy = tipY * ay - y;
    const len = Math.hypot(dx, dy) || 1;
    uA.push(x, y, dx / len, dy / len);
    if (kind === "flame") {
      uB.push(len, half * ax, 0.075 * amount, 4.5);
      uC.push(turn * 5, 0.035 * amount, turn * 8, (Math.sin(turn * 6) + Math.sin(turn * 3)) * 0.05 * amount);
      continue;
    }
    // How often it moves in a loop, how much its tip trails its root, and how strongly.
    let often = 1;
    let trail = 0.8;
    let power = 1;
    if (kind === "wing") {
      often = beats;
      trail = 0.9;
      power = wing;
    } else if (kind === "tail") {
      often = sway;
      trail = 1.7;
    } else if (kind === "leg") {
      often = beats;
      trail = 0;
      power = leg;
    }
    uB.push(len, half * ax, (amount * Math.PI * power) / 180, trail);
    uC.push(turn * often, 0, 0, 0);
  }
  while (uA.length < PARTS * 4) {
    uA.push(0, 0, 1, 0);
    uB.push(0, 0, 0, 0);
    uC.push(0, 0, 0, 0);
  }

  // Sparks drift up round a grown pet, more round a legend.
  const uM: number[] = [];
  const motes = asleep || stage < 4 ? 0 : stage === 4 ? 4 : MOTES;
  for (let i = 0; i < MOTES; i++) {
    const life = ((t / PET_LOOP) * (i % 3 ? 1 : 2) + i * 0.618) % 1;
    uM.push(
      0.5 + Math.sin(i * 2.4 + 1) * 0.5 + Math.sin(life * Math.PI * 2 + i) * 0.03,
      0.98 - ((i * 0.37) % 1) * 0.55 - life * 0.42,
      0.022 + 0.02 * ((i * 0.53) % 1),
      i < motes ? Math.pow(Math.sin(life * Math.PI), 1.2) : 0,
    );
  }

  const blink = t - PET_LOOP * 0.62;
  const lid = asleep ? 1 : blink < 0 || blink > 0.3 ? 0 : Math.min(1, blink / 0.07, (0.3 - blink) / 0.09);
  const flame = look === "dragon" && stage === 3 ? DRAGON_FLAME : [0, 0, 0];
  return {
    uSize: [ax, ay],
    uA,
    uB,
    uC,
    uBody: [turn, swim, Math.sin(turn * (asleep ? 1 : 2)) * (asleep ? 0.022 : 0.013), 0],
    uKeep: [flame[0] * ax, flame[1] * ay, flame[2] * ax],
    uM,
    uGlint: GLINT[look],
    uFace: [lid, stage === 5 && !asleep ? 0.16 + 0.16 * Math.sin(turn) : 0],
  };
}

/** How far a stage wanders to the left, how high it gets, how long it is out, and how often it goes (seconds). */
const WALKS = [
  { far: 0, high: 0, out: 0, every: 8, leaps: 0 },
  { far: 12, high: 8, out: 3, every: 8, leaps: 3 },
  { far: 60, high: 12, out: 5.5, every: 11, leaps: 3 },
  { far: 150, high: 30, out: 6.5, every: 13, leaps: 3 },
  { far: 210, high: 46, out: 7.5, every: 15, leaps: 3 },
  { far: 270, high: 92, out: 9, every: 17, leaps: 2 },
];

export interface PetStep {
  /** Points from home; left and up are negative. */
  x: number;
  y: number;
  /** -1 looking left, 1 looking right, in between while it turns round. */
  dir: number;
  tilt: number;
  wide: number;
  tall: number;
}

const smooth = (v: number) => {
  "worklet";
  const u = Math.max(0, Math.min(1, v));
  return u * u * (3 - 2 * u);
};

/**
 * Where a pet is on its walk. The more it has grown the further and higher it
 * goes: a baby hops on the spot, a legend crosses the picture. It rests at home,
 * looking into the picture, for the rest of the time.
 */
export function petStep(look: PetLook, stage: number, seconds: number, room: number): PetStep {
  "worklet";
  const walk = WALKS[stage] ?? WALKS[0];
  const t = seconds % walk.every;
  const flying = FLOATS[look].includes(stage);
  const far = Math.min(walk.far, Math.max(0, room));
  const hover = flying ? -5 - 3 * Math.sin((seconds / PET_LOOP) * Math.PI * 2) : 0;
  const still: PetStep = { x: 0, y: hover, dir: -1, tilt: 0, wide: 1, tall: 1 };
  if (stage === 0) return { ...still, tilt: t > 5 && t < 6.6 ? Math.sin((t - 5) * 12) * 8 * Math.sin(((t - 5) / 1.6) * Math.PI) : 0 };
  const start = walk.every - walk.out;
  const u = (t - start) / walk.out;
  if (u <= 0) return still;

  // Out by the middle, home by the end, turning round at both.
  const back = u > 0.5;
  const leg = back ? (u - 0.5) * 2 : u * 2;
  const x = -far * (back ? 1 - smooth(leg) : smooth(leg));
  const turnOut = smooth((u - 0.48) / 0.04);
  const turnHome = smooth((u - 0.96) / 0.04);
  const turned = -1 + 2 * turnOut * (1 - turnHome);
  // Quick through the middle, where it is only an edge.
  const dir = Math.sign(turned) * Math.sqrt(Math.abs(turned));
  const speed = 4 * leg * (1 - leg);
  if (flying) {
    const rise = Math.sin(u * Math.PI);
    return { x, y: hover - walk.high * rise * (0.75 + 0.25 * Math.cos(u * Math.PI * 4)), dir, tilt: -dir * 7 * speed * Math.cos(u * Math.PI), wide: 1, tall: 1 };
  }
  // A shorter room gets smaller leaps, so it never hops high on the spot.
  const spring = walk.high * (stage === 1 ? 1 : Math.max(0.3, far / walk.far));
  const phase = leg * walk.leaps;
  const hop = Math.abs(Math.sin(phase * Math.PI));
  const land = Math.max(0, 1 - hop * 4);
  return { x, y: -spring * hop, dir, tilt: dir * -9 * Math.cos((phase % 1) * Math.PI) * speed, wide: 1 + 0.07 * land, tall: 1 - 0.09 * land };
}
