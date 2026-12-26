import { LIVE_REACTION_EMOJI, type LiveReactionType } from './live-reaction-flow';
import type { PostReaction } from './reactions';

// Every picker tap adds to the live like total. Keep downvotes out and
// leave the legacy LIKE (also rendered as a heart) to the main button.
const pickerTypes = [
  'HEART', 'CELEBRATE', 'LAUGH', 'SUPPORT', 'HOT',
  'HUNDRED', 'SAD', 'CRY', 'POO',
] as const satisfies readonly LiveReactionType[];

export const LIVE_REACTION_OPTIONS = pickerTypes.map(type => ({
  type,
  emoji: LIVE_REACTION_EMOJI[type],
}));

// Celebration is live-only and leaves the viewer's post reaction alone.
export const STRIP_TO_POST_REACTION: Partial<Record<LiveReactionType, PostReaction>> = {
  LIKE: 'like',
  HEART: 'love',
  LAUGH: 'lol',
  SUPPORT: 'respect',
  HOT: 'hot',
  HUNDRED: 'hundred',
  SAD: 'sad',
  CRY: 'cry',
  POO: 'poo',
};

/** Quick reactions on a held chat line, the same six the main live chat offers. */
export const LIVE_HOLD_REACTIONS = ["\u{1F525}", "\u2764\uFE0F", "\u{1F602}", "\u{1F440}", "\u{1F4AF}", "\u{1F64C}"];
