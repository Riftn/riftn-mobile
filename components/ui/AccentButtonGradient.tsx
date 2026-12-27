import React from "react";
import { LinearGradient } from "expo-linear-gradient";
import { View, ViewStyle, StyleProp } from "react-native";
import { useAppTheme } from "../../context/ThemeContext";
import { MINIMAL_HAIRLINE, minimalPage } from "../../theme/minimal";

export const ACCENT_GRADIENT_COLORS = [
  "rgba(255,255,255,0.20)",
  "rgba(255,255,255,0.10)",
  "rgba(255,255,255,0.05)",
] as const;


const AccentButtonGradient: React.FC<{
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  borderRadius?: number;
  /** Fixed brand surfaces such as maintenance use System's monochrome material. */
  neutral?: boolean;
  /** The caller paints its label in `skin.centreIcon`, so it can sit on Scroller's solid key. */
  inked?: boolean;
}> = ({ children, style, borderRadius = 12, neutral = false, inked = false }) => {
  const { skin, isMinimal, isLight, theme } = useAppTheme();
  if (theme === "immersive" && !neutral) {
    return <View style={[style, { borderRadius, overflow: "hidden", backgroundColor: "#383838" }]}>{children}</View>;
  }
  // Scroller has no glass: its quiet buttons are one flat grey. Its solid key
  // is white (black in the light mode), so a caller with a fixed white label
  // would draw a blank bar on it: only callers that ink their own label get it.
  if (theme === "scroller" && (neutral || !inked)) {
    return <View style={[{ borderRadius, overflow: "hidden", backgroundColor: "#262628" }, style]}>{children}</View>;
  }
  if (isMinimal && !neutral) {
    return <View style={[style, { backgroundColor: minimalPage(isLight), borderRadius: 0, borderWidth: 1, borderColor: MINIMAL_HAIRLINE }]}>{children}</View>;
  }
  if (skin && !neutral) {
    return <View style={[{ borderRadius, overflow: "hidden" }, style, skin.centre, theme === "scroller" && { borderRadius, borderWidth: 0 }]}>{children}</View>;
  }
  // Light themes keep their controls flat: one wash, one hairline, no sheen.
  if (isLight) {
    return <View style={[{ borderRadius, overflow: "hidden", borderWidth: 1 }, style, { backgroundColor: "rgba(255,255,255,0.10)", borderColor: "rgba(255,255,255,0.14)" }]}>{children}</View>;
  }
  return (
  <LinearGradient
    colors={ACCENT_GRADIENT_COLORS}
    start={{ x: 0, y: 0 }}
    end={{ x: 1, y: 1 }}
    style={[
      {
        borderRadius,
        overflow: "hidden",
        borderWidth: 1,
        borderColor: "rgba(255,255,255,0.30)",
      },
      style,
    ]}
  >
    {children}
  </LinearGradient>
  );
};

export default AccentButtonGradient;
