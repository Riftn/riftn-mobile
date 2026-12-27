import { useEffect, useReducer, useRef } from "react";
import { getSentTips, noteSentTipBase, subscribePostTipped, tipTotalWithSent } from "../libs/tip-events";

/**
 * A post's tip total that moves the moment this phone sends a tip, instead of
 * waiting for the feed to be fetched again. Every card showing the post moves
 * together, and a fresh feed total takes over once it holds the tip.
 */
export function useSentTipTotal(tokenId: string | number | null | undefined, base: number): number {
  const [, bump] = useReducer((n: number) => n + 1, 0);
  const baseRef = useRef(base);
  baseRef.current = base;
  const key = tokenId == null || tokenId === "" ? null : String(tokenId);
  useEffect(() => {
    if (!key) return;
    return subscribePostTipped((id) => {
      if (id !== key) return;
      noteSentTipBase(key, baseRef.current);
      bump();
    });
  }, [key]);
  return tipTotalWithSent(base, getSentTips(key));
}
