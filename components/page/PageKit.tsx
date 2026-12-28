/**
 * Page kit
 * ========
 * The app half of the web's page kit (dehubweb src/components/app/page-kit).
 * Every screen builds on these so pages match the home feed:
 *
 * - ScreenHeader  (components/ScreenHeader) is the floating title island.
 * - PageTabs      squared 10pt tab chips.
 * - PageSection   one block of content: a rounded card on the canvas themes,
 *                 full width between hairlines on System and minimal, like
 *                 the home feed's posts.
 * - PageEmpty     the standard empty / error / signed-out state.
 * - KitButton     the main call to action: white on System, the theme colour
 *                 on the canvas themes.
 */

import React from "react";
import { Pressable, StyleSheet, Text, View, type ScrollView, type StyleProp, type ViewStyle } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { Image } from "expo-image";
import { CHIP_FADE, FadeEdgeRow } from "../ui/FadeEdgeRow";
import { useAppTheme } from "../../context/ThemeContext";
import { pickedInk } from "../../theme/colors";
import { MINIMAL_HAIRLINE } from "../../theme/minimal";
import { themeIconUrl } from "../../theme/icons";
import { PageHeaderContext } from './PageHeaderContext';
import { OnPageContext, OnPaneContext, useFlatPage, useOpenPage } from './openPage';
import { useTabPick } from './useTabPick';
import { CardFrost, useCardFrost, type FrostPlacer } from "../theme/CardFrost";

import { formatCount } from '../../libs/format-count';
import { asHeading } from '../../libs/heading';
type Rgb = [number, number, number];

const HAIRLINE = "rgba(255,255,255,0.08)";
/** Whether a fill lets the page through. A solid key keeps its colour and needs no blur behind it. */
const seeThrough = (fill: unknown) => typeof fill === "string" && Number(/^rgba\([^)]*,\s*([\d.]+)\s*\)$/.exec(fill)?.[1] ?? 1) < 0.9;

export function useKitColors() {
  const app = useAppTheme() as ReturnType<typeof useAppTheme> & { accent?: Rgb };
  const flat = useFlatPage();
  const immersive = app.theme === "immersive" && !app.skin;
  const accent = app.accent;
  const themed = !flat && !!accent;
  return {
    flat,
    immersive,
    scroller: app.theme === "scroller",
    isMinimal: app.isMinimal,
    hairline: app.isMinimal ? MINIMAL_HAIRLINE : HAIRLINE,
    chipBg: immersive ? "#292929" : app.theme === "scroller" ? "#262628" : app.isMinimal ? "transparent" : "rgba(255,255,255,0.07)",
    chipInk: immersive ? "#F1F1F1" : "rgba(255,255,255,0.72)",
    activeBg: themed ? `rgb(${accent![0]},${accent![1]},${accent![2]})` : "#FFFFFF",
    activeInk: themed ? pickedInk(app.theme) : "#0B0B0C",
    card: app.colors?.card ?? "#18181B",
    cardMaterial: app.skin?.card,
    page: app.skin?.page,
    primaryMaterial: app.skin?.centre,
    primaryInk: app.skin?.centreIcon ?? '#0B0B0C',
  };
}

/** A theme artwork key (theme/icons.ts), drawn in the active theme's style. */
export function ThemeIcon({ icon, size = 28, style }: { icon: string; size?: number; style?: StyleProp<ViewStyle> }) {
  const { theme } = useAppTheme();
  const uri = themeIconUrl(theme, icon);
  if (!uri) return null;
  // Kept in memory too: read from disk each time, a page's icons came in a beat after its words.
  return <Image source={{ uri }} style={[{ width: size, height: size }, style as object]} contentFit="contain" cachePolicy="memory-disk" />;
}

export interface PageTab<T extends string = string> {
  id: T;
  label: string;
  /** Theme artwork key, a node, or a node drawn in the chip's ink. */
  icon?: string | React.ReactNode | ((ink: string) => React.ReactNode);
  count?: number;
}

