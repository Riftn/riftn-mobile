import { useEffect, useState } from "react";

/** How long the first posts may wait for the boosted one. */
export const BOOST_HOLD_MS = 2500;

/**
 * True while a feed that has its first posts should still show placeholders,
 * because the boosted post that goes on top of them is on its way. Happens at
 * most once per feed: after the first posts are drawn a later boost just moves
 * in, and a slow or failed boost never holds the feed past the limit.
 */
export function useBoostHold(ready: boolean, waiting: boolean): boolean {
  const [open, setOpen] = useState(false);
  const show = open || (ready && !waiting);

  useEffect(() => {
    if (show && !open) setOpen(true);
  }, [show, open]);

  useEffect(() => {
    if (!ready || open) return;
    const timer = setTimeout(() => setOpen(true), BOOST_HOLD_MS);
    return () => clearTimeout(timer);
  }, [ready, open]);

  return ready && !show;
}
