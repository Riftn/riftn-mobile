import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import Icon from "../ui/Icon";
import { useUser } from "../../context/AuthContext";
import { useJackpotStatus } from "../../libs/jackpot";

// hsla, not hex: System Light flips neutral hex colours.
const INK = "hsla(240,8%,7%,1)";

/** The key under the jackpot in the Stories viewer: enter while you can, look once you are in or it is drawn. */
export default function JackpotControl({ onPress, fallback }: { onPress: () => void; fallback: string }) {
  const { t } = useTranslation();
  const { data } = useJackpotStatus(!!useUser());
  const running = data?.status === "open" && Date.parse(data.drawAt) > Date.now() + data.offset;
  const label = running && data.you?.entered ? `${t("jackpotPage.youreIn", { defaultValue: "You're in" })} · ${fallback}`
    : running && !data.you?.reason ? t("jackpotPage.enter", { defaultValue: "Enter the jackpot" }) : fallback;
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} style={({ pressed }) => [styles.key, pressed && styles.pressed]}>
      <View pointerEvents="none" style={styles.fill} />
      <Text style={styles.text} numberOfLines={1}>{label}</Text>
      <View pointerEvents="none"><Icon name="ArrowRight" size={18} color={INK} /></View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  key: { flex: 1, height: 44, paddingHorizontal: 14, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 },
  // On an inner View: theme button material repaints a filled pressable.
  fill: { ...StyleSheet.absoluteFillObject, borderRadius: 12, backgroundColor: "hsla(0,0%,100%,1)" },
  pressed: { opacity: 0.85 },
  text: { flexShrink: 1, color: INK, fontSize: 15, fontWeight: "700" },
});
