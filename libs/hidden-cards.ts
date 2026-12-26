/**
 * Cards someone took off their profile's Cards tab ("Remove from list").
 * Holding the fractions does not change: the card just stops showing to
 * visitors, and the owner can bring it back from the same menu. Your owned
 * fractions (Market > Mine) leave the same posts out.
 *
 * Stored in the profile's `customs` as comma separated `chainId:tokenId` keys
 * (customs values are strings). One value holds about 40 posts, so a longer
 * list carries on in `hiddenCards2` and `hiddenCards3`. App twin:
 * riftn-web src/lib/hidden-cards.ts.
 */
export const HIDDEN_CARDS_KEY = 'hiddenCards';
const KEYS = [HIDDEN_CARDS_KEY, 'hiddenCards2', 'hiddenCards3'];

export function cardKey(card: { chainId: number | string; tokenId: number | string }): string {
  return `${card.chainId}:${card.tokenId}`;
}

/** The server merges customs key by key and drops empty values, so "none" is written as this. */
const NONE = '-';
/** The server caps a customs value at 500 characters. */
const MAX_LENGTH = 480;

/** Thrown when the list has no room left, so nothing hidden comes back by itself. */
export class HiddenListFullError extends Error {}

export function readHiddenCards(customs: Record<string, unknown> | null | undefined): Set<string> {
  const out = new Set<string>();
  for (const key of KEYS) {
    const raw = customs?.[key];
    if (typeof raw !== 'string') continue;
    for (const s of raw.split(',')) if (s.includes(':')) out.add(s.trim());
  }
  return out;
}

/** customs with the new list. */
export function withHiddenCards(customs: Record<string, unknown> | null | undefined, hidden: Set<string>): Record<string, unknown> {
  const values: string[] = [''];
  for (const card of hidden) {
    const last = values[values.length - 1];
    if (!last) values[values.length - 1] = card;
    else if (last.length + 1 + card.length <= MAX_LENGTH) values[values.length - 1] = `${last},${card}`;
    else values.push(card);
  }
  if (values.length > KEYS.length) throw new HiddenListFullError('Hidden list is full');
  const next: Record<string, unknown> = { ...(customs ?? {}) };
  KEYS.forEach((key, i) => {
    // Extra keys are only written once needed: an account has 32 in all.
    if (i === 0 || values[i] || key in next) next[key] = values[i] || NONE;
  });
  return next;
}
