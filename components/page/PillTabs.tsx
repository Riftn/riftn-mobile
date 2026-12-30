import { immersiveTabOffset } from "../../libs/immersiveTabs";
import React, { useCallback, useLayoutEffect, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, View, type LayoutChangeEvent, type ScrollView } from "react-native";
import { Image } from "expo-image";
import Reanimated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { useAppTheme } from "../../context/ThemeContext";
import { themeIconUrl } from "../../theme/icons";
import { FEED_PILL_RADIUS, FeedPillIndicator } from "../ui/FeedPillSurface";
import { PILL_ROW_HEIGHT as ROW_HEIGHT, SCROLLER_TABS_HEIGHT } from "./pillMetrics";
import { useOpenPage } from "./openPage";
import { formatCount } from "../../libs/format-count";
import { CHIP_FADE, FadeEdgeRow } from "../ui/FadeEdgeRow";
import type { PageTab } from "./PageKit";

/** Home's indicator: 35pt tall, 95% of its tab. */
const INDICATOR_HEIGHT = 35;
const INDICATOR_SIDE_GAP = 0.025;
/** Home's tab slide (web: transform 0.4s cubic-bezier(0.16, 1, 0.3, 1)). */
const SLIDE = { duration: 400, easing: Easing.bezier(0.16, 1, 0.3, 1) } as const;

/** Space each side of a word tab on the open page; its underline stops there. */
const OPEN_TAB_PAD = 10;


type Box = { x: number; w: number };

/**
 * A page's tabs inside its header pill, drawn like the home feed's tabs: plain
 * icons with the glass tile sliding under the lit one. Tabs that all have an
 * icon show the icon only (the name is still read out); others show their
 * name. When they do not fit they scroll sideways.
 */
export default function PillTabs<T extends string>({
  tabs,
  value,
  onChange,
  beforeTabs,
}: {
  tabs: PageTab<T>[];
  value: T;
  onChange: (id: T) => void;
  beforeTabs?: React.ReactNode;
}) {
  const { theme, skin } = useAppTheme();
  const immersive = theme === "immersive" && !skin;
  const scroller = theme === "scroller";
  const open = useOpenPage();
  const on = scroller ? "#FFFFFF" : skin ? skin.tabIconActive : "#FFFFFF";
  const off = scroller ? "#A7A7AE" : skin ? skin.tabIcon : immersive ? "#D4D4D4" : open ? "#A1A1AA" : "#808089";
  // Scroller names its tabs: words with one line under the open one.
  const iconOnly = !immersive && (scroller ? tabs.every((tab) => !tab.label) : tabs.every((tab) => tab.icon != null && !(open && tab.label)));
  // Named tabs are words on the open page, so an icon beside one is dropped.
  const wordsOnly = open && !iconOnly;

  const boxes = useRef(new Map<string, Box>());
  const [ready, setReady] = useState(false);
  const x = useSharedValue(0);
  const w = useSharedValue(0);
  const placed = useRef(false);
  const scrollRef = useRef<ScrollView>(null);
  const beforeWidth = useRef(0);
  const viewportWidth = useRef(0);

  const place = useCallback((animate: boolean) => {
    const box = boxes.current.get(value);
    if (!box) return;
    const gap = open ? OPEN_TAB_PAD : box.w * INDICATOR_SIDE_GAP;
    const nx = box.x + gap;
    const nw = Math.max(0, box.w - gap * 2);
    if (animate && placed.current) {
      x.value = withTiming(nx, SLIDE);
      w.value = withTiming(nw, SLIDE);
    } else {
      x.value = nx;
      w.value = nw;
    }
    placed.current = true;
    setReady(true);
    // Leave a glimpse of the previous tab only when the selected one still fits.
    const offset = immersiveTabOffset(beforeWidth.current, box.x, box.w, viewportWidth.current);
    scrollRef.current?.scrollTo({ x: offset, animated: animate });
  }, [value, x, w, open]);

  useLayoutEffect(() => { place(true); }, [place]);

  const onTabLayout = useCallback((id: string, e: LayoutChangeEvent) => {
    const { x: bx, width } = e.nativeEvent.layout;
    boxes.current.set(id, { x: bx, w: width });
    if (id === value) place(false);
  }, [value, place]);

  const indicator = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }], width: w.value }));

  return (
    <FadeEdgeRow
      scrollRef={scrollRef}
      onRowWidth={(width) => {
        viewportWidth.current = width;
        place(false);
      }}
      // Named tabs that run past the pill dissolve at its side, like the website's.
      fadeWidth={iconOnly ? undefined : CHIP_FADE}
      style={[styles.scroll, scroller && styles.scrollerHeight]}
      contentContainerStyle={styles.row}
      accessibilityRole="tablist"
    >
      {beforeTabs ? (
        <View style={styles.before} onLayout={(e) => {
          beforeWidth.current = e.nativeEvent.layout.width;
          if (immersive) place(false);
        }}>
          {beforeTabs}
        </View>
      ) : null}
      <View style={[styles.tabs, scroller && styles.scrollerHeight]}>
        {ready ? (
          <Reanimated.View pointerEvents="none" style={[styles.indicator, scroller && styles.scrollerIndicator, indicator]}>
            {scroller ? (
              <View style={[styles.scrollerLine, { backgroundColor: skin?.tabIconActive ?? on }]} />
            ) : open ? <View style={styles.underline} /> : immersive ? (
              <View style={[StyleSheet.absoluteFill, { borderRadius: 9, backgroundColor: "#383838" }]} />
            ) : <FeedPillIndicator />}
          </Reanimated.View>
        ) : null}
        {tabs.map((tab) => {
          const active = tab.id === value;
          const ink = active ? on : off;
          const uri = typeof tab.icon === "string" ? themeIconUrl(theme, tab.icon) : undefined;
          return (
            <Pressable
              key={tab.id}
              onPress={() => onChange(tab.id)}
              onLayout={(e) => onTabLayout(tab.id, e)}
              hitSlop={immersive ? { top: 4, bottom: 4 } : undefined}
              accessibilityRole="tab"
              accessibilityLabel={tab.label || undefined}
              accessibilityState={{ selected: active }}
              style={({ pressed }) => [
                styles.tab,
                iconOnly ? styles.iconTab : open ? styles.openTab : styles.textTab,
                scroller && styles.scrollerTab,
                // Lit the moment it is the open one, not when the finger lifts.
                { opacity: pressed && !active ? 0.6 : 1 },
              ]}
            >
              {(scroller && !iconOnly) || (wordsOnly && tab.label) ? null : typeof tab.icon === "string" ? (
                uri ? <Image source={{ uri }} style={styles.art} contentFit="contain" cachePolicy="memory-disk" /> : null
              ) : typeof tab.icon === "function" ? (
                tab.icon(ink)
              ) : (
                tab.icon ?? null
              )}
              {iconOnly ? null : (
                <Text numberOfLines={1} style={[styles.label, scroller && styles.scrollerLabel, { color: ink, fontWeight: scroller && active ? "700" : "600" }]}>
                  {tab.label}
                </Text>
              )}
              {typeof tab.count === "number" && tab.count > 0 ? (
                <Text style={[styles.count, { color: ink }]}>{formatCount(tab.count)}</Text>
              ) : null}
            </Pressable>
          );
        })}
      </View>
    </FadeEdgeRow>
  );
}

