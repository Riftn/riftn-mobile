import React from "react";
import { View, type StyleProp, type ViewStyle } from "react-native";
import { useTranslation } from "react-i18next";
import Svg, { Path } from "react-native-svg";
import { useIsPremium } from "../../hooks/usePremiumStatus";

/** The blue tick itself. The white is hsla() because the tone pass turns hex whites dark in light themes. */
export function PremiumTick({ size = 16 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0.5 0.5 23 23" fill="none">
      <Path d="M8.32 3.11A3.9 3.9 0 0 1 15.68 3.11A3.9 3.9 0 0 1 20.89 8.32A3.9 3.9 0 0 1 20.89 15.68A3.9 3.9 0 0 1 15.68 20.89A3.9 3.9 0 0 1 8.32 20.89A3.9 3.9 0 0 1 3.11 15.68A3.9 3.9 0 0 1 3.11 8.32A3.9 3.9 0 0 1 8.32 3.11Z" fill="#1d6ff0" />
      <Path d="M7.5 12.4L10.7 15.6L16.7 8.9" stroke="hsla(0,0%,100%,1)" strokeWidth={2.3} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

/** The blue tick beside a Premium member's name. Draws nothing for everyone else. */
export function PremiumMark({ address, size, style }: { address?: string | null; size?: number; style?: StyleProp<ViewStyle> }) {
  const { t } = useTranslation();
  if (!useIsPremium(address)) return null;
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={t("premiumPlan.member")} style={[{ flexShrink: 0, justifyContent: "center" }, style]}>
      <PremiumTick size={size} />
    </View>
  );
}
