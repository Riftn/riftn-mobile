/**
 * Badge colours
 * =============
 * Every milestone badge and every creator/business category has its own
 * colour, so badges read apart at a glance (Requests 9659bb18): a purple
 * 50 videos, a gold 10K followers, a red first live. Twin of web's
 * src/lib/badge-colours.ts.
 *
 * Colours come out as hsla() so the System Light tone pass leaves them alone.
 */

export type Rgb = readonly [number, number, number];

const MILESTONE: Record<string, Rgb> = {
  views_1k: [20, 184, 166],
  views_10k: [59, 130, 246],
  views_100k: [139, 92, 246],
  views_1m: [217, 70, 239],
  videos_10: [148, 163, 184],
  videos_50: [168, 85, 247],
  videos_200: [245, 158, 11],
  followers_100: [14, 165, 233],
  followers_1k: [16, 185, 129],
  followers_10k: [234, 179, 8],
  likes_1k: [244, 63, 94],
  first_live: [239, 68, 68],
  live_10h: [6, 182, 212],
};

const CATEGORY: Record<string, Rgb> = {
  artist: [236, 72, 153],
  musician: [168, 85, 247],
  gamer: [34, 197, 94],
  streamer: [239, 68, 68],
  writer: [245, 158, 11],
  podcaster: [139, 92, 246],
  educator: [234, 179, 8],
  athlete: [249, 115, 22],
  photographer: [6, 182, 212],
  video_creator: [59, 130, 246],
  comedian: [250, 204, 21],
  developer: [16, 185, 129],
  public_figure: [245, 158, 11],
  brand: [225, 29, 72],
  shop: [249, 115, 22],
  restaurant: [234, 88, 12],
  cafe: [180, 120, 60],
  agency: [14, 165, 233],
  community: [20, 184, 166],
  media: [99, 102, 241],
  app: [59, 130, 246],
  project: [139, 92, 246],
  nonprofit: [236, 72, 153],
  local_business: [13, 148, 136],
  creator: [99, 102, 241],
  business: [100, 116, 139],
  other: [99, 102, 241],
};

const FALLBACK: Rgb = [99, 102, 241];

export const milestoneColour = (id: string): Rgb => MILESTONE[id] ?? FALLBACK;
export const categoryColour = (id: string): Rgb => CATEGORY[id] ?? FALLBACK;

export const mixRgb = (a: Rgb, b: Rgb, p: number): Rgb =>
  [0, 1, 2].map((i) => Math.round(a[i] * (1 - p) + b[i] * p)) as unknown as Rgb;

export const WHITE: Rgb = [255, 255, 255];
export const BLACK: Rgb = [0, 0, 0];

export function hsla([r, g, b]: Rgb, a = 1): string {
  const rn = r / 255, gn = g / 255, bn = b / 255;
  const max = Math.max(rn, gn, bn), min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  let h = 0, s = 0;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    h = max === rn ? (gn - bn) / d + (gn < bn ? 6 : 0) : max === gn ? (bn - rn) / d + 2 : (rn - gn) / d + 4;
    h *= 60;
  }
  return `hsla(${Math.round(h)}, ${Math.round(s * 100)}%, ${Math.round(l * 100)}%, ${a})`;
}

function luminance([r, g, b]: Rgb): number {
  const lin = (v: number) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

/** The three stops of a badge face, lit from the top left. */
export function faceStops(c: Rgb): [string, string, string] {
  return [hsla(mixRgb(c, WHITE, 0.42)), hsla(c), hsla(mixRgb(c, BLACK, 0.4))];
}

/** White on the face, or ink when the colour is light (yellow, gold). */
export function glyphOn(c: Rgb): string {
  return luminance(c) > 0.45 ? "hsla(36, 33%, 6%, 1)" : "hsla(0, 0%, 100%, 1)";
}

// Every earned medal asks for its outline twice on every render, and a wall of
// them shares a few sizes, so the finished path is kept per shape.
const rosettePaths = new Map<string, string>();

/** A circle with soft scalloped edges, for earned badges. */
export function rosettePath(size: number, bumps = 12, depth = 0.07): string {
  const key = `${size}|${bumps}|${depth}`;
  const known = rosettePaths.get(key);
  if (known !== undefined) return known;
  const path = buildRosettePath(size, bumps, depth);
  // Sizes come from a handful of layouts; the cap only guards an odd caller.
  if (rosettePaths.size >= 32) rosettePaths.clear();
  rosettePaths.set(key, path);
  return path;
}

function buildRosettePath(size: number, bumps: number, depth: number): string {
  const c = size / 2;
  const R = size / 2;
  const steps = bumps * 12;
  let d = "";
  for (let i = 0; i <= steps; i += 1) {
    const a = (i / steps) * Math.PI * 2 - Math.PI / 2;
    const r = R * (1 - depth * (0.5 - 0.5 * Math.cos(bumps * a)));
    d += `${i === 0 ? "M" : "L"}${(c + r * Math.cos(a)).toFixed(2)} ${(c + r * Math.sin(a)).toFixed(2)}`;
  }
  return `${d}Z`;
}
