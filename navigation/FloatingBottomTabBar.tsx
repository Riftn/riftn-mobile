import { haptic } from "../libs/haptics";
import { useUprightWindow } from "../hooks/useUprightWindow";
import { usePerfProbe, perfMark, perfPropsEqual } from "../libs/perfTrace";
import { useTranslation as _useCopy } from 'react-i18next';
import { DIGITAL_PURCHASES_ENABLED } from "../config/storefront";
import React, { memo, startTransition, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Image,
  Animated as NativeAnimated,
  Easing as NativeEasing,
  View,
  Text,
  Pressable,
  StyleSheet,
  Platform,
  InteractionManager,
  type ViewStyle,
} from "react-native";
import NavPillSurface, { NAV_PILL_RADIUS } from "../components/ui/NavPillSurface";
import { LIGHT_BOTTOM_PILL_SHADOW } from "../components/ui/FrostedPill";
import { glowIcon } from "../components/ui/glow";
import { RaisedKeyShade, raisedKey } from "../components/ui/RaisedKey";
import { KeepDarkScope } from "../libs/jsx/tone";
import { isMonoAccent, onAccent } from "../theme/scrollerColors";
import Reanimated, {
  useReducedMotion,
  useSharedValue,
  useAnimatedStyle,
  useAnimatedReaction,
  withTiming,
  withSpring,
  withDelay,
  Easing,
  interpolate,
  runOnJS,
  FadeIn,
  FadeOut,
} from "react-native-reanimated";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import { tabBarDraggedAway } from "../libs/tab-bar-presence";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { BottomTabBarProps } from "@react-navigation/bottom-tabs";
import Icon from "../components/ui/Icon";
import { homeTabEvents } from "../libs/eventBus";
import AssistantNavIcon from '../components/ui/AssistantNavIcon';
import MessagesTabIcon from '../components/common/MessagesTabIcon';
import { XmasHomeIcon, XmasPillDecor, useChristmasDecor } from '../components/Christmas/XmasDecor';
import type { IconName } from "../components/ui/Icon";
import { ScreenNames } from "./ScreenNames";
import { WEBSITE_LINK } from "../config/links";
import { openInApp } from "../libs/links.utils";
import { useTabBarHide } from "../context/TabBarHideContext";
import { useAuthActions, useAuthState, useUser } from "../context/AuthContext";
import { useTotalUnreadMessagesCount } from "../store/dm.store";
import { usePublicChatMenuCount } from "../hooks/usePublicChatUnread";
import { setPublicChatOnBar } from "../libs/publicChatOnBar";
import { storage } from "../libs/storage";
import { mirrorDurable, restoreDurable } from "../libs/durable-setting";
import { bootRevealed } from "../libs/bootReveal";
import { arrivalPlaying, useOwnAvatarTarget } from "../libs/signInHandoff";
import { androidButtonStrip, TAB_BAR_DROP, TAB_BAR_PILL_HEIGHT, TAB_BAR_REVEAL_ZONE, tabBarBottomPadding } from "./tabBarLayout";
import type { TabPressIntent } from "./tabPressIntent";
import { useTranslation } from "react-i18next";
import { useAppTheme } from "../context/ThemeContext";
import { COLOURFUL } from "../theme/colors";
import { useKidsMode } from "../hooks/useKidsMode";
import { useAppPrefs } from "../hooks/useAppPrefs";
import { GOLD_TINT, navTintFor, type NavTint } from "../libs/navBadgeColours";
import { getBadgeName, resolveBadgeBalance, resolveBadgeLock, resolveBadgeUsername } from "../libs/misc";
import StageMiniPlayer, { STAGE_CHIP_SPACE } from "../components/Stages/StageMiniPlayer";
import { useStages } from "../context/StageContext";
import { ReorderItem, justDropped, useReorder, type ReorderCtx } from "../components/common/Reorder";
import { applyNavOrder, navOrderId, saveNavOrder, useNavOrder } from "../libs/navOrder";
import {
  MINIMAL_TAB_LINE,
  MINIMAL_TAB_TEXT,
  MINIMAL_TAB_TEXT_ACTIVE,
} from "../theme/minimal";

const SCROLL_HINT_SEEN_KEY = "dehub:navScrollHintSeen";

/** One swipe on the pill, however quick, moves one screen of buttons. */
const FIVES = { decelerationRate: "fast", disableIntervalMomentum: true } as const;
const NAV_EDGE_PAD = 4; // matches web's pl-1/pr-1

// Settings > Appearance > "Bottom bar colour: Gold / My badge colour" (web
// styles/nav-gold.css): a dark bar with a coloured rim, coloured icons and a
// soft glow, the same in every theme. Gold, or the colour of the badge tier
// you hold (libs/navBadgeColours). A personal choice, off by default.
interface NavTintStyles {
  ink: string;
  hi: string;
  dock: ViewStyle;
  surface: ViewStyle;
  centre: ViewStyle;
  glyph: ViewStyle;
  active: ViewStyle;
}
const tintCache = new Map<string, NavTintStyles>();
function tintStyles(t: NavTint): NavTintStyles {
  let s = tintCache.get(t.ink);
  if (!s) {
    s = {
      ink: t.ink,
      hi: t.hi,
      dock: { boxShadow: `0px 0px 4px rgba(${t.glow},0.55), 0px 0px 18px rgba(${t.glow},0.42)` },
      surface: { ...StyleSheet.absoluteFillObject, borderRadius: NAV_PILL_RADIUS, backgroundColor: t.fill, borderWidth: 1.5, borderColor: t.ink },
      centre: { backgroundColor: `rgba(${t.glow},0.10)`, borderWidth: 1.5, borderColor: t.ink, boxShadow: `0px 0px 12px rgba(${t.glow},0.6), inset 0px 0px 8px rgba(${t.glow},0.22)` },
      glyph: glowIcon(t.hi, 8, 0.7),
      active: glowIcon(t.hi, 10, 0.9),
    };
    tintCache.set(t.ink, s);
  }
  return s;
}
/** The bar's tint, or null when it follows the theme. */
function useNavTint(): NavTintStyles | null {
  const colour = useAppPrefs().navBarColour;
  const user = useUser();
  const { themeChoice, theme } = useAppTheme();
  if (theme === "scroller" || theme === "immersive") return null;
  if (colour === "theme") return themeChoice === COLOURFUL ? tintStyles(GOLD_TINT) : null;
  if (colour === "gold" || !user) return tintStyles(GOLD_TINT);
  const tier = getBadgeName(resolveBadgeBalance(user as any), { lock: resolveBadgeLock(user as any), username: resolveBadgeUsername(user as any) });
  return tintStyles(navTintFor(tier));
}


interface TabDef {
  name: string;
  icon: IconName;
  labelKey: string;
  isCenter?: boolean;
}

const TABS: TabDef[] = [
  { name: ScreenNames.Home, icon: "House", labelKey: "nav.home" },
  { name: ScreenNames.DM, icon: "MessageEnvelope", labelKey: "nav.messages" },
  { name: ScreenNames.UploadTab, icon: "Plus", labelKey: "nav.create", isCenter: true },
  { name: ScreenNames.AIChat, icon: "Sparkles", labelKey: "nav.assistant" },
  { name: ScreenNames.Explore, icon: "Search", labelKey: "nav.explore" },
];

interface ScrollNavItem {
  icon: IconName;
  labelKey: string;
  screen?: string;
  params?: Record<string, unknown>;
  url?: string;
}

