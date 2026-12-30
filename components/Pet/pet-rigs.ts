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
const LEGS = 5;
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

/**
 * A leg that steps: hip, paw, half its width, when in the stride it goes (0 to 1),
 * and 1 on the near side or -1 on the far side. A far leg that is mostly hidden
 * wears the near one, `shift` along and a little darker, and its own bit is taken
 * out of the painting (0).
 */
type Step = [hipX: number, hipY: number, pawX: number, pawY: number, half: number, when: number, side: 1 | 0 | -1, shift?: number];

/** How a grounded stage gets about. A baby waddles, a grown pet walks, a lean one runs. */
interface Gait {
  /** Points covered by one full stride, at full size. */
  stride: number;
  /** How far the legs swing, in degrees. */
  swing: number;
  /** Points it rises in a stride, and how often. */
  rise: number;
  rises: number;
  /** Degrees it rocks from side to side. */
  rock: number;
  /** Short legs that sit in the body bend with it; long ones swing free of it. */
  soft?: true;
  steps: Step[];
}

const GAITS: Record<PetLook, Record<number, Gait>> = {
  halo: {
    1: { stride: 10, swing: 14, rise: 1.5, rises: 2, rock: 5, soft: true, steps: [[0.3, 0.78, 0.3, 0.92, 0.11, 0, 1], [0.75, 0.78, 0.77, 0.92, 0.11, 0.5, 1]] },
    2: { stride: 26, swing: 16, rise: 3, rises: 2, rock: 4, soft: true, steps: [[0.33, 0.68, 0.27, 0.86, 0.09, 0, 1], [0.55, 0.78, 0.57, 0.94, 0.09, 0.5, 1]] },
    3: { stride: 74, swing: 20, rise: 7, rises: 1, rock: 0, steps: [[0.32, 0.55, 0.08, 0.72, 0.09, 0, 1], [0.36, 0.66, 0.21, 0.8, 0.07, 0.1, -1], [0.6, 0.6, 0.83, 0.94, 0.09, 0.5, 1], [0.78, 0.67, 0.95, 0.8, 0.08, 0.6, -1]] },
    4: { stride: 58, swing: 15, rise: 2, rises: 2, rock: 0, steps: [[0.36, 0.6, 0.27, 0.93, 0.085, 0, 1], [0.5, 0.7, 0.57, 0.92, 0.07, 0.5, -1], [0.7, 0.6, 0.8, 0.95, 0.085, 0.25, 1], [0.7, 0.6, 0.8, 0.95, 0.085, 0.75, -1, 0.05], [0.88, 0.63, 0.86, 0.93, 0.045, 0, 0]] },
  },
  dragon: {
    1: { stride: 10, swing: 14, rise: 1.5, rises: 2, rock: 5, soft: true, steps: [[0.17, 0.78, 0.17, 0.93, 0.09, 0, 1], [0.44, 0.76, 0.44, 0.94, 0.09, 0.5, 1], [0.62, 0.78, 0.62, 0.92, 0.08, 0, 1]] },
    2: { stride: 26, swing: 15, rise: 3, rises: 2, rock: 4, soft: true, steps: [[0.35, 0.66, 0.27, 0.84, 0.1, 0, 1], [0.5, 0.78, 0.52, 0.95, 0.08, 0.5, 1]] },
    4: { stride: 54, swing: 14, rise: 2, rises: 2, rock: 0, steps: [[0.3, 0.68, 0.245, 0.93, 0.085, 0, 1], [0.6, 0.76, 0.65, 0.91, 0.065, 0.5, -1], [0.55, 0.62, 0.475, 0.95, 0.09, 0.25, 1], [0.77, 0.66, 0.88, 0.93, 0.09, 0.75, -1]] },
  },
  serpent: {
    1: { stride: 10, swing: 16, rise: 1.5, rises: 2, rock: 5, soft: true, steps: [[0.26, 0.76, 0.23, 0.88, 0.08, 0, 1], [0.46, 0.8, 0.45, 0.94, 0.08, 0.5, 1], [0.66, 0.79, 0.67, 0.93, 0.07, 0, 1]] },
  },
  wolf: {
    1: { stride: 10, swing: 14, rise: 1.5, rises: 2, rock: 5, soft: true, steps: [[0.2, 0.82, 0.2, 0.95, 0.08, 0, 1], [0.43, 0.82, 0.43, 0.95, 0.08, 0.5, 1], [0.57, 0.82, 0.57, 0.94, 0.07, 0, 1]] },
    2: { stride: 34, swing: 16, rise: 3, rises: 2, rock: 1.5, soft: true, steps: [[0.26, 0.74, 0.17, 0.9, 0.1, 0, 1], [0.48, 0.7, 0.44, 0.87, 0.09, 0.5, 1]] },
    3: { stride: 74, swing: 18, rise: 7, rises: 1, rock: 0, steps: [[0.35, 0.5, 0.12, 0.72, 0.1, 0, 1], [0.57, 0.54, 0.93, 0.94, 0.08, 0.5, 1], [0.8, 0.62, 0.93, 0.84, 0.06, 0.6, -1]] },
    4: { stride: 58, swing: 13, rise: 2, rises: 2, rock: 0, steps: [[0.36, 0.6, 0.28, 0.93, 0.09, 0, 1], [0.5, 0.66, 0.53, 0.87, 0.07, 0.5, -1], [0.62, 0.62, 0.635, 0.95, 0.09, 0.25, 1], [0.87, 0.66, 0.92, 0.93, 0.08, 0.75, -1]] },
    5: { stride: 96, swing: 14, rise: 9, rises: 1, rock: 0, soft: true, steps: [[0.36, 0.6, 0.23, 0.93, 0.09, 0, 1], [0.48, 0.64, 0.45, 0.84, 0.07, 0.1, -1], [0.74, 0.58, 0.92, 0.84, 0.1, 0.5, 1]] },
  },
};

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

