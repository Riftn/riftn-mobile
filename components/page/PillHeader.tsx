import React, { createContext, useEffect, useRef, useState } from "react";
import { I18nManager, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { useTranslation } from "react-i18next";
import Reanimated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import Icon from "../ui/Icon";
import { useAppTheme } from "../../context/ThemeContext";
import { LIGHT_PILL_SHADOW } from "../ui/FrostedPill";
import { FEED_PILL_RADIUS, FeedPillSurface } from "../ui/FeedPillSurface";
import { PageHeaderContext } from "./PageHeaderContext";
import { useSceneText } from "../../theme/sceneText";
import { PILL_ROW_HEIGHT, SCROLLER_ROW_HEIGHT, SCROLLER_TABS_HEIGHT } from "./pillMetrics";
import { usePillGlide } from "./pillGlide";
import { useOpenPage, useSolidTop } from "./openPage";

/** Same insets as the home feed's pill (FeedNavBar). */
const SIDE_INSET = 8;
const TOP_INSET = 8;
/** The home pill's row, same as phone web: 36pt tall, page icons at 18pt (the
 *  size Home's tab glyphs draw at) and one 14pt semibold line of text. */
export { PILL_ROW_HEIGHT };
export const PILL_LEAD_ICON = 18;
export const PILL_TEXT_SIZE = 14;

const LEAD_SLOT_WIDTH = 40;

/** How far the drawer's material runs up under the pill. The slot clips at
 *  the pill's bottom edge, so only its sides and rounded bottom show. */
const DRAWER_TUCK = 24;
/** Home's new-posts drawer pull (web: spring 420 / 32 / 0.8). */
const DRAWER_SPRING = { stiffness: 420, damping: 36, mass: 0.8 } as const;

/** True while a page's search drawer is out, so a field inside can take focus. */
export const PillDrawerContext = createContext(false);

/** Actions sit in the pill as plain icons, like the home pill's buttons. */
const PILL_ACTION = {
  backgroundColor: "transparent",
  borderWidth: 0,
  width: "auto",
  minWidth: 36,
  paddingHorizontal: 6,
  height: 36,
  borderRadius: 12,
  alignItems: "center",
  justifyContent: "center",
} as const;

/**
 * Pages hand the header their own square buttons. Inside the pill the squares
 * lose their fill so they read as the pill's own buttons (web's IslandAction
 * does the same). Anything without a press handler is drawn as the page made it.
 */
function asPillActions(node: React.ReactNode, bare = false): React.ReactNode {
  return React.Children.map(node, (child) => {
    if (!React.isValidElement(child)) return child;
    const el = child as React.ReactElement<any>;
    if (el.type === React.Fragment || el.type === View) {
      return React.cloneElement(el, undefined, asPillActions(el.props.children, bare));
    }
    // Scroller's row is bare icons: look inside a page's own button group too.
    if (bare && typeof el.props.onPress !== "function" && el.props.style && React.isValidElement(React.Children.toArray(el.props.children)[0])) {
      return React.cloneElement(el, undefined, asPillActions(el.props.children, bare));
    }
    // Any button the page made (a touchable with onPress): keep its press,
    // drop its square fill. Styling wrappers can change the element type, so
    // match on the press handler rather than on TouchableOpacity itself.
    if (typeof el.props.onPress === "function") {
      const style = el.props.style;
      return React.cloneElement(el, {
        className: undefined,
        hitSlop: el.props.hitSlop ?? { top: 4, bottom: 4, left: 2, right: 2 },
        style: typeof style === "function"
          ? (state: unknown) => [style(state), PILL_ACTION]
          : [style, PILL_ACTION],
      }, ...(bare && typeof el.props.children !== "function" ? [bareSquares(el.props.children)] : []));
    }
    return el;
  });
}

/** The square a page drew inside its button, without its fill and edge. */
function bareSquares(node: React.ReactNode): React.ReactNode {
  return React.Children.map(node, (child) => {
    if (!React.isValidElement(child)) return child;
    const el = child as React.ReactElement<any>;
    const size = Number(StyleSheet.flatten(el.props.style)?.width);
    return size >= 28 && size <= 44
      ? React.cloneElement(el, { style: [el.props.style, { backgroundColor: "transparent", borderWidth: 0 }] })
      : el;
  });
}

export interface PillHeaderProps {
  title: string;
  subtitle?: string;
  showBack: boolean;
  onBack: () => void;
  backLabel: string;
  iconUrl?: string;
  searchLead?: boolean;
  leftContent?: React.ReactNode;
  titleAccessory?: React.ReactNode;
  titleBadge?: React.ReactNode;
  rightContent?: React.ReactNode;
  tabs?: React.ReactNode;
  /** Give the title its own line and put the tabs under it, inside the pill. */
  tabsUnderTitle?: boolean;
  /** The pill's one line, in place of the tabs or title (Explore's search). */
  pillLine?: React.ReactNode;
  /** The page opens and shuts the drawer itself; no search button is added. */
  drawerOpen?: boolean;
  /** This header's height with the drawer shut. A page that floats the header
   *  over its list leaves this much room: the drawer slides out over the rows,
   *  which used to jump down after it and leave a gap when it shut. */
  onRestHeight?: (height: number) => void;
  /** Search and filters. They wait behind a search button in the pill and
   *  slide out as a full-width drawer attached under it. */
  children?: React.ReactNode;
  /** No box: a larger title and bare icons straight on the page. */
  plain?: boolean;
  /** The header sits on a sheet that paints its own ground, so it adds none:
   *  its own page colour left a black or white strip over the sheet's grey. */
  onSheet?: boolean;
}

/**
 * A page's header on phones: the home feed's top pill, with the page's own
 * contents inside. The lead slot holds the back arrow or the page's icon; the
 * page's tabs (or its title, when it has none) fill the middle; actions sit at
 * the end. Search and filter rows sit under the pill.
 */
export default function PillHeader({
  title,
  subtitle,
  showBack,
  onBack,
  backLabel,
  iconUrl: pageIcon,
  searchLead,
  leftContent,
  titleAccessory,
  titleBadge,
  rightContent,
  tabs,
  tabsUnderTitle,
  pillLine,
  drawerOpen: drawerOpenProp,
  onRestHeight,
  children,
  plain,
  onSheet,
}: PillHeaderProps) {
  const { t } = useTranslation();
  const { theme, skin, isLight, pageColors } = useAppTheme();
  // Dark System: every page has the big title, with its tabs under it.
  const page = useOpenPage();
  const solidTop = useSolidTop();
  const reducedMotion = useReducedMotion();
  const controlled = drawerOpenProp !== undefined;
  const [drawerOpenState, setDrawerOpen] = useState(false);
  const drawerOpen = controlled ? !!drawerOpenProp : drawerOpenState;
  // The drawer's contents are built on its first opening, then kept, so a
  // typed search survives closing it.
  const [built, setBuilt] = useState(drawerOpen);
  if (drawerOpen && !built) setBuilt(true);
  const hasDrawer = React.Children.toArray(children).length > 0;
  const showSearchButton = hasDrawer && !controlled;
  // Scroller's title is centred between the two sides. Close guesses first, so
  // it does not step sideways once they are measured.
  const [leadWidth, setLeadWidth] = useState(showBack ? 44 : 12);
  const [endWidth, setEndWidth] = useState((showSearchButton ? 38 : 2) + (rightContent ? 36 : 0));

  const drawerHeight = useSharedValue(0);
  const drawerProgress = useSharedValue(drawerOpen ? 1 : 0);
  const firstRun = useRef(true);
  useEffect(() => {
    const to = drawerOpen ? 1 : 0;
    if (firstRun.current || reducedMotion) {
      firstRun.current = false;
      drawerProgress.value = to;
      return;
    }
    drawerProgress.value = drawerOpen ? withSpring(1, DRAWER_SPRING) : withTiming(0, { duration: 200 });
  }, [drawerOpen, reducedMotion, drawerProgress]);
  const { ref, pillStyle, contentStyle } = usePillGlide();
  const media = theme === "scroller" || theme === "immersive";
  // Scroller and Immersive already draw every page's title without a box.
  const open = (!!plain || page) && !media;
  const iconUrl = open ? undefined : pageIcon;
  // Scroller: back, the title in the middle, actions, then the tabs on their
  // own line. A search page keeps its one line.
  const scroller = theme === "scroller";
  const stacked = scroller && !pillLine;
  const bare = media || page;
  // Both media layouts use the shared light pass for their header ink.
  const ink = "#FFFFFF";
  const onScene = useSceneText();
  const softInk = media || open ? ink : skin ? skin.tabIcon : "#A1A1AA";
  const corner = bare ? 0 : skin ? Number(skin.strip.borderRadius ?? FEED_PILL_RADIUS) : FEED_PILL_RADIUS;
  // The light pass turns Scroller's page colour white and the title dark.
  const scrollerFill = isLight && skin ? skin.page : "#000000";
  const pageFill = media ? { backgroundColor: theme === "scroller" ? scrollerFill : "#0f0f0f" } : onSheet ? null : page ? { backgroundColor: pageColors?.background ?? "#000000" } : solidTop ? { backgroundColor: solidTop } : null;
  // The open drawer reaches up behind the pill past its rounded bottom
  // corners, so its top corners hide under the pill's curve and the two meet
  // cleanly instead of leaving a notch at each corner.
  const behind = Math.max(0, corner) + 2;
  const bottomGap = open ? styles.openWrap.paddingBottom : scroller ? 0 : styles.wrap.paddingBottom;
  const slotStyle = useAnimatedStyle(() => {
    const p = Math.max(0, drawerProgress.value);
    return { height: p * drawerHeight.value, marginTop: -behind * Math.min(1, p) };
  });
  const drawerStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: (Math.min(1, drawerProgress.value) - 1) * drawerHeight.value }],
  }));

  // On the open page the title keeps its own line and the tabs sit under it.
  const tabsBelow = (page || (!!tabsUnderTitle && !scroller)) && !pillLine && !!tabs;

  return (
    <Reanimated.View ref={ref as any} style={[styles.wrap, scroller && styles.scrollerWrap, open && styles.openWrap, page && styles.pageWrap, pageFill, pillStyle]}>
      <View
        testID="page-header-row"
        onLayout={onRestHeight ? ({ nativeEvent: { layout } }) => onRestHeight(layout.y + layout.height + bottomGap) : undefined}
        style={[
          styles.pill,
          media || open ? { borderRadius: 0 } : skin ? { borderRadius: corner } : isLight ? LIGHT_PILL_SHADOW : null,
        ]}
      >
        {!open && !media && <FeedPillSurface />}
        <PageHeaderContext.Provider value>
          <Reanimated.View style={[styles.row, scroller && styles.scrollerRow, open && styles.openRow, contentStyle]}>
            {stacked ? <View style={styles.side} onLayout={(e) => setLeadWidth(Math.round(e.nativeEvent.layout.width))}>{showBack ? (
              <TouchableOpacity
                onPress={onBack}
                style={styles.scrollerLead}
                hitSlop={{ top: 4, bottom: 4, left: 8, right: 4 }}
                accessibilityRole="button"
                accessibilityLabel={backLabel}
              >
                <View style={I18nManager.isRTL ? { transform: [{ scaleX: -1 }] } : undefined}>
                  <Icon name="ArrowLeft" size={22} color={softInk} strokeWidth={1.8} />
                </View>
              </TouchableOpacity>
            ) : <View style={styles.leadGap} />}
              {leftContent ? <View style={styles.leftContent}>{leftContent}</View> : null}
            </View> : showBack ? (
              <TouchableOpacity
                onPress={onBack}
                style={styles.lead}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 4 }}
                accessibilityRole="button"
                accessibilityLabel={backLabel}
              >
                <View style={I18nManager.isRTL ? { transform: [{ scaleX: -1 }] } : undefined}>
                  <Icon name="ArrowLeft" size={media || open ? 22 : 16} color={softInk} strokeWidth={1.8} />
                </View>
              </TouchableOpacity>
            ) : searchLead ? (
              <View style={styles.lead}>
                <Icon name="Search" size={19} color={ink} strokeWidth={2} />
              </View>
            ) : iconUrl ? (
              <View style={styles.lead}>
                <Image source={{ uri: iconUrl }} style={styles.icon} contentFit="contain" cachePolicy="memory-disk" />
              </View>
            ) : (
              <View style={page ? styles.pageLeadGap : styles.leadGap} />
            )}
            {leftContent && !stacked ? <View style={styles.leftContent}>{leftContent}</View> : null}
            {stacked ? (
              <View style={styles.middle}>
                {/* The narrower side is made up here, so the title sits in the
                    middle of the screen; a long title takes this room first. */}
                <View style={[styles.balance, { width: Math.max(0, endWidth - leadWidth) }]} />
                <View style={styles.titles}>
                  <View style={styles.titleLine}>
                    <Text numberOfLines={1} accessibilityRole="header" style={[styles.scrollerTitle, { color: ink }]}>{title}</Text>
                    {titleBadge ?? null}
                    {titleAccessory ? <View style={{ marginLeft: 6 }}>{titleAccessory}</View> : null}
                  </View>
                  {subtitle ? <Text numberOfLines={1} style={styles.scrollerSubtitle}>{subtitle}</Text> : null}
                </View>
                <View style={[styles.balance, { width: Math.max(0, leadWidth - endWidth) }]} />
              </View>
            ) : pillLine ? (
              <View style={styles.line} accessibilityLabel={title}>
                {pillLine}
              </View>
            ) : tabs && !tabsBelow ? (
              <View style={styles.tabs} accessibilityLabel={title}>
                {tabs}
              </View>
            ) : (
              <View style={styles.titleBox}>
                {/* One line only: a page's subtitle is read out, not drawn. */}
                <View style={styles.titleLine} accessibilityHint={subtitle || undefined}>
                  <Text numberOfLines={1} adjustsFontSizeToFit={page} minimumFontScale={0.8} accessibilityRole="header" style={[styles.title, theme === "immersive" && !skin && { fontSize: 16, lineHeight: 20 }, open && styles.openTitle, page && styles.pageTitle, { color: ink }, open && onScene]}>
                    {title}
                  </Text>
                  {titleBadge ?? null}
                  {titleAccessory ? <View style={{ marginLeft: 8 }}>{titleAccessory}</View> : null}
                </View>
              </View>
            )}
            {rightContent || showSearchButton || stacked ? (
              <View
                style={[styles.actions, stacked && styles.side, stacked && styles.sideEnd]}
                onLayout={stacked ? (e) => setEndWidth(Math.round(e.nativeEvent.layout.width)) : undefined}
              >
                {rightContent ? asPillActions(rightContent, stacked || plain) : null}
                {showSearchButton ? (
                  <TouchableOpacity
                    testID="pill-search-button"
                    onPress={() => setDrawerOpen((shown) => !shown)}
                    style={PILL_ACTION}
                    hitSlop={4}
                    accessibilityRole="button"
                    accessibilityLabel={drawerOpen ? t("copy.55656b5e434f", "Close search") : t("common.search", "Search")}
                    accessibilityState={{ expanded: drawerOpen }}
                  >
                    <Icon name={drawerOpen ? "X" : "Search"} size={scroller ? 21 : page ? 20 : 16} color={drawerOpen ? ink : softInk} strokeWidth={1.8} />
                  </TouchableOpacity>
                ) : null}
              </View>
            ) : null}
          </Reanimated.View>
          {stacked && tabs ? <Reanimated.View style={[styles.scrollerTabs, contentStyle]}>{tabs}</Reanimated.View> : null}
          {tabsBelow ? (
            <Reanimated.View style={[styles.pageTabs, !page && styles.pillTabs, contentStyle]} accessibilityLabel={title}>
              {tabs}
            </Reanimated.View>
          ) : null}
        </PageHeaderContext.Provider>
      </View>
      {hasDrawer ? (
        // The search pulls out from under the pill as one full-width drawer in
        // the pill's material, like Home's new-posts drawer. The slot clips at
        // the pill's bottom edge; the drawer's top runs up under it.
        <Reanimated.View
          testID="pill-search-drawer"
          style={[styles.drawerSlot, slotStyle]}
          pointerEvents={drawerOpen ? "box-none" : "none"}
          accessibilityElementsHidden={!drawerOpen}
          importantForAccessibility={drawerOpen ? "auto" : "no-hide-descendants"}
        >
          <Reanimated.View
            style={[styles.drawer, drawerStyle]}
            onLayout={(e) => { drawerHeight.value = e.nativeEvent.layout.height; }}
          >
            <View pointerEvents="none" style={[styles.drawerMaterial, { borderBottomLeftRadius: corner, borderBottomRightRadius: corner }]}>
              {bare ? <View style={[StyleSheet.absoluteFill, pageFill]} /> : <FeedPillSurface />}
              {!bare && <LinearGradient
                colors={isLight && !skin ? ["rgba(0,0,0,0.10)", "rgba(0,0,0,0)"] : ["rgba(0,0,0,0.45)", "rgba(0,0,0,0)"]}
                style={[styles.drawerShade, { top: DRAWER_TUCK + behind }]}
              />}
            </View>
            {built ? (
              <PageHeaderContext.Provider value>
                <PillDrawerContext.Provider value={drawerOpen}>
                  <View style={[styles.drawerBody, { paddingTop: 8 + behind }]}>{children}</View>
                </PillDrawerContext.Provider>
              </PageHeaderContext.Provider>
            ) : null}
          </Reanimated.View>
        </Reanimated.View>
      ) : null}
    </Reanimated.View>
  );
}