// Mirror the web nav pill (MobileBottomNav's SCROLL_NAV_ITEMS): same icons and
// order, mapped to native screens where they exist and to the website for
// web-only pages. Create is fixed and the saved order is applied after filtering.
const SCROLL_NAV_ITEMS: ScrollNavItem[] = [
  // The public chat room itself, first past the main five: one swipe and a tap.
  { icon: "MessagesSquare", labelKey: "publicChat.title", screen: ScreenNames.LiveChat },
  { icon: "SettingsCog", labelKey: "nav.settings", screen: ScreenNames.AccountSettings },
  { icon: "Scissors", labelKey: "creator.editor", screen: ScreenNames.MediaEditor },
  { icon: "Creator", labelKey: "commandCentre.creator", screen: ScreenNames.Creator },
  { icon: "User", labelKey: "nav.profile", screen: ScreenNames.Profile },
  { icon: "Bell", labelKey: "nav.notifications", screen: ScreenNames.Notifications },
  { icon: "CalendarDays", labelKey: "nav.events", screen: ScreenNames.Events },
  { icon: "Mic", labelKey: "nav.stages", screen: ScreenNames.Stages },
  // Wallet and Staking are the same screen on native, split by tab — hence the
  // explicit initialTab on both, so arriving from one never inherits the
  // other's tab.
  { icon: "Wallet", labelKey: "nav.wallet", screen: ScreenNames.Dpay, params: { initialTab: "wallet" } },
  { icon: "Vault", labelKey: "nav.staking", screen: ScreenNames.Dpay, params: { initialTab: "stake" } },
  { icon: "Zap", labelKey: "nav.superpowers", screen: ScreenNames.SuperPowers },
  { icon: "Vote", labelKey: "nav.governance", screen: ScreenNames.Governance },
  { icon: "Scale", labelKey: "nav.moderation", screen: ScreenNames.Moderation },
  { icon: "Landmark", labelKey: "nav.dao", screen: ScreenNames.Dao },
  { icon: "Trophy", labelKey: "nav.leaderboard", screen: ScreenNames.Leaderboard },
  { icon: "Bookmark", labelKey: "nav.bookmarks", screen: ScreenNames.MyLibrary, params: { initialTab: "saved" } },
  { icon: "Folder", labelKey: "myFiles.title", screen: ScreenNames.MyFiles },
  // Native screen, not the website — the drawer has routed here for a while.
  { icon: "Lightbulb", labelKey: "nav.featureRequests", screen: ScreenNames.FeatureRequests },
  { icon: "MessageSquare", labelKey: "stats.feedback.title", screen: ScreenNames.Feedback },
  { icon: "Map", labelKey: "nav.guide", screen: ScreenNames.Guide },
  { icon: "ChartColumn", labelKey: "nav.stats", screen: ScreenNames.Stats },
  { icon: "Plug", labelKey: "nav.connectAi", screen: ScreenNames.Connect },
  { icon: "BookOpen", labelKey: "nav.docs", url: `${WEBSITE_LINK}/docs` },
  { icon: "Blog", labelKey: "nav.blog", url: `${WEBSITE_LINK}/docs/blog` },
  { icon: "Briefcase", labelKey: "nav.careers", screen: ScreenNames.Careers },
  { icon: "Star", labelKey: "nav.creators", screen: ScreenNames.Creators },
  { icon: "ArrowDownToLine", labelKey: "converter.import", screen: ScreenNames.Converter },
  { icon: "Scroll", labelKey: "nav.glossary", screen: ScreenNames.Glossary },
  { icon: "Scroll", labelKey: "comparison.title", screen: ScreenNames.Compare },
  { icon: "Gamepad2", labelKey: "nav.arcade", screen: ScreenNames.Arcade },
  { icon: "Users", labelKey: "nav.communities", screen: ScreenNames.Communities },
  // Use distinct glyphs for adjacent destinations in this icon-only bar.
  { icon: "Tv", labelKey: "nav.tv", screen: ScreenNames.TV },
  { icon: "Store", labelKey: "screens.stores", screen: ScreenNames.Stores },
  { icon: "AtSign", labelKey: "screens.usernames", screen: ScreenNames.Usernames },
  // NFTs & Fractions, the one market entry. A saved bar that still holds the
  // old Market id maps to it (libs/navOrder RETIRED_NAV_IDS).
  { icon: "MarketBasket", labelKey: "nav.nfts", screen: ScreenNames.Fractions, params: { tab: "nfts" } },
  { icon: "IdCard", labelKey: "screens.accounts", screen: ScreenNames.Accounts },
  { icon: "Target", labelKey: "screens.work", screen: ScreenNames.Work },
  { icon: "Handshake", labelKey: "nav.affiliate", screen: ScreenNames.Affiliate },
  { icon: "Megaphone", labelKey: "ads.advertiseTitle", screen: ScreenNames.Advertise },
  { icon: "Megaphone", labelKey: "nav.ads", screen: ScreenNames.Ads },
];

/**
 * The whole bar as one list for hold-and-drag rearranging (Reorder): the four
 * tabs around Create, then everything reached by scrolling. Create stays put in
 * the middle of the first screen; the rest flow around it. Same ids as web's
 * bar, so the order follows the account across both.
 */
interface BarEntry {
  id: string;
  tab?: TabDef;
  item?: ScrollNavItem;
}
const CENTER_TAB = TABS.find((tab) => tab.isCenter);
// These five positions belong to the theme. Keep account order for the
// secondary destinations without rewriting it when switching themes.
const MEDIA_HOME = navOrderId("nav.home");
const MEDIA_SEARCH = navOrderId("nav.explore");
const MEDIA_ALERTS = navOrderId("nav.notifications");
const MEDIA_MESSAGES = navOrderId("nav.messages");
const MEDIA_PROFILE = navOrderId("nav.profile");
// Not read from the filtered list: that one leaves notifications out while
// signed out, and the slot then said Profile a second time.
const ALERTS_ITEM = SCROLL_NAV_ITEMS.find((item) => navOrderId(item.labelKey) === MEDIA_ALERTS);
export const CREATE_ID = "create";
const CREATE_SLOT = 2;
const BAR_ENTRIES: BarEntry[] = [
  ...TABS.filter((tab) => !tab.isCenter).map((tab) => ({ id: navOrderId(tab.labelKey), tab })),
  ...SCROLL_NAV_ITEMS.map((item) => ({ id: navOrderId(item.labelKey), item })),
];
/** The bar's default order (Settings' Public Chat switch rearranges it). */
export const DEFAULT_BAR_IDS = BAR_ENTRIES.map((entry) => entry.id);

// DHB-unlock surfaces the App Store build leaves out — see config/storefront.
const STOREFRONT_HIDDEN_SCREENS = new Set([
  ScreenNames.Advertise,
  // Third-party broadcasts and downloads from other platforms (App Store 5.2).
  ScreenNames.TV,
  ScreenNames.Converter,
  // Voting weighted by tokens held, and NFT trading (App Store 3.1.1).
  ScreenNames.Governance,
  ScreenNames.NftMarket,
  // Names other platforms and what the iPhone app leaves out (App Store 2.3.10).
  ScreenNames.Compare,
  ScreenNames.Ads,
  ScreenNames.Dpay,
  ScreenNames.CommandCentre,
  ScreenNames.StoreDetail,
  ScreenNames.ListingDetail,
  ScreenNames.Usernames,
  ScreenNames.Fractions,
  ScreenNames.Accounts,
  ScreenNames.Work,
  ScreenNames.WorkJobDetail,
  ScreenNames.WorkPost,
  ScreenNames.WorkEdit,
  ScreenNames.WorkHistory,
  ScreenNames.WorkDisputes,
  ScreenNames.Affiliate,
  ScreenNames.Dao,
  ScreenNames.Earnings,
  ScreenNames.Migrate,
  ScreenNames.Apps,
  ScreenNames.Builder,
  ScreenNames.Dex,
]);

/**
 * Bar tabs that are only about your own account. Signed out, a tap opens the
 * sign-in sheet over the screen you are on, and the tab opens once you are in.
 */
const ACCOUNT_TABS = new Set<string>([
  ScreenNames.DM,
  ScreenNames.AIChat,
  ScreenNames.ProfileTab,
  ScreenNames.Profile,
]);

const AUTHED_ONLY_SCREENS = new Set([
  ScreenNames.Profile,
  ScreenNames.Notifications,
  ScreenNames.MyLibrary,
  ScreenNames.Dpay,
  ScreenNames.CommandCentre,
  ScreenNames.AccountSettings,
  ScreenNames.Affiliate,
  ScreenNames.Ads,
]);

/**
 * The only destinations reachable in Kids Mode.
 *
 * An allowlist, not a denylist, and for the same reason web's is: this bar and
 * the drawer behind it carry thirty-odd screens and grow most weeks, so a list
 * of what is forbidden would be wrong the day somebody adds the next one — and
 * wrong in the direction that matters.
 *
 * Settings stays because it is the way out; the panel there hides everything on
 * it except the PIN pad. Everything else is absent: messages and stages are
 * direct contact with adults, the wallet and dpay spend the parent's money,
 * notifications and profiles are doors to whatever an account ever posted, and
 * the assistant answers with text nobody rated.
 */
const KIDS_MODE_SCREENS = new Set([
  ScreenNames.Home,
  ScreenNames.AccountSettings,
]);

/** What the bar may hold for this person: kids mode, signed out and the store build leave some out. */
export function allowedBarEntries(kids: boolean, authed: boolean): BarEntry[] {
  return BAR_ENTRIES.filter((entry) => {
    const screen = entry.tab ? entry.tab.name : entry.item?.screen;
    if (kids) return !!screen && KIDS_MODE_SCREENS.has(screen as any);
    if (entry.item) {
      if (!authed && screen && AUTHED_ONLY_SCREENS.has(screen as any)) return false;
      if (!DIGITAL_PURCHASES_ENABLED && screen && STOREFRONT_HIDDEN_SCREENS.has(screen as any)) return false;
      // Docs and Blog open the website, whose pages cover buying, staking
      // and minting (App Store 3.1.1).
      if (!DIGITAL_PURCHASES_ENABLED && entry.item.url) return false;
    }
    return true;
  });
}

