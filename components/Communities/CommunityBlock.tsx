import React from "react";
import { Platform, ScrollView, StyleSheet, Text, View } from "react-native";
import type { ChatBlock } from "../../libs/community-blocks";

export default function CommunityBlock({ block, scale, hold }: {
  block: ChatBlock; scale: number; hold: () => void;
}) {
  const fontSize = 14 * scale;
  return (
    <View style={styles.box}>
      <ScrollView nestedScrollEnabled style={styles.height}>
        <ScrollView horizontal nestedScrollEnabled>
          {block.kind === "code" ? (
            <Text onLongPress={hold} style={[styles.code, { fontSize }]}>{block.body}</Text>
          ) : (
            <View>
              {block.rows.map((row, r) => (
                <View key={r} style={[styles.row, !r && styles.header]}>
                  {row.map((cell, i) => (
                    <Text key={i} onLongPress={hold} accessibilityRole={r === 0 ? "header" : undefined}
                      style={[styles.cell, { fontSize, textAlign: block.align[i], fontWeight: r ? "400" : "700" }]}>
                      {cell}
                    </Text>
                  ))}
                </View>
              ))}
            </View>
          )}
        </ScrollView>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { maxWidth: "100%", borderRadius: 10, overflow: "hidden", backgroundColor: "rgba(0,0,0,0.2)", marginVertical: 4 },
  height: { maxHeight: 280 },
  code: { color: "#f4f4f5", fontFamily: Platform.OS === "ios" ? "Menlo" : "monospace", padding: 12 },
  row: { flexDirection: "row", borderBottomWidth: StyleSheet.hairlineWidth, borderColor: "rgba(255,255,255,0.15)" },
  header: { backgroundColor: "rgba(255,255,255,0.1)" },
  cell: { width: 116, paddingHorizontal: 10, paddingVertical: 7, color: "#f4f4f5" },
});
