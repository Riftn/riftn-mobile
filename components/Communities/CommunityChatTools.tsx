import React, { useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { tools, saveKinds, CHAT_LIMIT } from "../../libs/community-tools";
import { useCommunityTools, type ChatToolsProps } from "../../libs/use-community-tools";
import { Tick } from "../ui/TickRow";

function Action({ label, perform, disabled = false, hint }: { label: string; perform: () => void; disabled?: boolean; hint?: string }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={hint || label} disabled={disabled} onPress={perform}
      style={({ pressed }) => [styles.button, (pressed || disabled) && styles.dim]}>
      <Text style={styles.label}>{label}</Text>
    </Pressable>
  );
}

export default function CommunityChatTools(props: ChatToolsProps) {
  const action = useCommunityTools(props);
  const { copy, open, extra } = action;
  const [detail, setDetail] = useState<number | null>(null);
  const inTopBar = props.open !== undefined;
  const hint = !open && action.sprint ? action.sprint : props.draft.length > CHAT_LIMIT * 0.8 ? `${props.draft.length}/${CHAT_LIMIT}` : "";
  return (
    <View style={styles.box}>
      {/* On a group's page the tools open from the + beside search in the top
          bar, so this bar only shows while they are open, a writing sprint
          runs or the message nears the length cap. */}
      {(!inTopBar || open || !!hint) && (
        <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} disabled={inTopBar && !open}
          onPress={action.toggle} style={styles.header}>
          <Text style={styles.label}>{open ? copy.tools + " −" : inTopBar ? "" : copy.tools + " +"}</Text>
          <Text numberOfLines={1} style={styles.hint}>{hint}</Text>
        </Pressable>
      )}
      {action.join && <Action label={action.session.join} perform={action.join} />}
      {action.localTimes && (
        <ScrollView style={{ maxHeight: 80 }} nestedScrollEnabled keyboardShouldPersistTaps="handled">
          <Text style={styles.label}>{action.session.local}{'\n'}{action.localTimes}</Text>
        </ScrollView>
      )}
      {open && (
        <ScrollView style={styles.panel} keyboardShouldPersistTaps="handled" nestedScrollEnabled>
          <View style={styles.row}>
            {action.linked && <Action label={action.session.linked} perform={action.linked} />}
            {tools.map(tool => (
              <Action key={tool} label={copy[tool]} disabled={tool === "clean" && !action.canClean}
                perform={() => action.apply(tool)} />
            ))}
            <Action label={action.ballot.single} perform={() => action.onePick(false)} />
            <Action label={extra.games} perform={action.games} />
            <Action label={action.ballot.games} perform={() => action.onePick(true)} />
            <Action label={extra.times} perform={action.times} />
            {action.tasks > 0 && <Action label={extra.tasks + " · " + action.tasks} perform={action.list} />}
            {action.undo && <Action label={copy.undo} perform={action.undo} />}
          </View>
          <Text accessibilityLiveRegion="polite" style={styles.hint}>{action.error || copy.hint}</Text>
          <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: props.cleanOnSend }}
            onPress={props.toggleCleaning} style={styles.button}>
            <View style={styles.row}><Tick checked={props.cleanOnSend} /><Text style={styles.label}>{extra.privacy}</Text></View>
          </Pressable>
          <View style={styles.row}>
            <Text style={styles.label}>{extra.sprint}</Text>
            {action.sprint ? <>
              <Text style={styles.label}>{action.sprint}</Text>
              <Action label={extra.stop} perform={action.stop} />
            </> : [5, 15, 25].map(minutes => <Action key={minutes} label={minutes + "′"} perform={() => action.begin(minutes)} />)}
          </View>
          {action.canInvite && (
            <View style={styles.row}>
              <Text style={styles.label}>{action.session.invite}</Text>
              {[5, 15, 25].map(minutes => <Action key={minutes} label={minutes + "′"}
                hint={action.session.invite + " " + minutes + "′"} perform={() => action.invite(minutes)} />)}
            </View>
          )}
          <Text style={styles.hint}>{copy.local} · {action.lines.length}/50</Text>
          <View style={styles.row}>
            {saveKinds.map(kind => (
              <Action key={kind} label={"+ " + copy[kind]} disabled={!action.canSave}
                perform={() => { setDetail(null); action.save(kind); }} />
            ))}
          </View>
          {action.lines.length > 1 && <TextInput value={action.query} accessibilityLabel={extra.find}
            placeholder={extra.find} placeholderTextColor="#A1A1AA" style={[styles.button, styles.label]}
            onChangeText={value => { setDetail(null); action.setQuery(value); }} />}
          {action.matches.map(({ line, i }) => (
            <View key={i} style={styles.row}>
              {line.kind === "task" && (
                <Pressable accessibilityRole="checkbox" accessibilityLabel={line.value}
                  accessibilityState={{ checked: !!line.done }} onPress={() => action.check(i)} style={styles.button}>
                  <Tick checked={!!line.done} />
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