/** The bar's slots: Create in the middle of the first five, or a theme's own fixed five first. */
export function barOrderWithCreate(ids: string[], { kids, fixedFirst }: { kids: boolean; fixedFirst: "scroller" | "immersive" | null }): string[] {
  if (fixedFirst) {
    // Scroller has Explore at its top right, so the bar carries notifications.
    const first = [MEDIA_HOME, fixedFirst === "scroller" ? MEDIA_ALERTS : MEDIA_SEARCH, CREATE_ID, MEDIA_MESSAGES, MEDIA_PROFILE];
    return [...first, ...ids.filter((id) => !first.includes(id))];
  }
  const out = [...ids];
  if (!kids && CENTER_TAB) out.splice(Math.min(CREATE_SLOT, out.length), 0, CREATE_ID);
  return out;
}

/** Icon and name of a slot, for the grid in Settings (components/Settings/NavIconsSheet). */
export function barEntryLook(id: string): { icon: IconName; labelKey: string } | null {
  if (id === CREATE_ID) return CENTER_TAB ?? null;
  const entry = BAR_ENTRIES.find((e) => e.id === id);
  return entry?.tab ?? entry?.item ?? null;
}


const NativeAnimatedPressable = NativeAnimated.createAnimatedComponent(Pressable);

// `routeName` + a stable `onPress`, rather than an `onPress` closure built at
// the call site. An inline arrow is a fresh identity on every render, which
// defeated this memo every single time — so all thirty-odd buttons, each with
// its own shared value and animated style, re-rendered whenever an unread
// count ticked or the tab changed. Same reasoning on ScrollNavButton below.
const NavButton = memo<{
  icon: IconName;
  label: string;
  isActive: boolean;
  isCenter?: boolean;
  routeName: string;
  onPress: (routeName: string) => void;
  index: number;
  tabW: number;
  /** The one-time stagger, or null: see `staggers`. */
  animProgress: NativeAnimated.Value | null;
  badgeCount?: number;
  /** Runs as the finger lands, before the press is confirmed. */
  onPressStart?: () => void;
}>(({ icon, label, isActive, isCenter, routeName, onPress, index, tabW, animProgress, badgeCount = 0, onPressStart }) => {
  const { t: _copy } = _useCopy();
  // Written dark; System Light turns it around as it renders (libs/jsx/tone.js).
  const { colors, isMinimal, skin, isLight, themeChoice, theme } = useAppTheme();
  const { navCentre } = useAppPrefs();
  // Christmas decorations (Settings > Appearance): snowy Home, a gift on Create.
  const xmas = useChristmasDecor();
  const tint = useNavTint();
  const useMark = navCentre === "riftn" || (navCentre === "theme" && themeChoice === COLOURFUL);
  const centreGlyph = (color: string) => xmas ? (
    <Icon name="Gift" size={26} color={color} />
  ) : useMark ? (
    <Image source={require("../assets/web-icons/dehub-mark.png")} resizeMode="contain"
      style={{ width: 20, height: 24, tintColor: color }} />
  ) : (
    <Icon name={navCentre === "camera" ? "Camera" : "Plus"} size={navCentre === "camera" ? 24 : 28} color={color} />
  );
  const scale = useRef(new NativeAnimated.Value(1)).current;
  // Tapped tab: the icon alone swells a touch and settles, skipped under reduced motion.
  const pop = useRef(new NativeAnimated.Value(1)).current;
  const reducedMotion = useReducedMotion();
  useEffect(() => () => pop.stopAnimation(), [pop]);
  const iconColor = tint
    ? isActive ? tint.hi : tint.ink
    : isMinimal
    ? isActive ? MINIMAL_TAB_TEXT_ACTIVE : MINIMAL_TAB_TEXT
    : skin
      ? isActive ? skin.barIconActive : skin.barIcon
      : isActive ? colors.foreground : 'rgba(255, 255, 255, 0.72)';

  const handlePress = useCallback(() => {
    haptic.select();
    if (!isCenter && !reducedMotion) {
      pop.stopAnimation();
      pop.setValue(1);
      NativeAnimated.sequence([
        NativeAnimated.timing(pop, { toValue: 1.12, duration: 120, easing: NativeEasing.out(NativeEasing.quad), useNativeDriver: true, isInteraction: false }),
        NativeAnimated.timing(pop, { toValue: 1, duration: 180, easing: NativeEasing.inOut(NativeEasing.quad), useNativeDriver: true, isInteraction: false }),
      ]).start();
    }
    onPress(routeName);
  }, [onPress, routeName, isCenter, reducedMotion, pop]);

  const handlePressIn = useCallback(() => {
    NativeAnimated.spring(scale, { toValue: 0.88, damping: 15, stiffness: 300, useNativeDriver: true, isInteraction: false }).start();
    onPressStart?.();
  }, [scale, onPressStart]);

  const handlePressOut = useCallback(() => {
    NativeAnimated.spring(scale, { toValue: 1, damping: 15, stiffness: 300, useNativeDriver: true, isInteraction: false }).start();
  }, [scale]);

  const animatedStyle = useMemo(() => {
    if (!animProgress) return { transform: [{ scale }] };
    // Only the first screenful staggers in. A main tab dragged further along
    // the bar (Assistant beside Saved, say) kept a delay past the end of the
    // entrance and stayed half size, low and nearly see-through (Requests 79624da9).
    const staggerDelay = Math.min(index, TABS.length - 1) * 0.07;
    const itemProgress = animProgress.interpolate({ inputRange: [staggerDelay, staggerDelay + 0.6], outputRange: [0, 1], extrapolate: 'clamp' });
    return {
      transform: [
        { scale: NativeAnimated.multiply(scale, itemProgress.interpolate({ inputRange: [0, 1], outputRange: [0.5, 1] })) },
        { translateY: itemProgress.interpolate({ inputRange: [0, 1], outputRange: [10, 0] }) },
      ],
      opacity: itemProgress.interpolate({ inputRange: [0, 0.35, 1], outputRange: [0, 0.85, 1] }),
    };
  }, [animProgress, index, scale]);

  if (isCenter && theme === "scroller") {
    const centreFill = isLight && isMonoAccent(colors.accent) ? "#0B0B0D" : colors.accent;
    return (
      <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={handlePress}
        style={[styles.centerButton, { width: tabW }]}>
        {/* Drawn as is in both halves: black and white is an ink key on
            Scroller Light, and the plus takes black or white from the key. */}
        <KeepDarkScope>
          <View style={[{ backgroundColor: centreFill, width: 46, height: 35, borderRadius: 11, alignItems: "center", justifyContent: "center" }, raisedKey(centreFill)]}>
            <RaisedKeyShade radius={11} />
            <Icon name={xmas ? "Gift" : "Plus"} size={xmas ? 24 : 26} color={onAccent(centreFill)} strokeWidth={2.4} />
          </View>
        </KeepDarkScope>
      </Pressable>
    );
  }
  if (isCenter && tint) {
    return (
      <NativeAnimatedPressable
        accessibilityRole="button"
        accessibilityLabel={label}
        onPress={handlePress}
        onPressIn={handlePressIn}
        onPressOut={handlePressOut}
        style={[styles.centerButton, { width: tabW }, animatedStyle]}
      >
        <KeepDarkScope>
          <View pointerEvents="none" style={[styles.centerIconWrap, tint.centre, themeChoice === COLOURFUL && { borderRadius: 20 }]}>
            <View style={tint.glyph}>
              {centreGlyph(tint.hi)}
            </View>
          </View>
        </KeepDarkScope>
      </NativeAnimatedPressable>
    );
  }

  if (isCenter && isLight && !isMinimal && !skin) {
    // System Light: Create is the bar's one solid ink key, as on web. Written
    // in its final colours and kept out of the colour pass, which made it a
    // grey tile with a grey rim.
    return (
      <NativeAnimatedPressable
        accessibilityRole="button"
        accessibilityLabel={label}
        onPress={handlePress}
        onPressIn={handlePressIn}
        onPressOut={handlePressOut}
        style={[styles.centerButton, { width: tabW }, animatedStyle]}
      >
        <KeepDarkScope>
          <View pointerEvents="none" style={[styles.centerIconWrap, styles.centerInk]}>
            {centreGlyph("#FFFFFF")}
          </View>
        </KeepDarkScope>
      </NativeAnimatedPressable>
    );
  }

  if (isCenter) {
    const glyphColor = isMinimal ? MINIMAL_TAB_TEXT_ACTIVE : skin ? skin.centreIcon : colors.foreground;
    return (
      <NativeAnimatedPressable
        accessibilityRole="button"
        accessibilityLabel={label}
        onPress={handlePress}
        onPressIn={handlePressIn}
        onPressOut={handlePressOut}
        style={[styles.centerButton, { width: tabW }, animatedStyle]}
      >
        <View
          pointerEvents="none"
          style={[
            styles.centerIconWrap,
            isMinimal && { backgroundColor: 'transparent', borderColor: MINIMAL_TAB_LINE },
            skin && skin.centre,
          ]}
        >
          {centreGlyph(glyphColor)}
        </View>
      </NativeAnimatedPressable>
    );
  }

  return (
    <NativeAnimatedPressable
      accessibilityRole="tab"
      // Which tab you are on is conveyed purely by icon colour and a glow, and
      // the unread count purely by a badge (or the Messages letter) — neither reaches a screen
      // reader on its own. `selected` handles the first; the count is folded
      // into the label because a sibling Text inside a labelled Pressable is
      // not announced.
      accessibilityLabel={badgeCount > 0 ? _copy("copy.79cea90fab21", { defaultValue: "{{value1}}, {{value2}} unread", value1: label, value2: badgeCount }) : label}
      accessibilityState={{ selected: isActive }}
      onPress={handlePress}
      onPressIn={handlePressIn}
      onPressOut={handlePressOut}
      style={[styles.tabButton, { width: tabW }, animatedStyle]}
    >
      {/* Minimal and System Light show the active tab by colour alone: the
          white glow comes out as dark rim lines once the light pass flips it. */}
      <View
        style={[
          styles.iconWrap,
          tint
            ? isActive ? tint.active : undefined
            : isActive && !isMinimal && theme !== "immersive" && theme !== "scroller" && !(isLight && !skin)
              ? styles.activeGlow
              : undefined,
        ]}
      >
        <NativeAnimated.View style={{ transform: [{ scale: pop }] }}>
        {routeName === ScreenNames.AIChat ? <AssistantNavIcon size={22} color={iconColor} /> : routeName === ScreenNames.DM ? (
          <MessagesTabIcon unread={badgeCount} size={22} color={iconColor} strokeWidth={2}
            letterColor={isLight ? '#dc3545' : '#ff6874'} />
        ) : xmas && icon === "House" ? <View><XmasHomeIcon size={22} color={iconColor} strokeWidth={2} /></View> : <View><Icon
          name={icon}
          size={icon === "House" || icon === "MessageEnvelope" || icon === "Search" ? 22 : 20}
          color={iconColor}
          strokeWidth={icon === "House" || icon === "MessageEnvelope" || icon === "Search" || isActive ? 2 : 1.75}
        /></View>}
        </NativeAnimated.View>
      {badgeCount > 0 && routeName !== ScreenNames.DM && (
        <View style={styles.badgeAnchor} pointerEvents="none">
          <View style={[styles.badge, { backgroundColor: colors.accent }]}>
            <Text style={[styles.badgeText, { color: colors.accentForeground }]} numberOfLines={1}>
              {badgeCount > 99 ? "99+" : badgeCount}
            </Text>
          </View>
        </View>
      )}
      </View>
      {(theme === "scroller" || theme === "immersive") && <Text numberOfLines={1} style={[styles.scrollerLabel, isActive && { color: colors.accent }]}>{label}</Text>}
    </NativeAnimatedPressable>
  );
});

