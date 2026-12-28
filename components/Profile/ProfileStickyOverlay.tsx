import React, { useState } from "react";
import { StyleSheet } from "react-native";
import Animated, { runOnJS, useAnimatedReaction, useAnimatedStyle, type SharedValue } from "react-native-reanimated";

// Only the overlay needs a React update for touch and accessibility. Pin
// visually on the UI thread without invalidating any of the profile lists.
export default function ProfileStickyOverlay({ pinned, height, children }: {
  pinned: SharedValue<boolean>;
  height?: number;
  children: React.ReactNode;
}) {
  const [visible, setVisible] = useState(false);
  const opacity = useAnimatedStyle(() => ({ opacity: pinned.value ? 1 : 0 }));
  useAnimatedReaction(
    () => pinned.value,
    (next, previous) => {
      if (next !== previous) runOnJS(setVisible)(next);
    },
    [pinned],
  );
  return (
    <Animated.View
      pointerEvents={visible ? "auto" : "none"}
      accessibilityElementsHidden={!visible}
      importantForAccessibility={visible ? "auto" : "no-hide-descendants"}
      style={[styles.overlay, height !== undefined && { height }, opacity]}
    >
      {children}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  overlay: { position: "absolute", top: 0, left: 0, right: 0, zIndex: 40, elevation: 40 },
});