export function PageTabs<T extends string>({
  tabs,
  value: chosen,
  onChange: choose,
  size = "md",
  style,
  beforeTabs,
  iconOnly,
  scrollRef,
  wrap,
}: {
  tabs: PageTab<NoInfer<T>>[];
  value: T;
  onChange: (id: NoInfer<T>) => void;
  size?: "sm" | "md";
  style?: StyleProp<ViewStyle>;
  /** Leading controls on the same row, before the category tabs. */
  beforeTabs?: React.ReactNode;
  /** Icon chips that share the row's width, like web's Explore island. The
   *  label is still read out to screen readers. */
  iconOnly?: boolean;
  /** The row's scroller, for a screen that pages it with its own arrows. */
  scrollRef?: React.Ref<ScrollView>;
  /** Every chip in view: further rows instead of scrolling sideways. */
  wrap?: boolean;
}) {
  const c = useKitColors();
  const open = useOpenPage();
  const [value, onChange] = useTabPick<T>(chosen, choose);
  // Straight on a painted scene the chips carry the pane's own fill: the light
  // wash they have on a panel leaves the words on the picture.
  const onPane = React.useContext(OnPaneContext);
  const onScene = !onPane && !c.flat && !c.scroller ? c.cardMaterial : undefined;
  const chipFrosted = useCardFrost() && !!onScene;
  const chipBg = chipFrosted ? "transparent" : onScene?.backgroundColor ?? c.chipBg;
  const inHeader = React.useContext(PageHeaderContext);
  const height = size === "sm" ? 30 : 34;
  // Scroller: the page's own tabs are words over a line; a smaller row beside
  // them (sort, dates) is 34pt pills with the open one filled.
  const pills = c.scroller && size === "sm";
  const chipPad = pills ? 14 : size === "sm" ? 10 : 13;
  // On the open page the line is exactly as wide as the word.
  const lineInset = open ? chipPad : 8;
  // And its first word starts where the page's rows do, not a chip's padding further in.
  const openStart = open && !iconOnly && !beforeTabs ? -chipPad : 0;
  if (inHeader) {
    // Inside a header pill the tabs are drawn like the home feed's. Loaded on
    // first use so the kit's other pieces stay light.
    const PillTabs = (require("./PillTabs") as typeof import("./PillTabs")).default;
    return <PillTabs tabs={tabs} value={value} onChange={onChange} beforeTabs={beforeTabs} />;
  }
  const chips = (
    <>
      {beforeTabs}
      {tabs.map((tab, index) => {
        const active = tab.id === value;
        const ink = open ? (active ? "#FFFFFF" : "#A1A1AA") : pills ? (active ? c.primaryInk : "#FFFFFF") : c.scroller ? (active ? "#FFFFFF" : "#A7A7AE") : active ? c.activeInk : c.chipInk;
        return (
          <React.Fragment key={tab.id}>
            {/* The inner view keeps theme material separate from the pressable. */}
            <Pressable
              onPress={() => onChange(tab.id)}
              hitSlop={c.immersive ? { top: 4, bottom: 4 } : undefined}
              accessibilityRole="tab"
              accessibilityLabel={iconOnly ? tab.label : undefined}
              accessibilityState={{ selected: active }}
              style={({ pressed }) => ({ opacity: pressed ? 0.8 : 1, ...(iconOnly ? { flexGrow: 1 } : null), ...(index === 0 && openStart && !wrap ? { marginStart: openStart } : null) })}
            >
              <View
                style={[
                  styles.chip,
                  {
                    ...(c.immersive ? { minHeight: 36, paddingVertical: 6 } : pills ? { height: 34, borderRadius: 8 } : c.scroller ? { minHeight: 42, paddingVertical: 6, borderRadius: 0 } : { height }),
                    paddingHorizontal: chipPad,
                    backgroundColor: pills ? (active ? (c.primaryMaterial?.backgroundColor ?? "#FFFFFF") : c.chipBg) : c.scroller || open ? "transparent" : active ? c.activeBg : chipBg,
                    borderWidth: c.isMinimal && !active ? 1 : 0,
                    borderColor: c.hairline,
                  },
                  iconOnly && styles.iconChip,
                ]}
              >
                {chipFrosted && !active ? <CardFrost page radius={10} tint={onScene?.backgroundColor} /> : null}
                {((c.scroller && !pills) || open) && active && <View pointerEvents="none" style={[styles.chipLine, open && iconOnly ? styles.iconLine : { left: lineInset, right: lineInset }, { backgroundColor: ink }]} />}
                {typeof tab.icon === "string" ? <ThemeIcon icon={tab.icon} size={16} /> : typeof tab.icon === "function" ? tab.icon(ink) : tab.icon ?? null}
                {iconOnly ? null : (
                  <Text style={[styles.chipLabel, { fontSize: c.scroller ? (pills ? 14 : 14.5) : c.immersive ? 14 : size === "sm" ? 12 : 13, color: ink }]}>
                    {tab.label}
                  </Text>
                )}
                {typeof tab.count === "number" ? (
                  <Text style={[styles.chipLabel, { opacity: 0.8, fontSize: 12, color: ink }]}>{formatCount(tab.count)}</Text>
                ) : null}
              </View>
            </Pressable>
          </React.Fragment>
        );
      })}
    </>
  );
  if (wrap) {
    return <View style={[styles.tabsRow, openStart ? [styles.openRow, { marginStart: openStart }] : null, { flexWrap: "wrap" }, style]} accessibilityRole="tablist">{chips}</View>;
  }
  return (
    <FadeEdgeRow
      scrollRef={scrollRef}
      fadeWidth={iconOnly ? undefined : CHIP_FADE}
      style={inHeader ? { height, flexGrow: 0 } : undefined}
      contentContainerStyle={[styles.tabsRow, openStart ? styles.openRow : null, style as object, inHeader ? { paddingHorizontal: 0, paddingVertical: 0, paddingTop: 0, paddingBottom: 0 } : undefined, iconOnly ? { flexGrow: 1 } : undefined]}
      accessibilityRole="tablist"
    >
      {chips}
    </FadeEdgeRow>
  );
}

