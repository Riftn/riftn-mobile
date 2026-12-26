/**
 * A live's timeline along the foot of the screen: the last three minutes,
 * a white dot where the viewer is, red at live. The time under the finger
 * shows the moment it touches, and stays with a small turning ring until that
 * moment is on screen. Same bar as the web player.
 */
import React, { memo, useCallback, useEffect, useRef, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { GestureDetector } from "react-native-gesture-handler";
import Animated, {
  cancelAnimation, Easing, useAnimatedStyle, useDerivedValue, useSharedValue, withRepeat, withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";
import { useScrubGesture } from "../../hooks/useScrubGesture";
import { haptic } from "../../libs/haptics";
import { KeepDarkScope } from "../../libs/jsx/tone";
import {
  behindForRatio, formatBehind, isBehindLive, LIVE_END_RATIO, type LiveTimeshift, type TimeshiftSnap,
} from "../../libs/liveTimeshift";
import { bottomGestureGap } from "../../libs/system-edges";
import { EDGE } from "../common/ViewerChrome";
import { useTimeshiftSnap } from "./LiveTimeshift";

/** Room the bar takes for a finger; the chat box starts just above it. */
export const LIVE_BAR_HEIGHT = 28;
/** Held still this long while dragging, the picture goes there already. */
const REST_MS = 160;
/** The same for a press that has not moved: longer, as it may be a swipe Home setting off. */
const PRESS_MS = 300;
/** Letting go this close to where the picture already went is the same spot. */
const SAME_SPOT = 0.004;
const LABEL_WIDTH = 96;
const LABEL_INSET = 30;
const MOVE = { duration: 200, easing: Easing.out(Easing.quad) };
const FADE = { duration: 150 };

/** A finger on the bar: where it is, and when the picture should follow. */
function useLiveScrub(timeshift: LiveTimeshift) {
  const [finger, setFinger] = useState<number | null>(null);
  const wentTo = useRef<number | null>(null);
  const rest = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const atLive = useRef(false);
  useEffect(() => () => clearTimeout(rest.current), []);

  const goTo = useCallback((ratio: number) => {
    wentTo.current = ratio;
    if (ratio >= LIVE_END_RATIO) timeshift.goLive();
    else timeshift.seek(ratio);
  }, [timeshift]);
  const onceStill = useCallback((ratio: number, wait: number) => {
    clearTimeout(rest.current);
    rest.current = setTimeout(() => goTo(ratio), wait);
  }, [goTo]);
  const onTouch = useCallback((ratio: number | null) => {
    clearTimeout(rest.current);
    if (ratio !== null) {
      wentTo.current = null;
      atLive.current = ratio >= LIVE_END_RATIO;
      timeshift.prepare();
      onceStill(ratio, PRESS_MS);
    }
    setFinger(ratio);
  }, [timeshift, onceStill]);
  const onScrub = useCallback((ratio: number) => {
    const live = ratio >= LIVE_END_RATIO;
    if (live && !atLive.current) haptic.select();
    atLive.current = live;
    setFinger(ratio);
    onceStill(ratio, REST_MS);
  }, [onceStill]);
  const onCommit = useCallback((ratio: number) => {
    clearTimeout(rest.current);
    // Already there from resting on it: a second trip would only restart it.
    if (wentTo.current === null || Math.abs(wentTo.current - ratio) > SAME_SPOT) goTo(ratio);
    setFinger(null);
  }, [goTo]);
  return { finger, onTouch, onScrub, onCommit };
}

function LoadingRing() {
  const turn = useSharedValue(0);
  useEffect(() => {
    turn.value = withRepeat(withTiming(360, { duration: 800, easing: Easing.linear }), -1);
    return () => cancelAnimation(turn);
  }, [turn]);
  const style = useAnimatedStyle(() => ({ transform: [{ rotate: `${turn.value}deg` }] }));
  return <Animated.View testID="live-bar-loading" style={[styles.ring, style]} />;
}

const Track: React.FC<{ timeshift: LiveTimeshift; snap: TimeshiftSnap }> = ({ timeshift, snap }) => {
  const { t } = useTranslation();
  const lift = bottomGestureGap(useSafeAreaInsets().bottom);
  const { finger, onTouch, onScrub, onCommit } = useLiveScrub(timeshift);
  const holding = finger !== null;
  const loading = !holding && !!snap.loading;
  const behind = isBehindLive(snap);
  const ratio = finger ?? snap.ratio;
  const live = t("live.statusLive");
  const place = holding
    ? (finger >= LIVE_END_RATIO ? live : formatBehind(behindForRatio(finger, snap.windowSec)))
    : behind ? formatBehind(snap.behind) : live;
  const labelled = holding || loading;
  // The label leaves with a fade, still saying what it said.
  const said = useRef(place);
  if (labelled) said.current = place;

  const width = useSharedValue(0);
  const at = useSharedValue(ratio);
  useEffect(() => {
    at.value = holding ? ratio : withTiming(ratio, MOVE);
  }, [at, holding, ratio]);
  const grown = useDerivedValue(() => withTiming(labelled ? 1 : 0, FADE), [labelled]);
  const thumbSize = useDerivedValue(() => withTiming(holding ? 1.25 : behind || loading ? 1 : 0, FADE), [holding, behind, loading]);
  const lineStyle = useAnimatedStyle(() => ({ height: 3 + 2 * grown.value }));
  const fillStyle = useAnimatedStyle(() => ({ width: at.value * width.value }));
  const thumbStyle = useAnimatedStyle(() => ({
    opacity: Math.min(1, thumbSize.value),
    transform: [{ translateX: at.value * width.value }, { scale: Math.max(0.5 + thumbSize.value / 2, thumbSize.value) }],
  }));
  const labelStyle = useAnimatedStyle(() => ({
    opacity: grown.value,
    transform: [
      { translateX: Math.min(Math.max(at.value * width.value, LABEL_INSET), Math.max(LABEL_INSET, width.value - LABEL_INSET)) },
      { translateY: 4 * (1 - grown.value) },
    ],
  }));

  const release = useCallback(() => onTouch(null), [onTouch]);
  const { onLayout, gesture, touchGuard } = useScrubGesture({
    onTouch,
    onScrub,
    onCommit,
    onCancel: release,
    // Nothing else wants a touch here: it is taken as soon as it goes sideways.
    immediate: true,
    // A thumb going up from here is on its way Home (or to the app
    // switcher), not seeking: let it go instead of jumping the stream.
    yieldsVertical: true,
  });

  return (
    <View style={[styles.track, { bottom: lift }]} pointerEvents="box-none">
      <GestureDetector gesture={gesture}>
        <View
          testID="live-scrub-bar"
          collapsable={false}
          style={styles.touch}
          onLayout={(event) => {
            onLayout(event);
            width.value = event.nativeEvent.layout.width;
          }}
          {...touchGuard}
          accessible
          accessibilityRole="adjustable"
          accessibilityLabel={live}
          accessibilityState={{ busy: loading }}
          accessibilityValue={{ min: 0, max: 100, now: Math.round(ratio * 100), text: place }}
          accessibilityActions={ACTIONS}
          onAccessibilityAction={({ nativeEvent }) => {
            timeshift.jump(nativeEvent.actionName === "increment" ? 10 : -10);
          }}
        >
          <View style={styles.line} pointerEvents="none">
            <Animated.View style={[styles.rail, lineStyle]}>
              <Animated.View style={[styles.fill, fillStyle]} />
            </Animated.View>
            <View style={styles.liveDot} />
            <Animated.View style={[styles.thumb, thumbStyle]} />
            <Animated.View testID="live-bar-time" style={[styles.labelSeat, labelStyle]}>
              <View style={styles.label}>
                {loading ? <LoadingRing /> : null}
                <Text style={styles.labelText} numberOfLines={1}>{said.current}</Text>
              </View>
            </Animated.View>
          </View>
        </View>
      </GestureDetector>
    </View>
  );
};

const ACTIONS = [{ name: "increment" }, { name: "decrement" }];

export const LiveScrubBar = memo(function LiveScrubBar({ timeshift }: { timeshift: LiveTimeshift }) {
  const snap = useTimeshiftSnap(timeshift);
  return snap ? <KeepDarkScope><Track timeshift={timeshift} snap={snap} /></KeepDarkScope> : null;
});

const styles = StyleSheet.create({
  track: {
    position: "absolute",
    left: 0,
    right: 0,
    paddingHorizontal: EDGE,
    // Above the bottom scrim, below whatever chrome is drawn after it.
    zIndex: 8,
  },
  touch: { height: LIVE_BAR_HEIGHT, justifyContent: "flex-end", paddingBottom: 9 },
  line: { height: 6, justifyContent: "center" },
  rail: { borderRadius: 3, overflow: "hidden", backgroundColor: "rgba(255,255,255,0.3)" },
  fill: { height: "100%", backgroundColor: "rgba(255,255,255,0.9)" },
  liveDot: { position: "absolute", right: -4, width: 8, height: 8, top: -1, borderRadius: 4, backgroundColor: "#EF4444" },
  thumb: {
    position: "absolute",
    left: -7,
    top: -4,
    width: 14,
    height: 14,
    borderRadius: 7,
    backgroundColor: "#fff",
    boxShadow: "0 0 4px rgba(0,0,0,0.45)",
  },
  labelSeat: { position: "absolute", left: -LABEL_WIDTH / 2, width: LABEL_WIDTH, bottom: 24, alignItems: "center" },
  // White and solid like the LIVE tag, so it reads over the chat box it floats above.
  label: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 4,
    backgroundColor: "#fff",
    boxShadow: "0 1px 6px rgba(0,0,0,0.35)",
  },
  labelText: { color: "#000", fontSize: 15, fontWeight: "700", fontVariant: ["tabular-nums"] },
  ring: {
    width: 10,
    height: 10,
    borderRadius: 5,
    borderWidth: 1.5,
    borderColor: "rgba(0,0,0,0.2)",
    borderTopColor: "#000",
  },
});