const styles = StyleSheet.create({
  wrap: { paddingHorizontal: SIDE_INSET, paddingTop: TOP_INSET, paddingBottom: 6, zIndex: 20 },
  pill: { borderRadius: FEED_PILL_RADIUS, overflow: "hidden", zIndex: 2 },
  row: { flexDirection: "row", alignItems: "center", height: PILL_ROW_HEIGHT },
  scrollerWrap: { paddingHorizontal: 0, paddingTop: 0, paddingBottom: 0 },
  openWrap: { paddingHorizontal: 4, paddingTop: 4, paddingBottom: 4 },
  openRow: { height: 44 },
  openTitle: { fontSize: 18, lineHeight: 24, fontWeight: "700", letterSpacing: -0.4 },
  scrollerRow: { height: SCROLLER_ROW_HEIGHT, paddingHorizontal: 4 },
  scrollerLead: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  scrollerTabs: { height: SCROLLER_TABS_HEIGHT, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: "rgba(255,255,255,0.14)" },
  side: { flexShrink: 0, flexDirection: "row", alignItems: "center" },
  sideEnd: { justifyContent: "flex-end", marginLeft: 0, gap: 4 },
  middle: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", justifyContent: "center" },
  balance: { flexShrink: 1000 },
  titles: { flexGrow: 1, flexShrink: 1, minWidth: 0, alignItems: "center", paddingHorizontal: 4 },
  scrollerTitle: { flexShrink: 1, fontSize: 17, lineHeight: 21, fontWeight: "700", letterSpacing: -0.2 },
  scrollerSubtitle: { fontSize: 12, lineHeight: 16, color: "#A7A7AE" },
  pageWrap: { paddingHorizontal: SIDE_INSET },
  pageLeadGap: { width: 8 },
  pageTitle: { fontSize: 24, lineHeight: 30 },
  // A tab's own 10 of room: this puts its first word under the title.
  pageTabs: { height: PILL_ROW_HEIGHT, marginStart: -2 },
  pillTabs: { marginHorizontal: 4, marginStart: 4, marginBottom: 4 },
  lead: { width: LEAD_SLOT_WIDTH, height: PILL_ROW_HEIGHT, alignItems: "center", justifyContent: "center" },
  leadGap: { width: 12 },
  icon: { width: PILL_LEAD_ICON, height: PILL_LEAD_ICON },
  leftContent: { marginRight: 8 },
  tabs: { flex: 1, minWidth: 0 },
  titleBox: { flex: 1, minWidth: 0, paddingRight: 8 },
  titleLine: { flexDirection: "row", alignItems: "center" },
  title: { flexShrink: 1, fontSize: PILL_TEXT_SIZE, fontWeight: "600", letterSpacing: 0.1 },
  line: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center" },
  actions: { flexDirection: "row", alignItems: "center", gap: 2, paddingRight: 2, marginLeft: 4 },
  drawerSlot: { overflow: "hidden", zIndex: 1 },
  drawer: { position: "absolute", left: 0, right: 0, top: 0 },
  drawerMaterial: { position: "absolute", left: 0, right: 0, bottom: 0, top: -DRAWER_TUCK, overflow: "hidden" },
  drawerShade: { position: "absolute", left: 0, right: 0, top: DRAWER_TUCK, height: 14 },
  drawerBody: { paddingHorizontal: 8, paddingTop: 8, paddingBottom: 8, gap: 8 },
});
