/** A block of words or numbers, and the small print of a picture tile. */
import React from "react";
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";
import { KeepDarkScope } from "../../libs/jsx/tone";
import { FrostCard } from "../theme/CardFrost";
import { useKitColors } from "./PageKit";

/** A block of words or numbers. A card on the canvas themes, bare on the flat ones. */
export function PagePanel({ children, flush, style }: { children: React.ReactNode; flush?: boolean; style?: StyleProp<ViewStyle> }) {
  const c = useKitColors();
  const frame: ViewStyle = c.flat ? {} : c.scroller
    ? { borderRadius: 16, overflow: "hidden", backgroundColor: c.cardMaterial?.backgroundColor ?? c.card }
    : {
      borderRadius: 14,
      overflow: "hidden",
      backgroundColor: c.cardMaterial?.backgroundColor ?? "#18181b",
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: c.cardMaterial?.borderColor ?? "#3f3f46",
    };
  // Flush rows bring their own 14pt, so on a bare page they still start at 16.
  return <FrostCard style={[frame, { marginHorizontal: c.flat && flush ? 2 : 16, marginBottom: 12, padding: flush || c.flat ? 0 : 14 }, style]}>{children}</FrostCard>;
}

/** A word on a picture's corner. */
export function TileBadge({ label, right }: { label: string; right?: boolean }) {
  return (
    <KeepDarkScope>
      <View pointerEvents="none" style={[styles.badge, right ? { right: 8 } : { left: 8 }]}>
        <Text numberOfLines={1} style={styles.badgeText}>{label}</Text>
      </View>
    </KeepDarkScope>
  );
}

export const tileStyles = StyleSheet.create({
  title: { color: "#FFFFFF", fontSize: 14, lineHeight: 19, fontWeight: "700" },
  value: { color: "#FFFFFF", fontSize: 14, lineHeight: 19, fontWeight: "700", fontVariant: ["tabular-nums"] },
  heading: { color: "#FFFFFF", fontSize: 15, lineHeight: 20, fontWeight: "700" },
});

const styles = StyleSheet.create({
  badge: { position: "absolute", top: 8, maxWidth: "80%", paddingHorizontal: 6, paddingVertical: 3, borderRadius: 6, backgroundColor: "rgba(0,0,0,0.65)" },
  badgeText: { color: "#FFFFFF", fontSize: 11, lineHeight: 14, fontWeight: "600" },
});