export function PageSection({
  title,
  eyebrow,
  action,
  children,
  flush,
  rows,
  style,
}: {
  title?: string;
  eyebrow?: string;
  action?: React.ReactNode;
  children?: React.ReactNode;
  /** No inner padding (lists that draw their own rows edge to edge). */
  flush?: boolean;
  /** Ends in rows that bring their own room below: without this the section had almost twice as much at the bottom as at the top. */
  rows?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const c = useKitColors();
  // Canvas themes: the blurred wallpaper behind the card, like a feed bento,
  // instead of its tint over the sharp moving scene.
  const flat = c.flat;
  const frosted = useCardFrost() && !flat && !!c.cardMaterial;
  const frost = React.useRef<FrostPlacer>(null);
  const frame: ViewStyle = flat
    ? { backgroundColor: 'transparent', borderRadius: 0, marginHorizontal: 0, marginBottom: 0, borderWidth: 0, borderBottomWidth: 1, borderBottomColor: c.hairline, paddingVertical: flush ? 0 : 18, paddingHorizontal: flush ? 0 : 16 }
    : { backgroundColor: c.card, borderRadius: 12, marginHorizontal: 8, marginBottom: 10, padding: flush ? 0 : 16, overflow: "hidden" };
  // Scroller: a plain rounded card, 12pt from the sides and from the next one.
  const scrollerCard: ViewStyle | false = c.scroller && { borderRadius: 16, marginHorizontal: 12, marginBottom: 12, padding: flush ? 0 : 14 };
  const end = rows && !flush && !flat ? { paddingBottom: 4 } : null;
  return (
    <View onLayout={frosted ? () => frost.current?.place() : undefined} style={flat ? [style as object, frame, end] : [frame, style as object, c.cardMaterial, frosted && { backgroundColor: 'transparent' }, scrollerCard, end]}>
      {frosted ? <CardFrost page placer={frost} radius={Number(c.cardMaterial?.borderRadius ?? 12)} tint={c.cardMaterial?.backgroundColor} /> : null}
      {title || eyebrow || action ? (
        <View style={[styles.sectionHead, c.immersive && { flexWrap: "wrap" }, flush && { paddingHorizontal: 16, paddingTop: 16 }]}>
          <View style={{ flexShrink: 1 }}>
            {eyebrow ? <Text style={[styles.eyebrow, c.immersive && { fontSize: 12, color: c.chipInk }]}>{eyebrow}</Text> : null}
            {title ? <Text numberOfLines={c.immersive ? 2 : 1} className="text-theme-neutrals-100" style={[styles.sectionTitle, c.immersive && styles.heading]}>{title}</Text> : null}
          </View>
          <OnPageContext.Provider value>{action ?? null}</OnPageContext.Provider>
        </View>
      ) : null}
      <OnPageContext.Provider value><OnPaneContext.Provider value>{children}</OnPaneContext.Provider></OnPageContext.Provider>
    </View>
  );
}

/**
 * One row of a long list. Over a painted scene the rows join into one pane, so
 * no name sits straight on the scenery; on the open page it adds nothing.
 */
export function PaneRow({ first, last, children }: { first: boolean; last: boolean; children?: React.ReactNode }) {
  const c = useKitColors();
  const pane = c.flat ? undefined : c.cardMaterial;
  const frosted = useCardFrost() && !!pane;
  const frost = React.useRef<FrostPlacer>(null);
  if (!pane) return <>{children}</>;
  const radius = Number(pane.borderRadius ?? 12);
  return (
    <View
      onLayout={frosted ? () => frost.current?.place() : undefined}
      style={{
        marginHorizontal: 8,
        overflow: "hidden",
        backgroundColor: frosted ? "transparent" : pane.backgroundColor,
        borderColor: pane.borderColor,
        borderLeftWidth: pane.borderWidth,
        borderRightWidth: pane.borderWidth,
        borderTopWidth: first ? pane.borderWidth : 0,
        borderBottomWidth: last ? pane.borderWidth : 0,
        borderTopLeftRadius: first ? radius : 0,
        borderTopRightRadius: first ? radius : 0,
        borderBottomLeftRadius: last ? radius : 0,
        borderBottomRightRadius: last ? radius : 0,
        // The same gap as between two sections, for whatever follows the list.
        marginBottom: last ? 10 : 0,
      }}
    >
      {frosted ? <CardFrost page placer={frost} radius={0} tint={pane.backgroundColor} /> : null}
      <OnPaneContext.Provider value>{children}</OnPaneContext.Provider>
    </View>
  );
}

/**
 * Any block that draws its own words: a pane over a painted scene, nothing on
 * the open page. `pinned` is for tabs and sort words that stay under the title
 * while rows pass behind them: tighter, and the rows don't show through.
 * `gutter` is the side padding of the list it sits in, so the pane lines up
 * with the others, its words the usual 12 in from its edge. `edge` is for rows that
 * bring their own side padding. `openStyle` counts on the open page only.
 */
export function ScenePane({ style, openStyle, pinned, edge, rows, gutter = 0, children }: { /** Ends in rows with their own room below, like PageSection's. */ rows?: boolean; style?: StyleProp<ViewStyle>; openStyle?: StyleProp<ViewStyle>; pinned?: boolean; edge?: boolean; gutter?: number; children?: React.ReactNode }) {
  const c = useKitColors();
  const pane = c.flat ? undefined : c.cardMaterial;
  const frosted = useCardFrost() && !!pane;
  const frost = React.useRef<FrostPlacer>(null);
  if (!pane) return <View style={openStyle ? [style, openStyle] : style}>{children}</View>;
  // Glass and Lava Lamp have no frost to lay under it: their own page colour
  // is, or the names of the rows going past stand among the tabs.
  const backed = pinned && !frosted && !!c.page;
  return (
    <View onLayout={frosted ? () => frost.current?.place() : undefined} style={[style, pinned ? styles.pinned : styles.pane, edge && { paddingHorizontal: 0 }, rows && { paddingBottom: 4 }, gutter > 0 && { marginHorizontal: 8 - gutter, paddingHorizontal: 12 }, pane, frosted && { backgroundColor: "transparent" }, backed && { backgroundColor: c.page }]}>
      {backed ? <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: pane.backgroundColor }]} /> : null}
      {frosted ? <CardFrost page placer={frost} radius={Number(pane.borderRadius ?? 12)} tint={pane.backgroundColor} /> : null}
      <OnPaneContext.Provider value>{children}</OnPaneContext.Provider>
    </View>
  );
}

