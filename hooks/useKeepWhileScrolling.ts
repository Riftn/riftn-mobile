import { useEffect, useState } from "react";
import { Platform } from "react-native";
import { afterListsQuiet, isFeedScrolling } from "../libs/scrollActivity";

/**
 * True while `mounted` is, and on until the feed comes to rest when it ends
 * mid-scroll.
 *
 * Android takes a video surface down in step with the drawing thread, so the
 * UI thread stands still for the rest of that frame, sometimes several. A clip
 * that left the screen during a flick froze the flick. The caller pauses the
 * clip right away; only taking it down waits.
 */
export function useKeepWhileScrolling(mounted: boolean, key: string, enabled = Platform.OS === "android"): boolean {
  const [heldKey, setHeldKey] = useState<string | null>(null);
  if (enabled && mounted && heldKey !== key) setHeldKey(key);
  // Read here on purpose: at rest nothing is kept, not even for one render.
  const keeping = enabled && !mounted && heldKey === key && isFeedScrolling();
  useEffect(() => {
    if (keeping) return afterListsQuiet(() => setHeldKey(null));
  }, [keeping]);
  return mounted || keeping;
}
