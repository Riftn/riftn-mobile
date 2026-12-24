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
