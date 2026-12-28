import React, { useEffect } from "react";
import { Pressable, StyleSheet } from "react-native";
import Animated, { cancelAnimation, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withTiming } from "react-native-reanimated";
import { useTranslation } from "react-i18next";
import Icon from "../ui/Icon";
import { useStages } from "../../context/StageContext";
import { useAppTheme } from "../../context/ThemeContext";
import NavPillSurface, { NAV_PILL_RADIUS } from "../ui/NavPillSurface";
import { TAB_BAR_PILL_HEIGHT } from "../../navigation/tabBarLayout";

/** Gap between the nav pill and the chip, plus the chip itself. */
export const STAGE_CHIP_GAP = 8;
export const STAGE_CHIP_SPACE = TAB_BAR_PILL_HEIGHT + STAGE_CHIP_GAP;

/**
 * Its own square key beside the nav pill: same height and material as the
 * pill, 8px clear of it, so it lines up on every screen width.
 */
export default function StageMiniPlayer() {
  const { currentSpace, isConnected, isModalOpen, openModal } = useStages();
  // Written dark; System Light turns it around as it renders (libs/jsx/tone.js).
  const { colors, skin } = useAppTheme();
  const { t } = useTranslation();
  const reducedMotion = useReducedMotion();
  const pulse = useSharedValue(0);
  const visible = !!currentSpace && isConnected && !isModalOpen;

  useEffect(() => {
    pulse.value = 0;
    if (visible && !reducedMotion) pulse.value = withRepeat(withTiming(1, { duration: 1000 }), -1, true);
    return () => cancelAnimation(pulse);
  }, [visible, reducedMotion, pulse]);

  const pulseStyle = useAnimatedStyle(() => ({
    opacity: 0.65 + pulse.value * 0.35,
    transform: [{ scale: 1 + pulse.value * 0.08 }],
  }));

  if (!visible) return null;
  return (
    <Pressable
      onPress={() => openModal("live")}
      accessibilityRole="button"
      accessibilityLabel={`${t("nav.stages")}: ${currentSpace.title}`}
      testID="stage-nav-chip"
      style={[styles.chip, { borderRadius: skin?.square ? 0 : Number(skin?.barBorder.borderRadius ?? NAV_PILL_RADIUS) }]}
    >
      <NavPillSurface />
      <Animated.View style={pulseStyle} pointerEvents="none">
        <Icon name="Headphones" size={20} color={colors.foreground} />
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  chip: {
    width: TAB_BAR_PILL_HEIGHT,
    height: TAB_BAR_PILL_HEIGHT,
    marginLeft: STAGE_CHIP_GAP,
    overflow: "hidden",
    alignItems: "center",
    justifyContent: "center",
  },
});
