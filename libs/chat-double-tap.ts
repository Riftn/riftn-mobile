import { Gesture } from "react-native-gesture-handler";
import { haptic } from "./haptics";

/**
 * Double tap a chat line to react, the same in DMs, Public chat and community
 * chats: the same window between the two taps and the same tick as it lands.
 */
export const CHAT_DOUBLE_TAP_MS = 250;

/** The light tick a double tap reaction gives the moment it is drawn. */
export function chatDoubleTapHaptic(): void {
  haptic.tap();
}

/** Two quick taps on a chat line; `onDoubleTap` runs on the JS thread. */
export function chatDoubleTap(enabled: boolean, onDoubleTap: () => void) {
  return Gesture.Tap()
    .enabled(enabled)
    .numberOfTaps(2)
    .maxDuration(220)
    .maxDelay(CHAT_DOUBLE_TAP_MS)
    .maxDistance(10)
    .runOnJS(true)
    .onEnd((_event, success) => { if (success) onDoubleTap(); });
}