/**
 * Where a painting has its chest and the middle of its face (shares of its width), and how
 * fast what is behind the chest tucks away as it turns round. Up to the front view the old
 * side is seen, after it the new one, and in the front view half of each.
 */
const TURNS: Record<PetLook, [chest: number, face: number, behind: number][]> = {
  halo: [[0.5, 0.5, 0], [0.5, 0.53, 0.3], [0.6, 0.67, 0.8], [0.72, 0.78, 1.1], [0.75, 0.81, 1.1], [0.68, 0.76, 1.1]],
  dragon: [[0.5, 0.5, 0], [0.5, 0.32, 0.8], [0.5, 0.6, 0.9], [0.75, 0.81, 1.1], [0.575, 0.65, 1.1], [0.62, 0.66, 1.1]],
  serpent: [[0.5, 0.5, 0], [0.5, 0.33, 0.7], [0.45, 0.55, 0.8], [0.7, 0.69, 1], [0.6, 0.62, 1], [0.6, 0.6, 0.9]],
  wolf: [[0.5, 0.5, 0], [0.5, 0.32, 0.8], [0.5, 0.42, 0.9], [0.75, 0.79, 1.1], [0.73, 0.78, 1.15], [0.75, 0.77, 1.1]],
};
/** How far one side turns (radians) before the other takes over. */
const TURN_FAR = 0.66;

