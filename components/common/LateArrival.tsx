import React, { useCallback, useState } from "react";
import { View, type LayoutChangeEvent } from "react-native";
import Animated, { Easing, runOnJS, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from "react-native-reanimated";

const OPEN_MS = 240;

/**
 * A card that only shows for some people (badges, a pet, books) cannot hold a
 * space while it loads. When its data lands after the page is up, this opens
 * the space gently, so what sits below slides down instead of jumping.
 * `late` is read once: a card whose data was already there simply shows.
 */
export default function LateArrival({ late, children }: { late: boolean; children: React.ReactNode }) {
  const reduced = useReducedMotion();
  const [opens] = useState(late && !reduced);
  return opens ? <Opening>{children}</Opening> : <>{children}</>;
}

function Opening({ children }: { children: React.ReactNode }) {
  const height = useSharedValue(0);
  const [open, setOpen] = useState(false);
  const measure = useCallback(({ nativeEvent }: LayoutChangeEvent) => {
    height.value = withTiming(nativeEvent.layout.height, { duration: OPEN_MS, easing: Easing.bezier(0.25, 0.8, 0.25, 1) }, (finished) => {
      if (finished) runOnJS(setOpen)(true);
    });
  }, [height]);
  const space = useAnimatedStyle(() => ({ height: height.value }));
  return (
    // Clipped only while it opens, so a card's glow is not cut off afterwards.
    <Animated.View style={[{ overflow: open ? "visible" : "hidden" }, space]}>
      <View collapsable={false} onLayout={measure} style={{ position: "absolute", left: 0, right: 0, top: 0 }}>
        {children}
      </View>
    </Animated.View>
  );
}
