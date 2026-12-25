import React from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import Icon from "../ui/Icon";
import { useAppTheme } from "../../context/ThemeContext";

export type SafetyTone = "wait" | "ok" | "plain" | "care" | "stop";
const ON_DARK: Record<SafetyTone, string> = { wait: "#A1A1AA", ok: "#6EE7B7", plain: "#A1A1AA", care: "#FCD34D", stop: "#F87171" };
const ON_LIGHT: Record<SafetyTone, string> = { wait: "#52525B", ok: "#047857", plain: "#52525B", care: "#B45309", stop: "#B91C1C" };

/** One fact about a link or a file, said once. */
export default function SafetyLine({ tone, children }: { tone: SafetyTone; children: string }) {
  const { isLight } = useAppTheme();
  const ink = isLight ? ON_LIGHT : ON_DARK;
  return (
    <View style={styles.row} testID={`safety-line-${tone}`}>
      <View style={styles.mark}>
        {tone === "wait" ? <ActivityIndicator size="small" color={ink.wait} /> : <Icon name={tone === "ok" ? "Check" : "TriangleAlert"} size={16} color={ink[tone]} />}
      </View>
      <Text style={styles.text}>{children}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "flex-start", gap: 10, marginTop: 12 },
  mark: { width: 16, height: 19, alignItems: "center", justifyContent: "center" },
  text: { flex: 1, color: "#FFFFFF", fontSize: 14, lineHeight: 19 },
});
