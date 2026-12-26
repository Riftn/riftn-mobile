import React, { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { results, type ChoiceProps } from "../../libs/community-choices";
import { formatCount } from "../../libs/format-count";
import Icon from "../ui/Icon";

export function CommunityChoices(props: ChoiceProps) {
  const [open, setOpen] = useState(false);
  const { rows, total, title, summary, hide, hint } = results(props);
  return (
    <View style={styles.box}>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }}
        onPress={() => setOpen(!open)} style={[styles.row, styles.toggle]}>
        <Text style={styles.label}>{open ? hide : title}</Text>
        <Text style={styles.hint}>{summary}</Text>
      </Pressable>
      {open && <>
        {!!props.respond && <Text style={styles.hint}>{hint}</Text>}
        {rows.map(({ key, label, mine, votes }) => (
          <Pressable key={key} accessibilityRole="checkbox" disabled={!props.respond}
            accessibilityState={{ checked: mine, disabled: !props.respond }}
            onPress={() => props.respond?.(key)} style={[styles.row, mine && styles.selected]}>
            <View pointerEvents="none" style={[styles.fill, { width: `${total ? votes / total * 100 : 0}%` }]} />
            <Text style={styles.label}>{key}</Text>
            <Text style={[styles.label, styles.option]}>{label}</Text>
            {mine ? <Icon name="Check" size={14} color="#FFFFFF" /> : null}
            <Text style={styles.label}>{formatCount(votes)}</Text>
          </Pressable>
        ))}
      </>}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { marginHorizontal: 16, marginBottom: 8, gap: 6 },
  row: { flexDirection: "row", alignItems: "center", gap: 8, borderRadius: 10, borderWidth: 1,
    borderColor: "rgba(255,255,255,0.16)", minHeight: 44, paddingHorizontal: 12, paddingVertical: 8, overflow: "hidden" },
  toggle: { alignSelf: "flex-start", flexWrap: "wrap" },
  selected: { borderColor: "rgba(255,255,255,0.65)" },
  fill: { position: "absolute", start: 0, top: 0, bottom: 0, backgroundColor: "rgba(255,255,255,0.10)" },
  label: { fontSize: 14, color: "#F4F4F5", fontWeight: "500" },
  option: { flex: 1 },
  hint: { fontSize: 12, color: "#D4D4D8" },
});
