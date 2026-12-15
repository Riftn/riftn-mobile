/**
 * Word tabs under a page's pill: the lit word bold with a white underline,
 * the rest quiet, one hairline under the row. The look Explore's category
 * words use, for any page with a few sorts. Twin of web's CleanWords.
 */
import React from "react";
import { useAppTheme } from "../../context/ThemeContext";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";

export function CleanWords<T extends string>({
  items,
  value,
  onChange,
  gutter = 16,
}: {
  items: { id: T; label: string }[];
  value: T;
  onChange: (id: T) => void;
  gutter?: number;
}) {
  const colourful = useAppTheme().themeChoice === "colourful";
  return (
    <View style={{ marginHorizontal: gutter }}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={colourful ? styles.pills : styles.words}>
        {items.map((item) => {
          const active = item.id === value;
          return (
            <Pressable
              key={item.id}
              onPress={() => onChange(item.id)}
              style={colourful ? [styles.pill, active && styles.selected] : styles.word}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
            >
              <Text className={active ? "text-white" : "text-theme-neutrals-500"} style={[styles.wordText, active && styles.wordTextActive, colourful && { fontSize: 14, color: active ? "#fff" : "#dcd4ff" }]}>
                {item.label}
              </Text>
              {active && !colourful ? <View className="bg-white" style={styles.underline} /> : null}
            </Pressable>
          );
        })}
      </ScrollView>
      {!colourful && <View className="bg-theme-neutrals-800" style={styles.hairline} />}
    </View>
  );
}

const styles = StyleSheet.create({
  pills: { gap: 6, paddingVertical: 5, paddingHorizontal: 4 },
  pill: { minHeight: 38, justifyContent: "center", paddingHorizontal: 14, paddingVertical: 6, borderRadius: 100, borderWidth: 1, borderColor: "#57468d", backgroundColor: "#211946" },
  selected: { backgroundColor: "#702abf", borderColor: "#ca98ff", shadowColor: "#a755ff", shadowOpacity: 0.4, shadowRadius: 5, shadowOffset: { width: 0, height: 0 } },
  words: { gap: 20, paddingRight: 8 },
  word: { paddingTop: 6, paddingBottom: 10 },
  wordText: { fontSize: 15, fontWeight: "500" },
  wordTextActive: { fontWeight: "600" },
  underline: { position: "absolute", left: 0, right: 0, bottom: 0, height: 2, borderRadius: 2, zIndex: 1 },
  hairline: { height: StyleSheet.hairlineWidth },
});
