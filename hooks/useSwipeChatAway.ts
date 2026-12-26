import { useCallback, useMemo, useState } from "react";
import { Gesture } from "react-native-gesture-handler";
import { runOnJS, useAnimatedStyle, useSharedValue, withSpring, withTiming } from "react-native-reanimated";
import { AWAY_AT, AWAY_TO, SWIPE_DRIFT, type SwipeAway } from "../components/Chat/SwipeToReply";
import { haptic } from "../libs/haptics";

/**
 * Phone live: swipe the chat to the left to put it away. A line that can be
 * answered hands over after its own swipe to reply (`swipe`). `gesture` takes
 * the swipes that start anywhere else on the chat; it starts later than a
 * line's own, so the line always wins.
 */
export function useSwipeChatAway(on: boolean) {
  const [gone, setGone] = useState(false);
  const pull = useSharedValue(0);
  const onAway = useCallback(() => { haptic.select(); setGone(true); }, []);
  const active = on && !gone;
  const swipe = useMemo<SwipeAway | undefined>(() => (active ? { pull, onAway } : undefined), [active, pull, onAway]);
  const gesture = useMemo(() => !active ? undefined : Gesture.Pan().maxPointers(1)
    .activeOffsetX(-24)
    .failOffsetY([-SWIPE_DRIFT, SWIPE_DRIFT])
    .onUpdate((e) => { pull.value = Math.min(0, e.translationX); })
    .onFinalize((e, success) => {
      if (success && e.translationX <= -AWAY_AT) {
        pull.value = withTiming(AWAY_TO, { duration: 260 });
        runOnJS(onAway)();
      } else pull.value = withSpring(0, { damping: 20, stiffness: 200 });
    }), [active, pull, onAway]);
  const bringBack = useCallback(() => {
    setGone(false);
    // From just off the edge, so it is there with the tap.
    pull.value = -420;
    pull.value = withTiming(0, { duration: 240 });
  }, [pull]);
  const style = useAnimatedStyle(() => ({ transform: [{ translateX: pull.value }] }));
  return { gone, swipe, gesture, style, bringBack };
}