const ScrollNavButton = memo<{
  icon: IconName;
  label: string;
  item: ScrollNavItem;
  onPress: (item: ScrollNavItem) => void;
  tabW: number;
  badgeCount?: number;
}>(
  ({ icon, label, item, onPress, tabW, badgeCount = 0 }) => {
  const { t: _copy } = _useCopy();
    // Written dark; System Light turns it around as it renders (libs/jsx/tone.js).
  const { colors, isMinimal, skin, themeChoice, theme } = useAppTheme();
    const tint = useNavTint();
    const scale = useRef(new NativeAnimated.Value(1)).current;
    useEffect(() => () => scale.stopAnimation(), [scale]);

    // SCROLL_NAV_ITEMS is module scope, so `item` is a stable identity and this
    // callback is too — which is what lets the memo above actually hold.
    const handlePress = useCallback(() => {
      haptic.select();
      onPress(item);
    }, [onPress, item]);

    const handlePressIn = useCallback(() => {
      NativeAnimated.spring(scale, {
        toValue: 0.88,
        damping: 15,
        stiffness: 300,
        useNativeDriver: true,
        isInteraction: false,
      }).start();
    }, [scale]);

    const handlePressOut = useCallback(() => {
      NativeAnimated.spring(scale, {
        toValue: 1,
        damping: 15,
        stiffness: 300,
        useNativeDriver: true,
        isInteraction: false,
      }).start();
    }, [scale]);

    // Secondary buttons only animate on touch. Avoid keeping each hidden
    // button in the Reanimated props registry between presses.
    const animatedStyle = { transform: [{ scale }] };

    return (
      <NativeAnimatedPressable
        accessibilityRole="button"
        accessibilityLabel={badgeCount > 0 ? _copy("copy.79cea90fab21", { defaultValue: "{{value1}}, {{value2}} unread", value1: label, value2: badgeCount }) : label}
        onPress={handlePress}
        onPressIn={handlePressIn}
        onPressOut={handlePressOut}
        style={[styles.scrollNavItem, { width: tabW }, animatedStyle]}
      >
        <View style={styles.iconWrap}>
        <Icon
          name={icon}
          size={20}
          color={tint ? tint.ink : isMinimal ? MINIMAL_TAB_TEXT : skin ? skin.barIcon : "rgba(255, 255, 255, 0.72)"}
          strokeWidth={1.75}
        />
        {badgeCount > 0 && (
          <View style={styles.badgeAnchor} pointerEvents="none">
            <View style={[styles.badge, { backgroundColor: colors.accent }]}>
              <Text style={[styles.badgeText, { color: colors.accentForeground }]} numberOfLines={1}>
                {badgeCount > 99 ? "99+" : badgeCount}
              </Text>
            </View>
          </View>
        )}
        </View>
        {(theme === "scroller" || theme === "immersive") && <Text numberOfLines={1} style={styles.scrollerLabel}>{label}</Text>}
      </NativeAnimatedPressable>
    );
  },
);

/**
 * One slot of the bar with its drag handle. Memoised as a whole: a tab switch
 * re-rendered every one of the forty-odd slots (each a gesture detector and an
 * animated style) to move the highlight between two of them, ~40ms on a
 * Galaxy S24+ per switch. Now only the slots whose props changed render.
 */
const BarSlot = memo(function BarSlot({
  id,
  ctx,
  lifted,
  entry,
  label,
  isActive,
  index,
  tabW,
  animProgress,
  badgeCount,
  onTabPress,
  onItemPress,
}: {
  id: string;
  ctx: ReorderCtx;
  lifted: boolean;
  entry: BarEntry;
  label: string;
  isActive: boolean;
  index: number;
  tabW: number;
  /** The one-time stagger, or null: see `staggers`. */
  animProgress: NativeAnimated.Value | null;
  badgeCount: number;
  onTabPress: (routeName: string) => void;
  onItemPress: (item: ScrollNavItem) => void;
}) {
  return (
    <ReorderItem id={id} ctx={ctx}>
      {lifted && (
        <Reanimated.View
          pointerEvents="none"
          entering={FadeIn.duration(250)}
          exiting={FadeOut.duration(250)}
          style={styles.liftedFill}
        />
      )}
      {entry.tab ? (
        <NavButton
          icon={entry.tab.icon}
          label={label}
          isActive={isActive}
          routeName={entry.tab.name}
          onPress={onTabPress}
          index={index}
          tabW={tabW}
          animProgress={animProgress}
          badgeCount={badgeCount}
        />
      ) : entry.item ? (
        <ScrollNavButton
          icon={entry.item.icon}
          label={label}
          item={entry.item}
          onPress={onItemPress}
          tabW={tabW}
          badgeCount={badgeCount}
        />
      ) : null}
    </ReorderItem>
  );
});

/**
 * `noEntrance`: a copy of the bar drawn over a pushed page or sheet (see
 * StandaloneTabBar). The bar is already on screen when that copy mounts, so
 * replaying the slide-up and icon stagger there read as the bar flashing and
 * redrawing every time a profile or post opened.
 *
 * `docked`: the copy held under the Shorts viewer. It is always there: no
 * swipe puts it away there, and the strip that brings a put-away bar back is
 * left out so it can never take a tap meant for the player above it.
 */
