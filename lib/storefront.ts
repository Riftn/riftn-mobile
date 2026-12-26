import * as Updates from 'expo-updates';

/**
 * What the Amazon and Samsung store builds leave out.
 *
 * One bundle serves every Android television. The Amazon build is the one whose
 * native config asks for the `tv-amazon` update channel, so the answer is
 * fixed at build time and an update can never change it by accident. The
 * Samsung app is a separate web build, marked by EXPO_PUBLIC_TV_STORE.
 */
export const AMAZON_CHANNEL = 'tv-amazon';

export const IS_AMAZON_BUILD =
  Updates.channel === AMAZON_CHANNEL || process.env.EXPO_PUBLIC_TV_STORE === 'amazon';

export const IS_SAMSUNG_BUILD = process.env.EXPO_PUBLIC_TV_STORE === 'samsung';

const IS_STRICT_STORE = IS_AMAZON_BUILD || IS_SAMSUNG_BUILD;

/**
 * Both stores ask for their own purchase flow for anything digital, and Tokens
 * are bought elsewhere. So those builds neither offer tips nor say where to buy.
 */
export const TIPS_ENABLED = !IS_STRICT_STORE;

/** The world channels come from a public list, with no agreement per channel. */
export const WORLD_CHANNELS_ENABLED = !IS_STRICT_STORE;

/** The store builds show no post rated above general, whatever the account allows. */
export function ratingAllowed(post: any): boolean {
  if (!IS_STRICT_STORE) return true;
  const rating = post?.contentRating;
  return rating == null || rating === 'safe' || rating === 'general';
}
