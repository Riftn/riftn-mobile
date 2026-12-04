import React, { createContext, useContext, useEffect, useMemo, useState } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { Image } from "expo-image";
import { Gesture } from "react-native-gesture-handler";
import { runOnJS, useAnimatedReaction, type SharedValue } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";
import { usePagerGestureRef } from "../../context/PagerGestureContext";
import { useAppTheme } from "../../context/ThemeContext";
import { selectTodayBackground, setTodayBarHidden, stepTodayBackground, todayBackgrounds, useTodayBackground } from "../../libs/today-bar";
import { useFeedPlaybackAllowed } from "../../libs/visualActivity";
import { useMusicMotion } from "../Home/useMusicMotion";
import Icon from "../ui/Icon";
import { SheetGlassFill } from "../ui/SheetGlass";
import SheetBackdrop, { useSheetBackdrop } from "../ui/SheetBackdrop";
import { SHEET_GLASS_FILL } from "../../theme/sheetGlass";

// Only the active, uncovered feed supplies its existing UI-thread scroll offset.
export const TodayBarScroll = createContext<SharedValue<number> | null>(null);

const previews = require("../../assets/today-bar/previews.webp");

function Preview({ index }: { index: number }) {
  return (
    <View pointerEvents="none" style={styles.clip}>
      <Image source={previews} accessible={false} contentFit="fill"
        style={{ width: "100%", height: `${todayBackgrounds.length * 100}%`, top: `${-index * 100}%` }} />
    </View>
  );
}

function Motion({ index, offset }: { index: number; offset: SharedValue<number> }) {
  const [nearTop, setNearTop] = useState(false);
  const [ready, setReady] = useState(false);
  useAnimatedReaction(
    () => offset.value < 200,
    (visible, previous) => { if (visible !== previous) runOnJS(setNearTop)(visible); },
    [offset],
  );
  // A quick series of swipes reads just the local stills. Fetch only the settled choice.
  useEffect(() => {
    if (!nearTop) return;
    const timer = setTimeout(() => setReady(true), 180);
    return () => clearTimeout(timer);
  }, [nearTop]);
  if (!nearTop || !ready) return null;
  const uri = "https://riftn.com/today-bar/v2/" + todayBackgrounds[index].id + ".webp";
  return <Image accessible={false} style={StyleSheet.absoluteFill} source={{ uri }} contentFit="cover"
    cachePolicy="disk" priority="low" transition={0} />;
}

export function TodayBarArtwork({ paused, index }: { paused: boolean; index: number }) {
  const offset = useContext(TodayBarScroll);
  const { reduced } = useMusicMotion();
  const allowed = useFeedPlaybackAllowed();
  return (
    <View pointerEvents="none" style={styles.clip}>
      <Preview index={index} />
      <Image accessible={false} style={StyleSheet.absoluteFill} contentFit="cover"
        source={{ uri: "https://riftn.com/today-bar/v2/" + todayBackgrounds[index].id + "-still.webp" }}
        cachePolicy="memory-disk" transition={0} recyclingKey={todayBackgrounds[index].id} />
      {offset && !paused && !reduced && allowed && <Motion key={index} index={index} offset={offset} />}
    </View>
  );
}

export function useTodayGestures(onHold: () => void) {
  const pager = usePagerGestureRef();
  return useMemo(() => {
    const pan = Gesture.Pan().maxPointers(1).activeOffsetX([-12, 12]).failOffsetY([-10, 10])
      .runOnJS(true)
      .onEnd(({ translationX: x, translationY: y }, success) => {
        if (success && Math.abs(x) >= 28 && Math.abs(x) > Math.abs(y) * 1.4) {
          stepTodayBackground(x < 0 ? 1 : -1);
        }
      });
    if (pager) pan.blocksExternalGesture(pager);
    const hold = Gesture.LongPress().minDuration(480).maxDistance(10).runOnJS(true).onStart(onHold);
    return Gesture.Race(pan, hold);
  }, [onHold, pager]);
}

export function TodayBarPicker({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const { isLight } = useAppTheme();
  const ink = isLight ? "hsla(240,8%,4%,1)" : "hsla(0,0%,100%,1)";
  const index = useTodayBackground();
  const insets = useSafeAreaInsets();
  const backdrop = useSheetBackdrop(true);
  return (
    <Modal visible transparent animationType="fade" statusBarTranslucent navigationBarTranslucent onRequestClose={onClose}>
      <SheetBackdrop backdrop={backdrop} />
      <Pressable style={{ flex: 1 }} onPress={onClose} />
      <View style={[styles.sheet, { paddingBottom: insets.bottom + 8 }]}>
        <SheetGlassFill allThemes backdropBlurred={backdrop.blurred} style={[StyleSheet.absoluteFill, { backgroundColor: SHEET_GLASS_FILL }]} />
        <View style={styles.header}>
          <Text style={[styles.title, { color: ink }]}>{index < 0 ? t("stories.ask.prompt", "What's on today?") : t("stories.ask.appearance", "Bar background")}</Text>
          <Pressable accessibilityRole="button" accessibilityLabel={t("common.close", "Close")} hitSlop={10} onPress={onClose}>
            <Icon name="X" size={20} color={ink} />
          </Pressable>
        </View>
        {index >= 0 && (
          <ScrollView contentContainerStyle={styles.options} showsVerticalScrollIndicator={false}>
            <Pressable accessibilityRole="button" style={[styles.option, { backgroundColor: "transparent", borderColor: ink }]}
              onPress={() => { selectTodayBackground(-1); onClose(); }}>
              <Text style={[styles.label, { color: ink }]}>{t("stories.looks.none", "Original")}</Text>
            </Pressable>
            {todayBackgrounds.map((item, i) => (
              <Pressable key={item.id} accessibilityRole="button" accessibilityState={{ selected: index === i }}
                onPress={() => { selectTodayBackground(i); onClose(); }}
                style={[styles.option, index === i && { borderColor: ink }]}>
                <Preview index={i} />
                <Text numberOfLines={1} style={styles.label}>{t("stories.ask.backgrounds." + item.id, item.label)}</Text>
                {index === i && <Icon name="Check" size={17} color="hsla(0,0%,100%,1)" />}
              </Pressable>
            ))}
          </ScrollView>
        )}
        <Pressable accessibilityRole="button" style={styles.hide} onPress={() => { onClose(); setTodayBarHidden(true); }}>
          <Icon name="EyeOff" size={18} color={ink} />
          <Text style={{ color: ink, fontSize: 15 }}>{t("stories.ask.hide", "Hide What’s on today?")}</Text>
        </Pressable>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  clip: { ...StyleSheet.absoluteFillObject, overflow: "hidden" },
  sheet: { maxHeight: "80%", borderTopLeftRadius: 16, borderTopRightRadius: 16, overflow: "hidden", paddingHorizontal: 16 },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingVertical: 16 },
  title: { fontSize: 17, fontWeight: "700" },
  options: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", rowGap: 8 },
  option: { flexDirection: "row", width: "49%", height: 48, borderRadius: 12, borderWidth: 1.5, borderColor: "transparent",
    paddingHorizontal: 12, alignItems: "center", overflow: "hidden", backgroundColor: "#101c38" },
  label: { flex: 1, fontSize: 14, fontWeight: "600", color: "hsla(0,0%,100%,1)" },
  hide: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 52 },
});
