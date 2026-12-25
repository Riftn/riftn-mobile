import React, { createContext, memo } from "react";
import { Image, StyleSheet, View } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { useBackdropFrost } from "../../libs/backdropFrost";
import type { AppThemeName } from "../../theme/colors";

export type FrostKind = "winter" | "hazy" | "osaka" | "jungle" | "plain";
type RGB = readonly [number, number, number];

export const MenuFrostAccent = createContext<{ idle: string; active: string } | null>(null);

export function frostKind(theme: AppThemeName, hasSkin: boolean): FrostKind | null {
  if (!hasSkin) return null;
  return theme === "winter" || theme === "hazy" || theme === "osaka" || theme === "jungle" ? theme : "plain";
}

const accents: Record<Exclude<FrostKind, "plain">, RGB> = {
  winter: [225, 240, 255],
  hazy: [243, 155, 255],
  osaka: [127, 227, 224],
  jungle: [200, 240, 170],
};

export function frostControlFills(kind: FrostKind, accent: RGB) {
  const a = kind === "plain" ? accent : accents[kind];
  return { idle: "rgba(255,255,255,0.07)", active: `rgba(${a[0]},${a[1]},${a[2]},0.18)` };
}

type Props = {
  kind: FrostKind | null;
  light: boolean;
  base: string;
  blurred: boolean;
};

/** One continuous surface under the controls, footer and system inset.
 * Canvas themes already have a blurred wallpaper shared with the feed.
 * The opaque backing keeps text hidden while that image loads. */
export default memo(function MenuFrost({ kind, light, base, blurred }: Props) {
  const wallpaper = useBackdropFrost();
  // Winter publishes a cover image after layout. Until then the shared
  // snapshot can still belong to the previous WebView scene, or vice versa.
  const matchesTheme = (kind === "winter") === (wallpaper?.fit === "cover");
  const wash = light ? "rgba(248,250,255,0.76)"
    : kind === "winter" ? "rgba(6,27,48,0.48)"
    : kind ? "rgba(9,12,22,0.54)" : "rgba(12,14,22,0.70)";
  // The glass already has its final palette. Keep the light pass from
  // turning its white backing and wash into ink alongside the menu labels.
  return (
    <View className="dark-surface" pointerEvents="none" testID="menu-glass" style={[StyleSheet.absoluteFill, { backgroundColor: blurred ? "transparent" : base }]}>
      {kind && wallpaper && matchesTheme ? (
        <Image source={{ uri: wallpaper.uri }} fadeDuration={0} resizeMode="cover" style={StyleSheet.absoluteFill} />
      ) : null}
      <View style={[StyleSheet.absoluteFill, { backgroundColor: wash }]} />
      <LinearGradient
        colors={["rgba(255,255,255,0.16)", "rgba(255,255,255,0.04)", "rgba(255,255,255,0.02)", "rgba(255,255,255,0.09)"]}
        locations={[0, 0.18, 0.7, 1]}
        start={{ x: 0, y: 0 }}
        end={{ x: 0.32, y: 1 }}
        style={StyleSheet.absoluteFill}
      />
    </View>
  );
});
