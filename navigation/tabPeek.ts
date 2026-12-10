import { makeMutable } from "react-native-reanimated";

/**
 * iPhone swipe back from a tab page (Messages, Assistant, Explore, your
 * profile) to Home.
 *
 * A stack page swipes back with the page under it already drawn, so it
 * follows the finger. Tabs had no page under them: Home was detached and
 * frozen until the swipe was let go, then had to wake up and draw before
 * anything moved. While a swipe is held the tab view keeps Home attached
 * under the page (`peekRouteKey`, patched into @react-navigation/bottom-tabs)
 * and the page moves with the finger.
 */
let peekKey: string | null = null;
const listeners = new Set<() => void>();

export function setTabPeek(key: string | null) {
  if (peekKey === key) return;
  peekKey = key;
  listeners.forEach((fn) => fn());
}

export function tabPeekKey() {
  return peekKey;
}

export function subscribeTabPeek(fn: () => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

/**
 * How much of Home shows under the page being swiped off. On a canvas theme
 * pages are see-through, so Home fades in as the page leaves instead of
 * showing through it at once. 1 whenever no swipe is held.
 */
export const tabPeekReveal = makeMutable(1);
