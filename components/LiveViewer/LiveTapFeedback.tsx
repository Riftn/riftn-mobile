/**
 * What a tap on a live picture shows, now that it has no pause or skip
 * buttons: a bare Play mark while paused, and a soft "-10s" / "+10s" count on
 * the side a double tap jumped. The live mark shares the timeline poll, so the
 * viewer screen never re-renders for it.
 */
import React, { memo, useEffect, useRef } from "react";
import { Animated, StyleSheet, Text, View } from "react-native";
import { MediaControlIcon } from "../common/MediaControlGlyph";
import type { LiveTimeshift } from "../../libs/liveTimeshift";
import type { LiveSeekFlash } from "../../hooks/useLiveTapGestures";
import { useTimeshiftSnap } from "./LiveTimeshift";

function PausedMark() {
  return (
    <View pointerEvents="none" testID="live-paused-mark" style={styles.paused}>
      <MediaControlIcon name="Play" size={36} plain />
    </View>
  );
}

/** Paused on air (behind live, or stopped). */
export const LivePausedMark = memo(function LivePausedMark({ timeshift }: { timeshift: LiveTimeshift }) {
  const snap = useTimeshiftSnap(timeshift);
  return snap?.paused ? <PausedMark /> : null;
});

/** Paused on a replay. */
export const ReplayPausedMark = memo(function ReplayPausedMark({ paused }: { paused: boolean }) {
  return paused ? <PausedMark /> : null;
});

export const LiveSeekFlashMark = memo(function LiveSeekFlashMark({ flash, top }: { flash: LiveSeekFlash | null; top: number }) {
  const opacity = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!flash) return;
    opacity.stopAnimation();
    opacity.setValue(1);
    Animated.timing(opacity, { toValue: 0, duration: 500, delay: 300, useNativeDriver: true }).start();
  }, [flash, opacity]);
  if (!flash) return null;
  return (
    <Animated.View
      pointerEvents="none"
      testID="live-seek-flash"
      style={[styles.flash, flash.side < 0 ? { left: "10%" } : { right: "10%" }, { top: top - 14, opacity }]}
    >
      <Text style={styles.flashText}>{flash.side < 0 ? "\u2212" : "+"}{flash.total}s</Text>
    </Animated.View>
  );
});

const styles = StyleSheet.create({
  paused: {
    ...StyleSheet.absoluteFillObject,
    alignItems: "center",
    justifyContent: "center",
    zIndex: 4,
  },
  flash: { position: "absolute", zIndex: 6 },
  flashText: {
    color: "#fff",
    fontSize: 20,
    fontWeight: "700",
    textShadowColor: "rgba(0,0,0,0.45)",
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 6,
  },
});
