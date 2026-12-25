import { useEffect, useSyncExternalStore } from "react";
import { Platform } from "react-native";

/**
 * Whether the page on screen runs under Android's system buttons. App drops the
 * window's bottom safe-area edge for it, so the strip behind the buttons shows
 * the page instead of a solid band, and the bottom bar carries that strip with
 * it: it covers the strip while it is up and takes it away when it slides off
 * on scroll.
 */
let current = false;
const listeners = new Set<() => void>();

function setBottomEdgeFree(next: boolean) {
  if (next === current) return;
  current = next;
  listeners.forEach(listener => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function useBottomEdgeFree() {
  return useSyncExternalStore(subscribe, () => current, () => false);
}

type FocusSource = {
  isFocused(): boolean;
  addListener(event: "focus" | "blur", listener: () => void): () => void;
};

/** Frees the bottom edge while this screen is focused (Android only). */
export function useFreeBottomEdgeWhileFocused(navigation: FocusSource | undefined) {
  useEffect(() => {
    if (Platform.OS !== "android" || !navigation) return;
    const sync = () => setBottomEdgeFree(navigation.isFocused());
    sync();
    const offFocus = navigation.addListener("focus", sync);
    const offBlur = navigation.addListener("blur", sync);
    return () => {
      offFocus();
      offBlur();
      setBottomEdgeFree(false);
    };
  }, [navigation]);
}
