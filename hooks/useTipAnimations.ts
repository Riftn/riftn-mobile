import { useCallback, useMemo, useRef, useState } from "react";
import {
  GIFT_TIERS,
  tierFromGift,
  type GiftTierSpec,
  type TipTierKey,
} from "../config/gift-tiers";

export type { TipTierKey };

export type TipAnimationItem = {
  id: string;
  tier: TipTierKey;
  amount: number;
  message?: string;
  username?: string;
  /** Who sent it, for their picture on the tip card. */
  avatarImageUrl?: string;
  address?: string;
  startedAt: number;
  durationMs: number;
};

export type GiftMeta = {
  amount?: number | string;
  message?: string;
  username?: string;
  displayName?: string;
  avatarImageUrl?: string;
  address?: string;
  selectedTier?: string;
};

type UseTipAnimationsOpts = {
  maxConcurrent?: number;
  /** How long a gift stays on screen, when it is not the tier's own length. */
  durationMs?: (amount: number, tier: TipTierKey) => number;
};

const nowId = () => `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

const durationFromTier = (tier: TipTierKey): number =>
  (GIFT_TIERS.find((t) => t.key === tier) ?? GIFT_TIERS[GIFT_TIERS.length - 1]).durationMs;

/**
 * Which celebration a gift bought.
 *
 * Reads `selectedTier` first and only falls back to the amount. This used to
 * go on amount alone, which was fine while every gift came from this app's own
 * picker — the picker sets the amount TO the tier's min — but web sends
 * arbitrary amounts, so a 600,000 DHB gift bought and paid for as a Golden
 * Screen has to play as one rather than round down.
 */
const specFromGift = (gift?: GiftMeta): GiftTierSpec => tierFromGift(gift);

export const useTipAnimations = (opts?: UseTipAnimationsOpts) => {
  const maxConcurrent = opts?.maxConcurrent ?? 2;
  const durationFor = useRef(opts?.durationMs);
  durationFor.current = opts?.durationMs;

  const [active, setActive] = useState<TipAnimationItem[]>([]);
  const queueRef = useRef<TipAnimationItem[]>([]);
  const timersRef = useRef<Record<string, NodeJS.Timeout>>({});

  const startNextIfNeeded = useCallback(() => {
    // React can retry a state updater. Reserve the slot and take the gift
    // once, outside the updater, so a retry cannot consume the next gift.
    if (Object.keys(timersRef.current).length >= maxConcurrent) return;
    const next = queueRef.current.shift();
    if (!next) return;
    timersRef.current[next.id] = setTimeout(() => {
      delete timersRef.current[next.id];
      setActive((list) => list.filter((i) => i.id !== next.id));
      startNextIfNeeded();
    }, next.durationMs);
    setActive((curr) => curr.concat(next));
  }, [maxConcurrent]);

  const enqueue = useCallback(
    (item: Omit<TipAnimationItem, "id" | "startedAt" | "durationMs">) => {
      const id = nowId();
      const durationMs = durationFor.current?.(item.amount, item.tier) ?? durationFromTier(item.tier);
      const full: TipAnimationItem = {
        ...item,
        id,
        startedAt: Date.now(),
        durationMs,
      };
      queueRef.current.push(full);
      startNextIfNeeded();
      return id;
    },
    [startNextIfNeeded]
  );

  const enqueueFromGift = useCallback(
    (gift: GiftMeta | undefined) => {
      const tier = specFromGift(gift).key;
      const amount = Number(gift?.amount || 0);
      const username = gift?.username || gift?.displayName;
      return enqueue({ tier, amount, message: gift?.message, username, avatarImageUrl: gift?.avatarImageUrl, address: gift?.address });
    },
    [enqueue]
  );

  const remove = useCallback(
    (id: string) => {
      const t = timersRef.current[id];
      if (t) {
        clearTimeout(t);
        delete timersRef.current[id];
      }
      setActive((list) => list.filter((i) => i.id !== id));
      queueRef.current = queueRef.current.filter((i) => i.id !== id);
      startNextIfNeeded();
    },
    [startNextIfNeeded]
  );

  const clearAll = useCallback(() => {
    Object.values(timersRef.current).forEach((t) => clearTimeout(t));
    timersRef.current = {};
    queueRef.current = [];
    setActive([]);
  }, []);

  return useMemo(
    () => ({ items: active, enqueue, enqueueFromGift, remove, clearAll }),
    [active, enqueue, enqueueFromGift, remove, clearAll]
  );
};
