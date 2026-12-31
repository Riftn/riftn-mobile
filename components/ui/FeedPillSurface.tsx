import React from "react";
import { StyleSheet, View } from "react-native";
import { useAppTheme } from "../../context/ThemeContext";
import { glassTint } from "../../theme/skins";
import FrostedPill from "./FrostedPill";
import GlassIndicator, { GLASS_SHADOW } from "./GlassIndicator";
import NavPillSurface from "./NavPillSurface";

/** Corner radius of the home feed's top pill (canvas themes use their skin's). */
export const FEED_PILL_RADIUS = 12;

/**
 * The home feed's top pill material. Every page's header pill draws the same
 * layers, so the two read as one pill in every theme.
 */
export function FeedPillSurface() {
  const { theme, skin } = useAppTheme();
  if (theme === "scroller" && skin) {
    return <View pointerEvents="none" style={[StyleSheet.absoluteFill, skin.strip]} />;
  }
  if (!skin) {
    // The bottom bar's material, so the two bars read as one glass.
    return <NavPillSurface borderRadius={FEED_PILL_RADIUS} />;
  }
  return (
    <>
      <FrostedPill
        tint={skin.pillTint ?? glassTint(String(skin.strip.backgroundColor), 0.22)}
        base={skin.navigationBase}
        scene={skin.material === "scene"}
        borderRadius={Number(skin.strip.borderRadius ?? 0)}
        bordered={false}
      />
      <View
        style={[StyleSheet.absoluteFill, skin.strip, { backgroundColor: "transparent" }]}
        pointerEvents="none"
      />
    </>
  );
}

/** The tile that slides under the lit tab, as on the home feed. */
export function FeedPillIndicator() {
  const { theme, skin } = useAppTheme();
  if (theme === "scroller" || theme === "immersive") {
    return <View style={{ position: "absolute", bottom: 0, left: 8, right: 8, height: 2, backgroundColor: "#FFFFFF" }} />;
  }
  if (skin) return <View style={[StyleSheet.absoluteFill, skin.stripActive]} />;
  return (
    <View style={[StyleSheet.absoluteFill, { borderRadius: FEED_PILL_RADIUS }, GLASS_SHADOW]}>
      <GlassIndicator borderRadius={FEED_PILL_RADIUS} />
    </View>
  );
}
