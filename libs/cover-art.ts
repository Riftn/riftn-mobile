/**
 * Generated cover art
 * ===================
 * The pieces every drawn cover shares (stages: stage-cover.ts, events: event-cover.ts):
 * the smoky backdrops and the small seeded maths that picks between them, so
 * the same id draws the same picture on web, in the app and on share cards.
 *
 * Keep in sync with dehubweb/src/lib/cover-art.ts.
 */

/** A small four-point sparkle, as fractions of the cover and a size in percent of its width. */
export interface CoverSparkle {
  x: number;
  y: number;
  size: number;
}

/**
 * The smoky backdrops, from the brand kit (public/brand-kit/bg on web,
 * assets/stage-cover in the app). Order matters: ids pick by index, so only
 * ever append.
 */
export const COVER_BACKGROUNDS = [
  'bg-04', 'bg-07', 'bg-10', 'bg-11', 'bg-13', 'bg-14',
  'bg-16', 'bg-20', 'bg-23', 'bg-26', 'bg-37', 'bg-42',
] as const;

/** FNV-1a, 32 bit. */
export function hash(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** mulberry32: small, fast, and identical on every JS engine. */
export function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function formatPart(date: Date, opts: Intl.DateTimeFormatOptions, fallback: string, locale?: string): string {
  try {
    return date.toLocaleString(locale, opts);
  } catch {
    return fallback;
  }
}
