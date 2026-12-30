import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useStackUnderClock } from "./edgeToEdgeMedia";

/** What Scroller Home keeps free for the clock while its videos run behind it (iPhone). Nothing elsewhere. */
export function useClockRoom() {
  const { top } = useSafeAreaInsets();
  return useStackUnderClock() ? top : 0;
}
