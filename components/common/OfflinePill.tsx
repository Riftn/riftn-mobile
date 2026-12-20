import React, { useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";
import { KeepDarkScope } from "../../libs/jsx/tone";
import { useAppTheme } from "../../context/ThemeContext";
import ChromeSurface from "../ui/ChromeSurface";
import Icon from "../ui/Icon";
import { MOTION } from "../../theme/motion";

/**
 * A slim "Offline" pill at the top while the phone is really offline (the
 * caller debounces, so a Wi-Fi handoff never shows it). It never blocks the
 * app: loaded videos keep playing and pick up again by themselves.
 */
export default function OfflinePill({ visible }: { visible: boolean }) {
  const { t } = useTranslation();
  const { isLight, skin } = useAppTheme();
  // Only the unskinned light pill has pale frost. Skinned cards stay dark inside KeepDarkScope.
  const ink = isLight && !skin ? "#0B0B0D" : "#FFFFFF";
  const insets = useSafeAreaInsets();
  const shown = useSharedValue(0);
  const [mounted, setMounted] = useState(visible);
  useEffect(() => {
    if (visible) setMounted(true);
    shown.value = withTiming(visible ? 1 : 0, {
      duration: visible ? MOTION.open : MOTION.close,
      easing: visible ? Easing.out(Easing.cubic) : Easing.in(Easing.cubic),
    });
    if (!visible) {
      const timer = setTimeout(() => setMounted(false), MOTION.close + 20);
      return () => clearTimeout(timer);
    }
  }, [visible, shown]);
  const animated = useAnimatedStyle(() => ({
    opacity: shown.value,
    transform: [{ translateY: (1 - shown.value) * -8 }],
  }));
  if (!mounted) return null;
  return (
    <Animated.View pointerEvents="none" style={[styles.wrap, { top: insets.top + 6 }, animated]}
      accessibilityLiveRegion="polite" accessibilityRole="text">
      <KeepDarkScope>
        <View style={styles.pill}>
          <ChromeSurface radius={8} />
          <Icon name="WifiOff" size={14} color={ink} strokeWidth={2} />
          <Text style={[styles.label, { color: ink }]} numberOfLines={1}>{t("common.offlinePill", { defaultValue: "Offline" })}</Text>
        </View>
      </KeepDarkScope>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: "absolute", left: 0, right: 0, alignItems: "center", zIndex: 9999, elevation: 0 },
  pill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    height: 28,
    paddingHorizontal: 12,
    borderRadius: 8,
    overflow: "hidden",
  },
  label: { fontFamily: "Manrope_600SemiBold", fontSize: 13, lineHeight: 16 },
});
