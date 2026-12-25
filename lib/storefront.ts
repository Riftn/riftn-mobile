import * as Updates from 'expo-updates';

/**
 * What the Amazon Appstore build leaves out.
 *
 * One bundle serves every television. The Amazon build is the one whose
 * native config asks for the `tv-amazon` update channel, so the answer is
 * fixed at build time and an update can never change it by accident.
 */
export const AMAZON_CHANNEL = 'tv-amazon';

export const IS_AMAZON_BUILD =
  Updates.channel === AMAZON_CHANNEL || process.env.EXPO_PUBLIC_TV_STORE === 'amazon';

/**
 * Amazon asks for its own purchase flow for anything digital, and Tokens are
 * bought elsewhere. So that build neither offers tips nor says where to buy.
 */
export const TIPS_ENABLED = !IS_AMAZON_BUILD;

/** The world channels come from a public list, with no agreement per channel. */
export const WORLD_CHANNELS_ENABLED = !IS_AMAZON_BUILD;

/** The Amazon build shows no post rated above general, whatever the account allows. */
export function ratingAllowed(post: any): boolean {
  if (!IS_AMAZON_BUILD) return true;
  const rating = post?.contentRating;
  return rating == null || rating === 'safe' || rating === 'general';
}
