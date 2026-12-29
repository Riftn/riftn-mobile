import React, { useEffect, useState } from "react";
import { Linking, Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { Image } from "expo-image";
import { useTranslation } from "react-i18next";
import Animated, {
  Easing,
  FadeInDown,
  FadeOutUp,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import NavPillSurface from "../ui/NavPillSurface";
import Icon from "../ui/Icon";
import { glowLine } from "../ui/glow";
import { useAppTheme } from "../../context/ThemeContext";
import { useVideoDownloads, type DownloadItem } from "../../context/VideoDownloadContext";
import { homeHeaderY, homePillBottom } from "../../libs/homeChromeMetrics";
import { KeepDarkScope } from "../../libs/jsx/tone";
import { MOTION } from "../../theme/motion";
import DownloadsSheet from "./DownloadsSheet";

/** The strip's height: the phone top pill's row. */
export const DOWNLOAD_BAR_HEIGHT = 36;
const SIDE_INSET = 8;
const RADIUS = 12;
/** Space between the tab pill's bottom edge and the strip. */
const GAP_BELOW_PILL = 6;
/** Before Home has measured its header: status row + tab pill. */
const FALLBACK_TOP = 104;
const FAILED_RED = "#EF4444";

const ENTER = FadeInDown.duration(MOTION.open).easing(Easing.out(Easing.cubic));
const EXIT = FadeOutUp.duration(MOTION.close).easing(Easing.in(Easing.cubic));

type Mode =
  | { kind: "single"; item: DownloadItem }
  | { kind: "many"; count: number; left: number; progress: number }
  | { kind: "failed"; failed: DownloadItem[]; progress: number }
  | { kind: "done" };

function modeOf(items: DownloadItem[]): Mode | null {
  if (items.length === 0) return null;
  const active = items.filter((item) => item.state === "waiting" || item.state === "preparing" || item.state === "saving");
  if (active.length > 0) {
    if (items.length === 1) return { kind: "single", item: items[0] };
    const progress = items.reduce((sum, item) => sum + (item.state === "done" ? 1 : item.state === "failed" ? 0 : item.progress), 0) / items.length;
    return { kind: "many", count: items.length, left: active.length, progress };
  }
  const failed = items.filter((item) => item.state === "failed");
  if (failed.length > 0) return { kind: "failed", failed, progress: Math.max(0.15, failed[0].progress) };
  return { kind: "done" };
}

const percent = (value: number) => `${Math.round(Math.max(0, Math.min(1, value)) * 100)}%`;

/** Opens the photo library where it can be reached without native code. */
const canOpenPhotos = Platform.OS === "ios";
function openPhotos() {
  void Linking.openURL("photos-redirect://").catch(() => undefined);
}

/**
 * The download strip: a 36pt glass bar right under Home's tab pill that shows
 * video saves in progress, mounted once above the navigator. A soft accent
 * fill grows behind the words with the progress, over a 2pt accent line.
 * Several saves fold into one line that opens the full list. It never takes
 * taps outside itself, and follows the header when it hides on scroll.
 */
export default function DownloadBar() {
  const { items, cancel, retry, dismiss } = useVideoDownloads();
  const { t } = useTranslation();
  const { isLight, isMinimal, skin, accent } = useAppTheme();
  const reduceMotion = useReducedMotion();
  const [sheetOpen, setSheetOpen] = useState(false);
  const mode = modeOf(items);

  const fill = useSharedValue(0);
  const target = !mode ? 0 : mode.kind === "single" ? (mode.item.state === "saving" ? mode.item.progress : 0)
    : mode.kind === "many" ? mode.progress : mode.kind === "failed" ? mode.progress : 1;
  useEffect(() => {
    fill.value = reduceMotion ? target : withTiming(target, { duration: MOTION.quick, easing: Easing.out(Easing.cubic) });
  }, [fill, target, reduceMotion]);

  useEffect(() => {
    if (items.length === 0) setSheetOpen(false);
  }, [items.length]);

  const placement = useAnimatedStyle(() => {
    const pill = homePillBottom.value;
    const base = pill > 0 ? pill + GAP_BELOW_PILL : FALLBACK_TOP;
    return { transform: [{ translateY: Math.max(SIDE_INSET, base + homeHeaderY.value) }] };
  });
  const fillStyle = useAnimatedStyle(() => ({ width: `${fill.value * 100}%` as `${number}%` }));

  const failed = mode?.kind === "failed";
  const lightFrost = isLight && !skin && !isMinimal;
  const accentRgb = `${accent[0]},${accent[1]},${accent[2]}`;
  const accentColor = failed ? FAILED_RED : lightFrost ? "#111114" : skin ? `rgb(${accentRgb})` : "#FFFFFF";
  const fillColor = failed
    ? (lightFrost ? "rgba(239,68,68,0.12)" : "rgba(239,68,68,0.2)")
    : lightFrost ? "rgba(17,17,20,0.10)" : skin ? `rgba(${accentRgb},0.16)` : "rgba(255,255,255,0.16)";
  const ink = lightFrost ? "#0B0B0D" : "#FFFFFF";
  const quiet = lightFrost
    ? { backgroundColor: "rgba(11,11,13,0.05)", borderColor: "rgba(11,11,13,0.10)" }
    : { backgroundColor: "rgba(255,255,255,0.06)", borderColor: "rgba(255,255,255,0.14)" };
  const radius = skin?.square || isMinimal ? 0 : RADIUS;
  const line = !lightFrost && skin && !failed ? glowLine(accentColor, 6) : { backgroundColor: accentColor };

  const openSheet = () => setSheetOpen(true);
  const iconButton = (name: "X" | "ChevronDown", label: string, onPress: () => void) => (
    <Pressable onPress={onPress} hitSlop={6} accessibilityRole="button" accessibilityLabel={label}
      style={({ pressed }) => [styles.iconButton, pressed ? styles.pressed : null]}>
      <Icon name={name} size={16} color={ink} />
    </Pressable>
  );
  const quietButton = (label: string, onPress: () => void, icon?: "RotateCcw") => (
    <Pressable onPress={onPress} hitSlop={4} accessibilityRole="button" accessibilityLabel={label}
      style={({ pressed }) => [styles.quietPress, pressed ? styles.pressed : null]}>
      {/* The fill sits on an inner view so the control pass leaves it alone. */}
      <View style={[styles.quiet, quiet]}>
        {icon ? <Icon name={icon} size={14} color={ink} /> : null}
        <Text style={[styles.quietLabel, { color: ink }]}>{label}</Text>
      </View>
    </Pressable>
  );

  let content: React.ReactNode = null;
  if (mode?.kind === "single") {
    const { item } = mode;
    const label = item.state === "saving"
      ? t("downloads.saving", { title: item.title })
      : t("downloads.preparingTitle", { title: item.title });
    content = <>
      {item.thumb
        ? <Image source={{ uri: item.thumb }} style={styles.thumb} contentFit="cover" recyclingKey={item.id} />
        : <Icon name="Download" size={16} color={ink} />}
      <Text numberOfLines={1} style={[styles.label, { color: ink }]}>{label}</Text>
      {item.state === "saving" ? <Text style={[styles.percent, { color: ink }]}>{percent(item.progress)}</Text> : null}
      {iconButton("X", t("downloads.cancel"), () => cancel(item.id))}
    </>;
  } else if (mode?.kind === "many") {
    content = <>
      <Icon name="Download" size={16} color={ink} />
      <Text numberOfLines={1} style={[styles.label, { color: ink }]}>{t("downloads.savingMany", { count: mode.count, left: mode.left })}</Text>
      <Text style={[styles.percent, { color: ink }]}>{percent(mode.progress)}</Text>
      {iconButton("ChevronDown", t("downloads.showAll"), openSheet)}
    </>;
  } else if (mode?.kind === "failed") {
    const many = mode.failed.length > 1;
    content = <>
      <Icon name="CircleAlert" size={16} color={FAILED_RED} />
      <Text numberOfLines={1} style={[styles.label, { color: ink }]}>
        {many ? t("downloads.failedMany", { count: mode.failed.length }) : t("downloads.failed")}
      </Text>
      {quietButton(t("downloads.retry"), () => { for (const item of mode.failed) retry(item.id); }, "RotateCcw")}
      {iconButton("X", t("downloads.dismiss"), () => { for (const item of mode.failed) dismiss(item.id); })}
    </>;
  } else if (mode?.kind === "done") {
    content = <>
      <Icon name="Check" size={16} color={ink} />
      <Text numberOfLines={1} style={[styles.label, { color: ink }]}>{t("downloads.saved")}</Text>
      {canOpenPhotos ? quietButton(t("downloads.open"), openPhotos) : null}
    </>;
  }

  const strip = mode ? (
    <Animated.View key="download-strip" entering={ENTER} exiting={EXIT} style={[styles.strip, { borderRadius: radius }]}>
      <NavPillSurface borderRadius={radius} />
      <Animated.View pointerEvents="none" style={[styles.fill, { backgroundColor: fillColor }, fillStyle]} />
      <Animated.View pointerEvents="none" style={[styles.line, line, fillStyle]} />
      <Pressable
        onPress={items.length > 1 ? openSheet : undefined}
        disabled={items.length <= 1}
        accessibilityRole={items.length > 1 ? "button" : undefined}
        accessibilityLabel={items.length > 1 ? t("downloads.showAll") : undefined}
        style={[styles.row, mode.kind === "single" && mode.item.thumb ? styles.rowWithThumb : null]}
      >
        {content}
      </Pressable>
    </Animated.View>
  ) : null;

  return (
    <>
      <Animated.View pointerEvents="box-none" style={[styles.host, placement]}>
        {lightFrost ? <KeepDarkScope>{strip}</KeepDarkScope> : strip}
      </Animated.View>
      <DownloadsSheet
        visible={sheetOpen && items.length > 0}
        items={items}
        onClose={() => setSheetOpen(false)}
        onCancel={cancel}
        onRetry={retry}
        onDismiss={dismiss}
      />
    </>
  );
}

const styles = StyleSheet.create({
  host: { position: "absolute", top: 0, left: 0, right: 0, zIndex: 50, paddingHorizontal: SIDE_INSET },
  strip: { height: DOWNLOAD_BAR_HEIGHT, overflow: "hidden" },
  fill: { position: "absolute", left: 0, top: 0, bottom: 0 },
  line: { position: "absolute", left: 0, bottom: 0, height: 2 },
  row: { flex: 1, flexDirection: "row", alignItems: "center", gap: 8, paddingLeft: 12, paddingRight: 6 },
  rowWithThumb: { paddingLeft: 6 },
  thumb: { width: 24, height: 24, borderRadius: 6, flexShrink: 0 },
  label: { flex: 1, fontSize: 13, fontWeight: "600" },
  percent: { fontSize: 13, fontWeight: "600", fontVariant: ["tabular-nums"], flexShrink: 0 },
  iconButton: { width: 28, height: 28, alignItems: "center", justifyContent: "center", flexShrink: 0 },
  quietPress: { flexShrink: 0 },
  quiet: { height: 26, flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 10, borderRadius: 8, borderWidth: StyleSheet.hairlineWidth * 2 },
  quietLabel: { fontSize: 13, fontWeight: "600" },
  pressed: { opacity: 0.85 },
});
