/**
 * An opened feed caption: the text scrolls inside a box with a height cap. No
 * scroll bar; a deep fade at the bottom says there is more to read, and one at
 * the top that some has gone by. Each eases away at its end of the text.
 */
import React, { forwardRef, useCallback, useImperativeHandle, useRef } from "react";
import { ScrollView, StyleSheet, View, type NativeScrollEvent, type NativeSyntheticEvent } from "react-native";
import MaskedView from "@react-native-masked-view/masked-view";
import { LinearGradient } from "expo-linear-gradient";
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { MOTION } from "../../theme/motion";

const FADE_TOP = 28;
const FADE_BOTTOM = 96;

export interface CaptionScrollHandle {
  /** Back to the first line, for closing. */
  toTop: () => void;
}

const CaptionScroll = forwardRef<CaptionScrollHandle, { maxHeight: number; children: React.ReactNode }>(function CaptionScroll({ maxHeight, children }, ref) {
  const scroll = useRef<ScrollView>(null);
  const box = useRef(0);
  const text = useRef(0);
  const offset = useRef(0);
  // 1 covers the fade: nothing more that way.
  const topEnd = useSharedValue(1);
  const bottomEnd = useSharedValue(1);
  const shown = useRef({ top: true, bottom: true });

  const update = useCallback(() => {
    const top = offset.current <= 4;
    const bottom = offset.current + box.current >= text.current - 4;
    if (top !== shown.current.top) topEnd.value = withTiming(top ? 1 : 0, { duration: MOTION.quick });
    if (bottom !== shown.current.bottom) bottomEnd.value = withTiming(bottom ? 1 : 0, { duration: MOTION.quick });
    shown.current = { top, bottom };
  }, [topEnd, bottomEnd]);

  useImperativeHandle(ref, () => ({
    toTop: () => { if (offset.current > 0) scroll.current?.scrollTo({ y: 0, animated: true }); },
  }), []);

  const topCover = useAnimatedStyle(() => ({ opacity: topEnd.value }));
  const bottomCover = useAnimatedStyle(() => ({ opacity: bottomEnd.value }));

  return (
    <MaskedView
      maskElement={
        <View style={styles.mask}>
          <View style={{ height: FADE_TOP }}>
            <LinearGradient colors={["transparent", "#000"]} style={StyleSheet.absoluteFill} />
            <Animated.View style={[StyleSheet.absoluteFill, styles.solid, topCover]} />
          </View>
          <View style={[styles.solid, styles.middle]} />
          <View style={{ height: FADE_BOTTOM, flexShrink: 1 }}>
            <LinearGradient colors={["#000", "rgba(0,0,0,0.42)", "transparent"]} locations={[0, 0.55, 1]} style={StyleSheet.absoluteFill} />
            <Animated.View style={[StyleSheet.absoluteFill, styles.solid, bottomCover]} />
          </View>
        </View>
      }
    >
      <ScrollView
        ref={scroll}
        style={{ maxHeight }}
        nestedScrollEnabled
        showsVerticalScrollIndicator={false}
        scrollEventThrottle={32}
        onLayout={(event) => { box.current = event.nativeEvent.layout.height; update(); }}
        onContentSizeChange={(_, height) => { text.current = height; update(); }}
        onScroll={(event: NativeSyntheticEvent<NativeScrollEvent>) => { offset.current = event.nativeEvent.contentOffset.y; update(); }}
        testID="feed-caption-scroll"
      >
        {children}
      </ScrollView>
    </MaskedView>
  );
});

const styles = StyleSheet.create({
  mask: { flex: 1 },
  middle: { flex: 1 },
  solid: { backgroundColor: "#000" },
});

export default CaptionScroll;
