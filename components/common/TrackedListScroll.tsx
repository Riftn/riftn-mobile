import React, { forwardRef, useImperativeHandle } from "react";
import type { ScrollView, ScrollViewProps } from "react-native";
import { GestureDetector, type NativeGesture } from "react-native-gesture-handler";
import Animated, {
  useAnimatedReaction, useAnimatedRef, useScrollOffset, type SharedValue,
} from "react-native-reanimated";
import { usePanelScrollEvents } from "../../hooks/useFeedScrollLifecycle";

export type ListMotion = {
  gesture: NativeGesture;
  scrollY: SharedValue<number>;
  lastScrollAt: SharedValue<number>;
};

/** Keep the list's onScroll and forwarded native ref intact. The pull gesture
 * reads position and time on the same UI runtime that records them. */
export const TrackedListScroll = forwardRef<ScrollView, ScrollViewProps & { motion: ListMotion }>(
  function TrackedListScroll({ motion, ...props }, ref) {
    const { gesture, scrollY, lastScrollAt } = motion;
    const local = useAnimatedRef<Animated.ScrollView>();
    useImperativeHandle(ref, () => local.current as ScrollView, [local]);
    useScrollOffset(local, scrollY);
    useAnimatedReaction(() => scrollY.value, (next, previous) => {
      if (previous !== null && next !== previous) lastScrollAt.value = Date.now();
    }, [scrollY, lastScrollAt]);
    const events = usePanelScrollEvents(props, props.scrollEnabled !== false);
    return (
      <GestureDetector gesture={gesture}>
        <Animated.ScrollView
          {...props}
          {...events}
          ref={local}
          scrollEventThrottle={16}
          bounces={false}
          overScrollMode="never"
          refreshControl={undefined}
        />
      </GestureDetector>
    );
  },
);
