import React, { useEffect, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import type { VideoPlayer } from "expo-video";
import { useTranslation } from "react-i18next";
import { selectVideoQuality, videoQuality } from "../../libs/video-quality";
import Icon from "../ui/Icon";

export function QualityRows({ player }: { player?: VideoPlayer | null }) {
  const { t } = useTranslation();
  const [expanded, setExpanded] = useState(false);
  const [, update] = useState(0);
  useEffect(() => {
    const sub = player?.addListener("sourceLoad", () => update(n => n + 1));
    return () => sub?.remove();
  }, [player]);
  if (!player) return null;
  const { choices, selected } = videoQuality(player);
  if (!choices.length) return null;
  const label = (n: number) => n === 0 ? t("player.auto", { defaultValue: "Auto" }) : n === 2160 ? "2160p (4K)" : n + "p";
  return (
    <View>
      <Pressable style={styles.row} accessibilityRole="button" accessibilityState={{ expanded }} onPress={() => setExpanded(!expanded)}>
        <Text style={styles.text}>{t("player.quality", { defaultValue: "Quality" })}</Text>
        <Text style={{ color: "white" }}>{label(selected)}</Text>
        <Icon name="ChevronDown" size={16} color="white" />
      </Pressable>
      {expanded && <ScrollView nestedScrollEnabled style={{ maxHeight: 176 }}>
        {[0, ...choices].map(size => (
          <Pressable key={size} style={styles.row} accessibilityRole="button" accessibilityState={{ selected: selected === size }}
            onPress={() => { void selectVideoQuality(player, size).then(() => setExpanded(false)).catch(() => setExpanded(false)); }}>
            <Text style={styles.text}>{label(size)}</Text>
            {selected === size && <Icon name="Check" size={16} color="white" />}
          </Pressable>
        ))}
      </ScrollView>}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: 44, paddingHorizontal: 16 },
  text: { flex: 1, color: "white", fontSize: 15 },
});
