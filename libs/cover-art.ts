/**
 * Generated cover art
 * ===================
 * The pieces every drawn cover shares (stages: stage-cover.ts, events: event-cover.ts,
 * communities, shops, bounties and lives: entity-cover.ts):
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

/** The chrome objects, brand-kit/icons/<name>-480.webp, with height / width. */
export const COVER_HEROES = {
  calendar: 720 / 711,
  mic: 720 / 590,
  gamepad: 710 / 720,
  camera: 615 / 720,
  gift: 642 / 720,
  rocket: 720 / 685,
  megaphone: 720 / 628,
  handshake: 495 / 720,
  star: 720 / 653,
  coin: 700 / 720,
  globe: 707 / 720,
  suitcase: 720 / 612,
  'coin-bag': 720 / 567,
  card: 720 / 672,
} as const;
export type CoverHero = keyof typeof COVER_HEROES;

/** Words in a title that call for an object. First match wins; matches the start of a word. */
const HERO_WORDS: [CoverHero, string][] = [
  ['gift', 'giveaway|gift|birthday|airdrop|raffle|christmas|xmas|regalo|cumplea|cadeau|anniversaire|hediye|verjaardag'],
  ['gamepad', 'game|gaming|gamer|tournament|esport|arcade|lan party|torneo|juego|tournoi|oyun|turnuva|toernooi'],
  ['mic', 'music|concert|gig(?!\\p{L})|festival|party|karaoke|podcast|open mic|dj(?!\\p{L})|ama(?!\\p{L})|town hall|interview|konser|concierto|fiesta|soir|feest'],
  ['camera', 'photo|film|movie|cinema|screening|shoot|video|foto|pel[ií]cula|sinema'],
  ['rocket', 'launch|release|premiere|unveil|lanzamiento|lancement|lansman|hackathon'],
  ['coin', 'token|crypto|trading|trader|bitcoin|btc|nft|web3|defi|market(?!ing)|kripto'],
  ['star', 'award|gala(?!\\p{L})|ceremony|contest|competition|concurso|concours|[oö]d[uü]l'],
  ['handshake', 'meetup|meet-up|meet up|networking|mixer|coffee|brunch|dinner|encuentro|rencontre|bulu[sş]ma'],
  ['globe', 'world|global|online|virtual|travel|trip(?!\\p{L})|summit|conference|expo|conferencia|zirve'],
  ['megaphone', 'announcement|rally|protest|campaign|duyuru|anuncio'],
];
const HERO_RULES = HERO_WORDS.map(([hero, words]) => [hero, new RegExp(`(^|[^\\p{L}\\p{N}])(${words})`, 'iu')] as const);

/** The object that suits a title, or `fallback` when no word in it calls for one. */
export function coverHero(title: string | null | undefined, fallback: CoverHero): CoverHero {
  return HERO_RULES.find(([, rule]) => rule.test(title || ''))?.[0] ?? fallback;
}

/** Everything a drawn cover shows. */
export interface DrawnCover {
  /** One of COVER_BACKGROUNDS. */
  background: string;
  hero: CoverHero;
  /** Degrees the chrome object leans. */
  tilt: number;
  sparkles: CoverSparkle[];
  title: string;
  /** Small line above the title, e.g. "//THU, DEC 24, 7:00 PM". */
  when: string;
  /** "24 DEC", the headline on tiles too small for a title. */
  day: string;
  /** `where = London` style details under the title, shown when there is room. */
  facts: [string, string][];
}

/** The picture itself: the same id always draws the same one. */
export function drawCover(id: string, hero: CoverHero): Pick<DrawnCover, 'background' | 'hero' | 'tilt' | 'sparkles'> {
  const next = rng(hash(id));
  return {
    background: COVER_BACKGROUNDS[Math.floor(next() * COVER_BACKGROUNDS.length)],
    hero,
    tilt: Math.round(-10 + next() * 16),
    sparkles: [
      { x: 0.52 + next() * 0.1, y: 0.16 + next() * 0.14, size: 2.6 },
      { x: 0.9 + next() * 0.05, y: 0.26 + next() * 0.1, size: 1.6 },
    ],
  };
}

/** Headline size in cover units (1u = 1% of a 16:9 cover's width). */
export function coverTitleSize(title: string): number {
  const n = title.length;
  if (n <= 14) return 10;
  if (n <= 26) return 8;
  if (n <= 44) return 6.4;
  return 5;
}
