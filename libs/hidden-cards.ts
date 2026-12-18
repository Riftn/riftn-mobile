/**
 * Cards someone took off their profile's Cards tab ("Remove from list").
 * Holding the fractions does not change: the card just stops showing to
 * visitors, and the owner can bring it back from the same menu.
 *
 * Stored in the profile's `customs` as `hiddenCards`: comma separated
 * `chainId:tokenId` keys (customs values are strings). App twin:
 * riftn-web src/lib/hidden-cards.ts.
 */
export const HIDDEN_CARDS_KEY = 'hiddenCards';

export function cardKey(card: { chainId: number | string; tokenId: number | string }): string {
  return `${card.chainId}:${card.tokenId}`;
}

/** The server merges customs key by key and drops empty values, so "none" is written as this. */
const NONE = '-';
/** The server caps a customs value at 500 characters; the newest removals win. */
const MAX_LENGTH = 480;

export function readHiddenCards(customs: Record<string, unknown> | null | undefined): Set<string> {
  const raw = customs?.[HIDDEN_CARDS_KEY];
  if (typeof raw !== 'string' || !raw.trim()) return new Set();
  return new Set(raw.split(',').map((s) => s.trim()).filter((s) => s.includes(':')));
}

/** customs with the new list, oldest removals dropped first if it runs long. */
export function withHiddenCards(customs: Record<string, unknown> | null | undefined, hidden: Set<string>): Record<string, unknown> {
  const keys = Array.from(hidden);
  while (keys.length && keys.join(',').length > MAX_LENGTH) keys.shift();
  return { ...(customs ?? {}), [HIDDEN_CARDS_KEY]: keys.length ? keys.join(',') : NONE };
}
