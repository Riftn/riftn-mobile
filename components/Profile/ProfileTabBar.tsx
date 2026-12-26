import React, { memo, useLayoutEffect, useReducer, useRef, useState } from "react";
import { glowLine } from "../ui/glow";
import { I18nManager, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import Icon, { type IconName } from "../ui/Icon";
import { LinearGradient } from "expo-linear-gradient";
import MaskedView from "@react-native-masked-view/masked-view";
import NavPillSurface from "../ui/NavPillSurface";
import { PINNED_PROFILE_TABS_HEIGHT, PROFILE_TABS_TOP_GAP } from "./useProfileCollapse";
import { formatCompactNumber } from "../../libs/numbers.util";
import { useAppTheme } from "../../context/ThemeContext";
import { minimalTab, minimalTabActive, minimalTabStrip } from "../../theme/minimal";
import { resolveEdgeFadeMask } from "../../libs/edgeFadeMask";
import SkeletonBlock from "../Feed/SkeletonBlock";
import { CF_CARD, CF_RIM, GradientFill, useColourful } from "../DM/ColourfulChat";

export interface ProfileTabItem<Key extends string = string> {
  key: Key;
  label: string;
  icon: IconName;
  count?: number;
}

interface ProfileTabBarProps<Key extends string = string> {
  items: ProfileTabItem<Key>[];
  activeKey: Key;
  onChange: (key: Key) => void;
  pinned?: boolean;
  embedded?: boolean;
  railSelection?: { current: { key: string; x: number } | null };
  /** Called instead of onChange for a tab with nothing in it (count 0). */
  onEmptyPress?: (item: ProfileTabItem<Key>) => void;
  /** The counts that order the tabs are still loading: only the first tab, whose place is fixed, is drawn. */
  settling?: boolean;
}

const TAB_HEIGHT = PINNED_PROFILE_TABS_HEIGHT - 4;
const TAB_WIDTH = 56;
const ICON_BOX = 18;

// How much of its box each tab glyph actually draws, as [width, height]. The
// sets differ: the film strip runs nearly edge to edge while the speech bubble
// leaves a wide margin, so at one size the Videos tab stood a head taller.
const ICON_INK: Partial<Record<IconName, [number, number]>> = {
  House: [0.69, 0.69],
  MessageSquare: [0.69, 0.625],
  Image: [0.69, 0.69],
  Film: [0.69, 0.81],
  Star: [0.8, 0.78],
  Play: [0.64, 0.75],
  Radio: [0.91, 0.69],
  ChartPie: [0.78, 0.78],
  Pin: [0.58, 0.83],
  ListVideo: [0.75, 0.5],
  Blog: [0.75, 0.75],
  ThumbsDown: [0.69, 0.69],
};

/** The size that makes this glyph's drawn shape match the rest of the row. */
function tabIconSize(name: IconName) {
  const ink = ICON_INK[name];
  if (!ink) return ICON_BOX;
  const scale = Math.min(1.12, Math.max(0.8, Math.min(0.82 / ink[0], 0.7 / ink[1])));
  return Math.round(ICON_BOX * scale * 2) / 2;
}

function ProfileTabBarInner<Key extends string>({ items, activeKey, onChange, pinned = false, embedded = false, railSelection, onEmptyPress, settling = false }: ProfileTabBarProps<Key>) {
  const { isMinimal, colors, skin, theme } = useAppTheme();
  const media = theme === "scroller" || theme === "immersive";
  const compact = pinned || embedded;
  // Colourful (Requests 58430b4a): the open row names each tab beside its
  // icon, with a violet-to-pink line under the open one. Tabs then size to
  // their names, so their places are measured instead of worked out.
  const named = useColourful() && !compact;
  const tabPlaces = useRef<Record<string, { x: number; width: number }>>({});
  const scrollRef = useRef<ScrollView>(null);
  const [railWidth, setRailWidth] = useState(0);
  // Where the rail is scrolled to. Only the two edge fades are drawn from it,
  // so it lives in a ref and the bar re-renders when a fade flips, not on
  // every scroll event (that rebuilt every tab about 30 times a second while
  // the rail moved).
  const offsetRef = useRef(0);
  // The new tab's own ScrollView can paint before its first layout event.
  // Seed the initial native offset once, then let gestures move it freely.
  const initialOffset = useRef(media && railSelection?.current?.key === activeKey
    ? { x: railSelection.current.x, y: 0 } : undefined);
  const [, redraw] = useReducer((tick: number) => tick + 1, 0);
  const offset = offsetRef.current;
  // Both bars use the same tab size: the in-profile pill used to squeeze every
  // tab into the screen width, so with a dozen tabs each one shrank to a sliver
  // while the pinned bar kept full-size tabs. Now the open pill scrolls like
  // the pinned bar, and only widens tabs to fill the row when there are few.
  const tabWidth = media ? (theme === "immersive" ? 94 : 64) : !compact && railWidth > 0 && items.length > 0
    ? Math.max(TAB_WIDTH, railWidth / items.length)
    : TAB_WIDTH;
  const namedWidth = named ? items.reduce((sum, item) => sum + (tabPlaces.current[item.key]?.width ?? 0), 0) : 0;
  const contentWidth = named ? namedWidth : items.length * tabWidth;
  const maxOffset = Math.max(0, contentWidth - railWidth);
  const startHidden = offset > 1;
  const endHidden = maxOffset - offset > 1;
  const mask = resolveEdgeFadeMask({
    start: I18nManager.isRTL ? endHidden : startHidden,
    end: I18nManager.isRTL ? startHidden : endHidden,
  }, railWidth);

  useLayoutEffect(() => {
    if (!railWidth) return;
    const index = Math.max(0, items.findIndex(item => item.key === activeKey));
    const place = named ? tabPlaces.current[activeKey] : undefined;
    if (named && !place) return;
    const left = place ? place.x : index * tabWidth;
    const right = place ? place.x + place.width : left + tabWidth;
    // Each kept pane has its own rail. Carry the tapped position to the
    // newly visible copy instead of moving a middle tab to the right edge.
    const selection = media ? railSelection?.current : null;
    const at = selection?.key === activeKey ? Math.min(selection.x, maxOffset) : offsetRef.current;
    const next = left < at ? left : right > at + railWidth ? right - railWidth : at;
    if (Math.abs(next - offsetRef.current) > 0.5) scrollRef.current?.scrollTo({ x: next, animated: false });
    // Re-seat the selection when the row changes width or tab, without
    // pulling it back while the user browses the rail.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeKey, railWidth, items, tabWidth, named, namedWidth, media, maxOffset, railSelection]);

  // Every tab draws in the same full ink: the open one is told apart by its
  // line alone, never by a dimmed grey on the others (owner, 2026-12-19).
  const iconColor = skin ? skin.barIconActive : colors.foreground;
  const press = (item: ProfileTabItem<Key>) => {
    if (onEmptyPress && item.count === 0 && item.key !== activeKey) {
      onEmptyPress(item);
      return;
    }
    onChange(item.key);
  };
  const tabButtons = items.map((item, index) => {
    const focused = item.key === activeKey;
    // The numbers decide which tabs come and in what order: until they are in,
    // each place holds a mark, so the bar never looks like it has one tab.
    if (settling && index > 0) return (
      <View key={item.key} style={[styles.tab, { width: named ? 88 : tabWidth }]}><SkeletonBlock style={named ? styles.waitingName : styles.waiting} /></View>
    );
    if (media) {
      return (
        <TouchableOpacity key={item.key} accessibilityRole="tab" accessibilityLabel={item.label}
          accessibilityState={{ selected: focused }} onPress={() => {
            if (railSelection) railSelection.current = { key: item.key, x: offsetRef.current };
            press(item);
          }}
          style={[styles.tab, { width: tabWidth }]}>
          {theme === "immersive"
            ? <Text style={{ color: "#fff", fontSize: 14, fontWeight: "600" }} numberOfLines={1} adjustsFontSizeToFit>{item.label}</Text>
            : <Icon name={item.key === "home" ? "LayoutGrid" : item.icon} size={22} color="#fff" strokeWidth={2} />}
          {focused && <View pointerEvents="none" style={styles.mediaLine} />}
        </TouchableOpacity>
      );
    }
    if (named) {
      return (
        <TouchableOpacity
          key={item.key}
          accessibilityRole="tab"
          accessibilityLabel={item.label}
          accessibilityState={{ selected: focused }}
          onPress={() => press(item)}
          onLayout={event => {
            const { x, width } = event.nativeEvent.layout;
            const was = tabPlaces.current[item.key];
            tabPlaces.current[item.key] = { x, width };
            if (!was || was.width !== width || was.x !== x) redraw();
          }}
          activeOpacity={0.72}
          style={styles.namedTab}
        >
          {focused && (
            <View pointerEvents="none" style={styles.namedBeam}>
              <LinearGradient colors={["#8B5CFF", "#FF4FA3"]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={styles.namedBeamFill} />
            </View>
          )}
          <Icon name={item.icon} size={16} color="#fff" strokeWidth={2} />
          <Text numberOfLines={1} style={styles.namedLabel}>{item.label}</Text>
          {typeof item.count === "number" ? (
            <Text numberOfLines={1} style={[styles.namedCount, focused && styles.namedCountOn]}>{formatCompactNumber(item.count)}</Text>
          ) : null}
        </TouchableOpacity>
      );
    }
    return (
      <TouchableOpacity
        key={item.key}
        accessibilityRole="tab"
        accessibilityLabel={item.label}
        accessibilityState={{ selected: focused }}
        onPress={() => press(item)}
        activeOpacity={0.72}
        style={[styles.tab, { width: tabWidth }, isMinimal && minimalTab, isMinimal && focused && minimalTabActive]}
      >
        {/* "Beam": a short glowing line under the selected tab, in the tab's
            own ink, instead of a box behind it. Minimal keeps its folder tab. */}
        {focused && !isMinimal && <View pointerEvents="none" style={[styles.beam, glowLine(iconColor)]} />}
        <View style={styles.iconBox}>
          <Icon name={item.icon} size={tabIconSize(item.icon)} color={iconColor} strokeWidth={2} />
        </View>
        <Text numberOfLines={1} style={[styles.count, { color: iconColor }]}>{typeof item.count === "number" ? formatCompactNumber(item.count) : ""}</Text>
      </TouchableOpacity>
    );
  });

  return (
    <View style={[styles.outerWrap, media && { paddingHorizontal: 0, paddingBottom: 0 }, isMinimal && styles.minimalOuterWrap, pinned && styles.pinnedOuterWrap, embedded && styles.embeddedOuterWrap]}>
      <View style={[styles.container, media && { borderRadius: 0 }, isMinimal && styles.minimalContainer, embedded && styles.embeddedContainer]}>
        {named ? (
          <View pointerEvents="none" style={styles.namedSurface}>
            <GradientFill colors={CF_RIM} />
            <View style={styles.namedSurfaceBody}>
              <GradientFill colors={CF_CARD} down />
            </View>
          </View>
        ) : !media && !embedded && <NavPillSurface borderRadius={12} />}
        {/* Hardware rendering on purpose: the Android mask re-applies its
            layer paint on every draw, and a software layer invalidates itself
            when that happens, so the pinned profile bar redrew every frame
            even at rest and dropped about a fifth of the frames on scroll. */}
        <MaskedView
          style={styles.railMask}
          maskElement={
            <LinearGradient
              colors={(mask?.colors ?? ['#000', '#000']) as [string, string, ...string[]]}
              locations={(mask?.locations ?? [0, 1]) as [number, number, ...number[]]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 0 }}
              style={StyleSheet.absoluteFill}
            />
          }
        >
          <ScrollView
            ref={scrollRef}
            contentOffset={initialOffset.current}
            horizontal
            bounces={false}
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.row}
            onLayout={event => setRailWidth(event.nativeEvent.layout.width)}
            onScroll={event => {
              const next = Math.max(0, Math.min(maxOffset, Math.abs(event.nativeEvent.contentOffset.x)));
              const last = offsetRef.current;
              offsetRef.current = next;
              if ((next > 1) !== (last > 1) || (maxOffset - next > 1) !== (maxOffset - last > 1)) redraw();
            }}
            scrollEventThrottle={32}
          >
            {tabButtons}
          </ScrollView>
        </MaskedView>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  waiting: { width: 18, height: 18, borderRadius: 6 },
  waitingName: { width: 64, height: 14, borderRadius: 6 },
  mediaLine: { position: "absolute", bottom: 0, left: 10, right: 10, height: 2, backgroundColor: "#fff" },
  outerWrap: { width: "100%", paddingHorizontal: 8, paddingTop: PROFILE_TABS_TOP_GAP, paddingBottom: 16 },
  pinnedOuterWrap: { paddingTop: 0, paddingBottom: 4 },
  embeddedOuterWrap: { flex: 1, width: undefined, minWidth: 0, paddingHorizontal: 0, paddingTop: 0, paddingBottom: 0 },
  container: { width: "100%", minHeight: TAB_HEIGHT, borderRadius: 12, overflow: 'hidden' },
  embeddedContainer: { backgroundColor: 'transparent' },
  railMask: { width: '100%', height: TAB_HEIGHT },
  row: { flexDirection: 'row', alignItems: 'center' },
  tab: { width: TAB_WIDTH, height: TAB_HEIGHT, alignItems: 'center', justifyContent: 'center', borderRadius: 12 },
  iconBox: { width: ICON_BOX, height: ICON_BOX, alignItems: 'center', justifyContent: 'center' },
  beam: { position: 'absolute', bottom: 2, left: '30%', right: '30%', height: 2, borderRadius: 2 },
  count: { textAlign: 'center', fontSize: 10, lineHeight: 12, marginTop: 1, fontWeight: '500' },
  namedTab: { height: TAB_HEIGHT, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12 },
  namedBeam: { position: 'absolute', bottom: 2, left: 8, right: 8, height: 2, borderRadius: 2, backgroundColor: '#C13FD9', boxShadow: '0px 0px 10px rgba(255,79,163,0.7)' },
  namedBeamFill: { flex: 1, borderRadius: 2 },
  namedSurface: { ...StyleSheet.absoluteFillObject, borderRadius: 12, padding: 1, overflow: 'hidden' },
  namedSurfaceBody: { flex: 1, borderRadius: 11, overflow: 'hidden' },
  namedLabel: { color: '#fff', fontSize: 14, lineHeight: 18, fontWeight: '600' },
  namedCount: { color: '#fff', fontSize: 12, lineHeight: 16, fontWeight: '500' },
  namedCountOn: { color: '#fff' },
  minimalOuterWrap: { paddingHorizontal: 0 },
  minimalContainer: { ...minimalTabStrip, paddingVertical: 0, alignItems: 'flex-end' },
});

export default memo(ProfileTabBarInner) as typeof ProfileTabBarInner;
