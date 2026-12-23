import React, { memo, useCallback, useMemo, useRef, useState } from "react";
import { Platform, View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from "react-native-reanimated";
import SwipeReplyArrows from "./SwipeReplyArrows";
import { haptic } from "../../libs/haptics";

const THRESHOLD = 60;
const MAX = 80;
/** A flick this fast (pt/s) past FLICK_MIN replies without reaching THRESHOLD. */
export const FLICK_SPEED = 500;
export const FLICK_MIN = 30;
/** Sideways travel that starts a swipe, and the drift up or down it forgives. A thumb moves in an arc: with less room, one swipe in a few was dropped as a scroll. */
export const SWIPE_START = 10;
export const SWIPE_DRIFT = 24;

/**
 * Swipe a chat line to reply, like the DM bubbles. iOS reserves rightward
 * swipes for native back navigation.
 * The arrow shows on the side the line moves away from.
 *
 * `onReply` gets `payload` back, so a list can pass one stable handler and
 * the line itself instead of a new closure per row.
 */
function SwipeToReply<T>({
  onReply,
  payload,
  enabled = true,
  onRowTouchEnd,
  children,
}: {
  onReply: (payload: T) => void;
  payload: T;
  enabled?: boolean;
  onRowTouchEnd?: () => void;
  children: React.ReactNode;
}) {
  const x = useSharedValue(0);
  // The arrows are built on the first swipe, not for every row on screen.
  const [armed, setArmed] = useState(false);

  // Read through a ref, so the gesture is built once per row. It used to be
  // rebuilt whenever the line's message object changed (a reaction, an edit,
  // a list refresh in a busy group), and a swipe in progress while it was
  // swapped simply did nothing (Requests 5a70689a).
  const target = useRef({ onReply, payload });
  target.current = { onReply, payload };
  const fire = useCallback(() => {
    haptic.select();
    target.current.onReply(target.current.payload);
  }, []);

  const pan = useMemo(
    () =>
      Gesture.Pan()
        .enabled(enabled)
        .maxPointers(1)
        .activeOffsetX(Platform.OS === "ios" ? -SWIPE_START : [-SWIPE_START, SWIPE_START])
        .failOffsetY([-SWIPE_DRIFT, SWIPE_DRIFT])
        .onStart(() => {
          runOnJS(setArmed)(true);
        })
        .onUpdate((e) => {
          x.value = Math.min(Math.max(e.translationX, -MAX), MAX);
        })
        .onEnd((e, success) => {
          // A quick flick counts too, not only a slow drag past the line.
          const flick = Math.abs(e.velocityX) > FLICK_SPEED && Math.sign(e.velocityX) === Math.sign(e.translationX) && Math.abs(e.translationX) >= FLICK_MIN;
          if (success && (Math.abs(e.translationX) >= THRESHOLD || flick)) runOnJS(fire)();
        })
        .onFinalize(() => {
          x.value = withSpring(0, { damping: 20, stiffness: 200 });
        }),
    [enabled, fire, x],
  );

  const rowStyle = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));

  return (
    <View onTouchEnd={enabled ? onRowTouchEnd : undefined}>
      {armed ? <SwipeReplyArrows x={x} threshold={THRESHOLD} /> : null}
      <GestureDetector gesture={pan}>
        <Animated.View style={rowStyle}>{children}</Animated.View>
      </GestureDetector>
    </View>
  );
}

export default memo(SwipeToReply) as typeof SwipeToReply;
