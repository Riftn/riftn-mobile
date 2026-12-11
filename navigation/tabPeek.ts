import { Platform } from "react-native";
import { makeMutable } from "react-native-reanimated";

/**
 * iPhone swipe back from a tab page (Messages, Assistant, Explore, your
 * profile) to Home.
 *
 * A stack page swipes back with the page under it already drawn, so it
 * follows the finger. Tabs had no page under them: Home was detached and
 * frozen until the swipe was let go, then had to wake up and draw before
 * anything moved. Now, on iPhone, Home stays attached (still frozen) under
 * any other tab (`peekRouteKey`, patched into @react-navigation/bottom-tabs),
 * so a swipe only moves the page: nothing is added or removed while the
 * finger is down.
 */
export const SLIDING_TAB_BACK = Platform.OS === "ios" && !Platform.isPad;

/**
 * How much of Home shows under another tab. 0 while that tab is open (on a
 * canvas theme pages are see-through, and Home must not show through them),
 * rising as the page is swiped off, 1 whenever Home is the open tab.
 */
export const tabPeekReveal = makeMutable(1);

/**
 * Home under another tab stays frozen (no re-renders) until a swipe back
 * starts: then it is woken, which changes nothing on screen but lets it
 * draw and fade in. Put back to sleep if the swipe is let go early.
 */
let awake = false;
const listeners = new Set<() => void>();
export function setTabPeekAwake(next: boolean) {
  if (awake === next) return;
  awake = next;
  listeners.forEach((fn) => fn());
}
export function tabPeekAwake() {
  return awake;
}
export function subscribeTabPeekAwake(fn: () => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

// TEMP trace for the simulator tour (removed before merge).
export const tabBackTrace = makeMutable(0);
export function traceTabBack(...parts: unknown[]) {
  console.error(`[tab-back] ${parts.map((p) => (typeof p === "number" ? Math.round(p) : String(p))).join(" ")}`);
}
