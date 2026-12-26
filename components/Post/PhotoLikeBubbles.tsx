import React, { useEffect, useState } from "react";
import { AppState, Pressable, StyleSheet, Text, View } from "react-native";
import { useIsFocused } from "@react-navigation/native";
import { Image } from "expo-image";
import Animated, { FadeInDown, ReduceMotion } from "react-native-reanimated";
import { useTranslation } from "react-i18next";
import type { LikerUser } from "../../services/nft.service";
import { getAvatarUrl } from "../../libs/misc";
import { photoLikeBubbles } from "../../libs/photoLikeBubbles";

export function PhotoLikeBubbles({ photoUrl, people }: { photoUrl: string; people: LikerUser[] }) {
  const { t } = useTranslation();
  const focused = useIsFocused();
  const [open, setOpen] = useState(false);
  const bubbles = photoLikeBubbles(people);

  useEffect(() => {
    if (!open) return;
    if (!focused) {
      setOpen(false);
      return;
    }
    const subscription = AppState.addEventListener("change", state => {
      if (state !== "active") setOpen(false);
    });
    return () => subscription.remove();
  }, [focused, open]);

  if (!bubbles.length || !focused) return null;
  return (
    <View style={{ marginBottom: 12 }}>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }}
        onPress={() => setOpen(!open)} style={styles.button}>
        <Text style={{ color: "white", fontWeight: "500" }}>
          {open ? t("reactionInfo.hidePreview", "Hide preview") : t("reactionInfo.previewLikes", "Preview large-badge likes")}
        </Text>
      </Pressable>
      {open && (
        <View pointerEvents="none" accessible accessibilityRole="image"
          accessibilityLabel={bubbles.map(person => person.label).join(", ")}
          style={styles.preview}>
          <Image accessible={false} source={{ uri: photoUrl }} style={StyleSheet.absoluteFill} contentFit="cover" onError={() => setOpen(false)} />
          {bubbles.map(({ address, avatar }, index) => (
            <Animated.View key={address} entering={FadeInDown.delay(index * 120).duration(1400).reduceMotion(ReduceMotion.System)}
              style={[styles.bubble, { left: 16 + index * 42, bottom: [20, 38, 14][index] }]}>
              <Image accessible={false} source={{ uri: getAvatarUrl(avatar, 36) }} style={StyleSheet.absoluteFill} contentFit="cover" />
            </Animated.View>
          ))}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  button: {
    alignSelf: "flex-start", minHeight: 44, justifyContent: "center", paddingHorizontal: 16,
    backgroundColor: "rgba(255,255,255,0.1)", borderRadius: 24,
  },
  preview: { height: 192, marginTop: 8, overflow: "hidden", borderRadius: 12 },
  bubble: {
    position: "absolute", width: 36, height: 36, borderRadius: 18, overflow: "hidden",
    borderWidth: 2, borderColor: "rgba(255,255,255,0.9)",
  },
});
