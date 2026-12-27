import { useEffect, useSyncExternalStore } from "react";
import { supabase } from "../services/supabase";
import { BASE_GIFT_TIER, GIFT_TIERS, tierFromAmount, type TipTierKey } from "../config/gift-tiers";
import { subscribePostTipped } from "../libs/tip-events";

/**
 * The biggest gifts a post was given, for everyone who sees it: small pictures
 * beside its tip count. Only the sender used to see which gift a post got.
 *
 * Asked for the way the lit gem is: requests within one 50ms tick are merged
 * into a single query, so a feed page costs one read, not one per card, and
 * answers are kept for the session. A gift sent from this phone joins at once.
 */

/** How many gifts a post shows beside its count. */
export const TOP_GIFTS = 3;
const NONE: TipTierKey[] = [];

const richestFirst = (a: TipTierKey, b: TipTierKey) =>
  GIFT_TIERS.findIndex((tier) => tier.key === a) - GIFT_TIERS.findIndex((tier) => tier.key === b);

/** The biggest gifts among these tips, richest first, each one once. A tip under the smallest gift is no gift. */
export function topGiftsOf(amounts: number[]): TipTierKey[] {
  const keys: TipTierKey[] = [];
  for (const amount of [...amounts].sort((a, b) => b - a)) {
    if (!(amount >= BASE_GIFT_TIER.min) || keys.length === TOP_GIFTS) break;
    const key = tierFromAmount(amount).key;
    if (!keys.includes(key)) keys.push(key);
  }
  return keys;
}

/** The list with one more gift in it, still the richest few. */
export function withGift(gifts: TipTierKey[], amount: number): TipTierKey[] {
  if (!(amount >= BASE_GIFT_TIER.min)) return gifts;
  const key = tierFromAmount(amount).key;
  return gifts.includes(key) ? gifts : [...gifts, key].sort(richestFirst).slice(0, TOP_GIFTS);
}

const known = new Map<string, TipTierKey[]>();
const asking = new Set<string>();
const watchers = new Set<() => void>();
let waiting: string[] = [];
let timer: ReturnType<typeof setTimeout> | null = null;

const tell = () => watchers.forEach((fn) => fn());
const subscribe = (fn: () => void) => { watchers.add(fn); return () => { watchers.delete(fn); }; };

function flush() {
  timer = null;
  const ids = waiting;
  waiting = [];
  if (!ids.length) return;
  supabase
    .from("tip_records")
    .select("token_id, amount")
    .in("token_id", ids)
    // A comment's tips pay its author: they are not gifts to the post.
    .is("comment_id", null)
    .order("amount", { ascending: false })
    .then(({ data, error }) => {
      ids.forEach((id) => asking.delete(id));
      if (error) {
        console.warn("[PostTopGifts] load failed:", error.message);
        return;
      }
      const amounts = new Map<string, number[]>();
      for (const row of (data || []) as Array<{ token_id: string | number; amount: number | string }>) {
        const id = String(row.token_id);
        const list = amounts.get(id);
        if (list) list.push(Number(row.amount));
        else amounts.set(id, [Number(row.amount)]);
      }
      // A gift sent while the answer was on its way stays in.
      for (const id of ids) {
        const sentMeanwhile = known.get(id) ?? [];
        known.set(id, [...new Set([...topGiftsOf(amounts.get(id) ?? []), ...sentMeanwhile])].sort(richestFirst).slice(0, TOP_GIFTS));
      }
      tell();
    });
}

function ask(id: string) {
  if (known.has(id) || asking.has(id)) return;
  asking.add(id);
  waiting.push(id);
  if (!timer) timer = setTimeout(flush, 50);
}

// A gift this phone just sent shows without waiting for the row to be read again.
subscribePostTipped((id, amount) => {
  if (!amount || id.startsWith("comment:")) return;
  const now = withGift(known.get(id) ?? NONE, amount);
  if (now === (known.get(id) ?? NONE)) return;
  known.set(id, now);
  tell();
});

/**
 * @param tipped The post has tips at all. One with none is never asked about.
 */
export function usePostTopGifts(tokenId: number | string | null | undefined, tipped: boolean): TipTierKey[] {
  const id = tokenId != null ? String(tokenId) : "";
  const gifts = useSyncExternalStore(subscribe, () => known.get(id) ?? NONE);
  useEffect(() => {
    if (id && tipped) ask(id);
  }, [id, tipped]);
  return gifts;
}

/** For tests: forget every answer. */
export function forgetPostTopGifts(): void {
  known.clear();
  asking.clear();
  waiting = [];
  if (timer) clearTimeout(timer);
  timer = null;
}