/**
 * The picked chip of a hand made row over a painted scene: the accent fill
 * KitButton gives it. Null on the open page, which keeps its own look.
 */
export function usePickedChip(): { box: ViewStyle; word: { color: string } } | null {
  const c = useKitColors();
  if (c.flat || c.scroller) return null;
  return { box: { backgroundColor: c.activeBg, borderColor: c.activeBg }, word: { color: c.activeInk } };
}

/**
 * Side gap of a field, a picture or a row of chips that stands among the panes:
 * their edge over a painted scene, the words' line on the open page.
 */
export function useSideGap(): number {
  return useKitColors().flat ? 16 : 8;
}

/**
 * Side padding of a page whose panes pull back out of it (`gutter={12}`): their
 * own 12 over a painted scene, the title's line on the open page.
 */
export function useGutter(): number {
  return useKitColors().flat ? 16 : 12;
}

/**
 * Room between a page's header and its first pane: over a painted scene as much
 * as between two panes, whatever the page left there. The open page keeps its own.
 */
export function usePageTop(open = 0): number {
  return useKitColors().flat ? open : 4;
}

export { useFlatPage };
export { SceneGlass, useTileGlass, useTilePane } from "./tileGlass";

export function PageEmpty({
  icon,
  title,
  body,
  action,
  gutter,
}: {
  icon?: string | React.ReactNode;
  title: string;
  body?: string;
  action?: React.ReactNode;
  /** Side padding of the list it sits in, so its pane is as wide as the others. */
  gutter?: number;
}) {
  const { immersive, flat, cardMaterial } = useKitColors();
  const onPane = React.useContext(OnPaneContext);
  const onGlass = !flat && !!cardMaterial && !onPane;
  const empty = (
    <View style={[styles.empty, onGlass && styles.emptyOnGlass]}>
      {typeof icon === "string" ? <ThemeIcon icon={icon} size={56} style={{ marginBottom: 16 }} /> : icon ?? null}
      <Text className="text-theme-neutrals-100" style={[styles.emptyTitle, immersive && styles.heading]}>{asHeading(title)}</Text>
      {body ? <Text className="text-theme-neutrals-400" style={[styles.emptyBody, immersive && { fontSize: 14, lineHeight: 20 }]}>{body}</Text> : null}
      {action ? <View style={{ marginTop: 20 }}><OnPageContext.Provider value>{action}</OnPageContext.Provider></View> : null}
    </View>
  );
  // Straight on a painted scene the words were lost in it.
  return onGlass ? <ScenePane style={styles.emptyPane} gutter={gutter}>{empty}</ScenePane> : empty;
}