const styles = StyleSheet.create({
  scroll: { flexGrow: 1, height: ROW_HEIGHT },
  row: { flexGrow: 1, alignItems: "center" },
  before: { flexDirection: "row", alignItems: "center", gap: 2, marginRight: 2 },
  tabs: { flexGrow: 1, flexDirection: "row", alignItems: "center", height: ROW_HEIGHT },
  indicator: {
    position: "absolute",
    left: 0,
    top: (ROW_HEIGHT - INDICATOR_HEIGHT) / 2,
    height: INDICATOR_HEIGHT,
    borderRadius: FEED_PILL_RADIUS,
  },
  scrollerHeight: { height: SCROLLER_TABS_HEIGHT },
  scrollerIndicator: { top: SCROLLER_TABS_HEIGHT - 2, height: 2, borderRadius: 0 },
  scrollerLine: { flex: 1 },
  scrollerTab: { height: SCROLLER_TABS_HEIGHT, paddingHorizontal: 14, borderRadius: 0 },
  scrollerLabel: { fontSize: 14.5 },
  tab: {
    height: ROW_HEIGHT,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
    borderRadius: FEED_PILL_RADIUS,
  },
  iconTab: { flexGrow: 1, minWidth: 40, paddingHorizontal: 8 },
  textTab: { flexGrow: 1, paddingHorizontal: 12 },
  openTab: { paddingHorizontal: OPEN_TAB_PAD, borderRadius: 0 },
  underline: { position: "absolute", left: 0, right: 0, bottom: 0, height: 2, backgroundColor: "#FFFFFF" },
  art: { width: 18, height: 18 },
  label: { fontSize: 14, letterSpacing: 0.1 },
  count: { fontSize: 12, fontWeight: "700", fontVariant: ["tabular-nums"] },
});
