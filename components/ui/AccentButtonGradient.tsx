import React from "react";
import { LinearGradient } from "expo-linear-gradient";
import { View, ViewStyle, StyleProp } from "react-native";
import { useAppTheme } from "../../context/ThemeContext";
import { MINIMAL_HAIRLINE, minimalPage } from "../../theme/minimal";
import { useSolidMain } from "../page/openPage";

export const ACCENT_GRADIENT_COLORS = [
  "rgba(255,255,255,0.20)",
  "rgba(255,255,255,0.10)",
  "rgba(255,255,255,0.05)",
] as const;

/** What the words, icon and spinner on an `inked` key are drawn in. */
export function useKeyInk(): string {
  const { skin } = useAppTheme();
  const solid = useSolidMain();
  return skin ? skin.centreIcon : solid ? "#0B0B0C" : "#FFFFFF";
}

const AccentButtonGradient: React.FC<{
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  borderRadius?: number;
  /** Fixed brand surfaces such as maintenance use System's monochrome material. */
  neutral?: boolean;
  /** The caller paints its label in `useKeyInk()`, so it can sit on the solid key of System and Scroller. */
  inked?: boolean;
}> = ({ children, style, borderRadius = 10, neutral = false, inked = false }) => {
  const { skin, isMinimal, isLight, theme } = useAppTheme();
  const solid = useSolidMain();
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
    // The glass is the theme's, the corner the button's (War's square key stays square).
    const corner = Math.min(borderRadius, Number(skin.centre.borderRadius ?? borderRadius));
    return <View style={[{ overflow: "hidden" }, style, skin.centre, theme === "scroller" ? { borderRadius, borderWidth: 0 } : { borderRadius: corner }]}>{children}</View>;
  }
  if (solid && inked && !neutral) {
    // While it can't be pressed only the fill dims: words dimmed as well are hard to read on it.
    const key = React.isValidElement<{ disabled?: boolean; style?: StyleProp<ViewStyle> }>(children) ? children : null;
    const off = !!key?.props.disabled;
    const fill = off ? "rgba(255,255,255,0.5)" : "#FFFFFF";
    return <View style={[{ borderRadius, overflow: "hidden" }, style, { backgroundColor: fill, borderColor: off ? "transparent" : fill }]}>{key && off ? React.cloneElement(key, { style: [key.props.style, { opacity: 1 }] }) : children}</View>;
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
