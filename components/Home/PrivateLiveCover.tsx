/** A private live in a feed, for someone who is not in it. Opening the card is the way to ask. */
import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { Image } from "expo-image";
import { useTranslation } from "react-i18next";
import Icon from "../ui/Icon";
import type { PrivateLiveView } from "../../services/private-live.service";

export default function PrivateLiveCover({ view, cover, ended }: { view: PrivateLiveView; cover?: string | null; ended?: boolean }) {
  const { t } = useTranslation();
  const line = view.status === "waiting"
    ? t("privateLive.inRoom", { defaultValue: "You're in the waiting room" })
    : ended || view.status === "declined" || view.status === "removed"
      ? null
      : t("privateLive.ask", { defaultValue: "Ask to join" });
  return (
    <View pointerEvents="none" className="dark-surface" style={styles.fill}>
      {cover ? <Image source={{ uri: cover }} style={StyleSheet.absoluteFill} contentFit="cover" blurRadius={32} transition={0} /> : null}
      <View style={[StyleSheet.absoluteFill, styles.dim]} />
      <View style={styles.words}>
        <Icon name="Lock" size={24} color="#fff" />
        <Text style={styles.title}>{t("privateLive.switch", { defaultValue: "Private live" })}</Text>
        {line ? <Text style={styles.line}>{line}</Text> : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { ...StyleSheet.absoluteFillObject, alignItems: "center", justifyContent: "center", padding: 12, backgroundColor: "#1C1C20", overflow: "hidden" },
  dim: { backgroundColor: "rgba(18,18,20,0.5)" },
  words: { alignItems: "center", zIndex: 1 },
  title: { color: "#fff", fontSize: 14, fontWeight: "600", marginTop: 8 },
  line: { color: "rgba(255,255,255,0.84)", fontSize: 13, marginTop: 2, textAlign: "center" },
});
