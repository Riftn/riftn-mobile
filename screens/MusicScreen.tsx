/**
 * Music, opened from the menu
 * ===========================
 * The menu used to switch Home to its Music tab. Nothing was pushed, so the
 * iPhone swipe, the Android back key and the header back had nothing to go
 * back to, and the menu never came back the way it does for every other menu
 * page (Requests d76d54ec). This page shows the same Music browse surface as
 * Home's Music tab on a page of its own, so Back returns to the menu as it was
 * left and Home keeps whichever feed tab it was on.
 *
 * @module screens/MusicScreen
 */
import React from "react";
import { StyleSheet, View } from "react-native";
import { useIsFocused } from "@react-navigation/native";
import { useTranslation } from "react-i18next";
import ScreenHeader from "../components/ScreenHeader";
import MusicFeed from "../components/Music/MusicFeed";
import ImmersiveMusic from "../components/Music/ImmersiveMusic";
import { useCinematicPhone } from "../hooks/useCinematicPhone";

export default function MusicScreen() {
  const { t } = useTranslation();
  const focused = useIsFocused();
  // Same choice as Home's Music tab: web's cinematic layout on System theme phones.
  const cinematic = useCinematicPhone();
  return (
    <View className="bg-theme-background" style={styles.screen}>
      <ScreenHeader title={t("nav.music")} icon="audio" />
      <View style={styles.screen}>
        {cinematic ? <ImmersiveMusic active={focused} /> : <MusicFeed active={focused} page />}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
});
