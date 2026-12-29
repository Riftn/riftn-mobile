import React, { memo, useCallback, useEffect, useRef } from "react";
import { StyleSheet, Text, View } from "react-native";
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withSequence, withTiming } from "react-native-reanimated";
import { PostLikeIcon } from "../ui/PostLikeIcon";
import { formatCompactNumber } from "../../libs/numbers.util";
import { setLikeCounterPoint } from "../../libs/live-like-count";
import { TEXT_SHADOW } from "../common/ViewerChrome";

/**
 * The live's likes, beside the coins. Reactions on screen are pulled into it
 * (see fountainPose), and the mark gives a small beat each time it goes up.
 */
export const LikesPill = memo(({ count, streamId }: { count: number; streamId: string }) => {
  const box = useRef<View>(null);
  const beat = useSharedValue(1);
  const reduced = useReducedMotion();
  const last = useRef(count);
  useEffect(() => {
    const rose = count > last.current;
    last.current = count;
    if (!rose || reduced) return;
    beat.value = withSequence(withTiming(1.35, { duration: 60 }), withTiming(1, { duration: 180, easing: Easing.out(Easing.cubic) }));
  }, [count, reduced, beat]);
  const place = useCallback(() => {
    box.current?.measureInWindow((x, y, _w, h) => {
      if (Number.isFinite(x) && Number.isFinite(y)) setLikeCounterPoint(streamId, { x: x + 8, y: y + h / 2 });
    });
  }, [streamId]);
  useEffect(() => () => setLikeCounterPoint(streamId, null), [streamId]);
  const mark = useAnimatedStyle(() => ({ transform: [{ scale: beat.value }] }));
  return (
    <View ref={box} onLayout={place} collapsable={false} style={styles.pill} testID="live-likes-counter">
      <Animated.View style={mark}>
        <PostLikeIcon size={12} color="rgba(255,255,255,0.85)" strokeWidth={2} />
      </Animated.View>
      <Text style={styles.value}>{formatCompactNumber(Math.max(0, count))}</Text>
    </View>
  );
});

const styles = StyleSheet.create({
  pill: { flexDirection: "row", alignItems: "center", height: 28, paddingHorizontal: 2, gap: 5 },
  value: { color: "rgba(255,255,255,0.92)", fontSize: 11, fontWeight: "600", fontVariant: ["tabular-nums"], ...TEXT_SHADOW },
});

export default LikesPill;
