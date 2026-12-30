import React from "react";
import { View, type ViewStyle } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { withAlpha } from "./glow";

/** The soft glow around the raised Create key, in the key's own colour. */
export function raisedKey(color: string): ViewStyle {
  return { boxShadow: `0px 0px 14px ${withAlpha(color, 0.35)}` };
}

/** Lit from above and shaded underneath, so a flat key looks raised. Goes behind the icon. */
export function RaisedKeyShade({ radius }: { radius: number }) {
  return (
    <View pointerEvents="none" style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, borderRadius: radius, overflow: "hidden" }}>
      <LinearGradient
        colors={["rgba(255,255,255,0.38)", "rgba(255,255,255,0)", "rgba(0,0,0,0.17)"]}
        locations={[0, 0.42, 1]}
        style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }}
      />
      <View style={{ position: "absolute", top: 0, left: 0, right: 0, height: 1.5, backgroundColor: "rgba(255,255,255,0.55)" }} />
      <LinearGradient
        colors={["rgba(0,0,0,0)", "rgba(0,0,0,0.18)"]}
        style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: 5 }}
      />
    </View>
  );
}
