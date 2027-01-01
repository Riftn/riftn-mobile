/** A checkbox with its words, the whole row tappable. */
import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Icon from "./Icon";

/** The box alone, for a row that draws its own words and takes the tap itself. */
export const Tick = ({ checked }: { checked: boolean }) => (
  <View style={[styles.tick, checked && styles.tickOn]}>
    {checked ? <Icon name="Check" size={13} color="#09090B" strokeWidth={3.5} /> : null}
  </View>
);

const TickRow: React.FC<{
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  hint?: string;
  disabled?: boolean;
  /** Sits in a box of its own. */
  boxed?: boolean;
  testID?: string;
}> = ({ checked, onChange, label, hint, disabled, boxed, testID }) => (
  <Pressable
    onPress={() => onChange(!checked)}
    disabled={disabled}
    accessibilityRole="checkbox"
    accessibilityState={{ checked, disabled: !!disabled }}
    accessibilityLabel={hint ? `${label}. ${hint}` : label}
    testID={testID}
  >
    <View style={[styles.row, boxed && styles.boxed, !hint && styles.middle]}>
      <Tick checked={checked} />
      <View style={styles.words}>
        <Text style={[styles.label, !!hint && styles.strong]}>{label}</Text>
        {hint ? <Text style={styles.hint}>{hint}</Text> : null}
      </View>
    </View>
  </Pressable>
);

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "flex-start", gap: 12, minHeight: 44 },
  middle: { alignItems: "center" },
  boxed: { padding: 12, borderRadius: 12, borderWidth: 1, borderColor: "rgba(255,255,255,0.10)", backgroundColor: "rgba(255,255,255,0.05)" },
  tick: { width: 20, height: 20, borderRadius: 6, borderWidth: 1.5, borderColor: "rgba(255,255,255,0.6)", alignItems: "center", justifyContent: "center" },
  tickOn: { backgroundColor: "#FFFFFF", borderColor: "#FFFFFF" },
  words: { flex: 1, minWidth: 0, gap: 2 },
  label: { color: "#FFFFFF", fontSize: 14 },
  strong: { fontWeight: "600" },
  hint: { color: "#A1A1AA", fontSize: 12.5, lineHeight: 17 },
});

export default TickRow;
