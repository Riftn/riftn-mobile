import React, { useCallback, useEffect, useState } from "react";
import { Modal, Pressable, StyleSheet, Text, View } from "react-native";
import { Image } from "expo-image";
import { useVideoPlayer, VideoView } from "expo-video";
import { mixWhileSilent } from "../../libs/videoAudioMixing";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";

import Icon from "../ui/Icon";
import { track } from "../../libs/analytics";
import { useOnboarding } from "../../context/OnboardingChecklistContext";

/**
 * The 2-minute beginner guide on the Affiliate screen: where the invite link
 * is, how to copy and share it, and what it earns. Same file the website plays
 * on phones, served from riftn.com so it can be re-cut without an app update.
 */
export const AFFILIATE_GUIDE_VIDEO = "https://riftn.com/videos/affiliate-guide-9x16.mp4";
export const AFFILIATE_GUIDE_POSTER = "https://riftn.com/videos/affiliate-guide-poster.jpg";

function GuidePlayer({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const player = useVideoPlayer(AFFILIATE_GUIDE_VIDEO, (p) => {
    mixWhileSilent(p);
    p.loop = false;
    p.play();
  });
  return (
    <View style={[styles.playerRoot, { paddingTop: insets.top + 8, paddingBottom: insets.bottom + 8 }]}>
      <View style={styles.playerTop}>
        <Text style={styles.playerTitle} numberOfLines={1}>
          {t("affiliateGuide.videoLabel", "How to share your invite link")}
        </Text>
        <Pressable
          onPress={onClose}
          hitSlop={10}
          style={styles.closeBtn}
          accessibilityRole="button"
          accessibilityLabel={t("affiliateGuide.close", "Close")}
        >
          <Icon name="X" size={18} color="#FFFFFF" />
        </Pressable>
      </View>
      <VideoView player={player} style={styles.video} contentFit="contain" nativeControls />
    </View>
  );
}

export default function AffiliateGuideCard({ autoOpen = false }: { autoOpen?: boolean }) {
  const { t } = useTranslation();
  const onboarding = useOnboarding();
  const [open, setOpen] = useState(false);

  const play = useCallback((source: "card" | "onboarding") => {
    setOpen(true);
    track("affiliate_guide_play", { source });
    onboarding?.markDone("invite");
  }, [onboarding]);

  // Getting started > "Invite friends and earn" lands here with the guide open.
  useEffect(() => {
    if (autoOpen) play("onboarding");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoOpen]);

  return (
    <>
      <Pressable
        style={({ pressed }) => [styles.card, pressed && { opacity: 0.85 }]}
        onPress={() => play("card")}
        accessibilityRole="button"
        accessibilityLabel={t("affiliateGuide.title", "New here? Watch the 2-minute guide")}
      >
        <View style={styles.thumb}>
          <Image source={{ uri: AFFILIATE_GUIDE_POSTER }} style={StyleSheet.absoluteFill} contentFit="cover" />
          <View style={styles.playDot}>
            <Icon name="Play" size={13} color="#FFFFFF" fill="#FFFFFF" />
          </View>
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={styles.title}>{t("affiliateGuide.title", "New here? Watch the 2-minute guide")}</Text>
          <Text style={styles.body}>
            {t("affiliateGuide.body", "Where your invite link is, how to copy and share it, and what you earn.")}
          </Text>
        </View>
      </Pressable>
      <Modal visible={open} animationType="slide" presentationStyle="fullScreen" onRequestClose={() => setOpen(false)}>
        {open ? <GuidePlayer onClose={() => setOpen(false)} /> : null}
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: "rgba(255,255,255,0.03)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.10)",
    borderRadius: 16,
    padding: 12,
    marginTop: 16,
  },
  thumb: {
    width: 96,
    aspectRatio: 16 / 9,
    borderRadius: 8,
    overflow: "hidden",
    backgroundColor: "#000000",
    alignItems: "center",
    justifyContent: "center",
  },
  playDot: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: "rgba(0,0,0,0.55)",
    alignItems: "center",
    justifyContent: "center",
  },
  title: { color: "#FFFFFF", fontSize: 14, fontWeight: "700", lineHeight: 19 },
  body: { color: "#A1A1AA", fontSize: 12.5, lineHeight: 18, marginTop: 2 },
  playerRoot: { flex: 1, backgroundColor: "#000000" },
  playerTop: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingBottom: 8 },
  playerTitle: { flex: 1, color: "#FFFFFF", fontSize: 15, fontWeight: "700" },
  closeBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255,255,255,0.12)",
  },
  video: { flex: 1 },
});
