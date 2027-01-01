import React, { memo, useEffect, useImperativeHandle, useRef } from "react";
import { Animated, Easing, I18nManager, StyleSheet, View } from "react-native";
import { useAppTheme } from "../../context/ThemeContext";

/** The room a feed video keeps under its picture for the line. */
export const FEED_LINE_HEIGHT = 4;

/** Themes whose line takes their own colour; the others stay white or ink. */
const TINTED = new Set(["hazy", "swarms", "lavalamp", "war", "osaka", "jungle", "island", "hacker", "horror"]);

export type FeedVideoLineHandle = { tick: (progress: number) => void };

type Props = {
  width: number;
  /** Time between two ticks, so the line glides from one to the next. */
  every?: number;
  lineRef?: React.Ref<FeedVideoLineHandle>;
};

/**
 * How far a feed video is, in a thin line under its picture. It moves on the
 * native side: a tick never renders the card.
 */
const FeedVideoLine = ({ width, every = 500, lineRef }: Props) => {
  const { theme, colors, isLight } = useAppTheme();
  const progress = useRef(new Animated.Value(0)).current;
  const last = useRef(0);
  useImperativeHandle(lineRef, () => ({
    tick: (next) => {
      if (!Number.isFinite(next)) return;
      const to = Math.max(0, Math.min(1, next));
      const back = to < last.current;
      last.current = to;
      if (back) { progress.stopAnimation(); progress.setValue(to); return; }
      Animated.timing(progress, { toValue: to, duration: every, easing: Easing.linear, useNativeDriver: true }).start();
    },
  }), [progress, every]);
  useEffect(() => () => progress.stopAnimation(), [progress]);

  const from = I18nManager.isRTL ? width : -width;
  const fill = TINTED.has(theme) ? colors.accent : isLight ? "hsla(240, 8%, 7%, 1)" : "hsla(0, 0%, 100%, 1)";
  return (
    <View pointerEvents="none" style={[styles.track, { backgroundColor: isLight ? "hsla(240, 5%, 84%, 1)" : "hsla(0, 0%, 28%, 1)" }]}>
      <Animated.View style={[styles.fill, { backgroundColor: fill,
        transform: [{ translateX: progress.interpolate({ inputRange: [0, 1], outputRange: [from, 0] }) }] }]} />
    </View>
  );
};

const styles = StyleSheet.create({
  track: { position: "absolute", left: 0, right: 0, bottom: 0, height: FEED_LINE_HEIGHT, overflow: "hidden", zIndex: 4 },
  fill: { width: "100%", height: "100%" },
});

export default memo(FeedVideoLine);
