import React, { useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { tools, saveKinds, CHAT_LIMIT } from "../../libs/community-tools";
import { useCommunityTools, type ChatToolsProps } from "../../libs/use-community-tools";

function Action({ label, perform, disabled = false }: { label: string; perform: () => void; disabled?: boolean }) {
  return (
    <Pressable accessibilityRole="button" disabled={disabled} onPress={perform}
      style={({ pressed }) => [styles.button, (pressed || disabled) && styles.dim]}>
      <Text style={styles.label}>{label}</Text>
    </Pressable>
  );
}

export default function CommunityChatTools(props: ChatToolsProps) {
  const action = useCommunityTools(props);
  const { copy, open } = action;
  const [detail, setDetail] = useState<number | null>(null);
  return (
    <View style={styles.box}>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }}
        onPress={action.toggle} style={styles.header}>
        <Text style={styles.label}>{copy.tools} {open ? "−" : "+"}</Text>
        <Text style={styles.hint}>{props.draft.length}/{CHAT_LIMIT}</Text>
      </Pressable>
      {open && (
        <ScrollView style={styles.panel} keyboardShouldPersistTaps="handled" nestedScrollEnabled>
          <View style={styles.row}>
            {tools.map(tool => (
              <Action key={tool} label={copy[tool]} disabled={tool === "clean" && !action.canClean}
                perform={() => action.apply(tool)} />
            ))}
            {action.undo && <Action label={copy.undo} perform={action.undo} />}
          </View>
          <Text accessibilityLiveRegion="polite" style={styles.hint}>{action.error || copy.hint}</Text>
          <Text style={styles.hint}>{copy.local} · {action.lines.length}/50</Text>
          <View style={styles.row}>
            {saveKinds.map(kind => (
              <Action key={kind} label={"+ " + copy[kind]} disabled={!action.canSave}
                perform={() => { setDetail(null); action.save(kind); }} />
            ))}
          </View>
          {action.lines.map((line, i) => (
            <View key={i} style={styles.row}>
              {line.kind === "task" && (
                <Pressable accessibilityRole="checkbox" accessibilityLabel={line.value}
                  accessibilityState={{ checked: !!line.done }} onPress={() => action.check(i)} style={styles.button}>
                  <Text style={styles.label}>{line.done ? "☑" : "☐"}</Text>
                </Pressable>
              )}
              <Pressable style={styles.line} accessibilityRole="button" accessibilityState={{ expanded: detail === i }}
                onPress={() => setDetail(detail === i ? null : i)}>
                <Text numberOfLines={detail === i ? undefined : 2} style={[styles.label, line.done && styles.done]}>
                  {copy[line.kind]} · {line.value}
                </Text>
              </Pressable>
              <Action label={copy.insert} perform={() => action.insert(line)} />
              <Action label={copy.remove} perform={() => { setDetail(null); action.remove(i); }} />
            </View>
          ))}
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { paddingHorizontal: 12 },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", minHeight: 34 },
  panel: { maxHeight: 168 },
  row: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 5, marginVertical: 4 },
  line: { flex: 1, minWidth: 75 },
  label: { fontSize: 13, color: "#F4F4F5", fontWeight: "500" },
  hint: { fontSize: 12, color: "#A1A1AA", marginVertical: 3 },
  button: { minHeight: 36, paddingHorizontal: 10, borderRadius: 9, backgroundColor: "rgba(255,255,255,0.09)", justifyContent: "center" },
  done: { textDecorationLine: "line-through" },
  dim: { opacity: 0.45 },
});
