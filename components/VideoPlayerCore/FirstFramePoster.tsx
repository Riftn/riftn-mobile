import React, { useCallback, useEffect, useState } from "react";
import { StyleSheet } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withDelay, withTiming } from "react-native-reanimated";
import LiveLoadingPoster from "../LiveViewer/LiveLoadingPoster";
import type { OpenFrom } from "../../libs/videoOpening";

/**
 * The first frame is reported a moment before it is on the screen: hold, then
 * fade. The fade runs beside React, so a redraw of the player in between can't
 * put the cover back at full strength. An `exiting` fade is no use here: the
 * picture is emptied the moment it is unmounted, which fades a black plate.
 */
const HOLD = 60;
const FADE = 160;

/**
 * The picture a video was opened from, over its player until the first frame is
 * drawn (useFirstPicture). The player on its own is black while it loads.
 *
 * One of these per player, from the tap to the video. A second one mounted
 * later under the first stayed black on Android until the next layout, so the
 * change from one to the other showed a black room.
 */
export default function FirstFramePoster({ up, cut = false, uri, card, fit, still = false }: {
  up: boolean;
  /** Something else than the video took the place: no fade. */
  cut?: boolean;
  uri?: string | null;
  /** The card it was opened from: its picture is there at once, while `uri` is still decoded. */
  card?: OpenFrom;
  fit?: "cover" | "contain";
  /** No loader and no fade in: the player has its own, or it is playing already. */
  still?: boolean;
}) {
  const [pictured, setPictured] = useState(false);
  const onPicture = useCallback(() => setPictured(true), []);

  const strength = useSharedValue(1);
  const [gone, setGone] = useState(!up);
  useEffect(() => {
    if (up) {
      strength.value = 1;
      setGone(false);
      return;
    }
    strength.value = withDelay(HOLD, withTiming(0, { duration: FADE }));
    const timer = setTimeout(() => setGone(true), HOLD + FADE + 80);
    return () => clearTimeout(timer);
  }, [up, strength]);
  const fade = useAnimatedStyle(() => ({ opacity: strength.value }));

  // A picture that never came leaves nothing to fade but a black plate.
  if (!up && (cut || gone || !pictured)) return null;
  return (
    <Animated.View testID="first-frame-poster" pointerEvents="none" style={[StyleSheet.absoluteFill, fade]}>
      <LiveLoadingPoster uri={uri} card={card} still={still} fit={fit} onShown={onPicture} />
    </Animated.View>
  );
}
