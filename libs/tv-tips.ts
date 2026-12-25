/**
 * "Tip straight from my TV": a TV signed in to this account can send small
 * tips by itself, up to a daily limit the API keeps. Off sends every TV tip to
 * the phone for approval. `customs.tvTips`, same key on web and the app;
 * absent = on.
 */
export const TV_TIPS_CUSTOMS_KEY = 'tvTips';

export function tvTipsOn(customs: Record<string, unknown> | null | undefined): boolean {
  return customs?.[TV_TIPS_CUSTOMS_KEY] !== 'off';
}