const FloatingBottomTabBar: React.FC<BottomTabBarProps & { noEntrance?: boolean; docked?: boolean; overKeys?: boolean }> = ({ state, navigation, noEntrance = false, docked = false, overKeys = false }) => {
  usePerfProbe("TabBar");
  const { t } = useTranslation();
  const { t: _copyNav } = _useCopy();
  // Written dark; System Light turns it around as it renders (libs/jsx/tone.js).
  const { colors, isMinimal, skin, isLight, theme } = useAppTheme();
  const tint = useNavTint();
  // Christmas decorations: lights and a bow on the bar (Settings > Appearance).
  const xmas = useChristmasDecor();
  const insets = useSafeAreaInsets();
  // Recalculate equal slots when the window or attached stage chip changes.
  const { width: screenW } = useUprightWindow();
  const { isSignedIn, needsUsername } = useAuthState();
  const isAuthed = isSignedIn && !needsUsername;
  const { requireAuth } = useAuthActions();
  const isAuthedRef = useRef(isAuthed);
  isAuthedRef.current = isAuthed;
  const { isKidsMode } = useKidsMode();
  const { currentSpace, isConnected, isModalOpen } = useStages();
  const hasStageChip = !!currentSpace && isConnected && !isModalOpen && !isKidsMode;
  const scroller = theme === "scroller" && !isKidsMode;
  const edgeBar = scroller || (theme === "immersive" && !isKidsMode);
  // Scroller has no header avatar. A larger visible account picture still wins.
  const profileGlyph = useRef<View>(null);
  const hideProfileGlyph = useOwnAvatarTarget(profileGlyph, 11, edgeBar && isAuthed);
  const { shorts, navFives } = useAppPrefs();
  const showShorts = edgeBar && !scroller && shorts;
  const visibleFeed = React.useSyncExternalStore(homeTabEvents.subscribe, homeTabEvents.visibleTab);
  const onShorts = showShorts && visibleFeed === "short";
  const pillWidth = edgeBar ? Math.min(screenW - (hasStageChip ? STAGE_CHIP_SPACE : 0), 540) : Math.min((screenW - 16) * 0.72, 340, screenW - 16 - (hasStageChip ? STAGE_CHIP_SPACE : 0));
  const tabW = (pillWidth - (edgeBar ? 0 : NAV_EDGE_PAD * 2)) / TABS.length;
  const user = useUser();
  const myUserId = ((user as any)?._id || (user as any)?.id) as string | undefined;
  const dmUnread = useTotalUnreadMessagesCount(myUserId);
  const publicChatUnread = usePublicChatMenuCount();
  // Resting state by default: a mount that happens underneath the boot
  // preloader (every cold start) must appear settled, or the user catches the
  // tail of this choreography as movement right on top of the reveal. The
  // first mount after the curtain has lifted — auth replace, sign-out/in —
  // plays it once.
  const stagger = useRef(new NativeAnimated.Value(1)).current;
  // Worked-out values (interpolate, multiply) start at nothing on the phone and
  // are filled in on its next free frame, again after every re-render. On a busy
  // launch a button that had just rendered again (Create, Messages once its
  // count was in) was gone from the bar for up to a second. So the buttons only
  // hang from them while the stagger really plays.
  const [staggers, setStaggers] = useState(false);
  const animProgress = staggers ? stagger : null;
  const containerAnim = useSharedValue(1);
  const entranceFade = useSharedValue(1);
  const hasAnimated = useRef(false);
  // Hold any icon and drag to rearrange (components/common/Reorder). Saved per
  // account (this device when signed out), shared with web's bar.
  const savedBarOrder = useNavOrder("bar");
  const barWallet = ((user as any)?.walletAddress || (user as any)?.address || "").toLowerCase() || null;
  const barEntries = useMemo(() => {
    return applyNavOrder(allowedBarEntries(isKidsMode, isAuthed), savedBarOrder, (entry) => entry.id);
  }, [isKidsMode, isAuthed, savedBarOrder]);
  const barById = useMemo(() => new Map(barEntries.map(entry => [entry.id, entry])), [barEntries]);
  const barIds = useMemo(() => barEntries.map((entry) => entry.id), [barEntries]);
  const commitBarOrder = useCallback(
    (next: string[]) => saveNavOrder("bar", next, DEFAULT_BAR_IDS, isAuthed ? barWallet : null),
    [isAuthed, barWallet],
  );
  const barReorder = useReorder({ ids: barIds, onCommit: commitBarOrder, horizontal: true, liftScale: 1.08 });
  const scrollRef = barReorder.scrollRef;
  const barSlots = useMemo(
    () => barOrderWithCreate(barReorder.order, { kids: isKidsMode, fixedFirst: scroller ? "scroller" : edgeBar ? "immersive" : null }),
    [barReorder.order, isKidsMode, edgeBar, scroller],
  );
  // Public Chat unread shows on the envelope only while Public Chat has no icon
  // of its own on screen; once it sits in the pill it carries its own count.
  const publicChatOnBar = useMemo(() => {
    const at = barSlots.indexOf(navOrderId("publicChat.title"));
    return at >= 0 && at < TABS.length;
  }, [barSlots]);
  const messagesUnread = dmUnread + (publicChatOnBar ? 0 : publicChatUnread);
  useEffect(() => { setPublicChatOnBar(publicChatOnBar); }, [publicChatOnBar]);

  // Forty-odd slots, each a drag handle, a natively animated button and a layout
  // listener: building them all took ~130ms on a Galaxy S24+ and most of a second
  // on a slow phone, and every copy of the bar paid it again (a profile builds two
  // while it opens). The pill shows TABS.length at a time, so the rest start as
  // same-width place-holders and are built one screen of the pill at a time. A
  // copy over a page only has the next screen ready until the pill is moved.
  const [built, setBuilt] = useState(TABS.length + 1);
  const [moved, setMoved] = useState(false);
  const hurry = moved || !!barReorder.draggingId;
  const goal = hurry || !noEntrance ? barSlots.length : Math.min(barSlots.length, TABS.length * 2 + 1);
  useEffect(() => {
    if (built >= goal) return;
    const timer = setTimeout(() => startTransition(() => setBuilt((count) => count + TABS.length)), hurry ? 32 : 400);
    return () => clearTimeout(timer);
  }, [built, goal, hurry]);
  const buildAllSlots = useCallback(() => setMoved(true), []);

  // UIKit refuses to render a visual-effect view correctly when it or any
  // superview has an alpha below 1 — Apple documents this explicitly. The
  // entrance fade therefore rides its own withTiming value, which lands exactly
  // on 1, rather than the spring below: a spring settles asymptotically, so it
  // parked this container at ~0.9995 forever and quietly degraded the center
  // button's blur for the rest of the session.
  const entranceStyle = useAnimatedStyle(() => {
    const o = entranceFade.value;
    return {
      transform: [{ translateY: interpolate(containerAnim.value, [0, 1], [50, 0], "clamp") }],
      opacity: o > 0.999 ? 1 : o,
    };
  });

  useEffect(() => {
    // Under a log-in arrival the bar is simply there: its slide-up and icon
    // stagger beneath the flying picture read as the bar flashing.
    if (hasAnimated.current || !bootRevealed || noEntrance || arrivalPlaying()) return;
    hasAnimated.current = true;
    stagger.setValue(0);
    setStaggers(true);
    containerAnim.value = 0;
    entranceFade.value = 0;
    containerAnim.value = withDelay(30, withSpring(1, { damping: 18, stiffness: 80, mass: 0.8 }));
    entranceFade.value = withDelay(30, withTiming(1, { duration: 320 }));
    const animation = NativeAnimated.timing(stagger, {
      toValue: 1, delay: 100, duration: 700, easing: NativeEasing.bezier(0.22, 1, 0.36, 1), useNativeDriver: true, isInteraction: false,
    });
    animation.start();
    return () => animation.stop();
  }, [stagger, containerAnim, entranceFade, noEntrance]);

  // Nudge the nav pill sideways once, ever, to show it scrolls. It used to fire
  // on a 1500ms timer every single launch — a JS-driven ScrollView animation
  // landing squarely in the user's first interaction with the app.
  useEffect(() => {
    if (edgeBar || storage.getBoolean(SCROLL_HINT_SEEN_KEY)) return;
    let cancelled = false;
    const timers: ReturnType<typeof setTimeout>[] = [];
    let task: { cancel: () => void } | null = null;
    // The seen flag did not survive a restart in the main store on some phones,
    // so the nudge played on every launch. The durable copy is asked first.
    void restoreDurable(SCROLL_HINT_SEEN_KEY, "boolean", () => {}).then(() => {
      if (cancelled || storage.getBoolean(SCROLL_HINT_SEEN_KEY)) return;
      task = InteractionManager.runAfterInteractions(() => {
        if (cancelled) return;
        storage.set(SCROLL_HINT_SEEN_KEY, true);
        mirrorDurable(SCROLL_HINT_SEEN_KEY, true);
        scrollRef.current?.scrollTo({ x: 60, animated: true });
        timers.push(
          setTimeout(() => {
            if (!cancelled) scrollRef.current?.scrollTo({ x: 0, animated: true });
          }, 600),
        );
      });
    });
    return () => {
      cancelled = true;
      task?.cancel();
      timers.forEach(clearTimeout);
    };
  }, [edgeBar]);

  // `state` changes on every navigation, so depending on it here handed every
  // button a new onPress each time and defeated their memo. The ref keeps the
  // callback stable while still reading the current routes.
  const stateRef = useRef(state);
  stateRef.current = state;

  // Which tab, if any, has already taken a press since it gained focus.
  // Pressing the focused tab used to refetch the whole feed on the very first
  // press, which is why Home in this bar felt slow next to the feed nav bar's
  // Home (a cheap filter switch). The first press now only returns the list to
  // the top; a further press, while the same tab is still focused, refreshes.
  const refreshArmedRef = useRef<string | null>(null);

  const focusedRouteName = state.routes[state.index]?.name;
  useEffect(() => {
    if (edgeBar) scrollRef.current?.scrollTo({ x: 0, animated: false });
  }, [edgeBar, theme, focusedRouteName, scrollRef]);
  useEffect(() => {
    // Leaving the tab by any route — this bar, the drawer, a back gesture —
    // disarms it, so arriving back on Home never lands on a refetching press.
    if (refreshArmedRef.current && refreshArmedRef.current !== focusedRouteName) {
      refreshArmedRef.current = null;
    }
  }, [focusedRouteName]);

  const handlePress = useCallback(
    (routeName: string) => {
      // The release of a drag is not a tap.
      if (justDropped()) return;
      if (!isAuthedRef.current && ACCOUNT_TABS.has(routeName)) {
        requireAuth(() => navigation.navigate(routeName as never));
        return;
      }
      perfMark(`tab:${routeName}`);
      const current = stateRef.current;
      const route = current.routes.find((r) => r.name === routeName);
      const isFocused = current.routes[current.index]?.name === routeName;
      const intent: TabPressIntent = !isFocused
        ? "navigate"
        : refreshArmedRef.current === routeName
          ? "refresh"
          : "scrollToTop";
      refreshArmedRef.current = isFocused ? routeName : null;

      // `data` is typed as undefined for tabPress in the bottom-tabs event
      // map, so the cast sits on emit rather than on the payload.
      const event = (
        navigation.emit as (e: {
          type: "tabPress";
          target: string;
          canPreventDefault: true;
          data: { intent: TabPressIntent };
        }) => { defaultPrevented: boolean }
      )({
        type: "tabPress",
        target: route?.key ?? routeName,
        canPreventDefault: true,
        data: { intent },
      });

      if (!event.defaultPrevented && !isFocused) {
        navigation.navigate(routeName);
      }
    },
    [navigation, requireAuth],
  );

  const handleScrollItemPress = useCallback(
    (item: ScrollNavItem) => {
      if (justDropped()) return;
      if (item.url) {
        openInApp(item.url);
      } else if (item.screen) {
        // Cast the function, not the arguments: `navigate(x as never, y as never)`
        // does not typecheck, because `never` collapses the two-arg overload.
        // Most of these routes are not in this navigator's param list at all —
        // they bubble up to the root stack — so the call is untypeable either
        // way and the cast belongs at the boundary.
        // Your own profile is a kept-loaded tab, so it opens instantly and
        // keeps its place instead of loading from scratch every time.
        (navigation.navigate as (screen: string, params?: Record<string, unknown>) => void)(
          item.screen === ScreenNames.Profile ? ScreenNames.ProfileTab : item.screen,
          item.screen === ScreenNames.Profile ? undefined : item.params,
        );
      }
    },
    [navigation],
  );

  // The pill's bottom edge sits at outerWrap's -12 plus this padding. On
  // Android gesture navigation (an inset of roughly 16-34dp) the old
  // max(6, inset - 22) left it at -6, inside the swipe-home zone, so a tap on
  // the lower part of a tab could start a system gesture instead. There it now
  // clears the whole inset. The 48dp three-button bar keeps the old maths
  // (pill at 14dp), which it was laid out against.
  const bottomPadding = tabBarBottomPadding(insets.bottom, Platform.OS);
  // The tabs, the layer over the pages and an open profile all run under the
  // phone's own buttons, whatever is in front. The bar stands on the
  // buttons' strip, covers it while up and takes it along when it slides away.
  // A page that ends above the buttons brings a bar that starts there too.
  const lift = overKeys || !noEntrance ? insets.bottom : 0;
  const buttonStrip = androidButtonStrip(lift, Platform.OS);
  // Christmas lights hang under the pill: keep them on the screen.
  const xmasLift = xmas && !edgeBar ? Math.max(0, 14 + TAB_BAR_DROP - bottomPadding - lift) : 0;
  const TAB_BAR_SLIDE = 110 + lift; // distance to push off-screen (matches web's 110%)

  // Mirror header hide: slide tab bar down when header hides.
  // Uses its own shared value with independent timing so the tab bar
  // animates smoothly instead of snapping frame-by-frame with the header.
  const headerTranslateY = useTabBarHide();
  const tabSlide = useSharedValue(0);
  // Last target handed to withTiming. The reaction below runs on every frame of
  // the header's own 380ms animation, and it used to call withTiming on each of
  // them — roughly 23 fresh 350ms animations, each resetting the previous one's
  // start time and start value. tabSlide therefore never got to run a clean
  // curve; it crawled and rubber-banded. Only a genuine change of destination
  // should start an animation.
  const tabSlideTarget = useSharedValue(0);

  useAnimatedReaction(
    () => headerTranslateY?.value ?? 0,
    (val) => {
      // Hide when header has scrolled past ~30% of a typical header
      const target = val < -55 ? 1 : 0;
      if (target === tabSlideTarget.value) return;
      tabSlideTarget.value = target;
      tabSlide.value = withTiming(target, {
        duration: 350,
        easing: Easing.bezier(0.25, 1, 0.5, 1),
      });
    },
    [headerTranslateY],
  );

  // Dragged away by hand: a downward swipe on the bar puts it away on every
  // page until an upward swipe in the strip at the bottom brings it back.
  const dragSlide = useSharedValue(tabBarDraggedAway.value);
  const [draggedAwayShared, setDraggedAway] = useState(tabBarDraggedAway.value === 1);
  const draggedAway = draggedAwayShared && !docked;
  useAnimatedReaction(
    () => tabBarDraggedAway.value,
    (away, prev) => {
      if (away === prev) return;
      dragSlide.value = withTiming(away, { duration: 300, easing: Easing.bezier(0.25, 1, 0.5, 1) });
      runOnJS(setDraggedAway)(away === 1);
    },
  );
  const putAway = useMemo(
    () =>
      Gesture.Pan()
        // Vertical only: the pill's own horizontal scroll keeps working.
        .activeOffsetY(12)
        .failOffsetX([-14, 14])
        .enabled(!docked)
        .onEnd((e) => {
          if (e.translationY > 22 || e.velocityY > 500) tabBarDraggedAway.value = 1;
        }),
    [docked],
  );
  const bringBack = useMemo(
    () => {
      const show = () => {
        'worklet';
        tabBarDraggedAway.value = 0;
        if (headerTranslateY) headerTranslateY.value = 0;
      };
      return Gesture.Race(
        Gesture.Pan().activeOffsetY(-6).onEnd((e) => {
          if (e.translationY < -14 || e.velocityY < -400) show();
        }),
        Gesture.Tap().onEnd(show),
      );
    },
    [headerTranslateY],
  );

  // The bar slides away by default on both platforms. Only an explicit
  // iOS shortcut preference can fold it, and Scroller keeps its own dock.
  const { navShrink } = useAppPrefs();
  const foldHome = !edgeBar && Platform.OS === 'ios' && navShrink &&
    focusedRouteName === ScreenNames.Home && !docked &&
    !hasStageChip && !barReorder.draggingId;
  const reducedMotion = useReducedMotion();
  const [compact, setCompact] = useState(false);
  useAnimatedReaction(
    () => foldHome && tabSlide.value >= 0.5,
    (next, previous) => {
      if (next !== previous) runOnJS(setCompact)(next);
    },
    [foldHome],
  );
  const foldStyle = useAnimatedStyle(() => {
    const progress = foldHome ? (reducedMotion ? tabSlideTarget.value : tabSlide.value) : 0;
    const removed = (pillWidth - TAB_BAR_PILL_HEIGHT) * progress;
    return {
      width: pillWidth - removed,
      transform: [{ translateX: -removed / 2 }],
    };
  }, [foldHome, reducedMotion, pillWidth]);
  const rowStyle = useAnimatedStyle(() => ({
    opacity: foldHome ? interpolate(reducedMotion ? tabSlideTarget.value : tabSlide.value, [0, 0.5], [1, 0], "clamp") : 1,
  }), [foldHome, reducedMotion]);
  const shortcutStyle = useAnimatedStyle(() => ({
    opacity: reducedMotion ? tabSlideTarget.value : interpolate(tabSlide.value, [0.5, 1], [0, 1], "clamp"),
  }), [reducedMotion]);
  const showShortcut = foldHome && compact;
  // The folded bar's one button opens the bar again the moment it is touched,
  // in place. It used to send Home's own tap (scroll to the top, a second tap
  // refetching the feed), so the bar only opened once the header came back.
  const unfold = useCallback(() => {
    if (headerTranslateY) headerTranslateY.value = 0;
    tabSlideTarget.value = 0;
    tabSlide.value = withTiming(0, { duration: reducedMotion ? 0 : 220, easing: Easing.bezier(0.25, 1, 0.5, 1) });
  }, [headerTranslateY, reducedMotion]);

  const hideStyle = useAnimatedStyle(() => {
    // Snapped to exactly 1 at rest for the same reason as entranceStyle: this
    // view is a superview of the center button's UIVisualEffectView, and any
    // alpha below 1 anywhere above it kills the blur.
    const slide = docked ? 0 : Math.max(foldHome || (scroller && focusedRouteName === ScreenNames.Home) ? 0 : tabSlide.value, dragSlide.value);
    const o = interpolate(slide, [0, 0.5], [1, 0], "clamp");
    return {
      transform: [{ translateY: slide * TAB_BAR_SLIDE }],
      opacity: o > 0.999 ? 1 : o,
    };
  }, [docked, foldHome, scroller, focusedRouteName, TAB_BAR_SLIDE]);
  // Faint on purpose: a hint that the bar can come back, not a control.
  const handleStyle = useAnimatedStyle(() => ({ opacity: dragSlide.value * 0.3 }));

  return (
    <View pointerEvents="box-none" style={StyleSheet.absoluteFill}>
    {/* Only there while the bar is put away, so it never eats taps meant for
        the page. The handle itself sits flush on the screen's bottom edge
        rather than floating above the inset. */}
    {draggedAway && (
      <GestureDetector gesture={bringBack}>
        <View
          style={[styles.revealZone, { bottom: 0, height: lift + TAB_BAR_REVEAL_ZONE }]}
          accessibilityRole="button"
          accessibilityLabel={_copyNav("copy.3db65f8c2a7d", { defaultValue: "Navigation" })}
        >
          <Reanimated.View style={[styles.revealHandle, isLight ? styles.revealHandleLight : null, handleStyle]} />
        </View>
      </GestureDetector>
    )}
    <GestureDetector gesture={putAway}>
    <Reanimated.View
      style={[
        styles.outerWrap,
        { paddingBottom: bottomPadding + lift + xmasLift },
        edgeBar && { bottom: 0, paddingHorizontal: 0, paddingBottom: lift, backgroundColor: isLight ? MEDIA_LIGHT_BAR : "#000", borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: "#ffffff14" },
        hideStyle,
      ]}
      pointerEvents={draggedAway ? "none" : "box-none"}
    >
      {/* Solid behind Android's back, home and recents while the bar is up.
          Inside the bar's own layer, so it leaves and returns with it. */}
      {buttonStrip > 0 && !edgeBar && (
        <View
          testID="android-button-strip"
          pointerEvents="none"
          style={[styles.buttonStrip, { height: buttonStrip, backgroundColor: isLight ? MEDIA_LIGHT_BAR : "#000" }]}
        />
      )}
      <Reanimated.View style={[styles.dock, entranceStyle]}>
      <Reanimated.View
        style={[
          styles.navContainer,
          foldStyle,
          skin ? { borderRadius: skin.barBorder.borderRadius } : isLight && !isMinimal && !tint ? LIGHT_BOTTOM_PILL_SHADOW : null,
          isLight && !skin && !isMinimal ? styles.noLegacyShadow : null,
          tint ? tint.dock : null,
          edgeBar && { width: pillWidth, maxWidth: 540, shadowOpacity: 0, elevation: 0, borderRadius: 0, backgroundColor: isLight ? MEDIA_LIGHT_BAR : "#000" },
        ]}
      >
        {!edgeBar && <NavPillSurface />}
        {tint && !scroller ? (
          <KeepDarkScope>
            <View pointerEvents="none" style={[tint.surface, skin ? { borderRadius: skin.square ? 0 : skin.barBorder.borderRadius } : null]} />
          </KeepDarkScope>
        ) : null}
        <Reanimated.ScrollView
          key={edgeBar ? theme : "standard"}
          ref={scrollRef}
          // A fixed viewport preserves horizontal offset and slot geometry.
          style={[{ width: pillWidth, alignSelf: "flex-start" }, rowStyle]}
          pointerEvents={showShortcut ? "none" : "auto"}
          accessibilityElementsHidden={showShortcut}
          importantForAccessibility={showShortcut ? "no-hide-descendants" : "auto"}
          onLayout={barReorder.onViewportLayout}
          horizontal
          scrollEnabled={!barReorder.draggingId}
          showsHorizontalScrollIndicator={false}
          bounces={false}
          contentContainerStyle={[styles.navRow, edgeBar && { paddingHorizontal: 0 }]}
          pagingEnabled={edgeBar}
          // Five buttons per swipe (Settings, Appearance). Not pagingEnabled:
          // the pill's own edge padding makes its page wider than five slots.
          {...(navFives && !edgeBar ? FIVES : null)}
          snapToInterval={navFives && !edgeBar ? tabW * 5 : undefined}
          onScrollBeginDrag={moved ? undefined : buildAllSlots}
        >
          {barSlots.map((id, index) => {
            if (edgeBar && index < 5) {
              const create = id === CREATE_ID;
              const alerts = id === MEDIA_ALERTS ? ALERTS_ITEM : undefined;
              const shortsKey = id === MEDIA_SEARCH && showShorts;
              const route = id === MEDIA_HOME || shortsKey ? ScreenNames.Home : id === MEDIA_SEARCH ? ScreenNames.Explore
                : id === MEDIA_PROFILE ? ScreenNames.ProfileTab : create ? ScreenNames.UploadTab : ScreenNames.DM;
              const selected = !alerts && focusedRouteName === route && (route !== ScreenNames.Home || !!shortsKey === !!onShorts);
              const label = shortsKey ? _copyNav("copy.3c784a16cf27", { defaultValue: "Shorts" })
                : t(alerts ? alerts.labelKey : id === MEDIA_HOME ? "nav.home" : id === MEDIA_SEARCH ? "nav.explore" : id === MEDIA_MESSAGES ? "nav.messages" : create ? "nav.create" : "nav.profile");
              const glyph: IconName = alerts ? "Bell" : id === MEDIA_HOME ? "House" : shortsKey ? "Shorts" : id === MEDIA_SEARCH ? "Search"
                : id === MEDIA_MESSAGES ? "MessageEnvelope" : "User";
              const unread = !isAuthed ? 0 : alerts ? user?.notificationCount ?? 0 : id === MEDIA_MESSAGES ? messagesUnread : 0;
              const ink = selected ? "#ffffff" : "#b6b6bd";
              return (
                <Pressable key={id} accessibilityRole="button" accessibilityState={{ selected }}
                  accessibilityLabel={unread ? _copyNav("copy.79cea90fab21", { defaultValue: "{{value1}}, {{value2}} unread", value1: label, value2: unread }) : label}
                  style={[styles.tabButton, { width: tabW }]}
                  onPress={() => {
                    if (alerts) { if (isAuthed) handleScrollItemPress(alerts); else requireAuth(() => handleScrollItemPress(alerts)); return; }
                    haptic.select();
                    if (shortsKey || (id === MEDIA_HOME && onShorts)) {
                      navigation.navigate(ScreenNames.Home, { feedTab: shortsKey ? "short" : "all" });
                    } else handlePress(route);
                  }}>
                  {create ? (
                    <KeepDarkScope>
                      <View style={[
                        styles.mediaCreate,
                        // A little taller than an icon and its label together, centred in the bar.
                        scroller && { width: 54, height: 42, borderRadius: 13, top: 1, backgroundColor: colors.accent },
                        scroller && raisedKey(colors.accent),
                        scroller && isLight && { borderWidth: 1, borderColor: "rgba(11, 11, 13, 0.12)" },
                      ]}>
                        {scroller && <RaisedKeyShade radius={13} />}
                        <Icon name="Plus" size={scroller ? 29 : 26} color={scroller ? "#000" : "#fff"} />
                      </View>
                    </KeepDarkScope>
                  ) : (
                    <>
                      <View
                        ref={id === MEDIA_PROFILE ? profileGlyph : undefined}
                        collapsable={id === MEDIA_PROFILE ? false : undefined}
                        style={id === MEDIA_PROFILE && hideProfileGlyph ? { opacity: 0 } : undefined}
                      >
                        <Icon name={glyph} size={22} color={ink} fill={selected ? ink : undefined} />
                        {/* Kept out of the light pass, which turned the white digits black on the red. */}
                        {unread > 0 && (
                          <View pointerEvents="none" style={styles.mediaUnreadAnchor}>
                            <KeepDarkScope>
                              <View testID="media-unread" style={styles.mediaUnread}>
                                <Text allowFontScaling={false} numberOfLines={1} style={styles.mediaCount}>{unread > 99 ? "99+" : unread}</Text>
                              </View>
                            </KeepDarkScope>
                          </View>
                        )}
                      </View>
                      <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}
                        style={[styles.scrollerLabel, { color: ink, fontWeight: selected ? "700" : "500" }]}>{label}</Text>
                    </>
                  )}
                </Pressable>
              );
            }
            if (id === CREATE_ID && CENTER_TAB) {
              return (
                <NavButton
                  key={CREATE_ID}
                  icon={CENTER_TAB.icon}
                  label={t(CENTER_TAB.labelKey)}
                  isActive={state.routes[state.index]?.name === CENTER_TAB.name}
                  isCenter
                  routeName={CENTER_TAB.name}
                  onPress={handlePress}
                  index={index}
                  tabW={tabW}
                  animProgress={animProgress}
                />
              );
            }
            if (index >= built) return <View key={id} style={{ width: tabW }} />;
            const entry = barById.get(id);
            if (!entry) return null;
            if (edgeBar) {
              return entry.item ? (
                <ScrollNavButton key={id} icon={entry.item.icon} item={entry.item} label={t(entry.item.labelKey)}
                  onPress={handleScrollItemPress} tabW={tabW}
                  badgeCount={isAuthed ? entry.item.screen === ScreenNames.Notifications ? user?.notificationCount ?? 0 : entry.item.screen === ScreenNames.LiveChat ? publicChatUnread : 0 : 0} />
              ) : entry.tab ? (
                <NavButton key={id} icon={entry.tab.icon} label={t(entry.tab.labelKey)} isActive={focusedRouteName === entry.tab.name}
                  routeName={entry.tab.name} onPress={handlePress} index={index} tabW={tabW} animProgress={animProgress} />
              ) : null;
            }
            return (
              <BarSlot
                key={id}
                id={id}
                ctx={barReorder.ctx}
                lifted={barReorder.draggingId === id}
                entry={entry}
                label={t(entry.tab ? entry.tab.labelKey : entry.item?.labelKey ?? "")}
                isActive={!!entry.tab && state.routes[state.index]?.name === entry.tab.name}
                index={index}
                tabW={tabW}
                animProgress={animProgress}
                badgeCount={
                  entry.tab
                    ? entry.tab.name === ScreenNames.DM && isAuthed ? messagesUnread : 0
                    : entry.item?.screen === ScreenNames.Notifications && isAuthed
                      ? user?.notificationCount ?? 0
                      : entry.item?.screen === ScreenNames.LiveChat && isAuthed
                        ? publicChatUnread
                        : 0
                }
                onTabPress={handlePress}
                onItemPress={handleScrollItemPress}
              />
            );
          })}
        </Reanimated.ScrollView>
        {showShortcut && (
          <Reanimated.View style={[StyleSheet.absoluteFill, shortcutStyle]}>
            <NavButton
              icon="House"
              label={t("nav.home")}
              isActive
              routeName={ScreenNames.Home}
              onPress={unfold}
              onPressStart={unfold}
              index={0}
              tabW={TAB_BAR_PILL_HEIGHT}
              animProgress={animProgress}
            />
          </Reanimated.View>
        )}
      </Reanimated.View>
      {/* Beside the pill, not in it: the pill clips, and the snow and lights
          sit past its edges. It fades with the row when the bar folds. */}
      {xmas && !edgeBar ? (
        <Reanimated.View pointerEvents="none" style={[styles.xmasBox, { width: pillWidth }, rowStyle]}>
          <View style={styles.xmasPill}>
            <XmasPillDecor
              radius={skin?.square ? 0 : Number(skin?.barBorder.borderRadius ?? NAV_PILL_RADIUS)}
              ink={tint ? tint.ink : isMinimal ? MINIMAL_TAB_TEXT : skin ? skin.barIcon : "rgba(255, 255, 255, 0.72)"}
            />
          </View>
        </Reanimated.View>
      ) : null}
      {hasStageChip && <StageMiniPlayer />}
      </Reanimated.View>
    </Reanimated.View>
    </GestureDetector>
    </View>
  );
};

