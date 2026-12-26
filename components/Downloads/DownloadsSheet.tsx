import React, { useEffect } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { Image } from "expo-image";
import { useTranslation } from "react-i18next";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Animated, { Easing, runOnJS, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from "react-native-reanimated";
import Icon from "../ui/Icon";
import { SheetGlassFill } from "../ui/SheetGlass";
import SheetBackdrop, { useSheetBackdrop } from "../ui/SheetBackdrop";
import { SHEET_GLASS_FILL } from "../../theme/sheetGlass";
import { MOTION } from "../../theme/motion";
import { useSheetClosed } from "../../hooks/useSheetClosed";
import type { DownloadItem } from "../../context/VideoDownloadContext";

const MB = 1_000_000;
const FAILED_RED = "#EF4444";
// Written for the dark theme: System Light's colour pass turns these around.
const INK = "#F9FBFF";
const MUTED = "rgba(249,251,255,0.72)";

function megabytes(bytes: number): string {
  const value = bytes / MB;
  return value >= 10 ? String(Math.round(value)) : value.toFixed(1);
}

/** Every save in the queue, with cancel or retry on each. Opened from the download strip. */
export default function DownloadsSheet({ visible, items, onClose, onCancel, onRetry, onDismiss }: {
  visible: boolean;
  items: DownloadItem[];
  onClose: () => void;
  onCancel: (id: string) => void;
  onRetry: (id: string) => void;
  onDismiss: (id: string) => void;
}) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const reduceMotion = useReducedMotion();
  const backdrop = useSheetBackdrop(visible);
  const [closed, setClosed] = useSheetClosed(visible);
  const travel = Math.min(height * 0.7, 520);
  const offset = useSharedValue(travel);
  const shade = useSharedValue(0);

  useEffect(() => {
    if (visible) {
      setClosed(false);
      offset.value = reduceMotion ? 0 : withTiming(0, { duration: MOTION.open, easing: Easing.out(Easing.cubic) });
      shade.value = reduceMotion ? 1 : withTiming(1, { duration: MOTION.backdropIn });
    } else {
      const done = () => setClosed(true);
      if (reduceMotion) { offset.value = travel; shade.value = 0; done(); return; }
      offset.value = withTiming(travel, { duration: MOTION.close, easing: Easing.in(Easing.cubic) }, (finished) => {
        if (finished) runOnJS(done)();
      });
      shade.value = withTiming(0, { duration: MOTION.backdropOut });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  const panelStyle = useAnimatedStyle(() => ({ transform: [{ translateY: offset.value }] }));
  const shadeStyle = useAnimatedStyle(() => ({ opacity: shade.value }));

  if (closed) return null;

  const subtitle = (item: DownloadItem) => {
    switch (item.state) {
      case "waiting": return t("downloads.waiting");
      case "preparing": return t("downloads.preparing");
      case "saving": return item.total > 0
        ? t("downloads.size", { received: megabytes(item.received), total: megabytes(item.total) })
        : `${Math.round(item.progress * 100)}%`;
      case "done": return t("downloads.saved");
      case "failed": return t("downloads.failed");
    }
  };

  return (
    <Modal visible transparent animationType="none" statusBarTranslucent onRequestClose={onClose}>
      <Animated.View style={[StyleSheet.absoluteFill, shadeStyle]}>
        <SheetBackdrop backdrop={backdrop} />
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityRole="button" accessibilityLabel={t("downloads.dismiss")} />
      </Animated.View>
      <Animated.View style={[styles.sheet, { maxHeight: travel, paddingBottom: insets.bottom + 12 }, panelStyle]}>
        <SheetGlassFill backdropBlurred={backdrop.blurred} style={[StyleSheet.absoluteFill, styles.glass]} />
        <View style={styles.handleWrap}><View style={styles.handle} /></View>
        <View style={styles.header}>
          <Icon name="Download" size={18} color={INK} />
          <Text style={styles.title}>{t("downloads.title")}</Text>
          <Pressable onPress={onClose} hitSlop={8} accessibilityRole="button" accessibilityLabel={t("downloads.dismiss")}
            style={({ pressed }) => [styles.iconButton, pressed ? styles.pressed : null]}>
            <Icon name="X" size={18} color={MUTED} />
          </Pressable>
        </View>
        <ScrollView contentContainerStyle={styles.list} showsVerticalScrollIndicator={false}>
          {items.map((item) => {
            const failed = item.state === "failed";
            const active = item.state === "waiting" || item.state === "preparing" || item.state === "saving";
            const progress = item.state === "done" ? 1 : item.progress;
            return (
              <View key={item.id} style={styles.row}>
                {item.thumb
                  ? <Image source={{ uri: item.thumb }} style={styles.thumb} contentFit="cover" recyclingKey={item.id} />
                  : <View style={[styles.thumb, styles.thumbBlank]}><Icon name="Download" size={16} color={MUTED} /></View>}
                <View style={styles.body}>
                  <View style={styles.titleRow}>
                    <Text numberOfLines={1} style={styles.rowTitle}>{item.title}</Text>
                    {item.state === "saving" ? <Text style={styles.rowPercent}>{`${Math.round(progress * 100)}%`}</Text> : null}
                  </View>
                  <View style={styles.track}>
                    <View style={[styles.bar, { width: `${Math.round(progress * 100)}%` as `${number}%`, backgroundColor: failed ? FAILED_RED : INK }]} />
                  </View>
                  <Text numberOfLines={1} style={[styles.sub, failed ? { color: FAILED_RED } : null]}>{subtitle(item)}</Text>
                </View>
                {failed ? (
                  <Pressable onPress={() => onRetry(item.id)} hitSlop={6} accessibilityRole="button" accessibilityLabel={t("downloads.retry")}
                    style={({ pressed }) => [styles.iconButton, pressed ? styles.pressed : null]}>
                    <Icon name="RotateCcw" size={16} color={INK} />
                  </Pressable>
                ) : null}
                <Pressable
                  onPress={() => (active ? onCancel(item.id) : onDismiss(item.id))}
                  hitSlop={6}
                  accessibilityRole="button"
                  accessibilityLabel={active ? t("downloads.cancel") : t("downloads.dismiss")}
                  style={({ pressed }) => [styles.iconButton, pressed ? styles.pressed : null]}
                >
                  <Icon name="X" size={16} color={MUTED} />
                </Pressable>
              </View>
            );
          })}
        </ScrollView>
      </Animated.View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  sheet: { position: "absolute", left: 0, right: 0, bottom: 0, borderTopLeftRadius: 16, borderTopRightRadius: 16, overflow: "hidden" },
  glass: { backgroundColor: SHEET_GLASS_FILL, borderTopWidth: 1, borderColor: "rgba(255,255,255,0.06)", borderTopLeftRadius: 16, borderTopRightRadius: 16 },
  handleWrap: { alignItems: "center", paddingVertical: 10 },
  handle: { width: 36, height: 4, borderRadius: 2, backgroundColor: "rgba(255,255,255,0.2)" },
  header: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 16, paddingBottom: 12 },
  title: { flex: 1, color: INK, fontSize: 16, fontWeight: "700" },
  list: { paddingHorizontal: 16, paddingBottom: 8, gap: 12 },
  row: { flexDirection: "row", alignItems: "center", gap: 12 },
  thumb: { width: 48, height: 48, borderRadius: 8, flexShrink: 0 },
  thumbBlank: { alignItems: "center", justifyContent: "center", backgroundColor: "rgba(255,255,255,0.06)" },
  body: { flex: 1, gap: 4 },
  titleRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  rowTitle: { flex: 1, color: INK, fontSize: 14, fontWeight: "600" },
  rowPercent: { color: INK, fontSize: 13, fontWeight: "600", fontVariant: ["tabular-nums"] },
  track: { height: 4, borderRadius: 2, backgroundColor: "rgba(255,255,255,0.12)", overflow: "hidden" },
  bar: { height: 4, borderRadius: 2 },
  sub: { color: MUTED, fontSize: 12 },
  iconButton: { width: 36, height: 36, alignItems: "center", justifyContent: "center", flexShrink: 0 },
  pressed: { opacity: 0.85 },
});
