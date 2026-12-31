import { useMemo } from "react";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useStackUnderClock } from "./edgeToEdgeMedia";

/** What Scroller Home keeps free for the clock while its videos run behind it (iPhone). Nothing elsewhere. */
export function useClockRoom() {
  const { top } = useSafeAreaInsets();
  return useStackUnderClock() ? top : 0;
}

/**
 * Scroller Home's top bar. With an island or a notch it is one row right under
 * it: filters, tabs, search, no logo (its menu is on your own profile).
 * Elsewhere it is two rows. `contentTop` is what the words under the bar are
 * measured from, as if there were two rows, so they follow it up.
 */
const TWO_ROWS = 104;
const ROW_LIFT = 9;
const ROW_HEIGHT = 44;

export function scrollerBar(room: number) {
  if (room < 44) return { oneRow: false, rowTop: room, contentTop: room };
  const rowTop = room - ROW_LIFT;
  return { oneRow: true, rowTop, contentTop: rowTop + ROW_HEIGHT - TWO_ROWS };
}

export function useScrollerBar() {
  const room = useClockRoom();
  return useMemo(() => scrollerBar(room), [room]);
}
