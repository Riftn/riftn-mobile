import React from "react";
import { StyleSheet, View } from "react-native";
import { useAppTheme } from "../../context/ThemeContext";
import { SheetFrost } from "./CardFrost";

/**
 * The back of a page that lies over another window (a video, the notifications,
 * a Moment) and so has no live scenery behind it: the same softened picture of
 * it the sheets wear. On a flat colour the glass on such a page looked like a
 * different theme. Themes without scenery paint their own page.
 */
export default function ScenePageBack() {
  const { skin, isLight } = useAppTheme();
  if (!skin || isLight) return null;
  return (
    <View testID="scene-page-back" pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: skin.page, overflow: "hidden" }]}>
      <SheetFrost />
    </View>
  );
}
