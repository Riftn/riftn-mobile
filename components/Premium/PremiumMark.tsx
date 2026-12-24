import React, { useEffect } from "react";
import { Text, View, type StyleProp, type ViewStyle } from "react-native";
import { useTranslation } from "react-i18next";
import Animated, { cancelAnimation, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withRepeat, withSequence, withTiming } from "react-native-reanimated";
import { useIsPremium } from "../../hooks/usePremiumStatus";
import { useAppTheme } from "../../context/ThemeContext";
import Icon from "../ui/Icon";

/** The crown beside a Premium member's name; it tips now and then. Draws nothing for everyone else. */
export function PremiumMark({ address, size = 14, style }: { address?: string | null; size?: number; style?: StyleProp<ViewStyle> }) {
  return useIsPremium(address) ? <Crown size={size} style={style} /> : null;
}

function Crown({ size, style }: { size: number; style?: StyleProp<ViewStyle> }) {
  const { t } = useTranslation();
  const still = useReducedMotion();
  const tilt = useSharedValue(0);
  useEffect(() => {
    if (still) return;
    const to = (deg: number) => withTiming(deg, { duration: 300 });
    tilt.value = withRepeat(withDelay(5800, withSequence(to(-12), to(10), to(-4), to(0))), -1);
    return () => cancelAnimation(tilt);
  }, [still, tilt]);
  const turn = useAnimatedStyle(() => ({ transform: [{ rotate: `${tilt.value}deg` }] }));
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={t("premiumPlan.member")} style={[{ flexShrink: 0, justifyContent: "center" }, style]}>
      <Animated.View style={turn}><Icon name="Crown" size={size} color="#F9FBFF" /></Animated.View>
    </View>
  );
}

/** Letters that can be coloured one by one. Joined scripts and emoji keep their single colour. */
const PLAIN = /^[\p{Script=Latin}\p{Script=Cyrillic}\p{Script=Greek}\p{N}\p{P}\p{Zs}]+$/u;

/**
 * A display name that fades along its length for Premium members. Place it inside a <Text> of the same weight.
 * The colour is hsla() because the tone pass repaints faded rgb greys as solid text.
 */
export function PremiumName({ name, address, weight = "700" }: { name: string; address?: string | null; weight?: "600" | "700" }) {
  const premium = useIsPremium(address);
  const { isLight } = useAppTheme();
  if (!premium || !PLAIN.test(name)) return <>{name}</>;
  const letters = Array.from(name);
  const start = Math.floor(letters.length * 0.3);
  const span = Math.max(1, letters.length - 1 - start);
  return (
    <>
      {letters.slice(0, start).join("")}
      {letters.slice(start).map((letter, i) => (
        <Text key={i} style={{ fontWeight: weight, color: `hsla(0,0%,${isLight ? 7 : 98}%,${(1 - (0.38 * i) / span).toFixed(2)})` }}>{letter}</Text>
      ))}
    </>
  );
}
