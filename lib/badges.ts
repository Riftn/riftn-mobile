/**
 * Badge tier art for names in chat.
 *
 * The site and the phone app draw it as the badge picture beside the name, so
 * the TV does too. These are the phone app's small stills (32px with @2x/@3x files);
 * a tier this table does not know shows nothing rather than its raw name.
 */
const art: Record<string, number> = {
  'Crab': require('../assets/badges/crab.webp'),
  'Ghost Lobster': require('../assets/badges/ghost-lobster.webp'),
  'Piranha': require('../assets/badges/piranha.webp'),
  'Giant Tortoise': require('../assets/badges/giant-tortoise.webp'),
  'King Cobra': require('../assets/badges/king-cobra.webp'),
  'Octopus': require('../assets/badges/octopus.webp'),
  'Crocodile': require('../assets/badges/crocodile.webp'),
  'Dolphin': require('../assets/badges/dolphin.webp'),
  'Tiger Shark': require('../assets/badges/tiger-shark.webp'),
  'Great White Shark': require('../assets/badges/great-white-shark.webp'),
  'Killer Whale': require('../assets/badges/killer-whale.webp'),
  'Blue Whale': require('../assets/badges/blue-whale.webp'),
  'Megalodon': require('../assets/badges/megalodon.webp'),
};

/** The blue tick of a paying Premium member; it stands in for the animal badge. */
export const PREMIUM_TICK: number = require('../assets/badges/premium.webp');

/** Badge height beside a name, in capitals of that name. */
export const BADGE_CAP_SCALE = 1.27;

/**
 * The columns the artwork fills and the rows it stands between, on a 128px
 * canvas: [left, right, top, bottom]. Same measurements as `badgePosterBounds`
 * and `badgeInk` on the site, so every tier is one height with its feet on the
 * name's line.
 */
const SHAPES: Record<string, readonly [number, number, number, number]> = {
  'Crab': [12, 119, 21, 116],
  'Ghost Lobster': [9, 121, 15, 117],
  'Piranha': [8, 121, 17, 123],
  'Giant Tortoise': [11, 122, 17, 112],
  'King Cobra': [16, 117, 9, 124],
  'Octopus': [12, 122, 16, 123],
  'Crocodile': [8, 119, 23, 121],
  'Dolphin': [19, 120, 9, 120],
  'Tiger Shark': [7, 121, 15, 117],
  'Great White Shark': [5, 120, 17, 119],
  'Killer Whale': [19, 109, 17, 119],
  'Blue Whale': [16, 122, 25, 123],
  'Megalodon': [9, 120, 21, 124],
};

/** The same edges as shares of the picture; the tick fills its own. */
export function badgeShape(tier: string | null | undefined) {
  const [left, right, top, bottom] = (tier && SHAPES[tier]) || [0, 128, 0, 128];
  return { left: left / 128, right: right / 128, top: top / 128, bottom: bottom / 128 };
}

/** Lowest balance for each tier, lowest tier first. Same ladder as the phone app and the server. */
const LADDER: [tier: string, min: number][] = [
  ['Crab', 10_000],
  ['Ghost Lobster', 25_000],
  ['Piranha', 50_000],
  ['Giant Tortoise', 100_000],
  ['King Cobra', 250_000],
  ['Octopus', 500_000],
  ['Crocodile', 1_000_000],
  ['Dolphin', 2_000_000],
  ['Tiger Shark', 3_000_000],
  ['Great White Shark', 5_000_000],
  ['Killer Whale', 10_000_000],
  ['Blue Whale', 25_000_000],
  ['Megalodon', 50_000_000],
];

/** Accounts given a tier by name, same list as the phone app and the server. */
const GRANTED: ReadonlyMap<string, string> = new Map([
  ['maldoteth', 'Megalodon'],
  ['aaron', 'Megalodon'],
  ['ma255', 'Ghost Lobster'],
  ['dehubprime', 'King Cobra'],
  ['algiers', 'King Cobra'],
  ['angelbeattales', 'Ghost Lobster'],
  ['infinitebaffle', 'King Cobra'],
  ['angieluthien', 'Octopus'],
  ['beinsports', 'Ghost Lobster'],
]);

const rank = (tier?: string | null) => LADDER.findIndex(([name]) => name === tier);

export interface BadgeHolder {
  address?: string;
  username?: string;
  badgeBalance?: number | null;
  badgeLock?: { tier?: string; requirement?: number } | null;
  hideBadgeAndBalance?: boolean;
}

/**
 * The badge a person wears.
 *
 * `badgeBalance` already includes what a Superpowers team adds, while
 * `badgeLock` is only the tier they once earned alone. Reading the lock by
 * itself showed the personal badge and hid the team one, so the highest of
 * the two wins, as on the phone.
 */
export function badgeTierFor(person: BadgeHolder | null | undefined): string | null {
  if (!person || person.hideBadgeAndBalance) return null;
  const balance = Number(person.badgeBalance) || 0;
  let best = LADDER.filter(([, min]) => balance >= min).length - 1;
  const lock = person.badgeLock;
  if (lock?.requirement && balance >= lock.requirement) best = Math.max(best, rank(lock.tier));
  best = Math.max(best, rank(GRANTED.get(person.username?.replace('@', '').trim().toLowerCase() ?? '')));
  return LADDER[best]?.[0] ?? null;
}

export function badgeArt(tier: string | null | undefined): number | undefined {
  return tier ? art[tier] : undefined;
}
