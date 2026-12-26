import React, { createContext, useContext, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { Image } from "expo-image";
import { Gesture } from "react-native-gesture-handler";
import { runOnJS, useAnimatedReaction, type SharedValue } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";
import { usePagerGestureRef } from "../../context/PagerGestureContext";
import { useAppTheme } from "../../context/ThemeContext";
import { selectCreateBackground, selectTodayBackground, setTodayBarHidden, stepTodayBackground, todayBackgrounds } from "../../libs/today-bar";
import { setActivityBarHidden, useActivityShelfPreferences } from "../../libs/activity-shelf-preferences";
import { useLaunchMotionStarted } from "../../libs/bootReveal";
import { isLowEndDevice } from "../../libs/deviceTier";
import { isFeedScrolling, subscribeFeedScrollStart, subscribeFeedSettled } from "../../libs/scrollActivity";
import { useDataSaver } from "../../hooks/useDataSaver";
import { useFeedPlaybackAllowed } from "../../libs/visualActivity";
import { useMusicMotion } from "../Home/useMusicMotion";
import Icon from "../ui/Icon";
import { SheetGlassFill } from "../ui/SheetGlass";
import SheetBackdrop, { useSheetBackdrop } from "../ui/SheetBackdrop";
import { SHEET_GLASS_FILL } from "../../theme/sheetGlass";

// Only the active, uncovered feed supplies its existing UI-thread scroll offset.
export const TodayBarScroll = createContext<SharedValue<number> | null>(null);

function Preview({ index, thumbnail = false }: { index: number; thumbnail?: boolean }) {
  const background = todayBackgrounds[index];
  return (
    <Image accessible={false} style={StyleSheet.absoluteFill} source={thumbnail ? background.tile() : background.poster()}
      recyclingKey={background.id} contentFit="cover" allowDownscaling={false} transition={0} />
  );
}

function subscribeToScroll(listener: () => void) {
  const offStart = subscribeFeedScrollStart(listener);
  const offEnd = subscribeFeedSettled(listener);
  return () => { offStart(); offEnd(); };
}

type Artwork = { index: number; icon: boolean };

function SettledLoop({ index, icon }: Artwork) {
  const { width, scale } = useWindowDimensions();
  const [ready, setReady] = useState(false);
  // Swiping through several looks, flinging the list or opening a menu cancels this mount.
  useEffect(() => {
    const timer = setTimeout(() => setReady(true), 500);
    return () => clearTimeout(timer);
  }, []);
  if (!ready) return null;
  const id = todayBackgrounds[index].id;
  // Cover both dimensions of the 48pt bar, even on a narrow, high-density display.
  const pixels = Math.ceil(Math.max(width, 364) * scale);
  const variant = icon ? "icon" : pixels <= 1092 ? "3x" : pixels <= 1456 ? "4x" : null;
  const path = variant ? `v3/${id}-${variant}.webp` : `v2/${id}.webp?rev=3`;
  return <Image accessible={false} style={StyleSheet.absoluteFill} source={{ uri: "https://riftn.com/today-bar/" + path }}
    contentFit="cover" cachePolicy="disk" priority="low" allowDownscaling={false} transition={0} />;
}

function IdleMotion({ index, icon }: Artwork) {
  const scrolling = useSyncExternalStore(subscribeToScroll, isFeedScrolling);
  return scrolling ? null : <SettledLoop key={index} index={index} icon={icon} />;
}

function Motion({ index, icon, offset }: Artwork & { offset: SharedValue<number> }) {
  const { reduced, foreground } = useMusicMotion();
  const { liteMode } = useDataSaver();
  const allowed = useFeedPlaybackAllowed();
  const [nearTop, setNearTop] = useState(false);
  useAnimatedReaction(
    () => offset.value < 64,
    (visible, previous) => { if (visible !== previous) runOnJS(setNearTop)(visible); },
    [offset],
  );
  if (!nearTop || !allowed || !foreground || reduced || liteMode) return null;
  return <IdleMotion index={index} icon={icon} />;
}

export const TodayBarArtwork = React.memo(function TodayBarArtwork({ paused, index, icon = false }: {
  paused: boolean; index: number; icon?: boolean;
}) {
  const offset = useContext(TodayBarScroll);
  const launched = useLaunchMotionStarted();
  return (
    <View pointerEvents="none" style={styles.clip}>
      <Preview index={index} thumbnail={icon} />
      {offset && launched && !paused && !isLowEndDevice() && <Motion index={index} icon={icon} offset={offset} />}
      {icon && <View style={styles.iconShade} />}
    </View>
  );
});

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

export function TodayBarPicker({ onClose, index, icon = false }: { onClose: () => void; index: number; icon?: boolean }) {
  const { t } = useTranslation();
  const { isLight } = useAppTheme();
  const ink = isLight ? "hsla(240,8%,4%,1)" : "hsla(0,0%,100%,1)";
  const select = icon ? selectCreateBackground : selectTodayBackground;
  const title = icon ? t("stories.backdrop", "Background")
    : index < 0 ? t("stories.ask.prompt", "What's on today?") : t("stories.ask.appearance", "Bar background");
  const { hidden: activityHidden } = useActivityShelfPreferences();
  const insets = useSafeAreaInsets();
  const backdrop = useSheetBackdrop(true);
  return (
    <Modal visible transparent animationType="fade" statusBarTranslucent navigationBarTranslucent onRequestClose={onClose}>
      <SheetBackdrop backdrop={backdrop} />
      <Pressable style={{ flex: 1 }} onPress={onClose} />
      <View style={[styles.sheet, { paddingBottom: insets.bottom + 8 }]}>
        <SheetGlassFill allThemes backdropBlurred={backdrop.blurred} style={[StyleSheet.absoluteFill, { backgroundColor: SHEET_GLASS_FILL }]} />
        <View style={styles.header}>
          <Text style={[styles.title, { color: ink }]}>{title}</Text>
          <Pressable accessibilityRole="button" accessibilityLabel={t("common.close", "Close")} hitSlop={10} onPress={onClose}>
            <Icon name="X" size={20} color={ink} />
          </Pressable>
        </View>
        {(icon || index >= 0) && (
          <ScrollView contentContainerStyle={styles.options} showsVerticalScrollIndicator={false}>
            <Pressable accessibilityRole="button" accessibilityState={{ selected: index < 0 }} style={[styles.option, { backgroundColor: "transparent", borderColor: index < 0 ? ink : "hsla(0,0%,50%,0.4)" }]}
              onPress={() => { select(-1); onClose(); }}>
              <Text style={[styles.label, { color: ink }]}>{t("stories.looks.none", "Original")}</Text>
            </Pressable>
            {todayBackgrounds.map((item, i) => (
              <Pressable key={item.id} accessibilityRole="button" accessibilityState={{ selected: index === i }}
                onPress={() => { select(i); onClose(); }}
                style={[styles.option, index === i && { borderColor: ink }]}>
                <Preview index={i} thumbnail />
                <Text numberOfLines={1} style={styles.label}>{t("stories.ask.backgrounds." + item.id, item.label)}</Text>
                {index === i && <Icon name="Check" size={17} color="hsla(0,0%,100%,1)" />}
              </Pressable>
            ))}
          </ScrollView>
        )}
        <Pressable accessibilityRole="button" style={styles.hide} onPress={() => { onClose(); setActivityBarHidden(!activityHidden); }}>
          <Icon name={activityHidden ? "Eye" : "EyeOff"} size={18} color={ink} />
          <Text style={{ color: ink, fontSize: 15 }}>{activityHidden ? t("stories.activity.showBar", "Show activity bar") : t("stories.activity.hideBar", "Hide activity bar")}</Text>
        </Pressable>
        {!icon && (
          <Pressable accessibilityRole="button" style={styles.hide} onPress={() => { onClose(); setTodayBarHidden(true); }}>
            <Icon name="EyeOff" size={18} color={ink} />
            <Text style={{ color: ink, fontSize: 15 }}>{t("stories.ask.hide", "Hide What’s on today?")}</Text>
          </Pressable>
        )}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  iconShade: { ...StyleSheet.absoluteFillObject, backgroundColor: "rgba(0,0,0,0.26)" },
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
