import React, { memo, useEffect } from "react";
import { Pressable } from "react-native";
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from "react-native-reanimated";
import { useTranslation } from "react-i18next";
import Icon from "./Icon";
import { useAppTheme } from "../../context/ThemeContext";

// hsla(), so the System Light colour pass leaves them alone.
const LIGHT = { fill: "hsla(0,0%,100%,1)", rim: "hsla(0,0%,0%,0.1)", ink: "hsla(240,6%,10%,1)" };
const DARK = { fill: "hsla(240,6%,12%,1)", rim: "hsla(0,0%,100%,0.16)", ink: "hsla(240,5%,96%,1)" };

/** The arrow shows two screens down a long list, on the way back up. */
export function backToTopShown(shown: boolean, y: number, lastY: number, height: number) {
  if (y <= height * 2) return false;
  return Math.abs(y - lastY) < 2 ? shown : y < lastY;
}

/** Arrow in the corner of a long list, twin of riftn-web's BackToTop. The screen owns the scrolling. */
export const BackToTop = memo(function BackToTop({ show, bottom, onPress }: { show: boolean; bottom: number; onPress: () => void }) {
  const { t } = useTranslation();
  const { isLight } = useAppTheme();
  const reduce = useReducedMotion();
  const c = isLight ? LIGHT : DARK;
  const shown = useSharedValue(show ? 1 : 0);
  useEffect(() => {
    shown.value = withTiming(show ? 1 : 0, { duration: reduce ? 0 : 200 });
  }, [show, shown, reduce]);
  const glide = useAnimatedStyle(() => ({ opacity: shown.value, transform: [{ translateY: (1 - shown.value) * 14 }] }));
  return (
    <Animated.View pointerEvents={show ? "auto" : "none"} style={[{ position: "absolute", right: 16, bottom }, glide]}>
      <Pressable testID="back-to-top" onPress={onPress} disabled={!show} hitSlop={8} accessibilityRole="button"
        accessibilityLabel={t("profile.backToTop")} accessibilityElementsHidden={!show}
        importantForAccessibility={show ? "auto" : "no-hide-descendants"}>
        <Animated.View className="dark-surface" style={{
          width: 36, height: 36, borderRadius: 10, borderWidth: 1, borderColor: c.rim, backgroundColor: c.fill,
          alignItems: "center", justifyContent: "center",
        }}>
          <Icon name="ArrowUp" size={18} color={c.ink} />
        </Animated.View>
      </Pressable>
    </Animated.View>
  );
});
