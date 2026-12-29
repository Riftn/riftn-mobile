import React from "react";
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";
import Icon, { type IconName } from "./Icon";
import { useOptionalIsLight } from "../../context/ThemeContext";

export type StatusTone = "plain" | "wait" | "bad";

// Pale yellow and pale red can't be read on a light page.
const ON_DARK: Record<StatusTone, string> = { plain: "#A1A1AA", wait: "#FCD34D", bad: "#FCA5A5" };
const ON_LIGHT: Record<StatusTone, string> = { plain: "#A1A1AA", wait: "#B45309", bad: "#B91C1C" };

interface StatusWordProps {
  tone?: StatusTone;
  icon?: IconName;
  children: string;
  style?: StyleProp<ViewStyle>;
}

/**
 * The state of an order, a job, a vote. A plain word: only one that needs care
 * has a colour, and none has a box. The website has the same one.
 */
export default function StatusWord({ tone = "plain", icon, children, style }: StatusWordProps) {
  const color = (useOptionalIsLight() ? ON_LIGHT : ON_DARK)[tone];
  return (
    <View style={[styles.row, style]}>
      {icon ? <Icon name={icon} size={12} color={color} /> : null}
      <Text style={[styles.word, { color }]} numberOfLines={1}>{children}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 4, flexShrink: 0 },
  word: { fontSize: 12, lineHeight: 16, fontWeight: "600" },
});