/** Needs a `vec4 legArt(vec2 uv)` above it: the painting, 0 to 1 across. */
export const PET_SHADER = `
uniform vec2 uSize;
uniform vec4 uA[7];
uniform vec4 uB[7];
uniform vec4 uC[7];
uniform vec4 uHip[5];
uniform vec4 uLeg[5];
uniform vec4 uStep[5];
uniform vec4 uBody;
uniform vec3 uKeep;
uniform vec4 uM[7];
uniform vec3 uGlint;
uniform vec2 uFace;
uniform vec4 uTurn;
uniform vec3 uOld;
uniform vec3 uNew;
float ramp(float a, float b, float x) { float t = clamp((x - a) / (b - a), 0., 1.); return t * t * (3. - 2. * t); }
vec2 turnBack(vec2 box) {
  float x = (box.x - .5) * uTurn.y;
  bool crossed = x < uTurn.z;
  vec3 seen = crossed ? uNew : uOld;
  x = (crossed ? -x : x) - seen.x;
  x = x * seen.y - (seen.z - seen.y) * .03 * log(1. + exp(-x / .03));
  return vec2(.5 + (x + uTurn.x) * uTurn.y, box.y);
}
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
vec2 breathe(vec2 p) {
  p.y = uSize.y - (uSize.y - p.y) * (1. - uBody.z);
  p.x += (p.x - uSize.x * .5) * uBody.z * .6;
  return p;
}
vec2 unbend(vec2 p) {
  p = breathe(p);
  vec2 q = p - bend(p);
  q = p - bend(q);
  q = p - bend(mix(q, p - bend(q), .7));
  return q;
}
float near(vec2 p, vec4 hip, vec4 leg) {
  if (leg.x <= 0.) return 9.;
  vec2 r = p - hip.xy;
  float s = dot(r, hip.zw) / leg.x;
  if (s < 0.) return 9.;
  return length(vec2(r.y * hip.z - r.x * hip.w, max(0., s - 1.) * leg.x)) / leg.y;
}
float legless(vec2 p) {
  float left = 1.;
  for (int i = 0; i < 5; i++) {
    if (uLeg[i].x <= 0.) continue;
    float s = dot(p - uHip[i].xy, uHip[i].zw) / uLeg[i].x;
    left *= 1. - ramp(.3, .5, s) * (1. - ramp(1.05, 1.2, near(p, uHip[i], uLeg[i])));
  }
  return left;
}
vec4 legs(vec2 box, float side, vec4 under) {
  vec2 p = breathe(box);
  vec4 all = under;
  for (int i = 0; i < 5; i++) {
    vec4 hip = uHip[i];
    vec4 leg = uLeg[i];
    vec4 go = uStep[i];
    if (leg.x <= 0. || go.x * side <= 0.) continue;
    vec2 to = p - vec2(go.z, 0.);
    vec2 q = to;
    for (int j = 0; j < 4; j++) {
      vec2 r = q - hip.xy;
      float s = clamp(dot(r, hip.zw) / leg.x, 0., 1.25);
      float hold = ramp(0., .5, s);
      float a = leg.w * sin(leg.z - s * .7) * hold;
      float c = cos(a);
      q = to - (vec2(r.x * c - r.y * sin(a), r.x * sin(a) + r.y * c) - r + hip.zw * leg.x * s * (1. / c - 1. - go.y * hold));
    }
    float d = near(q, hip, leg);
    float other = 9.;
    for (int j = 0; j < 5; j++) if (distance(uHip[j].xy, hip.xy) > .001) other = min(other, near(q, uHip[j], uLeg[j]));
    float mine = (1. - ramp(1., 1.15, d)) * ramp(-.04, .04, other - d) * ramp(.02, .2, dot(q - hip.xy, hip.zw) / leg.x);
    if (mine <= 0.) continue;
    vec4 one = legArt(q / uSize) * mine;
    all = vec4(one.rgb * go.w, one.a) + all * (1. - one.a);
  }
  return all;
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
  uHip: number[];
  uLeg: number[];
  uStep: number[];
  uA: number[];
  uB: number[];
  uC: number[];
  uBody: number[];
  uKeep: number[];
  uM: number[];
  uGlint: number[];
  uFace: number[];
  uTurn: number[];
  uOld: number[];
  uNew: number[];
}

/** The shader's numbers for a pet at a moment, given its painting's shape. `turned` is 1 as painted, -1 the other way round. */
export function petUniforms(look: PetLook, stage: number, width: number, height: number, seconds: number, asleep: boolean, stride = 0, going = 0, turned = 1): PetUniforms {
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
      power = leg * (1 - going);
    }
    uB.push(len, half * ax, (amount * Math.PI * power) / 180, trail);
    uC.push(turn * often, 0, 0, 0);
  }
  // Its paws push back along the ground and lift on their way forward again.
  const uHip: number[] = [];
  const uLeg: number[] = [];
  const uStep: number[] = [];
  const gait = going > 0 ? GAITS[look][stage] : undefined;
  if (gait) {
    const face = petFaces(look, stage);
    for (const [hipX, hipY, pawX, pawY, half, when, side, shift = 0] of gait.steps) {
      const x = hipX * ax;
      const y = hipY * ay;
      const dx = pawX * ax - x;
      const dy = pawY * ay - y;
      const len = Math.hypot(dx, dy) || 1;
      const at = (stride + when) * Math.PI * 2;
      const swing = (face * gait.swing * Math.PI * going) / 180;
      const lift = 0.2 * going * Math.max(0, -Math.cos(at));
      if (gait.soft) {
        uA.push(x, y, dx / len, dy / len);
        uB.push(len, half * ax, swing, 0.7);
        uC.push(at, 0, 0, -lift);
        continue;
      }
      uHip.push(x, y, dx / len, dy / len);
      uLeg.push(len, half * ax, at, swing);
      uStep.push(side, lift, shift * ax, shift ? 0.85 : 1);
    }
  }
  while (uHip.length < LEGS * 4) {
    uHip.push(0, 0, 0, 1);
    uLeg.push(0, 0, 0, 0);
    uStep.push(0, 0, 0, 1);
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
  const [chestX, faceX, behind] = TURNS[look][stage] ?? TURNS[look][0];
  const way = petFaces(look, stage);
  const chest = (chestX - 0.5) * ax * way;
  const ahead = (faceX - chestX) * ax * way;
  const round = (1 - Math.max(-1, Math.min(1, turned))) / 2;
  const sideAt = (share: number) => {
    const angle = TURN_FAR * share;
    const front = Math.cos(angle) - 0.15 * Math.sin(angle);
    const back = Math.max(0.06, Math.cos(angle) - behind * Math.sin(angle));
    // The face ends up in the middle, where the two sides meet.
    return [chest * (1 - share) - front * ahead * share, 1 / front, 1 / back];
  };
  const passed = (round - 0.41) / 0.18;
  return {
    uSize: [ax, ay],
    uHip,
    uLeg,
    uStep,
    uA,
    uB,
    uC,
    uBody: [turn, swim, Math.sin(turn * (asleep ? 1 : 2)) * (asleep ? 0.022 : 0.013), 0],
    uKeep: [flame[0] * ax, flame[1] * ay, flame[2] * ax],
    uM,
    uGlint: GLINT[look],
    uFace: [lid, stage === 5 && !asleep ? 0.16 + 0.16 * Math.sin(turn) : 0],
    uTurn: [chest, way, passed <= 0 ? -9 : passed >= 1 ? 9 : (passed - 0.5) * 0.9, 0],
    uOld: sideAt(Math.min(1, round * 2)),
    uNew: sideAt(Math.min(1, (1 - round) * 2)),
  };
}

/** How far a stage wanders to the left, how high it flies, how long it is out, and how often it goes (seconds). */
const WALKS = [
  { far: 0, high: 0, out: 0, every: 8 },
  { far: 14, high: 0, out: 4, every: 9 },
  { far: 60, high: 0, out: 6, every: 12 },
  { far: 150, high: 30, out: 6, every: 13 },
  { far: 210, high: 30, out: 9, every: 18 },
  { far: 270, high: 92, out: 9, every: 17 },
];

export interface PetStep {
  /** Points from home; left and up are negative. */
  x: number;
  y: number;
  /** -1 looking left, 1 looking right, in between while it turns round. */
  dir: number;
  tilt: number;
  /** Strides taken so far, and how much its legs are at it (0 standing, 1 on its way). */
  stride: number;
  going: number;
}

const smooth = (v: number) => {
  "worklet";
  const u = Math.max(0, Math.min(1, v));
  return u * u * (3 - 2 * u);
};

/** Its round, as shares of the time it is out: walk, turn, walk home, turn back. */
const WALK_OUT = 0.42;
const TURNED = 0.55;
const HOME = 0.88;

/**
 * Where a pet is on its walk. The more it has grown the further and higher it
 * goes: a baby waddles a few steps, a legend crosses the picture. It rests at home,
 * looking into the picture, for the rest of the time.
 */
export function petStep(look: PetLook, stage: number, seconds: number, room: number): PetStep {
  "worklet";
  const walk = WALKS[stage] ?? WALKS[0];
  const t = seconds % walk.every;
  const flying = FLOATS[look].includes(stage);
  const far = Math.min(walk.far, Math.max(0, room));
  const hover = flying ? -5 - 3 * Math.sin((seconds / PET_LOOP) * Math.PI * 2) : 0;
  const still: PetStep = { x: 0, y: hover, dir: -1, tilt: 0, stride: 0, going: 0 };
  if (stage === 0) return { ...still, tilt: t > 5 && t < 6.6 ? Math.sin((t - 5) * 12) * 8 * Math.sin(((t - 5) / 1.6) * Math.PI) : 0 };
  const start = walk.every - walk.out;
  const u = (t - start) / walk.out;
  if (u <= 0) return still;

  // Out, a stop to turn round, home, and a last turn: it never slides while it turns.
  const back = u > WALK_OUT;
  const leg = back ? Math.max(0, Math.min(1, (u - TURNED) / (HOME - TURNED))) : u / WALK_OUT;
  const x = -far * (back ? 1 - smooth(leg) : smooth(leg));
  // Turning at an even pace.
  const angle = smooth((u - WALK_OUT) / (TURNED - WALK_OUT)) - smooth((u - HOME) / (1 - HOME));
  const dir = -Math.cos(angle * Math.PI);
  const speed = 4 * leg * (1 - leg);
  if (flying) {
    const rise = Math.sin(u * Math.PI);
    return { x, y: hover - walk.high * rise * (0.75 + 0.25 * Math.cos(u * Math.PI * 4)), dir, tilt: -dir * 7 * speed * Math.cos(u * Math.PI), stride: 0, going: 0 };
  }
  // Its strides are as long as the ground it covers, so its paws never slide.
  const gait = GAITS[look][stage];
  const stride = (far * smooth(leg)) / gait.stride;
  const going = Math.min(1, speed * 1.6);
  const lift = (1 - Math.cos(stride * gait.rises * Math.PI * 2)) / 2;
  return { x, y: -gait.rise * lift * going, dir, tilt: gait.rock * Math.sin(stride * Math.PI * 2) * going, stride, going };
}
