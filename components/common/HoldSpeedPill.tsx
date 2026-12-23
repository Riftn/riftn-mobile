import React, { useCallback, useEffect, useRef, useState } from "react";
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withTiming, Easing } from "react-native-reanimated";
import { KeepDarkScope } from "../../libs/jsx/tone";
import Icon from "../ui/Icon";
import { MOTION } from "../../theme/motion";

/** Speed while a finger is held on a playing video. */
export const HOLD_SPEED_RATE = 2;
/** How long a press must last before it turns into a hold. */
export const HOLD_SPEED_DELAY_MS = 300;

type RatePlayer = { playbackRate: number; playing?: boolean } | null | undefined;

/**
 * Press and hold anywhere on a playing video: it runs at 2x until the finger
 * lifts, then goes back to the viewer's own speed. Nothing is saved.
 */
export function useHoldToSpeed(getPlayer: () => RatePlayer, onChange?: (held: boolean) => void) {
  const [held, setHeld] = useState(false);
  const baseRate = useRef<number | null>(null);
  const getPlayerRef = useRef(getPlayer);
  getPlayerRef.current = getPlayer;
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  const start = useCallback(() => {
    const player = getPlayerRef.current();
    if (!player || player.playing === false || baseRate.current != null) return false;
    baseRate.current = player.playbackRate || 1;
    try { player.playbackRate = Math.max(HOLD_SPEED_RATE, baseRate.current); } catch {}
    setHeld(true);
    onChangeRef.current?.(true);
    return true;
  }, []);

  const end = useCallback(() => {
    if (baseRate.current == null) return;
    const player = getPlayerRef.current();
    try { if (player) player.playbackRate = baseRate.current; } catch {}
    baseRate.current = null;
    setHeld(false);
    onChangeRef.current?.(false);
  }, []);

  // A card that leaves the screen mid-hold must not stay fast.
  useEffect(() => end, [end]);

  return { held, start, end };
}

/** The small "2x" pill shown at the top of the video while a hold runs. */
export default function HoldSpeedPill({ visible, rate = HOLD_SPEED_RATE, style }: { visible: boolean; rate?: number; style?: StyleProp<ViewStyle> }) {
  const shown = useSharedValue(visible ? 1 : 0);
  const [mounted, setMounted] = useState(visible);
  useEffect(() => {
    if (visible) setMounted(true);
    shown.value = withTiming(visible ? 1 : 0, {
      duration: visible ? MOTION.quick : MOTION.quick,
      easing: visible ? Easing.out(Easing.cubic) : Easing.in(Easing.cubic),
    });
    if (!visible) {
      const timer = setTimeout(() => setMounted(false), MOTION.quick + 20);
      return () => clearTimeout(timer);
    }
  }, [visible, shown]);
  const animated = useAnimatedStyle(() => ({
    opacity: shown.value,
    transform: [{ translateY: (1 - shown.value) * -6 }],
  }));
  if (!mounted) return null;
  return (
    <KeepDarkScope>
      <Animated.View pointerEvents="none" style={[styles.wrap, style, animated]}
        accessibilityLiveRegion="polite" accessibilityLabel={`${rate}x`}>
        <View style={styles.pill}>
          <Text style={styles.label}>{rate}x</Text>
          <Icon name="FastForward" size={12} color="#FFFFFF" strokeWidth={2} />
        </View>
      </Animated.View>
    </KeepDarkScope>
  );
}

const styles = StyleSheet.create({
  wrap: { position: "absolute", top: 12, left: 0, right: 0, alignItems: "center", zIndex: 40 },
  pill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    height: 26,
    paddingHorizontal: 10,
    borderRadius: 8,
    // hsla keeps System Light's tone pass off this on-picture fill.
    backgroundColor: "hsla(0, 0%, 0%, 0.55)",
  },
  label: { color: "#FFFFFF", fontFamily: "Manrope_700Bold", fontSize: 13, lineHeight: 16, fontVariant: ["tabular-nums"] },
});
