import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { openWord, type ActivityPlay } from "./activity-play";

/** The foot of a preview card, the same row on every kind: a glass bar and a white key beside it. */
export const ROW_HEIGHT = 48;
/** The room under the row: clear of the system bar, and never tight on a phone without one. Same as web --sv-foot. */
export const footGap = (insetBottom: number) => Math.max(28, insetBottom + 24);
/** The quick reactions over the bar, on the pages of a post or a replay: the words move up by as much. */
export const REACTIONS_HEIGHT = 44;
// hsla, not hex: System Light flips neutral hex colours.
export const INK = "hsla(240,8%,7%,1)";
export const WHITE = "hsla(0,0%,100%,1)";

export const footStyles = StyleSheet.create({
  bar: { flex: 1, minWidth: 0, height: ROW_HEIGHT, borderRadius: 12, paddingHorizontal: 12, flexDirection: "row", alignItems: "center", gap: 10, overflow: "hidden", borderWidth: 1, borderColor: "rgba(255,255,255,0.22)" },
  barOn: { borderColor: "rgba(255,255,255,0.85)" },
  barText: { flexShrink: 1, color: WHITE, fontSize: 15, fontWeight: "600" },
  barQuiet: { color: "rgba(255,255,255,0.84)", fontSize: 15 },
  /** A quick key inside the bar. */
  barKey: { width: 34, height: 46, marginHorizontal: -3, alignItems: "center", justifyContent: "center" },
  open: { minWidth: 92, maxWidth: "45%", height: ROW_HEIGHT, paddingHorizontal: 12, alignItems: "center", justifyContent: "center" },
  wide: { flex: 1, maxWidth: "100%" },
  // On an inner View: theme button material repaints a filled pressable.
  fill: { ...StyleSheet.absoluteFillObject, borderRadius: 12, backgroundColor: WHITE },
  openText: { color: INK, fontSize: 15, fontWeight: "700" },
  pressed: { opacity: 0.85 },
  off: { opacity: 0.6 },
});

/** The glass behind the bar. */
export function BarGlass() {
  return <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: "rgba(20,20,24,0.5)" }]} />;
}

export function WhiteKey({ word, label = word, wide, disabled, onPress }: { word: string; label?: string; wide?: boolean; disabled?: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: !!disabled }}
      style={({ pressed }) => [footStyles.open, wide && footStyles.wide, pressed && footStyles.pressed, disabled && footStyles.off]}>
      <View pointerEvents="none" style={footStyles.fill} />
      <Text style={footStyles.openText} numberOfLines={1}>{word}</Text>
    </Pressable>
  );
}

/** Opens the real page: a word or two, the same size and place on every kind. */
export function OpenKey({ play, onPress, disabled, word }: { play: ActivityPlay; onPress?: () => void; disabled?: boolean; word?: string }) {
  const { t } = useTranslation();
  return <WhiteKey word={word ?? openWord(play.kind, t)} label={word ?? play.main.label} disabled={disabled} onPress={onPress ?? play.main.run} />;
}
