import { useEffect, useSyncExternalStore } from "react";
import { supabase } from "../services/supabase";
import { BASE_GIFT_TIER, GIFT_TIERS, tierFromAmount, type TipTierKey } from "../config/gift-tiers";
import { subscribePostTipped } from "../libs/tip-events";

/**
 * The biggest gift a post was given, for everyone who sees it. It takes the
 * place of the diamond on the tip button.
 *
 * Asked for the way the lit gem is: requests within one 50ms tick are merged
 * into a single query, so a feed page costs one read, not one per card, and
 * a changed total asks again. A gift sent from this phone joins at once.
 */

/** The biggest gift among these tips. A tip under the smallest gift is no gift. */
export function topGiftOf(amounts: number[]): TipTierKey | undefined {
  const most = Math.max(0, ...amounts);
  return most >= BASE_GIFT_TIER.min ? tierFromAmount(most).key : undefined;
}

const minOf = (key: TipTierKey) => GIFT_TIERS.find((tier) => tier.key === key)?.min ?? 0;

/** The bigger of two gifts, either of which may be missing. */
export function biggerGift(a?: TipTierKey, b?: TipTierKey): TipTierKey | undefined {
  if (!a || !b) return a ?? b;
  return minOf(b) > minOf(a) ? b : a;
}

const known = new Map<string, TipTierKey | undefined>();
const checked = new Map<string, { total: number; at: number }>();
const wanted = new Map<string, number>();
const asking = new Set<string>();
const watchers = new Set<() => void>();
let waiting: string[] = [];
let timer: ReturnType<typeof setTimeout> | null = null;

const tell = () => watchers.forEach((fn) => fn());
const subscribe = (fn: () => void) => { watchers.add(fn); return () => { watchers.delete(fn); }; };

function flush(retry = true) {
  timer = null;
  const ids = waiting;
  waiting = [];
  if (!ids.length) return;
  const totals = new Map(ids.map(id => [id, wanted.get(id) ?? 0] as const));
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
        console.warn("[PostTopGift] load failed:", error.message);
        if (retry) {
          ids.forEach(id => { asking.add(id); waiting.push(id); });
          if (!timer) timer = setTimeout(() => flush(false), 1000);
        }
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
        known.set(id, biggerGift(topGiftOf(amounts.get(id) ?? []), known.get(id)));
        const total = totals.get(id) ?? 0;
        checked.set(id, { total, at: Date.now() });
        const latest = wanted.get(id) ?? 0;
        if (latest !== total) ask(id, latest);
      }
      tell();
    });
}

function ask(id: string, total: number) {
  wanted.set(id, total);
  if (asking.has(id)) return;
  const last = checked.get(id);
  const missingGift = !known.get(id) && total >= BASE_GIFT_TIER.min;
  if (!missingGift && last && last.total === total && Date.now() - last.at < 60_000) return;
  asking.add(id);
  waiting.push(id);
  if (!timer) timer = setTimeout(flush, 50);
}

// A gift this phone just sent shows without waiting for the row to be read again.
subscribePostTipped((id, amount) => {
  if (!amount || id.startsWith("comment:")) return;
  const now = biggerGift(known.get(id), topGiftOf([amount]));
  if (now === known.get(id)) return;
  known.set(id, now);
  tell();
});

/**
 * Pass the actual total so an increase on an already tipped post is visible.
 */
export function usePostTopGift(tokenId: number | string | null | undefined, tipped: number | boolean): TipTierKey | undefined {
  const id = tokenId != null ? String(tokenId) : "";
  const gift = useSyncExternalStore(subscribe, () => known.get(id));
  useEffect(() => {
    if (id && tipped) ask(id, Number(tipped));
  }, [id, tipped]);
  return gift;
}

/** For tests: forget every answer. */
export function forgetPostTopGift(): void {
  known.clear();
  checked.clear();
  wanted.clear();
  asking.clear();
  waiting = [];
  if (timer) clearTimeout(timer);
  timer = null;
}
