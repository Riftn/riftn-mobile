/**
 * Generated event covers
 * ======================
 * An event without a picture gets a Riftn banner drawn in code from its own
 * details: title, date, place and host. Every choice comes from a hash of the
 * event id, so an event always has the same banner, and web (src/lib/event-cover.ts) draws the
 * same one from the same maths.
 *
 * The look is the house banner (see the banner guide in the web repo):
 * strictly monochrome, a smoky backdrop, a chrome headline on the left, the
 * white Riftn logo in the bottom corner and one chrome object that suits the
 * event, bleeding off the right and bottom edges.
 *
 * Keep in sync with riftn-web/src/lib/event-cover.ts.
 */

import { COVER_BACKGROUNDS, formatPart, hash, rng, type CoverSparkle } from './cover-art';

export interface EventCoverSource {
  id?: string | null;
  title?: string | null;
  location?: string | null;
  starts_at?: string | null;
  creator_username?: string | null;
}

/** The chrome objects, brand-kit/icons/<name>-480.webp, with height / width. */
export const EVENT_HEROES = {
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
} as const;
export type EventHero = keyof typeof EVENT_HEROES;

/** First match wins; anything else is a calendar. Matches the start of a word. */
const HERO_WORDS: [EventHero, string][] = [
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

export function eventHero(title?: string | null): EventHero {
  return HERO_RULES.find(([, rule]) => rule.test(title || ''))?.[0] ?? 'calendar';
}

export interface EventCoverModel {
  /** One of COVER_BACKGROUNDS. */
  background: string;
  hero: EventHero;
  /** Degrees the chrome object leans. */
  tilt: number;
  sparkles: CoverSparkle[];
  title: string;
  /** "24 DEC", the headline on tiles too small for a title. */
  day: string;
  /** "//THU, DEC 24, 7:00 PM" above the title. */
  when: string;
  /** Place, or '' when there is none or it is a link. */
  where: string;
  host: string;
}

/** `locale` picks the language of the date (undefined = the device's). */
export function buildEventCover(event: EventCoverSource, locale?: string): EventCoverModel {
  const next = rng(hash(event.id || event.title || 'riftn-event'));
  const background = COVER_BACKGROUNDS[Math.floor(next() * COVER_BACKGROUNDS.length)];
  const tilt = Math.round(-10 + next() * 16);
  const sparkles = [
    { x: 0.52 + next() * 0.1, y: 0.16 + next() * 0.14, size: 2.6 },
    { x: 0.9 + next() * 0.05, y: 0.26 + next() * 0.1, size: 1.6 },
  ];
  const at = event.starts_at ? new Date(event.starts_at) : null;
  const date = at && !Number.isNaN(at.getTime()) ? at : null;
  const place = (event.location || '').trim();
  return {
    background,
    hero: eventHero(event.title),
    tilt,
    sparkles,
    title: (event.title || '').trim(),
    day: date ? formatPart(date, { day: 'numeric', month: 'short' }, '', locale) : '',
    when: date
      ? `//${formatPart(date, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }, '', locale)}`
      : '',
    where: /^(https?:|www\.)/i.test(place) ? '' : place,
    host: event.creator_username ? `@${event.creator_username.replace(/^@/, '')}` : '',
  };
}

/** Headline size in cover units (1u = 1% of a 16:9 cover's width). */
export function eventCoverTitleSize(title: string): number {
  const n = title.length;
  if (n <= 14) return 10;
  if (n <= 26) return 8;
  if (n <= 44) return 6.4;
  return 5;
}