// iOS layer shadow under every theme's bar. Cast upward, like the light
// shadow above: the bar sits on the edge of the screen area and anything
// drawn below that edge is cut off in a straight line.
const DOCK_SHADOW = Platform.select({
  ios: { shadowColor: "#000", shadowOffset: { width: 0, height: -10 }, shadowOpacity: 0.1, shadowRadius: 6 },
  default: {},
});

// Light media navigation: written dark like every screen and turned white by the
// light colour pass, which keeps pure black (a media well) as it is.
const MEDIA_LIGHT_BAR = "#030303";

const styles = StyleSheet.create({
  dock: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "center",
  },
  revealZone: {
    position: "absolute",
    left: 0,
    right: 0,
    // Height is set inline, clear of a comment box resting above it.
    alignItems: "center",
    justifyContent: "flex-end",
  },
  // A small tab growing out of the bottom edge: rounded on top only.
  revealHandle: {
    width: 36,
    height: 3,
    borderTopLeftRadius: 2,
    borderTopRightRadius: 2,
    backgroundColor: "#fff",
  },
  revealHandleLight: {
    backgroundColor: "#000",
  },
  mediaCreate: { width: 36, height: 36, borderRadius: 18, backgroundColor: "#292929", alignItems: "center", justifyContent: "center" },
  // Starts at the icon's corner and grows outwards, so "99+" leaves the icon in
  // view. The wide anchor gives the digits room to measure (see badgeAnchor).
  mediaUnreadAnchor: { position: "absolute", left: 13, top: -5, width: 40, alignItems: "flex-start" },
  mediaUnread: { minWidth: 18, height: 18, paddingHorizontal: 4, borderRadius: 9, backgroundColor: "#e0142d", alignItems: "center", justifyContent: "center" },
  mediaCount: { fontSize: 11, lineHeight: 14, fontWeight: "700", color: "#ffffff", textAlign: "center", fontVariant: ["tabular-nums"] },
  scrollerLabel: { color: "#b6b6bd", fontWeight: "600", fontSize: 11, lineHeight: 14, marginTop: 3 },
  outerWrap: {
    position: "absolute",
    bottom: -TAB_BAR_DROP,
    left: 0,
    right: 0,
    alignItems: "center",
    paddingHorizontal: 8,
  },
  // The wrapper hangs TAB_BAR_DROP below the screen: start at the screen's edge.
  buttonStrip: { position: "absolute", left: 0, right: 0, bottom: TAB_BAR_DROP },
  xmasBox: { position: "absolute", left: 0, top: 0, bottom: 0, justifyContent: "center" },
  xmasPill: { height: TAB_BAR_PILL_HEIGHT },
  navContainer: {
    width: "72%",
    maxWidth: 340,
    borderRadius: NAV_PILL_RADIUS,
    overflow: "hidden",
    ...DOCK_SHADOW,
  },
  // Light themes draw the softer LIGHT_BOTTOM_PILL_SHADOW instead.
  noLegacyShadow: Platform.select({ ios: { shadowOpacity: 0 }, default: {} }),
  navRow: {
    flexDirection: "row",
    alignItems: "center",
    height: TAB_BAR_PILL_HEIGHT,
    paddingHorizontal: NAV_EDGE_PAD,
  },
  // Every destination, including Create, uses the same slot width.
  tabButton: {
    alignItems: "center",
    justifyContent: "center",
    height: TAB_BAR_PILL_HEIGHT,
  },
  centerButton: {
    height: TAB_BAR_PILL_HEIGHT,
    alignItems: "center",
    justifyContent: "center",
  },
  centerIconWrap: {
    // Web: w-9 h-9 rounded-xl inside a w-12 h-12 tap target.
    width: 36,
    height: 36,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    position: "relative",
    backgroundColor: "rgba(255, 255, 255, 0.18)",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.30)",
  },
  centerInk: {
    backgroundColor: "#0B0B0D",
    borderColor: "transparent",
    boxShadow: "0px 2px 8px rgba(0,0,0,0.18)",
  },
  // Web: drop-shadow only on the active icon — inactive tabs stay flat/dim.
  activeGlow: glowIcon("#FFFFFF", 8, 0.55),
  // A drag lifts the icon off the pill: give it a fill so it reads as held,
  // inset like the pill's own padding so the pill's edge never cuts it off.
  liftedFill: {
    position: "absolute",
    top: 4,
    bottom: 4,
    left: 6,
    right: 6,
    borderRadius: 14,
    backgroundColor: "rgba(255, 255, 255, 0.16)",
  },
  scrollNavItem: {
    alignItems: "center" as const,
    justifyContent: "center" as const,
    height: TAB_BAR_PILL_HEIGHT,
  },
  // The 22pt icons (Home, Messages, Search, Assistant) are bigger than this
  // 20pt box. Without centring they hung off its bottom-right corner and sat
  // visibly low in the pill; centred, they overflow evenly on every side.
  iconWrap: {
    position: "relative",
    width: 20,
    height: 20,
    alignItems: "center",
    justifyContent: "center",
  },
  // The count used to sit absolutely inside the 20pt icon box, and an absolute
  // child is only offered its parent's width to measure in: past one digit
  // ("12", "99+") the text no longer fit and numberOfLines cut it to "…".
  // This anchor is wide enough for "99+" and the pill grows leftwards in it,
  // its right edge where it always was.
  badgeAnchor: {
    position: "absolute",
    top: -6,
    right: -10,
    width: 40,
    alignItems: "flex-end",
  },
  badge: {
    minWidth: 16,
    height: 16,
    paddingHorizontal: 3,
    borderRadius: 8,
    // White-on-black, like every other count badge in the app — see HomeHeader.
    backgroundColor: "#FAFAFA",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "rgba(0, 0, 0, 0.35)",
  },
  badgeText: {
    color: "#09090B",
    fontSize: 11,
    fontWeight: "800",
    lineHeight: 13,
  },
});

export default memo(FloatingBottomTabBar, perfPropsEqual("TabBar"));
