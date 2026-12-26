import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Icon from "../ui/Icon";

/**
 * A full-width row that opens something. With `open` the chevron shows whether
 * it is folded; `external` says it leaves the app.
 */
export function PageRow({ label, open, onPress, disabled, external }: { label: string; open?: boolean; onPress: () => void; disabled?: boolean; external?: boolean }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole={external ? "link" : "button"}
      accessibilityState={{ disabled: !!disabled, expanded: open }}
      style={({ pressed }) => ({ opacity: disabled ? 0.45 : pressed ? 0.8 : 1 })}
    >
      <View style={styles.row}>
        <Text style={styles.label}>{label}</Text>
        <Icon name={external ? "ExternalLink" : open === undefined ? "ChevronRight" : open ? "ChevronUp" : "ChevronDown"} size={external ? 16 : 18} color="#A1A1AA" />
      </View>
    </Pressable>
  );
}

/** A name with its control at the end of the line. */
export function ControlRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <View style={styles.row}>
      <Text style={styles.label}>{label}</Text>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { minHeight: 44, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  label: { flex: 1, color: "#fff", fontSize: 15, lineHeight: 20, fontWeight: "500" },
});
