import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useStackUnderClock } from "./edgeToEdgeMedia";

/** What Scroller Home keeps free for the clock while its videos run behind it (iPhone). Nothing elsewhere. */
export function useClockRoom() {
  const { top } = useSafeAreaInsets();
  return useStackUnderClock() ? top : 0;
}

/** Scroller Home's bar sits right under the island or notch: how far it rises into the clock's own room. */
const BAR_LIFT = 28;

/** Where Scroller Home's bar starts, from the top of the screen. Same as the clock room on phones without a notch. */
export function useScrollerBarTop() {
  const room = useClockRoom();
  return room >= 44 ? room - BAR_LIFT : room;
}
