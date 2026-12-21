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
import { FEED_PILL_RADIUS, FeedPillBrackets, FeedPillSurface } from "../ui/FeedPillSurface";
import { PageHeaderContext } from "./PageHeaderContext";
import { PILL_ROW_HEIGHT } from "./pillMetrics";
import { usePillGlide } from "./pillGlide";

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
function asPillActions(node: React.ReactNode): React.ReactNode {
  return React.Children.map(node, (child) => {
    if (!React.isValidElement(child)) return child;
    const el = child as React.ReactElement<any>;
    if (el.type === React.Fragment || el.type === View) {
      return React.cloneElement(el, undefined, asPillActions(el.props.children));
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
      });
    }
    return el;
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
  /** The pill's one line, in place of the tabs or title (Explore's search). */
  pillLine?: React.ReactNode;
  /** The page opens and shuts the drawer itself; no search button is added. */
  drawerOpen?: boolean;
  /** Search and filters. They wait behind a search button in the pill and
   *  slide out as a full-width drawer attached under it. */
  children?: React.ReactNode;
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
  iconUrl,
  searchLead,
  leftContent,
  titleAccessory,
  titleBadge,
  rightContent,
  tabs,
  pillLine,
  drawerOpen: drawerOpenProp,
  children,
}: PillHeaderProps) {
  const { t } = useTranslation();
  const { theme, skin, isLight } = useAppTheme();
  const reducedMotion = useReducedMotion();
  const controlled = drawerOpenProp !== undefined;
  const [drawerOpenState, setDrawerOpen] = useState(false);
  const drawerOpen = controlled ? !!drawerOpenProp : drawerOpenState;
  // The drawer's contents are built on its first opening, then kept, so a
  // typed search survives closing it.
  const [built, setBuilt] = useState(drawerOpen);
  if (drawerOpen && !built) setBuilt(true);
  const hasDrawer = !!children;
  const showSearchButton = hasDrawer && !controlled;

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
  // Scroller is written dark like every screen: in Scroller Light the colour
  // pass turns it to ink. Immersive has no colour pass, so it inks itself.
  const ink = theme === "immersive" && isLight ? "#161618" : "#FFFFFF";
  const softInk = media ? ink : skin ? skin.tabIcon : "#A1A1AA";
  const corner = media ? 0 : skin ? Number(skin.strip.borderRadius ?? FEED_PILL_RADIUS) : FEED_PILL_RADIUS;
  // The light pass turns Scroller's page colour white and the title dark.
  const scrollerFill = isLight && skin ? skin.page : "#000000";
  const pageFill = media ? { backgroundColor: theme === "scroller" ? scrollerFill : isLight ? "#FFFFFF" : "#0f0f0f" } : null;
  // The open drawer reaches up behind the pill past its rounded bottom
  // corners, so its top corners hide under the pill's curve and the two meet
  // cleanly instead of leaving a notch at each corner.
  const behind = Math.max(0, corner) + 2;
  const slotStyle = useAnimatedStyle(() => {
    const p = Math.max(0, drawerProgress.value);
    return { height: p * drawerHeight.value, marginTop: -behind * Math.min(1, p) };
  });
  const drawerStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: (Math.min(1, drawerProgress.value) - 1) * drawerHeight.value }],
  }));

  return (
    <Reanimated.View ref={ref as any} style={[styles.wrap, pageFill, pillStyle]}>
      <View
        testID="page-header-row"
        style={[
          styles.pill,
          media ? { borderRadius: 0 } : skin ? { borderRadius: corner } : isLight ? LIGHT_PILL_SHADOW : null,
        ]}
      >
        {!media && <><FeedPillSurface /><FeedPillBrackets /></>}
        <PageHeaderContext.Provider value>
          <Reanimated.View style={[styles.row, contentStyle]}>
            {showBack ? (
              <TouchableOpacity
                onPress={onBack}
                style={styles.lead}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 4 }}
                accessibilityRole="button"
                accessibilityLabel={backLabel}
              >
                <View style={I18nManager.isRTL ? { transform: [{ scaleX: -1 }] } : undefined}>
                  <Icon name="ArrowLeft" size={media ? 22 : 16} color={softInk} strokeWidth={1.8} />
                </View>
              </TouchableOpacity>
            ) : searchLead ? (
              <View style={styles.lead}>
                <Icon name="Search" size={19} color={ink} strokeWidth={2} />
              </View>
            ) : iconUrl ? (
              <View style={styles.lead}>
                <Image source={{ uri: iconUrl }} style={styles.icon} contentFit="contain" cachePolicy="disk" />
              </View>
            ) : (
              <View style={styles.leadGap} />
            )}
            {leftContent ? <View style={styles.leftContent}>{leftContent}</View> : null}
            {pillLine ? (
              <View style={styles.line} accessibilityLabel={title}>
                {pillLine}
              </View>
            ) : tabs ? (
              <View style={styles.tabs} accessibilityLabel={title}>
                {tabs}
              </View>
            ) : (
              <View style={styles.titleBox}>
                {/* One line only: a page's subtitle is read out, not drawn. */}
                <View style={styles.titleLine} accessibilityHint={subtitle || undefined}>
                  <Text numberOfLines={1} accessibilityRole="header" style={[styles.title, theme === "immersive" && !skin && { fontSize: 16, lineHeight: 20 }, { color: ink }]}>
                    {title}
                  </Text>
                  {titleBadge ?? null}
                  {titleAccessory ? <View style={{ marginLeft: 8 }}>{titleAccessory}</View> : null}
                </View>
              </View>
            )}
            {rightContent || showSearchButton ? (
              <View style={styles.actions}>
                {rightContent ? asPillActions(rightContent) : null}
                {showSearchButton ? (
                  <TouchableOpacity
                    testID="pill-search-button"
                    onPress={() => setDrawerOpen((open) => !open)}
                    style={PILL_ACTION}
                    hitSlop={4}
                    accessibilityRole="button"
                    accessibilityLabel={drawerOpen ? t("copy.55656b5e434f", "Close search") : t("common.search", "Search")}
                    accessibilityState={{ expanded: drawerOpen }}
                  >
                    <Icon name={drawerOpen ? "X" : "Search"} size={16} color={drawerOpen ? ink : softInk} strokeWidth={1.8} />
                  </TouchableOpacity>
                ) : null}
              </View>
            ) : null}
          </Reanimated.View>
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
              {media ? <View style={[StyleSheet.absoluteFill, pageFill]} /> : <FeedPillSurface />}
              {!media && <LinearGradient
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
