import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import Icon from "../ui/Icon";
import { ThemeIcon } from "../page/PageKit";
import { openExternalLink } from "../../libs/links.utils";
import { PODCASTERS_URL } from "../../libs/podcasters";

/** "Have a podcast?" row under the invite link: opens the podcaster kit page. */
export default function PodcasterKitRow() {
  const { t } = useTranslation();
  return (
    <Pressable
      onPress={() => { void openExternalLink(PODCASTERS_URL); }}
      accessibilityRole="link"
      style={({ pressed }) => [styles.press, pressed && styles.pressed]}
    >
      <View style={styles.row}>
        <ThemeIcon icon="podcasters" size={24} />
        <Text style={styles.text} numberOfLines={2}>
          {t("podcastersPage.kitRow", "Have a podcast? Open the podcaster kit")}
        </Text>
        <Icon name="ChevronRight" size={16} color="#A1A1AA" />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  press: { marginTop: 12, borderRadius: 12 },
  pressed: { opacity: 0.85 },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    minHeight: 44,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: "rgba(255,255,255,0.07)",
  },
  text: { flex: 1, color: "#FFFFFF", fontSize: 13, fontWeight: "600" },
});
