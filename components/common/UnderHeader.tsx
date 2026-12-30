import React from "react";
import { StyleSheet } from "react-native";
import Animated, { useAnimatedStyle, type SharedValue } from "react-native-reanimated";

/** The room under the header's last pane, and that pane's rounded corners. */
const TUCK = 24;

/**
 * The scroller of a page whose glass header floats over it. Its rows end
 * behind the header's last pane instead of showing again in the gaps between
 * the panes and above them. The cut slides away with the header, as on Home.
 *
 * Two layers moved against each other rather than a taller header or a mask:
 * the rows never move, and nothing is laid out again.
 */
export function UnderHeader({ height, slide, children }: { /** The header, measured. */ height: number; /** How far the header has slid up, below zero. Left out: it never does. */ slide?: SharedValue<number>; children: React.ReactNode }) {
  const from = Math.max(0, height - TUCK);
  const clip = useAnimatedStyle(() => ({ transform: [{ translateY: Math.max(0, from + (slide?.value ?? 0)) }] }), [from]);
  const back = useAnimatedStyle(() => ({ transform: [{ translateY: -Math.max(0, from + (slide?.value ?? 0)) }] }), [from]);
  return (
    <Animated.View style={[styles.clip, clip]}>
      <Animated.View style={[styles.page, back]}>{children}</Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  clip: { flex: 1, overflow: "hidden" },
  page: { flex: 1 },
});
