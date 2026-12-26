import { useEffect, useState } from "react";

/** Long enough for any page to finish sliding or fading in over the feed. */
export const COVER_MS = 700;

/**
 * True while `playing` is, and a moment longer when it ends.
 *
 * What ends it is mostly another page opening over the feed, which is still in
 * view while that page comes in. Taking the clip down right away showed its
 * cover first. The caller pauses the clip at once; only its last frame stays.
 */
export function useKeepWhileCovering(playing: boolean, key: string): boolean {
  const [heldKey, setHeldKey] = useState<string | null>(null);
  if (playing && heldKey !== key) setHeldKey(key);
  const keeping = !playing && heldKey === key;
  useEffect(() => {
    if (!keeping) return;
    const timer = setTimeout(() => setHeldKey(null), COVER_MS);
    return () => clearTimeout(timer);
  }, [keeping]);
  return playing || keeping;
}
