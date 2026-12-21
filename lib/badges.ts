/**
 * Badge tier art for names in chat.
 *
 * The chat API sends the holder's tier by name ("Crocodile"). The site and
 * the phone app draw it as the badge picture beside the name, so the TV does
 * too. These are the phone app's small stills (32px with @2x/@3x files);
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

export function badgeArt(tier: string | null | undefined): number | undefined {
  return tier ? art[tier] : undefined;
}
