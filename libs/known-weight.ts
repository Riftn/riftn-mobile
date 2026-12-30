/**
 * The weight this account's reactions carried last time.
 *
 * On a slow line a like can be tapped before the badge has loaded, and it then
 * counted as one until the server answered. The last known weight stands in
 * until the badge arrives. The server's own answer replaces it, so a badge
 * that is gone is forgotten after one reaction.
 */
import { MAX_ENGAGEMENT_WEIGHT } from './engagement-weight';
import { storage } from './storage';

const PREFIX = 'riftn.reactionWeight.';
let wallet: string | null = null;
const seen = new Map<string, number>();

const valid = (weight: unknown): weight is number =>
  typeof weight === 'number' && Number.isInteger(weight) && weight >= 1 && weight <= MAX_ENGAGEMENT_WEIGHT;

function read(account: string): number {
  const known = seen.get(account);
  if (known) return known;
  let stored = 1;
  try {
    const raw = Number(storage.getString(PREFIX + account));
    if (valid(raw)) stored = raw;
  } catch {
    // Unreadable storage: counts as one until the badge loads, as before.
  }
  seen.set(account, stored);
  return stored;
}

function write(account: string, weight: number) {
  if (read(account) === weight) return;
  seen.set(account, weight);
  try {
    storage.set(PREFIX + account, String(weight));
  } catch {
    // Kept for this visit only.
  }
}

/** What to count by now: the badge's own weight, or the last one while it loads. */
export function settleWeight(account: string | null | undefined, computed: number): number {
  wallet = account?.toLowerCase() || null;
  if (!wallet) return computed;
  if (computed <= 1) return read(wallet);
  write(wallet, computed);
  return computed;
}

/** The server's answer to a reaction by the signed-in account. */
export function rememberAppliedWeight(weight: unknown): void {
  if (wallet && valid(weight)) write(wallet, weight);
}