export function KitButton({
  label,
  onPress,
  selected,
  variant = selected === false ? "quiet" : "primary",
  disabled,
  icon,
  gradient,
  style,
  fit,
  danger,
}: {
  label: string;
  onPress?: () => void;
  variant?: "primary" | "quiet";
  /** For one choice in a set: the picked one is filled, or underlined where buttons are bare words. */
  selected?: boolean;
  disabled?: boolean;
  icon?: React.ReactNode;
  gradient?: readonly [string, string];
  style?: StyleProp<ViewStyle>;
  /** Keep a long label inside the button: it shrinks to two lines and the button grows, instead of spilling over its neighbours. */
  fit?: boolean;
  /** Deletes, leaves or gives up: its word is red. */
  danger?: boolean;
}) {
  const c = useKitColors();
  const primary = variant === "primary";
  const openPage = useOpenPage();
  // On the open page a side button is its word (or icon and word), not a block. The main one is solid.
  const bare = React.useContext(OnPageContext) && openPage && !gradient && (!primary || selected !== undefined);
  // Scene themes give every button one glass, so the picked one takes the accent.
  const picked = selected && !bare && !gradient && !c.scroller && !!c.primaryMaterial;
  // Over a painted backdrop a faded button vanishes: keep the block, dim the word.
  const heldFill = disabled && !bare && !gradient ? c.cardMaterial : undefined;
  // Straight on a painted scene: the glass of the panes around it, not the sharp picture.
  const onPane = React.useContext(OnPaneContext);
  const glass = heldFill ?? c.primaryMaterial;
  const frosted = useCardFrost() && !onPane && !c.flat && !c.scroller && !bare && !gradient && !picked && seeThrough(glass?.backgroundColor);
  const radius = c.scroller ? 22 : c.isMinimal || c.cardMaterial?.borderRadius === 0 || (bare && selected !== undefined) ? 0 : 10;
  const ink = danger ? '#F87171' : picked ? c.activeInk : gradient || (c.scroller && !primary) ? '#FFFFFF' : bare ? (primary ? '#FFFFFF' : '#A1A1AA') : c.primaryMaterial ? c.primaryInk : primary ? '#0B0B0C' : '#FFFFFF';
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled, selected }}
      style={({ pressed }) => [{ opacity: disabled && !heldFill ? 0.45 : pressed ? 0.85 : 1 }, style as object]}
    >
      <View
        style={[
          styles.button,
          bare ? [styles.bareButton, selected !== undefined && { borderBottomWidth: 2, borderBottomColor: selected ? ink : 'transparent' }] : primary
            ? c.primaryMaterial ?? { backgroundColor: '#FFFFFF' }
            : { backgroundColor: c.chipBg, borderWidth: 1, borderColor: c.hairline },
          !c.flat && (!c.scroller || primary) && c.primaryMaterial,
          picked && { backgroundColor: c.activeBg },
          heldFill,
          (c.scroller || c.immersive) && { height: undefined, minHeight: 44, paddingVertical: 9 },
          fit && { height: undefined, minHeight: c.scroller || c.immersive ? 44 : 42, paddingVertical: 6, paddingHorizontal: 10 },
          // An underline on round corners curls up at its ends.
          { borderRadius: radius },
          frosted && { backgroundColor: 'transparent' },
        ]}
      >
        {frosted ? <CardFrost page radius={radius} tint={glass?.backgroundColor} /> : null}
        {gradient && <LinearGradient pointerEvents="none" colors={gradient} start={{ x: 0, y: 0.5 }} end={{ x: 1, y: 0.5 }} style={[StyleSheet.absoluteFill, { borderRadius: 10 }]} />}
        {/* Icons come drawn for the solid white button; the word's colour is the one that reads on this theme's. */}
        {React.isValidElement<{ color?: string }>(icon) ? React.cloneElement(icon, { color: ink }) : icon ?? null}
        <Text numberOfLines={fit ? 2 : undefined} style={[styles.buttonLabel, (c.scroller || c.immersive || fit) && { flexShrink: 1, textAlign: "center" }, { color: ink }, heldFill && { color: '#FFFFFF', opacity: 0.6 }]}>{label}</Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  tabsRow: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 12, paddingVertical: 6 },
  openRow: { paddingHorizontal: 16 },
  chip: { flexDirection: "row", alignItems: "center", gap: 6, borderRadius: 10 },
  chipLabel: { fontWeight: "600" },
  iconChip: { justifyContent: "center", minWidth: 44 },
  chipLine: { position: "absolute", bottom: 0, height: 2 },
  // Icon chips stretch across the row, so their line keeps to the icon.
  iconLine: { left: "50%", width: 20, marginLeft: -10 },
  sectionHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12, marginBottom: 12 },
  eyebrow: { fontSize: 12, fontWeight: "600", color: "rgba(255,255,255,0.55)" },
  heading: { fontSize: 18, lineHeight: 23 },
  sectionTitle: { fontSize: 15, fontWeight: "600" },
  pane: { marginHorizontal: 8, marginBottom: 10, paddingVertical: 12, paddingHorizontal: 4, overflow: "hidden" },
  pinned: { marginHorizontal: 8, marginTop: 6, marginBottom: 8, paddingVertical: 6, overflow: "hidden" },
  emptyPane: { marginTop: 4, minWidth: 260 },
  emptyOnGlass: { paddingVertical: 32 },
  empty: { alignItems: "center", paddingHorizontal: 24, paddingVertical: 56 },
  emptyTitle: { fontSize: 15, fontWeight: "600", textAlign: "center" },
  emptyBody: { fontSize: 13, lineHeight: 19, marginTop: 6, textAlign: "center", maxWidth: 300 },
  button: { height: 42, borderRadius: 10, paddingHorizontal: 18, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 },
  bareButton: { height: undefined, minHeight: 44, paddingHorizontal: 8, backgroundColor: "transparent" },
  buttonLabel: { fontSize: 14, fontWeight: "600" },
});

export { HAIRLINE as PAGE_HAIRLINE };
