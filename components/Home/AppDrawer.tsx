/** The key useSurfaceDraft gave this field on the App screen, so a saved query survives the switch. */
import { usePanelScrollEvents } from "../../hooks/useFeedScrollLifecycle";
import { SEARCH_INPUT_CLEAR, useSearchFieldMaterial } from '../../hooks/useSearchFieldMaterial';
import { DIGITAL_PURCHASES_ENABLED, IS_APP_STORE_BUILD, TOKEN_SPENDING_ENABLED } from "../../config/storefront";
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, memo } from "react";
import {
  View,
  Text,
  TextInput,
  ScrollView,
  Alert,
  TouchableOpacity,
  StyleSheet,
  useWindowDimensions,
  BackHandler,
  Keyboard,
  Platform,
} from "react-native";
import type { ThemeSkin } from "../../theme/skins";
import SheetBackdrop, { useSheetBackdrop } from "../ui/SheetBackdrop";
import MenuFrost, { MenuFrostAccent, frostControlFills, frostKind } from "./MenuFrost";
import { registerNavigationOverlay } from "../../libs/clear-for-navigation";
import { holdThemeBackdrop } from "../../libs/themeBackdrop";
import GlassModal from "../ui/GlassModal";
import { glowLine } from "../ui/glow";
import WhenOpened from "../ui/WhenOpened";
import PrimaryButton from "../ui/PrimaryButton";
import { currentProfileId, listProfiles } from "../../libs/profiles";
import { Image } from "expo-image";
import { CommonActions, useNavigation, useNavigationState } from "@react-navigation/native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import { Haptics } from "../../libs/haptics";
import { LinearGradient } from "expo-linear-gradient";
import Animated, {
  LinearTransition,
  useDerivedValue,
  useSharedValue,
  useAnimatedReaction,
  type SharedValue,
  useAnimatedStyle,
  withTiming,
  runOnJS,
  Easing,
  interpolate,
} from "react-native-reanimated";
import Avatar from "../common/Avatar";
import MenuAccountSwitcher from "./MenuAccountSwitcher";
import { DhbCoin } from "../common/DhbCoin";
import Icon, { type IconName } from "../ui/Icon";
import { formatCompactNumber } from "../../libs/numbers.util";
import { HIDDEN_BALANCE, setBalanceHidden, useBalanceHidden } from "../../libs/balancePrivacy";
import { filterNavRows } from "../../libs/navSearch";
import { useUser, useAuthState, useAuthActions } from "../../context/AuthContext";
import { useAppTokens, useAppTokensConfig } from "../../hooks/useAppTokens";
import { canManageAgents } from '../../libs/agent-access';
import { useTotalUnreadMessagesCount } from "../../store/dm.store";
import { usePublicChatMenuCount } from "../../hooks/usePublicChatUnread";
import { usePublicChatOnBar } from "../../libs/publicChatOnBar";
import { ScreenNames } from "../../navigation/ScreenNames";
import { WEBSITE_LINK } from "../../config/links";
import { getAvatarUrl, getBadgeUrlFor } from "../../libs/misc";
import { toastError, toastInfo } from "../../libs";
import { openInApp } from "../../libs/links.utils";
import { useTranslation } from "react-i18next";
import { useAppTheme } from "../../context/ThemeContext";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { COLOURFUL, COLOURFUL_GROUPS, MINIMAL_LIGHT, SYSTEM_LIGHT } from "../../theme/colors";
import { themeIconUrl } from "../../theme/icons";
import { ReorderItem, justDropped, useReorder, type ReorderCtx } from "../common/Reorder";
import { usePerfProbe, perfPropsEqual } from "../../libs/perfTrace";
import { armReturnTrip, menuRestoreComing, returnTripActive, subscribePageEvents, subscribeReturnTrip, takeMenuRestore, takePeekCancel } from "../../libs/returnTrip";
import { applyNavOrder, navOrderId, resetNavOrder, saveNavOrder, useNavOrder, toggleHomeShortcut } from "../../libs/navOrder";
import SearchRequestPrompt from "../Search/SearchRequestPrompt";
import { useAppPrefs } from "../../hooks/useAppPrefs";
import { defaultMenuGroupOf, favoritesGroup, groupMenuItems, MENU_GROUPS, type MenuGroup } from "../../libs/menuGroups";
import { FanBadgeEntry } from "../FanBadge/FanBadgeEntry";
import { saveMenuFavorites, toggleMenuFavorite, useMenuFavorites } from "../../libs/menuFavorites";
import { moveMenuTile, saveMenuGroupMoves, useMenuGroupMoves } from "../../libs/menuGroupMoves";
import { applyMenuGroupOrder, saveMenuGroupOrder, useMenuGroupOrder } from "../../libs/menuGroupOrder";
import NameBadge from "../common/NameBadge";
import { countWord } from '../../libs/count-word';

// The menu is a bottom sheet: grab handle, who is signed in, the search field,
// then a four-column grid of the same glossy 3D icons the web menu uses. It
// rises from the bottom in every locale, so there is no RTL mirroring to get
// wrong the way the old side drawer had to.

const OPEN_TIMING = { duration: 300, easing: Easing.bezier(0.25, 0.1, 0.25, 1) };
const CLOSE_TIMING = { duration: 220, easing: Easing.bezier(0.25, 0.1, 0.25, 1) };
const TAB_TIMING = { duration: 280, easing: Easing.bezier(0.16, 1, 0.3, 1) };
/**
 * A tile that opens a page keeps the menu up until that page has slid in
 * under it, then the menu fades: sliding it away at once showed Home between
 * the two (Requests: Menu > Build flashed Home). The most it waits.
 */
const HANDOFF_MAX_MS = 700;
const HANDOFF_FADE = { duration: 160, easing: Easing.bezier(0.25, 0.1, 0.25, 1) };

const VELOCITY_THRESHOLD = 500;
// Fraction of the sheet height a downward drag has to cover to count as a close.
const POSITION_THRESHOLD = 0.2;
// Web caps its sheet at 85dvh; same here.
const SHEET_HEIGHT_RATIO = 0.85;
const PARKED = 4000;

const GRID_GAP = 8;
const GRID_PADDING = 16;
const GRID_COLUMNS = 4;
// The sheet's 1px left and right borders sit inside the screen width.
const SHEET_BORDER_X = 2;
const ICON_SIZE = 44;
// Tabs and Folders lay the menu out three a row with bigger art (libs/menuLayout).
const BIG_COLUMNS = 3;
const BIG_ICON_SIZE = 58;
const BIG_TILE_HEIGHT = 104;
// While a held tile waits at the side, the next tab peeks in by this much of a page.
const EDGE_PEEK = 0.05;
// The tiles of the tab a held tile was carried to glide aside for it.
const CARRY_SLIDE = LinearTransition.duration(320).easing(Easing.bezier(0.22, 1, 0.36, 1));
// The carried tile's glide into its gap, before it joins that tab.
const CARRY_DROP_MS = 280;

// Per-theme 3D artwork is served by the website (public/theme-icons/<theme>/),
// the same files the web menu draws, so both stay on one set. expo-image keeps
// them in its disk cache after the first open.

interface DrawerItem {
  icon: IconName;
  /** i18n key for the label (resolved with t() at render). */
  labelKey: string;
  screen?: string;
  params?: Record<string, any>;
  url?: string;
  requiresAuth?: boolean;
  /** Left out of the App Store build — see config/storefront. */
  storefrontHidden?: boolean;
  /** Paid only in in-app Tokens: shown on iOS once Tokens are sold through Apple. */
  tokenFeature?: boolean;
  /** Screen lives inside the bottom-tab navigator (Root), so it needs nested navigation. */
  tab?: boolean;
  /**
   * Only listed while the menu search matches it — web's SEARCH_ONLY_ITEMS.
   * A real page reached from inside another one (Bridge from the wallet), so
   * the resting menu stays the length it is.
   */
  searchOnly?: boolean;
  disabled?: boolean;
  disabledMessage?: string;
}

// Mirrors the web sidebar (NAV_ITEMS in cosmic-echo-hero's app.constants) —
// same order, labels and icons. Items with a native screen navigate in-app;
// the rest open the corresponding page on the website.
/**
 * iPhone Larger Text grew the menu header and group tabs until the counts
 * wrapped over each other and the last tab ran off (Requests 121cc168).
 * They still grow, up to this much.
 */
const MENU_TEXT_MAX_SCALE = 1.15;

const NAV_ITEMS: DrawerItem[] = [
  // Search-only: Home and its feed tabs are already on the main screen twice.
  { icon: "House", labelKey: "nav.home", screen: ScreenNames.Home, tab: true, searchOnly: true },
  { icon: "User", labelKey: "nav.profile", screen: ScreenNames.Profile, requiresAuth: true },
  { icon: "Search", labelKey: "nav.explore", screen: ScreenNames.Explore, tab: true },
  { icon: "Bell", labelKey: "nav.notifications", screen: ScreenNames.Notifications, requiresAuth: true },
  { icon: "MessageSquare", labelKey: "nav.messages", screen: ScreenNames.DM, requiresAuth: true, tab: true },
  { icon: "Users", labelKey: "nav.communities", screen: ScreenNames.Communities },
  { icon: "Sparkles", labelKey: "nav.assistant", screen: ScreenNames.AIChat, tab: true },
  { icon: "SettingsCog", labelKey: "nav.settings", screen: ScreenNames.AccountSettings, requiresAuth: true },
  // Riftn Books: read and publish books and serials. First in Create, as on web.
  { icon: "BookOpen", labelKey: "books.navTile", screen: ScreenNames.Books },
  { icon: "Scissors", labelKey: "creator.editor", screen: ScreenNames.MediaEditor },
  { icon: "Creator", labelKey: "commandCentre.creator", screen: ScreenNames.Creator },
  { icon: "Trophy", labelKey: "nav.leaderboard", screen: ScreenNames.Leaderboard },
  { icon: "ChartColumn", labelKey: "nav.stats", screen: ScreenNames.Stats },
  { icon: "Bookmark", labelKey: "nav.bookmarks", screen: ScreenNames.MyLibrary, params: { initialTab: "saved" }, requiresAuth: true },
  { icon: "Folder", labelKey: "myFiles.title", screen: ScreenNames.MyFiles, requiresAuth: true },
  // Passes initialTab explicitly so returning here from the Staking entry
  // (same screen, different tab) resets to Buy instead of keeping Stake.
  { icon: "Wallet", labelKey: "nav.wallet", screen: ScreenNames.Dpay, params: { initialTab: "wallet" }, requiresAuth: true, storefrontHidden: true, tokenFeature: true },
  { icon: "Users", labelKey: "network.friends", screen: ScreenNames.FollowList, requiresAuth: true },
  { icon: "CalendarDays", labelKey: "nav.events", screen: ScreenNames.Events },
  { icon: "Mic", labelKey: "nav.stages", screen: ScreenNames.Stages },
  { icon: "Lightbulb", labelKey: "nav.featureRequests", screen: ScreenNames.FeatureRequests },
  { icon: "MessageSquare", labelKey: "stats.feedback.title", screen: ScreenNames.Feedback },
  // Staking lives as a tab inside the wallet (Dpay) screen rather than its own
  // route, so it deep-links there. Web has it as a separate sidebar entry.
  { icon: "Vault", labelKey: "nav.staking", screen: ScreenNames.Dpay, params: { initialTab: "stake" }, requiresAuth: true, storefrontHidden: true, tokenFeature: true },
  // Earnings: every income source in tokens (EarningsScreen). The iPhone build
  // keeps Your week (counts only) here instead, so Money is never left with
  // one row there and shows no token amounts (App Store 3.1.1).
  { icon: "ChartColumn", labelKey: "nav.earnings", screen: IS_APP_STORE_BUILD ? ScreenNames.MyWeek : ScreenNames.Earnings, requiresAuth: true },
  // Activity has no row of its own: it is the Market's Activity tab.
  // Powers unlocked by holding DHB: hidden in the App Store build, where
  // crypto may not unlock features (guideline 3.1.1).
  { icon: "Zap", labelKey: "nav.superpowers", screen: ScreenNames.SuperPowers },
  // Emoji, sticker and GIF packs — creating one is a badge perk, so it sits with
  // the other things staking buys. Browsing and adding packs is open to all.
  { icon: "Smile", labelKey: "creatorPacks.title", screen: ScreenNames.Packs },
  { icon: "Vote", labelKey: "nav.governance", screen: ScreenNames.Governance, storefrontHidden: true },
  // Downvoted posts, bans and ban appeals. Votes are left out of the App
  // Store build inside the screen, so the page itself stays.
  { icon: "Scale", labelKey: "nav.moderation", screen: ScreenNames.Moderation },
  { icon: "Landmark", labelKey: "nav.dao", screen: ScreenNames.Dao, storefrontHidden: true },
  { icon: "Target", labelKey: "screens.work", screen: ScreenNames.Work, storefrontHidden: true },
  { icon: "Handshake", labelKey: "nav.affiliate", screen: ScreenNames.Affiliate, requiresAuth: true, storefrontHidden: true, tokenFeature: true },
  { icon: "Briefcase", labelKey: "nav.careers", screen: ScreenNames.Careers },
  // Search-only on the web sidebar; here it sits beside Careers, which links
  // to it for the ambassador role.
  { icon: "Star", labelKey: "nav.creators", screen: ScreenNames.Creators },
  { icon: "Store", labelKey: "screens.stores", screen: ScreenNames.Stores },
  // The one market row: NFTs & Fractions. The old separate Market row
  // (nav.market, saved as fractions.title) folded into it; saved orders, pins
  // and favourites that still name it map here (libs/navOrder RETIRED_NAV_IDS).
  { icon: "Gem", labelKey: "nav.nfts", screen: ScreenNames.Fractions, params: { tab: "nfts" }, storefrontHidden: true },
  { icon: "AtSign", labelKey: "screens.usernames", screen: ScreenNames.Usernames, storefrontHidden: true },
  { icon: "IdCard", labelKey: "screens.accounts", screen: ScreenNames.Accounts, storefrontHidden: true },
  // Web sidebar: AI Agents sits just above Advertising.
  { icon: "Bot", labelKey: "nav.agents", screen: ScreenNames.Agents },
  { icon: "Megaphone", labelKey: "ads.advertiseTitle", screen: ScreenNames.Advertise, storefrontHidden: true },
  { icon: "Megaphone", labelKey: "nav.ads", screen: ScreenNames.Ads, requiresAuth: true, storefrontHidden: true },
  { icon: "Tv", labelKey: "nav.tv", screen: ScreenNames.TV, storefrontHidden: true },
  // Music videos, tracks and radio, next to Live TV as on web. Its own page
  // (the same MusicFeed / ImmersiveMusic as Home's Music tab), so Back from it
  // returns to the menu and Home keeps the feed tab it was on (Requests d76d54ec).
  { icon: "Music", labelKey: "nav.music", screen: ScreenNames.Music },
  { icon: "LayoutGrid", labelKey: "miniApps.store.title", screen: ScreenNames.Apps, storefrontHidden: true },
  // Sits between Stores and Glossary, as on the web sidebar. Only the games
  // that work on a touchscreen are listed — see config/arcade-games.
  { icon: "Gamepad2", labelKey: "nav.arcade", screen: ScreenNames.Arcade },
  // Play coins only (SillyCoin, StreamWich, PlayCoins), kept apart from the real wallet.
  { icon: "Coins", labelKey: "nav.playcoins", screen: ScreenNames.PlayCoins },
  // The third-party mini app store has its own storefront review pending.
  { icon: "ArrowDownToLine", labelKey: "converter.import", screen: ScreenNames.Converter, requiresAuth: true, storefrontHidden: true },
  { icon: "Scroll", labelKey: "comparison.title", screen: ScreenNames.Compare, storefrontHidden: true },
  { icon: "Map", labelKey: "nav.guide", screen: ScreenNames.Guide },
  { icon: "Scroll", labelKey: "nav.glossary", screen: ScreenNames.Glossary },
  { icon: "Plug", labelKey: "nav.connectAi", screen: ScreenNames.Connect },
  { icon: "BookOpen", labelKey: "nav.docs", url: `${WEBSITE_LINK}/docs`, storefrontHidden: true },
  { icon: "Blog", labelKey: "nav.blog", url: `${WEBSITE_LINK}/docs/blog`, storefrontHidden: true },
  // Search-only on web too. Hidden on iOS: both pages exist to sell a plan.
  { icon: "Crown", labelKey: "nav.premium", screen: ScreenNames.Premium, storefrontHidden: true, searchOnly: true },
  { icon: "Tag", labelKey: "nav.pricing", screen: ScreenNames.Pricing, storefrontHidden: true, searchOnly: true },
  // More search-only pages, the same ones the web menu search reveals.
  { icon: "Trophy", labelKey: "top100.title", screen: ScreenNames.Top100, searchOnly: true },
  { icon: "Target", labelKey: "work.myBounties", screen: ScreenNames.WorkHistory, requiresAuth: true, storefrontHidden: true, searchOnly: true },
  { icon: "Wallet", labelKey: "buyCoins.title", screen: ScreenNames.Dpay, params: { initialTab: "buy" }, requiresAuth: true, storefrontHidden: true, searchOnly: true },
  { icon: "MessageSquare", labelKey: "publicChat.title", screen: ScreenNames.LiveChat, searchOnly: true },
  { icon: "CalendarDays", labelKey: "planned.title", screen: ScreenNames.Planned, requiresAuth: true, searchOnly: true },
  { icon: "Tv", labelKey: "liveStudio.title", screen: ScreenNames.LiveStudio, requiresAuth: true, searchOnly: true },
  { icon: "ScanLine", labelKey: "botCheckPage.title", screen: ScreenNames.BotCheck, searchOnly: true },
  { icon: "Users", labelKey: "meetPeople.title", screen: ScreenNames.MeetPeople, searchOnly: true },
  { icon: "ChartColumn", labelKey: "launchpad.title", screen: ScreenNames.Launchpad, storefrontHidden: true, searchOnly: true },
];

/** Default menu order as saved ids (libs/navOrder): what a first drag merges into. */
const DEFAULT_MENU_IDS = NAV_ITEMS.filter((item) => !item.searchOnly).map((item) => navOrderId(item.labelKey));

// Row → 3D artwork (web ThemeIconKey). Rows without a bespoke render borrow the
// closest one: a flat glyph beside the glossy set reads as a broken tile, so
// the glyph is only the fallback for art that fails to download.
// Earnings, Activity and Stats sit near each other, so each keeps its own art.
// Theme artwork belongs to phone menus. The web desktop sidebar keeps its
// custom vectors for Editor and Creator.
const ICON_KEYS: Record<string, string> = {
  "comparison.title": "glossary",
  "books.navTile": "books",
  "creator.editor": "videos", "commandCentre.creator": "paint",
  "nav.home": "home", "nav.profile": "profile", "nav.explore": "search", "nav.prompt": "wand",
  "nav.notifications": "notifications", "nav.messages": "messages", "nav.communities": "communities",
  "nav.assistant": "assistant", "nav.settings": "settings", "nav.leaderboard": "trophy",
  "nav.stats": "stats", "nav.earnings": "buy", "nav.activity": "live", "nav.bookmarks": "bookmarks", "myFiles.title": "files", "nav.command": "command", "nav.events": "events",
  "stats.feedback.title": "messages", "nav.stages": "stages", "nav.featureRequests": "features", "nav.staking": "staking",
  "nav.superpowers": "superpowers", "nav.governance": "governance", "nav.moderation": "moderation", "nav.dao": "dao",
  "screens.work": "bounties", "nav.careers": "careers", "screens.stores": "stores",
  "nav.market": "market", "nav.nfts": "nfts", "screens.usernames": "usernames", "screens.accounts": "accounts",
  "ads.advertiseTitle": "ads", "nav.ads": "ads", "nav.tv": "tv", "nav.music": "audio", "network.friends": "accounts", "nav.arcade": "arcade", "nav.playcoins": "wallet", "miniApps.store.title": "stores", "nav.glossary": "glossary",
  "nav.wallet": "buy", "creatorPacks.title": "images", "nav.affiliate": "subscriptions",
  "nav.creators": "subscriptions", "nav.agents": "assistant", "converter.import": "videos",
  "nav.guide": "pinned", "nav.connectAi": "command", "nav.docs": "posts",
  "nav.blog": "email", "nav.premium": "boost", "nav.pricing": "buy",
  "top100.title": "trophy", "work.myBounties": "bounties", "buyCoins.title": "buy", "publicChat.title": "messages",
  "planned.title": "events", "liveStudio.title": "live", "launchpad.title": "buy", "botCheckPage.title": "botcheck", "meetPeople.title": "communities",
};

/** What the themes layer hands us; null for system/minimal (dark glass). */
type SheetSkin = ThemeSkin;

/**
 * One label size for the whole grid. Each tile used to shrink its own long
 * word to fit, so "Notifications" and "Communities" sat smaller than "Home"
 * beside them. The widest single word is measured once (hidden, off screen),
 * every label takes the size that word needs, and the result is kept for the
 * session per font scale, tile width and language.
 */
const TILE_LABEL_SIZE = 11.5;
const TILE_LABEL_MIN_SCALE = 0.87;
// Tile paddingHorizontal (4) each side, plus its 1px border each side.
const TILE_LABEL_INSET = 10;
const labelScaleCache = new Map<string, number>();

function useTileLabelSize(labels: string[], tileWidth: number) {
  const avail = tileWidth - TILE_LABEL_INSET;
  const words = useMemo(() => Array.from(new Set(labels.filter((label) => !label.includes(" ")))), [labels]);
  const { fontScale = 1 } = useWindowDimensions();
  const key = `${fontScale}|${avail}|${words.join("\u0001")}`;
  const [scale, setScale] = useState<number | undefined>(() => labelScaleCache.get(key));
  const widths = useRef<Map<string, number>>(new Map());
  useEffect(() => {
    widths.current = new Map();
    setScale(labelScaleCache.get(key));
  }, [key]);
  const report = useCallback((word: string, width: number) => {
    widths.current.set(word, width);
    if (widths.current.size < words.length) return;
    const widest = Math.max(...widths.current.values());
    const next = Math.max(TILE_LABEL_MIN_SCALE, Math.min(1, avail / Math.max(widest, 1)));
    labelScaleCache.set(key, next);
    setScale(next);
  }, [avail, key, words.length]);
  const measurer = scale === undefined && words.length > 0 ? (
    <View pointerEvents="none" style={styles.labelMeasure} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {words.map((word) => (
        <Text key={word} style={[styles.tileLabel, styles.labelMeasureText]} onLayout={(e) => report(word, e.nativeEvent.layout.width)}>
          {word}
        </Text>
      ))}
    </View>
  ) : null;
  return { size: TILE_LABEL_SIZE * (scale ?? 1), measurer };
}

interface TileProps {
  /** Three-a-row tile (Tabs and Folders layouts): bigger art and name. */
  big?: boolean;
  label: string;
  /** The grid's shared label size (useTileLabelSize). */
  labelSize?: number;
  icon: IconName;
  iconUrl?: string;
  iconColor?: string;
  width: number;
  active?: boolean;
  badgeCount?: number;
  disabled?: boolean;
  soonLabel: string;
  skin: SheetSkin | null;
  /** War keeps its tactical HUD frame and offline fallback colour. */
  hud: boolean;
  square: boolean;
  /** Held up by a drag (components/common/Reorder). */
  lifted?: boolean;
  onPress: () => void;
  onLongPress?: () => void;
  /** Colourful: the tile's group colour (theme/colors COLOURFUL_GROUPS). */
  tint?: string;
  /** Minimal: a line icon in a cell of the hairline grid, no box of its own. */
  line?: boolean;
}


const MAIN_TILE_TINT = "#6586a9";
// Colourful tiles: one glossy colour block per group (top, bottom, rim),
// with every icon drawn white so a group never mixes colours.
const COLOURFUL_TILES: Record<string, [string, string, string]> = {
  [MAIN_TILE_TINT]: ["#3d4fb0", "#1b2066", "#a5b2ff"],
  [COLOURFUL_GROUPS.create]: ["#8b3dff", "#4a14a6", "#cda0ff"],
  [COLOURFUL_GROUPS.discover]: ["#b8812c", "#5a380c", "#ffcd6e"],
  [COLOURFUL_GROUPS.money]: ["#1fa85a", "#0a4f27", "#78ffaa"],
  [COLOURFUL_GROUPS.riftn]: ["#2366c4", "#0b2a5e", "#82c3ff"],
};
const COLOURFUL_ART_FILTER = "grayscale(1) brightness(1.9) contrast(1.05)";
// The lit group tab's fill (web: colourful.css [data-menu-tabs][data-active-group]).
// The group colour stays on the rim and glow; a see-through fill of the bright
// colour put white words on pale gold, which could not be read.
const COLOURFUL_TAB_FILL: Record<string, string> = {
  [COLOURFUL_GROUPS.main]: "#6b4a12",
  [COLOURFUL_GROUPS.create]: "#6a2ad6",
  [COLOURFUL_GROUPS.discover]: "#8a5a18",
  [COLOURFUL_GROUPS.money]: "#137a40",
  [COLOURFUL_GROUPS.riftn]: "#1a4c96",
};

// Menu artwork already on this phone. Its tile waits a moment for it, so a
// group does not open on plain outlines that turn into the real icons.
const readyArt = new Set<string>();
const ART_WAIT_MS = 400;
const MENU_ART_AFTER_MS = 5000;

function warmMenuArt(urls: (string | undefined)[]) {
  for (const url of new Set(urls)) {
    if (!url || readyArt.has(url)) continue;
    void Image.prefetch(url, { cachePolicy: "memory-disk" }).then((ok) => { if (ok) readyArt.add(url); }).catch(() => {});
  }
}

// A cached URL does not mean this native view has displayed a frame.
// Each mount shows its glyph if its own artwork is not visible in time.
function TileIcon({ iconUrl, icon, big, colour, filtered }: Pick<TileProps, "iconUrl" | "icon" | "big"> & { colour: string; filtered: boolean }) {
  const [shown, setShown] = useState(false);
  const [glyph, setGlyph] = useState(() => !iconUrl || !readyArt.has(iconUrl));
  useEffect(() => {
    if (glyph || shown) return;
    const timer = setTimeout(() => setGlyph(true), ART_WAIT_MS);
    return () => clearTimeout(timer);
  }, [glyph, shown]);
  return (
    <>
      {!shown && glyph && <Icon name={icon} size={big ? 34 : 26} color={colour} strokeWidth={1.6} />}
      {iconUrl && (
        <View style={[StyleSheet.absoluteFill, filtered && { filter: COLOURFUL_ART_FILTER }]}>
          <Image
            source={{ uri: iconUrl }}
            style={StyleSheet.absoluteFill}
            contentFit="contain"
            cachePolicy="memory-disk"
            transition={0}
            onDisplay={() => { readyArt.add(iconUrl); setShown(true); }}
            onError={() => { readyArt.delete(iconUrl); setShown(false); setGlyph(true); }}
          />
        </View>
      )}
    </>
  );
}

/** The hairlines round and between the tiles; they hold still while a tile is dragged. */
function GridLines({ rows, columns, light }: { rows: number; columns: number; light: boolean }) {
  const borderColor = light ? "hsla(0, 0%, 0%, 0.14)" : "rgba(255, 255, 255, 0.15)";
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderTopWidth: 1, borderLeftWidth: 1, borderColor }]}>
      {Array.from({ length: rows }, (_, row) => (
        <View key={row} style={{ flex: 1, flexDirection: "row", borderBottomWidth: 1, borderColor }}>
          {Array.from({ length: columns }, (__, column) => <View key={column} style={{ flex: 1, borderRightWidth: 1, borderColor }} />)}
        </View>
      ))}
    </View>
  );
}

const Tile = memo<TileProps>(({ big = false, label, labelSize, icon, iconUrl, iconColor, width, active, badgeCount = 0, disabled, soonLabel, skin, hud, square, lifted, onPress, onLongPress, tint, line }) => {
  // Frosted sheet: no outlines, a soft fill, the accent when on.
  const frostFill = React.useContext(MenuFrostAccent);
  const glyphColor = iconColor ?? (hud
    ? skin?.tabIconActive ?? "#22D3EE"
    : active ? skin?.tabIconActive ?? "#FFFFFF" : skin?.tabIcon ?? "rgba(255,255,255,0.9)");
  const cfTile = tint ? COLOURFUL_TILES[tint] : undefined;
  return (
    <TouchableOpacity
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: !!active, disabled: !!disabled }}
      activeOpacity={disabled ? 1 : 0.7}
      onPress={onPress}
      onLongPress={onLongPress}
      style={[
        styles.tile,
        big && styles.tileBig,
        { width },
        Platform.OS === "android" ? skin?.strip : skin?.card,
        active && styles.tileActive,
        active && skin?.stripActive,
        square && styles.square,
        disabled ? { opacity: 0.45 } : null,
        lifted && styles.tileLifted,
        frostFill ? { borderWidth: 0, shadowOpacity: 0, elevation: 0, backgroundColor: active ? frostFill.active : frostFill.idle } : null,
        cfTile ? {
          backgroundColor: cfTile[1],
          borderColor: cfTile[2] + (active ? "f2" : "73"),
          borderRadius: square ? 0 : 16,
          shadowColor: active ? cfTile[2] : "#000",
          shadowOpacity: active ? 0.55 : 0.4,
          shadowRadius: active ? 12 : 8,
          shadowOffset: { width: 0, height: active ? 0 : 4 },
        } : null,
        line && [styles.tileLine, big ? styles.tileLineBig : styles.tileLineSmall, !active && !lifted && styles.tileLineIdle],
      ]}
    >
      {cfTile ? (
        <>
          <LinearGradient
            pointerEvents="none"
            colors={[cfTile[0], cfTile[1]]}
            start={{ x: 0.5, y: 0 }}
            end={{ x: 0.5, y: 1 }}
            style={[StyleSheet.absoluteFill, { borderRadius: square ? 0 : 15 }]}
          />
          <LinearGradient
            pointerEvents="none"
            colors={["rgba(255,255,255,0.22)", "rgba(255,255,255,0)"]}
            start={{ x: 0.5, y: 0 }}
            end={{ x: 0.5, y: 0.6 }}
            style={[StyleSheet.absoluteFill, { borderRadius: square ? 0 : 15 }]}
          />
        </>
      ) : null}
      <View style={[styles.tileIcon, big && styles.tileIconBig, line && styles.tileIconLine]}>
        <TileIcon key={iconUrl} iconUrl={iconUrl} icon={icon} big={big && !line} colour={cfTile ? "#ffffff" : glyphColor} filtered={!!cfTile} />
        {badgeCount > 0 && (
          <View className="dark-surface" style={{ position: "absolute", top: -3, right: -5, minWidth: 18, height: 18, paddingHorizontal: 4, borderRadius: 9, backgroundColor: "#ef4444", alignItems: "center", justifyContent: "center" }}>
            <Text style={{ color: "#ffffff", fontSize: 10, fontWeight: "700" }}>
              {badgeCount > 99 ? "99+" : badgeCount}
            </Text>
          </View>
        )}
      </View>
      <Text
        style={[styles.tileLabel, big ? { fontSize: 13 } : labelSize ? { fontSize: labelSize } : null, active && styles.tileLabelActive, skin?.tabIcon ? { color: active ? skin.tabIconActive ?? skin.tabIcon : skin.tabIcon } : null, cfTile ? { color: "#ffffff", fontWeight: "600", textShadowColor: "rgba(0,0,0,0.55)", textShadowRadius: 2, textShadowOffset: { width: 0, height: 1 } } : null]}
        // Two-word names wrap onto two lines; single words share the grid's
        // size (useTileLabelSize). Fit-to-width stays as a backstop for the
        // bolder active label.
        numberOfLines={label.includes(" ") ? 2 : 1}
        adjustsFontSizeToFit
        minimumFontScale={0.87}
        maxFontSizeMultiplier={line ? MENU_TEXT_MAX_SCALE : undefined}
      >
        {label}
      </Text>
      {disabled && <Text style={styles.soon}>{soonLabel}</Text>}
    </TouchableOpacity>
  );
});

/**
 * A tile with its drag handle, memoised as a whole. Opening the menu re-rendered
 * every tile (a gesture detector, an animated style and a themed icon each) in
 * the render that starts the slide, because each got a fresh inline onPress:
 * ~150ms on a Galaxy S24+ before the sheet moved. Now only a tile whose props
 * changed renders.
 */
type MenuSlotProps = Omit<TileProps, "onPress"> & {
  id: string;
  ctx: ReorderCtx;
  item: DrawerItem;
  onItemPress: (item: DrawerItem) => void;
  /** False on the tab pages beside the one on show. */
  live?: boolean;
  /** A held tile is over this page: its tiles glide aside for it. */
  gliding?: boolean;
};

/**
 * Lifting a tile changes the drag's state for the page on show only, so the
 * pages beside it don't render again for that.
 */
const sameSlot = (a: MenuSlotProps, b: MenuSlotProps) => {
  const resting = !(a.live ?? true) && !(b.live ?? true);
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]) as Set<keyof MenuSlotProps>;
  for (const key of keys) {
    if (key === "ctx" && resting) continue;
    if (!Object.is(a[key], b[key])) return false;
  }
  return true;
};

const MenuSlot = memo(function MenuSlot({
  id,
  ctx,
  item,
  onItemPress,
  live = true,
  gliding = false,
  ...tile
}: MenuSlotProps) {
  const onPress = useCallback(() => onItemPress(item), [onItemPress, item]);
  return (
    <ReorderItem id={id} ctx={ctx} live={live} restLayout={gliding ? CARRY_SLIDE : undefined}>
      <Tile {...tile} onPress={onPress} />
    </ReorderItem>
  );
}, sameSlot);

/**
 * A tile outside the drag grid (Sections, an open folder), memoised the same
 * way: a fresh inline onPress and onLongPress each render re-rendered all of
 * them every time the menu opened.
 */
const PlainSlot = memo(function PlainSlot({
  item,
  onItemPress,
  onItemLongPress,
  ...tile
}: Omit<TileProps, "onPress" | "onLongPress"> & {
  item: DrawerItem;
  onItemPress: (item: DrawerItem) => void;
  onItemLongPress: (item: DrawerItem) => void;
}) {
  const onPress = useCallback(() => onItemPress(item), [onItemPress, item]);
  const onLongPress = useCallback(() => onItemLongPress(item), [onItemLongPress, item]);
  return <Tile {...tile} onPress={onPress} onLongPress={onLongPress} />;
});

const CATEGORY_ICONS: Record<string, IconName> = {
  main: "House", create: "Plus", discover: "Compass", money: "Coins",
};

/**
 * The group tabs beside the search button (Tabs layout). Same 12px corners
 * as the search field; a glass pill slides under the lit word. Hold a word and
 * drag it along the bar to rearrange the tabs, with the same drag as the tiles
 * (components/common/Reorder). Favorites (the star) stays first.
 */
function MenuTabs({ ids, labels, pos, onChange, onReorder, square, surface, tabRefs, starFirst = false, pillTint }: {
  /** Colourful: the lit tab's group colour. */
  pillTint?: string;
  /** Each tab's group id, in order. */
  ids: string[];
  labels: string[];
  /** The first tab is Favorites: a star, so six tabs still fit beside search. */
  starFirst?: boolean;
  /** Each tab's view, so a dragged tile can be dropped on it. */
  tabRefs?: React.MutableRefObject<Array<View | null>>;
  /** The tab on show; fractional while a finger drags the pages. */
  pos: SharedValue<number>;
  onChange: (index: number) => void;
  /** The new order of the movable tabs (not Favorites). */
  onReorder?: (ids: string[]) => void;
  square: boolean;
  surface: any;
}) {
  const { themeChoice, isLight } = useAppTheme();
  // Colourful and Minimal: an icon over each word.
  const iconTabs = themeChoice === COLOURFUL || themeChoice === "minimal" || themeChoice === MINIMAL_LIGHT;
  // System (dark and light): the lit word gets a thin underline on the bar's
  // bottom edge, like the profile tabs, instead of the glass pill.
  const beam = themeChoice === "system" || themeChoice === SYSTEM_LIGHT;
  const frostFill = React.useContext(MenuFrostAccent);
  const [starSlot, setStarSlot] = useState<{ x: number; w: number } | null>(null);
  const [index, setIndex] = useState(0);
  useAnimatedReaction(() => Math.round(pos.value), (next, prev) => {
    if (next !== prev) runOnJS(setIndex)(next);
  });
  const movableKey = ids.slice(starFirst ? 1 : 0).join(",");
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const movable = useMemo(() => ids.slice(starFirst ? 1 : 0), [movableKey]);
  const reorder = useReorder({
    ids: movable,
    onCommit: (next) => onReorder?.(next),
    disabled: !onReorder || movable.length < 2,
    horizontal: true,
    packed: true,
    liftScale: 1.05,
  });
  const { layouts } = reorder.ctx;
  const rearranging = !!reorder.draggingId;
  // The pill reads each word's place from the drag's own layout record, so it
  // lands on the right word however the tabs were arranged.
  const pillStyle = useAnimatedStyle(() => {
    const n = ids.length;
    if (n === 0 || rearranging) return { opacity: 0 };
    const all = layouts.value;
    // The words sit right after the star; measure from there so the pill
    // never lands one tab over if a platform reports a different origin.
    let first = Infinity;
    for (const k of ids) { const q = all[k]; if (q && q.x < first) first = q.x; }
    const off = starFirst && starSlot && Number.isFinite(first) ? first - (starSlot.x + starSlot.w) : 0;
    const slotOf = (i: number) => {
      "worklet";
      if (starFirst && i === 0) return starSlot;
      const r = all[ids[i]];
      return r ? { x: r.x - off, w: r.w } : null;
    };
    const p = Math.max(0, Math.min(n - 1, pos.value));
    const i = Math.floor(p);
    const a = slotOf(i);
    const b = slotOf(Math.min(n - 1, i + 1)) ?? a;
    if (!a || !b) return { opacity: 0 };
    const f = p - i;
    return {
      opacity: withTiming(1, { duration: 160 }),
      width: a.w + (b.w - a.w) * f,
      transform: [{ translateX: a.x + (b.x - a.x) * f }],
    };
  }, [ids, starFirst, starSlot, rearranging]);
  const tab = (id: string, i: number, lifted: boolean) => (
    <TouchableOpacity
      ref={(el) => { if (tabRefs) tabRefs.current[i] = el as unknown as View | null; }}
      accessibilityRole="tab"
      accessibilityLabel={starFirst && i === 0 ? labels[i] : undefined}
      accessibilityState={{ selected: i === index }}
      activeOpacity={0.7}
      onPress={() => { if (!justDropped()) onChange(i); }}
      onLayout={starFirst && i === 0 ? (e) => {
        const { x: left, width } = e.nativeEvent.layout;
        setStarSlot((prev) => (prev?.x === left && prev?.w === width ? prev : { x: left, w: width }));
      } : undefined}
      style={[
        styles.tabButton,
        iconTabs && styles.categoryButton,
        starFirst && i === 0 && styles.tabButtonStar,
        rearranging && i === index && !lifted && styles.tabButtonHeld,
        lifted && styles.tabButtonLifted,
        square && styles.square,
      ]}
    >
      {starFirst && i === 0
        ? <Icon name="Star" size={16} color={i === index ? "#FFFFFF" : "#A1A1AA"} fill={i === index ? "#FFFFFF" : "none"} />
        : iconTabs ? (
          <>
            {id === "riftn" ? (
              <Image
                source={require("../../assets/web-icons/dehub-mark.png")}
                style={[styles.categoryMark, i !== index && styles.categoryMarkIdle]}
                tintColor={isLight ? "hsla(0, 0%, 0%, 1)" : undefined}
                contentFit="contain"
                accessible={false}
              />
            ) : (
              <Icon name={CATEGORY_ICONS[id]} size={15} color={i === index || lifted ? "#FFFFFF" : "#A1A1AA"} />
            )}
            <Text
              maxFontSizeMultiplier={MENU_TEXT_MAX_SCALE}
              style={[styles.tabText, styles.categoryLabel, (i === index || lifted) && styles.tabTextActive]}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.85}
            >
              {labels[i]}
            </Text>
          </>
        ) : <Text style={[styles.tabText, (i === index || lifted) && styles.tabTextActive]} numberOfLines={1} maxFontSizeMultiplier={MENU_TEXT_MAX_SCALE}>{labels[i]}</Text>}
    </TouchableOpacity>
  );
  return (
    <View accessibilityRole="tablist" style={[styles.tabsBar, surface, square && styles.square, frostFill ? { borderWidth: 0, backgroundColor: frostFill.idle } : null]}>
      <Animated.View pointerEvents="none" style={[styles.tabsPill, square && styles.square, pillTint ? { backgroundColor: COLOURFUL_TAB_FILL[pillTint] ?? pillTint + "8c", borderColor: pillTint, borderWidth: 1.5, shadowColor: pillTint, shadowOpacity: 0.6, shadowRadius: 10, shadowOffset: { width: 0, height: 0 } } : null, frostFill ? { borderWidth: 0, backgroundColor: frostFill.active } : null, beam && styles.tabsPillBeam, pillStyle]}>
        {beam ? <View style={[styles.tabsBeam, glowLine("#FFFFFF")]} /> : null}
      </Animated.View>
      {starFirst && tab(ids[0], 0, false)}
      {reorder.order.map((id) => {
        const i = ids.indexOf(id);
        if (i < 0) return null;
        return (
          <ReorderItem key={id} id={id} ctx={reorder.ctx} style={[styles.tabSlot, iconTabs && styles.categorySlot]}>
            {tab(id, i, reorder.draggingId === id)}
          </ReorderItem>
        );
      })}
    </View>
  );
}

export function useAllowedMenuItems() {
  const { isSignedIn } = useAuthState();
  const user = useUser();
  return useMemo(() => NAV_ITEMS.filter(
    (item) => (isSignedIn || !item.requiresAuth) && (DIGITAL_PURCHASES_ENABLED || !item.storefrontHidden || (TOKEN_SPENDING_ENABLED && !!item.tokenFeature))
      && (item.screen !== ScreenNames.Agents || canManageAgents(user?.walletAddress || user?.address)),
  ).map(item => item.screen === ScreenNames.FollowList
    ? { ...item, params: { address: user?.walletAddress || user?.address, initialTab: "friends" } }
    : item), [isSignedIn, user?.walletAddress, user?.address]);
}

export function menuRoute(screen: string, params?: Record<string, any>, tab?: boolean) {
  return CommonActions.navigate({
    name: ScreenNames.App,
    params: tab
      ? { screen: ScreenNames.Root, params: { screen, params }, pop: true }
      : { screen, params },
  });
}

export function HomeShortcuts() {
  const pins = useNavOrder("home");
  const allowed = useAllowedMenuItems();
  const { colors } = useAppTheme();
  const navigation = useNavigation();
  const { t } = useTranslation();
  const items = pins
    .map(id => allowed.find(item => navOrderId(item.labelKey) === id && !item.disabled))
    .filter(item => !!item);
  if (!items.length) return null;
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingHorizontal: 12, paddingVertical: 4 }}>
      {items.map(item => (
        <TouchableOpacity
          key={item.labelKey}
          accessibilityRole="button"
          style={[styles.homeShortcut, { borderColor: colors.border }]}
          onPress={() => {
            if (item.url) openInApp(item.url);
            else if (item.screen) navigation.dispatch(menuRoute(item.screen, item.params, item.tab));
          }}
        >
          <Icon name={item.icon} color={colors.foreground} size={16} />
          <Text style={{ color: colors.foreground }}>{t(item.labelKey)}</Text>
        </TouchableOpacity>
      ))}
    </ScrollView>
  );
}

interface AppDrawerProps {
  visible: boolean;
  onClose: () => void;
}

const AppDrawer: React.FC<AppDrawerProps> = ({ visible, onClose }) => {
  // A tile opened a page: keep the tab, folder and scroll for Back to return to.
  const keepOnClose = useRef(false);
  usePerfProbe("SideMenu");
  const navigation = useNavigation<any>();
  const { isSignedIn } = useAuthState();
  const { signOut, requireAuth } = useAuthActions();
  const user = useUser();
  const myUserId = user?.id;
  // Same rule as the bottom bar's envelope: once Public Chat has its own icon
  // on the bar, Messages counts direct messages only.
  const dmUnread = useTotalUnreadMessagesCount(myUserId);
  const publicChatUnread = usePublicChatMenuCount();
  const publicChatOnBar = usePublicChatOnBar();
  const messagesUnread = dmUnread + (publicChatOnBar ? 0 : publicChatUnread);
  const { t } = useTranslation();
  const appTheme = useAppTheme();
  const { bottom } = useSafeAreaInsets();
  const searchField = useSearchFieldMaterial();
  const themeName: string = appTheme.theme ?? (appTheme.isMinimal ? "minimal" : "system");
  const mediaMenu = themeName === "scroller" || themeName === "immersive";
  const skin = appTheme.skin ?? null;
  const androidGlass = Platform.OS === "android";
  const hud = themeName === "war";
  const square = !!skin?.square || appTheme.isMinimal;
  const frost = !mediaMenu && appTheme.themeChoice !== COLOURFUL && !appTheme.isLight ? frostKind(appTheme.theme, !!skin) : null;
  const frostFills = useMemo(() => {
    if (mediaMenu) return { idle: "rgba(128,128,128,0.13)", active: "rgba(128,128,128,0.28)" };
    return frost ? frostControlFills(appTheme.accent) : null;
  }, [mediaMenu, frost, appTheme.accent]);
  const [menuQuery, setMenuQuery] = useState("");
  const [isSigningOut, setIsSigningOut] = useState(false);
  const [showSignOutOptions, setShowSignOutOptions] = useState(false);
  const signOutLocked = useRef(false);
  // Live size, so split-screen and unfolding resize the sheet and its
  // off-screen position instead of keeping the size from app start.
  const { width: screenWidth, height: screenHeight } = useWindowDimensions();
  const SHEET_HEIGHT = screenHeight * SHEET_HEIGHT_RATIO;
  // Minimal: line icons in one grid of hairlines, no gaps between the tiles.
  const line = appTheme.isMinimal;
  const gridGap = line ? 0 : GRID_GAP;
  // Edge to edge without gaps; a hair less, so rounding never wraps the last tile.
  const fit = (width: number) => (line ? width - 0.02 : Math.floor(width));
  const tileWidth = fit((screenWidth - SHEET_BORDER_X - GRID_PADDING * 2 - gridGap * (GRID_COLUMNS - 1)) / GRID_COLUMNS);

  // Current route name, so the matching tile highlights like the web menu.
  // Tab screens live nested under Root — descend into it to find them.
  // Only while open: the menu stays mounted, and following every navigation
  // re-rendered its whole grid in the render of each tab switch and push.
  const activeRouteName = useNavigationState((state: any) => {
    if (!state || !visible) return undefined;
    const root = state.routes?.[state.index];
    const app = root?.name === ScreenNames.App ? root.state : state;
    const top = app?.routes?.[app.index ?? 0];
    if (top?.name === ScreenNames.Root) {
      const nested = top.state;
      if (nested && typeof nested.index === "number") {
        return nested.routes?.[nested.index]?.name;
      }
      return ScreenNames.Home;
    }
    return top?.name;
  });

  const progress = useSharedValue(0);
  const dragging = useSharedValue(false);
  // The whole menu's opacity: it only moves while handing over to a page.
  const handoffFade = useSharedValue(1);
  // A tile opened a page: the close that follows waits for it (HANDOFF_MAX_MS).
  const handoffNext = useRef(false);
  const handoffWaiting = useRef(false);
  const handoffTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // The menu stays mounted while closed. Its backdrop blur lives only from
  // opening until the close slide has finished, so nothing samples the feed
  // behind a menu nobody can see.
  //
  // It turns on in the same render as the open, not an effect later: on
  // iPhone the first frames of every open showed the plain dark scrim, then
  // the blur popped in a render later with a lighter scrim, a visible
  // flicker half way into the slide.
  //
  // "Still closing" is a ref set while rendering, not state set from an effect:
  // the state cost a second render of the whole sheet right after every open,
  // in the first frames of the slide. Only the end of the close re-renders.
  const closingLive = useRef(visible);
  if (visible) closingLive.current = true;
  const [, endClosing] = useState(0);
  useEffect(() => {
    if (visible || !closingLive.current) return;
    const timer = setTimeout(() => {
      closingLive.current = false;
      endClosing((n) => n + 1);
    }, (handoffWaiting.current ? HANDOFF_MAX_MS + HANDOFF_FADE.duration : CLOSE_TIMING.duration) + 40);
    return () => clearTimeout(timer);
  }, [visible]);
  // Reuse the theme wallpaper where available. Other menus share one
  // backdrop blur for the entire slide, including the closing frames.
  const showGlass = visible || closingLive.current;
  const backdrop = useSheetBackdrop(!frost && showGlass);
  useEffect(() => {
    if (visible && frost) holdThemeBackdrop();
  }, [visible, frost]);

  // Layout effect: the slide starts before this render is painted, so the
  // first frame of an open is already moving instead of a still sheet.
  // Back from a page the menu opened brings it back already open, as it was
  // left: no slide up.
  //
  // A swipe back from that page brings it up as the swipe starts; if the
  // swipe is let go, it goes again at once and keeps its place for the next.
  // A tile that opened a page keeps it up until the page is in (see
  // HANDOFF_MAX_MS), then it fades instead of sliding down over Home.
  const fadeAway = useCallback(() => {
    if (!handoffWaiting.current) return;
    handoffWaiting.current = false;
    if (handoffTimer.current) clearTimeout(handoffTimer.current);
    handoffTimer.current = null;
    handoffFade.value = withTiming(0, HANDOFF_FADE, (finished) => {
      if (!finished) return;
      progress.value = 0;
      handoffFade.value = 1;
    });
  }, [handoffFade, progress]);
  useEffect(() => subscribePageEvents((event) => {
    if (event.kind === "shown") fadeAway();
  }), [fadeAway]);
  useEffect(() => () => { if (handoffTimer.current) clearTimeout(handoffTimer.current); }, []);
  useLayoutEffect(() => {
    const restore = visible && takeMenuRestore();
    const letGo = !visible && takePeekCancel();
    const handoff = !visible && handoffNext.current;
    handoffNext.current = false;
    if (visible || letGo) {
      handoffWaiting.current = false;
      if (handoffTimer.current) clearTimeout(handoffTimer.current);
      handoffTimer.current = null;
      // Setting it stops a fade under way (its end step then does nothing).
      handoffFade.value = 1;
    }
    if (dragging.value) return;
    if (letGo) {
      keepOnClose.current = true;
      progress.value = 0;
      return;
    }
    if (handoff && progress.value > 0.5) {
      progress.value = 1;
      handoffWaiting.current = true;
      handoffTimer.current = setTimeout(fadeAway, HANDOFF_MAX_MS);
      return;
    }
    progress.value = restore ? 1 : withTiming(visible ? 1 : 0, visible ? OPEN_TIMING : CLOSE_TIMING);
  }, [visible]);

  useEffect(() => {
    if (!visible) return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      onClose();
      return true;
    });
    return () => sub.remove();
  }, [visible, onClose]);

  // A tapped notification or link closes the menu before its page opens.
  useEffect(() => (visible ? registerNavigationOverlay(onClose) : undefined), [visible, onClose]);

  const backdropStyle = useAnimatedStyle(() => ({
    opacity: progress.value,
  }));
  const handoffStyle = useAnimatedStyle(() => ({ opacity: handoffFade.value }));

  const sheetStyle = useAnimatedStyle(() => ({
    transform: [
      // Shut, it waits far below any screen: parked at its own height, it stood
      // half in view for a frame each time the phone turned upright again.
      { translateY: progress.value === 0 ? PARKED : interpolate(progress.value, [0, 1], [SHEET_HEIGHT, 0]) },
    ],
  }));

  const navigate = useCallback(
    (screen: string, params?: Record<string, any>, tab?: boolean) => {
      onClose();
      Keyboard.dismiss();
      // This sheet is a sibling of AppNavigator's stack, so useNavigation
      // belongs to the outer App screen. Actions cannot navigate down into
      // that stack implicitly: include App, and Root for bottom-tab routes.
      // pop sits next to Root, not in the tab params: the menu also opens
      // from Profile, and there the App stack must go back to the Root
      // underneath instead of pushing a second one.
      // Back from the page it opens brings the menu up again.
      keepOnClose.current = true;
      // A page slides in under the menu first; a tab is there at once.
      handoffNext.current = !tab;
      armReturnTrip({ kind: "menu" });
      navigation.dispatch(menuRoute(screen, params, tab));
    },
    [navigation, onClose],
  );
  // The Followers / Following counts open the same lists as on the profile.
  const openFollowList = useCallback((tab: "followers" | "following") => {
    const address = ((user as any)?.walletAddress || (user as any)?.address || "") as string;
    if (!address) return;
    navigate(ScreenNames.FollowList, {
      address,
      username: (user as any)?.username,
      initialTab: tab,
      hideFollowers: (user as any)?.hideFollowers,
      isOwnProfile: true,
    });
  }, [navigate, user]);


  // Menu search (libs/navSearch, same matching as the web menu): the row's
  // name in the reader's language and in English, its search words ("build"
  // finds Requests) in English and translated, plurals and small typos. Rows
  // marked searchOnly only appear once something is typed.
  const allowedItems = useAllowedMenuItems();
  const visibleItems = useMemo(
    () => filterNavRows(allowedItems, menuQuery, (key, defaultValue) => t(key, defaultValue)),
    [allowedItems, menuQuery, t],
  );

  const searching = menuQuery.trim().length > 0;

  // Groups (libs/menuGroups) in the layout picked in Settings (libs/menuLayout):
  // Tabs (default) shows one group at a time, Sections every group under a
  // header, Folders the Main group and then a folder per other group.
  const menuLayout = useAppPrefs().menuLayout;
  const restingItems = useMemo(
    () => filterNavRows(allowedItems, "", (key, defaultValue) => t(key, defaultValue)),
    [allowedItems, t],
  );
  const groupMoves = useMenuGroupMoves();
  const favoriteIds = useMenuFavorites();
  const groupOrder = useMenuGroupOrder();
  // In the order the tabs were dragged into (libs/menuGroupOrder).
  const homeGroups = useMemo(
    () => applyMenuGroupOrder(groupMenuItems(restingItems, groupMoves, navOrderId), groupOrder),
    [restingItems, groupMoves, groupOrder],
  );
  // Tabs layout: Favorites first, before Main (libs/menuFavorites).
  const withFavorites = homeGroups.length > 1 && menuLayout === "tabs";
  const menuGroups = useMemo(
    () => (withFavorites ? [favoritesGroup(restingItems, favoriteIds, navOrderId), ...homeGroups] : homeGroups),
    [withFavorites, restingItems, favoriteIds, homeGroups],
  );
  const grouped = menuGroups.length > 1;
  // Kept between renders: the tab bar's pill style is rebuilt whenever the ids change.
  const tabIds = useMemo(() => menuGroups.map((group) => group.id), [menuGroups]);
  const tabLabels = useMemo(() => menuGroups.map((group) => t(group.labelKey, group.fallback)), [menuGroups, t]);
  // Opens on Favorites once it has something in it, otherwise on Main.
  const firstTab = withFavorites && menuGroups[0]?.items.length === 0 ? 1 : 0;
  const [menuTab, setMenuTab] = useState<number | null>(null);
  const [favoritesEditOpen, setFavoritesEditOpen] = useState(false);
  const tabIndex = Math.min(menuTab ?? firstTab, Math.max(0, menuGroups.length - 1));
  // The tab a held tile was lifted on. Its grid keeps the drag while the tile
  // is carried to another tab, so the finger never loses it.
  const [heldTab, setHeldTab] = useState<number | null>(null);
  const gridTab = heldTab != null && heldTab < menuGroups.length ? heldTab : tabIndex;
  const [openFolder, setOpenFolder] = useState<string | null>(null);
  // Tabs: search is a button beside the group words until tapped, then that
  // row is the search field (X turns it back).
  const [movePickerOpen, setMovePickerOpen] = useState(false);
  const [menuSettingsOpen, setMenuSettingsOpen] = useState(false);
  const [moveItemId, setMoveItemId] = useState<string | null>(null);
  const moveSource = menuGroups.find((group) => group.items.some((item) => navOrderId(item.labelKey) === moveItemId));
  const moveItem = moveSource?.items.find((item) => navOrderId(item.labelKey) === moveItemId);
  const closeMovePicker = () => {
    setMovePickerOpen(false);
    setMoveItemId(null);
  };
  const tabsHeader = grouped && menuLayout === "tabs";
  const [searchOpen, setSearchOpen] = useState(false);
  // Immersive keeps the field open above the tabs, like the Scroller menu.
  const searchOnTop = themeName === "immersive";
  const bigTiles = grouped && menuLayout !== "sections";
  const bigTileWidth = fit((screenWidth - SHEET_BORDER_X - GRID_PADDING * 2 - gridGap * (BIG_COLUMNS - 1)) / BIG_COLUMNS);
  // The open folder's panel has its own 12px padding and 1px border each side.
  const panelTileWidth = fit((screenWidth - SHEET_BORDER_X - GRID_PADDING * 2 - 26 - gridGap * (BIG_COLUMNS - 1)) / BIG_COLUMNS);
  // Rows a drag can rearrange: the tab on show, or Folders' Main grid. The
  // Sections layout is several grids, so it holds still.
  const reorderPool = useMemo(() => {
    if (searching || !grouped) return visibleItems;
    if (menuLayout === "tabs") return menuGroups[gridTab]?.items ?? [];
    if (menuLayout === "folders") return menuGroups[0]?.items ?? [];
    return [];
  }, [searching, grouped, visibleItems, menuLayout, menuGroups, gridTab]);
  // Sized from the resting grid's names, so a search does not resize the tiles.
  const gridLabels = useMemo(() => NAV_ITEMS.filter((item) => !item.searchOnly).map((item) => t(item.labelKey)), [t]);
  const tileLabel = useTileLabelSize(gridLabels, tileWidth);

  // Hold a tile and drag it to rearrange; saved per account (this device when
  // signed out) and shared with the web menu. Off while searching: results are
  // ordered by match, not by the person's order.
  const savedMenuOrder = useNavOrder("menu");
  const menuWallet = ((user as any)?.walletAddress || (user as any)?.address || "").toLowerCase() || null;
  // On Favorites the tiles keep their own order and a drag saves that order.
  const onFavorites = !searching && tabsHeader && menuGroups[gridTab]?.id === "favorites";
  const orderedItems = useMemo(
    () => (searching || onFavorites ? reorderPool : applyNavOrder(reorderPool, savedMenuOrder, (item) => navOrderId(item.labelKey))),
    [searching, onFavorites, reorderPool, savedMenuOrder],
  );
  const itemsById = useMemo(() => new Map(orderedItems.map((item) => [navOrderId(item.labelKey), item])), [orderedItems]);
  const orderedIds = useMemo(() => orderedItems.map((item) => navOrderId(item.labelKey)), [orderedItems]);
  const commitMenuOrder = useCallback(
    (next: string[]) => (onFavorites
      ? saveMenuFavorites(next, isSignedIn ? menuWallet : null)
      : saveNavOrder("menu", next, DEFAULT_MENU_IDS, isSignedIn ? menuWallet : null)),
    [isSignedIn, menuWallet, onFavorites],
  );
  const reorderOff = searching || (grouped && menuLayout === "sections");
  const pins = useNavOrder("home");
  const target = useRef<View>(null);
  const targetBounds = useRef<{ x: number; y: number; w: number; h: number } | null>(null);
  // Tab buttons in window coordinates, measured when a drag starts: dropping a
  // tile on another tab moves it to that group (libs/menuGroupMoves).
  const tabBounds = useRef<Array<{ x: number; y: number; w: number; h: number } | null>>([]);
  const tabRefs = useRef<Array<View | null>>([]);
  // Carrying a held tile to another tab (Tabs layout): rest it at the side of
  // the screen and the next tab slides in under it, its tiles open a gap where
  // the finger is, and letting go drops it there. The tile never leaves the
  // finger: it stays in its own tab's drag and rides along as the pages move.
  // A light tick on reaching the side, a firmer one as the page turns.
  const tabPos = useSharedValue(0);
  const tabPageWidth = screenWidth - SHEET_BORDER_X;
  const drawnTabs = useRef(new Set<string>());
  const edgeProgress = useSharedValue(0);
  const edgeAllowed = useSharedValue(0);
  const heldTabSV = useSharedValue(-1);
  const stripPos = useDerivedValue(() => tabPos.value + edgeProgress.value * EDGE_PEEK);
  const followX = useDerivedValue(() => (heldTabSV.value < 0 ? 0 : (stripPos.value - heldTabSV.value) * tabPageWidth));
  const carryFrozen = useSharedValue(false);
  const carryDrop = useSharedValue<{ x: number; y: number; w: number; h: number } | null>(null);
  const carryCount = useSharedValue(0);
  const gridOrigin = useSharedValue<{ x: number; y: number; scroll: number } | null>(null);
  const [carry, setCarry] = useState<{ id: string; to: number } | null>(null);
  const [carrySlot, setCarrySlot] = useState(0);
  const carryRef = useRef(carry);
  carryRef.current = carry;
  const carrySlotRef = useRef(carrySlot);
  carrySlotRef.current = carrySlot;
  const carryCommitting = useRef(false);
  const draggingRef = useRef<string | null>(null);
  const tabsAreaRef = useRef<View>(null);
  const scrollOffsetRef = useRef<SharedValue<number> | null>(null);
  const flipLive = useRef({ tabIndex, heldTab, menuGroups });
  flipLive.current = { tabIndex, heldTab, menuGroups };
  const slotRect = useCallback((i: number) => ({
    x: (i % BIG_COLUMNS) * (bigTileWidth + gridGap),
    y: Math.floor(i / BIG_COLUMNS) * (BIG_TILE_HEIGHT + gridGap),
    w: bigTileWidth,
    h: BIG_TILE_HEIGHT,
  }), [bigTileWidth]);
  const onEdgeFlip = useCallback((dir: number) => {
    const { tabIndex: at, heldTab: home, menuGroups: groups } = flipLive.current;
    const id = draggingRef.current;
    const to = at + dir;
    const target = groups[to];
    if (!id || home == null || !target || target.id === "favorites") return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => { /* no haptics */ });
    setMenuTab(to);
    if (to === home) {
      // Back on its own tab: the usual rearranging takes over again.
      carryFrozen.value = false;
      carryDrop.value = null;
      setCarry(null);
      return;
    }
    const n = target.items.length;
    carryCount.value = n;
    carryDrop.value = slotRect(n);
    carryFrozen.value = true;
    setCarrySlot(n);
    setCarry({ id, to });
    tabsAreaRef.current?.measureInWindow((x, y) => {
      gridOrigin.value = { x: x + GRID_PADDING, y, scroll: scrollOffsetRef.current?.value ?? 0 };
    });
  }, [carryCount, carryDrop, carryFrozen, gridOrigin, slotRect]);
  const onDropOutside = (id: string, x: number, y: number) => {
    if (tabsHeader && !searching) {
      const hit = tabBounds.current.findIndex((b) => !!b && x >= b.x && x <= b.x + b.w && y >= b.y - 8 && y <= b.y + b.h + 8);
      const group = hit >= 0 ? menuGroups[hit] : undefined;
      const item = itemsById.get(id);
      // Dropped on the star: a copy goes to Favorites, the tile stays put.
      if (group?.id === "favorites") {
        if (onFavorites || !item) return false;
        // Keep the current tab even when the first favorite changes the opening default.
        setMenuTab(tabIndex);
        return toggleMenuFavorite(id, isSignedIn ? menuWallet : null, true);
      }
      if (group && onFavorites) return false;
      if (group && item) {
        return moveMenuTile(id, group.id, defaultMenuGroupOf(item.labelKey), isSignedIn ? menuWallet : null);
      }
    }
    // Let go over the tab it was carried to: it glides into the gap, then
    // joins that tab in that spot.
    const carried = carryRef.current;
    if (carried && carryFrozen.value) {
      const target = menuGroups[carried.to];
      const targetId = target?.id;
      const item = itemsById.get(id);
      if (target && targetId && targetId !== "favorites" && item) {
        carryCommitting.current = true;
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => { /* no haptics */ });
        const slot = carrySlotRef.current;
        const wallet = isSignedIn ? menuWallet : null;
        setTimeout(() => {
          moveMenuTile(id, targetId, defaultMenuGroupOf(item.labelKey), wallet);
          const ids = sortGroup(target).map((i) => navOrderId(i.labelKey)).filter((other) => other !== id);
          ids.splice(Math.min(slot, ids.length), 0, id);
          saveNavOrder("menu", ids, DEFAULT_MENU_IDS, wallet);
          carryCommitting.current = false;
          heldTabSV.value = -1;
          carryFrozen.value = false;
          carryDrop.value = null;
          setHeldTab(null);
          setCarry(null);
        }, CARRY_DROP_MS);
        return true;
      }
    }
    const r = targetBounds.current;
    if (!r || x < r.x || x > r.x + r.w || y < r.y || y > r.y + r.h) return false;
    toggleHomeShortcut(id, menuWallet);
    return true;
  };
  const menuReorder = useReorder({
    ids: orderedIds,
    onCommit: commitMenuOrder,
    disabled: reorderOff,
    onDropOutside,
    edge: { screenWidth, allowed: edgeAllowed, progress: edgeProgress, onFlip: onEdgeFlip },
    followX,
    frozen: carryFrozen,
    carryDrop,
  });
  const gridScroll = menuReorder.ctx.scroll;
  scrollOffsetRef.current = gridScroll;
  const gridTop = useSharedValue(0);
  const gridGesture = useMemo(() => Gesture.Native(), []);
  const panelEvents = usePanelScrollEvents({}, visible);
  const canPull = useSharedValue(true);
  const panGesture = Gesture.Pan()
    .enabled(visible && !menuReorder.draggingId)
    .activeOffsetY(4)
    .failOffsetY(-5)
    .failOffsetX([-9, 9])
    .simultaneousWithExternalGesture(gridGesture)
    .onBegin((e) => {
      canPull.value = e.y < gridTop.value || gridScroll.value <= 1;
    })
    .onStart(() => {
      dragging.value = canPull.value;
    })
    .onUpdate((e) => {
      if (!dragging.value) return;
      progress.value = Math.max(0, Math.min(1, 1 - e.translationY / SHEET_HEIGHT));
    })
    .onEnd((e, success) => {
      if (!dragging.value || success === false) return;
      dragging.value = false;
      const distance = (1 - progress.value) * SHEET_HEIGHT;
      const shouldClose = e.velocityY > -VELOCITY_THRESHOLD &&
        (distance >= Math.min(96, SHEET_HEIGHT * POSITION_THRESHOLD) ||
          (distance >= 18 && e.velocityY > VELOCITY_THRESHOLD));
      progress.value = withTiming(shouldClose ? 0 : 1, shouldClose ? CLOSE_TIMING : OPEN_TIMING);
      if (shouldClose) runOnJS(onClose)();
    })
    .onFinalize(() => {
      if (!dragging.value) return;
      dragging.value = false;
      progress.value = withTiming(visible ? 1 : 0, visible ? OPEN_TIMING : CLOSE_TIMING);
    });
  // Which tabs a held tile may be carried to: the neighbours, never Favorites.
  useEffect(() => {
    const home = heldTab ?? tabIndex;
    const ok = (i: number) => tabsHeader && !searching && !!menuGroups[i] && menuGroups[i].id !== "favorites" && menuGroups[home]?.id !== "favorites";
    edgeAllowed.value = (ok(tabIndex - 1) ? 1 : 0) | (ok(tabIndex + 1) ? 2 : 0);
  }, [tabIndex, heldTab, menuGroups, tabsHeader, searching, edgeAllowed]);
  // A lift remembers its tab; a drop (once any carry has landed) forgets it.
  useEffect(() => {
    draggingRef.current = menuReorder.draggingId;
    if (menuReorder.draggingId) {
      setHeldTab((prev) => {
        const next = prev ?? flipLive.current.tabIndex;
        heldTabSV.value = next;
        return next;
      });
      return;
    }
    if (carryCommitting.current) return;
    heldTabSV.value = -1;
    carryFrozen.value = false;
    carryDrop.value = null;
    setHeldTab(null);
    setCarry(null);
  }, [menuReorder.draggingId, heldTabSV, carryFrozen, carryDrop]);
  // Over the tab it was carried to: the gap follows the finger.
  const { absX: dragX, absY: dragY, scroll: dragScroll } = menuReorder.ctx;
  useAnimatedReaction(() => {
    if (!carryFrozen.value) return -1;
    const o = gridOrigin.value;
    if (!o) return -1;
    const top = o.y - (dragScroll.value - o.scroll);
    const col = Math.max(0, Math.min(BIG_COLUMNS - 1, Math.floor((dragX.value - o.x + gridGap / 2) / (bigTileWidth + gridGap))));
    const row = Math.max(0, Math.floor((dragY.value - top + gridGap / 2) / (BIG_TILE_HEIGHT + gridGap)));
    return Math.min(row * BIG_COLUMNS + col, carryCount.value);
  }, (slot, prev) => {
    if (slot < 0 || slot === prev) return;
    carryDrop.value = {
      x: (slot % BIG_COLUMNS) * (bigTileWidth + gridGap),
      y: Math.floor(slot / BIG_COLUMNS) * (BIG_TILE_HEIGHT + gridGap),
      w: bigTileWidth,
      h: BIG_TILE_HEIGHT,
    };
    runOnJS(setCarrySlot)(slot);
  }, [bigTileWidth]);
  useEffect(() => {
    if (!menuReorder.draggingId) return;
    tabRefs.current.forEach((ref, i) => {
      ref?.measureInWindow((x, y, w, h) => { tabBounds.current[i] = { x, y, w, h }; });
    });
  }, [menuReorder.draggingId]);
  const sortGroup = useCallback(
    (group: MenuGroup<DrawerItem>) => applyNavOrder(group.items, savedMenuOrder, (item) => navOrderId(item.labelKey)),
    [savedMenuOrder],
  );

  // Never reopen the sheet mid-filter, and always on the first group.
  // Except when a tile opened a page: Back from it brings the menu back on the
  // same tab, folder and scroll, so the reset waits until that trip is over
  // without a Back.
  const visibleLive = useRef(visible);
  visibleLive.current = visible;
  const [resetTick, setResetTick] = useState(0);
  useEffect(() => subscribeReturnTrip(() => {
    if (keepOnClose.current && !returnTripActive() && !menuRestoreComing() && !visibleLive.current) {
      keepOnClose.current = false;
      setResetTick((n) => n + 1);
    }
  }), []);
  useEffect(() => {
    if (visible) {
      keepOnClose.current = false;
      return;
    }
    if (!visible && !keepOnClose.current) {
      setMenuQuery("");
      setSearchOpen(false);
      setMenuTab(null);
      setOpenFolder(null);
      setFavoritesEditOpen(false);
      setMovePickerOpen(false);
      setMoveItemId(null);
    }
  }, [visible, firstTab, resetTick]);
  const closeSearch = useCallback(() => {
    Keyboard.dismiss();
    setMenuQuery("");
    setSearchOpen(false);
  }, []);
  // Tabs: the groups sit side by side and a sideways drag moves them under the
  // finger; tabPos is the group on show, fractional mid-drag, and the tab
  // pill reads it too.
  const tabCount = menuGroups.length;
  const swipeFrom = useSharedValue(0);
  // Rearranging the tabs keeps the same group on show at its new place: no slide.
  const jumpTab = useRef(false);
  useEffect(() => {
    const jump = jumpTab.current;
    jumpTab.current = false;
    tabPos.value = visible && !jump && Math.abs(tabPos.value - tabIndex) <= 1.01 ? withTiming(tabIndex, TAB_TIMING) : tabIndex;
  }, [tabIndex, visible, tabPos]);
  const reorderTabs = useCallback((ids: string[]) => {
    const groups = flipLive.current.menuGroups;
    const activeId = groups[flipLive.current.tabIndex]?.id;
    saveMenuGroupOrder(ids, isSignedIn ? menuWallet : null);
    const at = applyMenuGroupOrder(groups, ids).findIndex((group) => group.id === activeId);
    if (at >= 0 && at !== flipLive.current.tabIndex) {
      jumpTab.current = true;
      setMenuTab(at);
    }
  }, [isSignedIn, menuWallet]);
  const tabSwipe = Gesture.Pan()
    .enabled(tabsHeader && !searching && !menuReorder.draggingId && tabCount > 1)
    .activeOffsetX([-12, 12])
    .failOffsetY([-12, 12])
    .onStart(() => {
      swipeFrom.value = Math.round(tabPos.value);
    })
    .onUpdate((e) => {
      const last = tabCount - 1;
      let p = swipeFrom.value - e.translationX / tabPageWidth;
      // Past the first or last group the row only gives a little.
      if (p < 0) p /= 3;
      else if (p > last) p = last + (p - last) / 3;
      tabPos.value = p;
    })
    .onEnd((e, success) => {
      if (!success) {
        tabPos.value = withTiming(tabIndex, TAB_TIMING);
        return;
      }
      const from = swipeFrom.value;
      const moved = tabPos.value - from;
      let next = from;
      if (Math.abs(e.velocityX) > 400 && Math.abs(e.translationX) > 20) next = from + (e.velocityX < 0 ? 1 : -1);
      else if (Math.abs(moved) > 0.3) next = from + (moved > 0 ? 1 : -1);
      next = Math.max(0, Math.min(tabCount - 1, next));
      tabPos.value = withTiming(next, TAB_TIMING);
      if (next !== tabIndex) runOnJS(setMenuTab)(next);
    });
  const tabStripStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: -stripPos.value * tabPageWidth }],
  }), [tabPageWidth]);
  // The side a held tile waits at: a soft glow and an arrow, filling while
  // the next tab gets ready to slide in.
  const edgeLeftStyle = useAnimatedStyle(() => ({
    opacity: edgeProgress.value < 0 ? 0.45 + 0.55 * -edgeProgress.value : 0,
  }));
  const edgeRightStyle = useAnimatedStyle(() => ({
    opacity: edgeProgress.value > 0 ? 0.45 + 0.55 * edgeProgress.value : 0,
  }));
  // An opened folder's panel lands under the folders, often below the fold.
  useEffect(() => {
    if (!openFolder) return;
    const id = setTimeout(() => (menuReorder.scrollRef?.current as any)?.scrollToEnd?.({ animated: true }), 60);
    return () => clearTimeout(id);
  }, [openFolder, menuReorder.scrollRef]);

  // The closed menu stays mounted, so on Android its search field was the
  // first focusable box left on Home once another screen's focused field went
  // away (the post composer closing): it took focus off-screen and held the
  // keyboard up over the feed. Closed, it cannot be focused at all.
  const searchRef = useRef<TextInput>(null);
  useEffect(() => {
    if (!visible) {
      searchRef.current?.blur();
      setShowSignOutOptions(false);
    }
  }, [visible]);
  const { onFocus: onSearchFieldFocus } = searchField;
  const onSearchFocus = useCallback(() => {
    if (!visible) {
      searchRef.current?.blur();
      Keyboard.dismiss();
      return;
    }
    onSearchFieldFocus();
  }, [visible, onSearchFieldFocus]);

  // The escape hatch: run whatever was typed as a real search instead. `ts`
  // is a nonce — without it a repeat of the same term produces identical route
  // params, and the Explore screen has no change to react to.
  const runFullSearch = useCallback(() => {
    const query = menuQuery.trim();
    if (!query) return;
    setMenuQuery("");
    navigate(ScreenNames.Explore, { q: query, ts: Date.now() }, true);
  }, [menuQuery, navigate]);

  const handleItemPress = useCallback(
    (item: DrawerItem) => {
      // The release of a drag is not a tap.
      if (justDropped()) return;
      if (item.disabled) {
        toastInfo(item.disabledMessage ?? t("screens.comingSoon"));
        return;
      }
      if (item.url) {
        onClose();
        openInApp(item.url);
      } else if (item.screen) {
        navigate(item.screen, item.params, item.tab);
      }
    },
    [navigate, onClose, t],
  );

  // The Money tab also holds the fan badge for RIFT stakers (Requests c82c50aa).
  const moneyExtra = (groupId: string) => (groupId === "money" && isSignedIn ? (
    <View style={{ marginTop: 12 }}>
      <FanBadgeEntry onLeave={onClose} />
    </View>
  ) : null);

  const handleSignOut = useCallback(async (allAccounts?: boolean) => {
    if (signOutLocked.current) return;
    signOutLocked.current = true;
    setIsSigningOut(true);
    try {
      if (allAccounts === undefined) {
        const [activeId, profiles] = await Promise.all([currentProfileId(), listProfiles()]);
        if (profiles.some(profile => profile.id !== activeId)) {
          setShowSignOutOptions(true);
          return;
        }
      }
      setShowSignOutOptions(false);
      onClose();
      await signOut({ allAccounts: allAccounts === true });
    } catch (error) {
      toastError(error, t("settings.logoutFailed"));
    } finally {
      signOutLocked.current = false;
      setIsSigningOut(false);
    }
  }, [onClose, signOut, t]);

  const handleSignIn = useCallback(() => {
    // The same sign-in sheet as a signed-out like or follow.
    onClose();
    requireAuth(() => {});
  }, [onClose, requireAuth]);

  const displayName = user?.displayName || user?.username || t("common.anonymous");
  const handle = user?.username ? `@${user.username}` : "";
  const avatarUrl = user?.avatarImageUrl ? getAvatarUrl(user.avatarImageUrl) : undefined;
  // Same badge as beside the name on your posts and comments.
  const badgeImg = useMemo(() => getBadgeUrlFor(user as any), [user]);
  const { data: appTokensConfig } = useAppTokensConfig(visible);
  const { data: appTokens } = useAppTokens(visible && appTokensConfig?.enabled === true);
  const legacyBalance = user?.legacyDhbBalance ?? user?.ownBadgeBalance ?? 0;
  const walletBalance = appTokensConfig?.enabled ? Number(appTokens?.balance) : appTokensConfig ? legacyBalance : NaN;
  const balanceHidden = useBalanceHidden();
  // Locale formatting is slow on Hermes; once per balance, not twice per render.
  const walletBalanceText = useMemo(
    () => (Number.isFinite(walletBalance) ? walletBalance.toLocaleString() : ""),
    [walletBalance],
  );

  const colourful = appTheme.themeChoice === COLOURFUL;
  // Colourful draws Wallet with the wallet artwork (the default key is a bag).
  const iconUrlFor = (labelKey: string) => {
    if (line) return undefined;
    const key = colourful && labelKey === "nav.wallet" ? "wallet" : ICON_KEYS[labelKey];
    return key ? themeIconUrl(themeName, key) : undefined;
  };
  // Every group's artwork, once the app has settled, or right away if the menu
  // is opened before that.
  useEffect(() => {
    const urls = Object.keys(ICON_KEYS).map(iconUrlFor);
    const timer = setTimeout(() => warmMenuArt(urls), visible ? 0 : MENU_ART_AFTER_MS);
    return () => clearTimeout(timer);
    // iconUrlFor only depends on the theme.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, themeName, colourful, line]);
  const groupTint = (item: DrawerItem): string | undefined => {
    if (!colourful) return undefined;
    const group = groupMoves[navOrderId(item.labelKey)] ?? defaultMenuGroupOf(item.labelKey);
    // Main pairs cool slate tiles with a gold tab and page indicator.
    if (group === "main") return MAIN_TILE_TINT;
    return group ? COLOURFUL_GROUPS[group as keyof typeof COLOURFUL_GROUPS] : undefined;
  };

  // `live` false: a tab page beside the one on show, or the one a held tile is over.
  const renderItem = (item: DrawerItem, big = false, live = true, gliding = false) => {
    const id = navOrderId(item.labelKey);
    return (
      <MenuSlot
        key={item.labelKey}
        id={id}
        ctx={menuReorder.ctx}
        item={item}
        onItemPress={handleItemPress}
        live={live}
        gliding={gliding}
        big={big}
        label={t(item.labelKey)}
        labelSize={tileLabel.size}
        icon={item.icon}
        iconUrl={iconUrlFor(item.labelKey)}
        iconColor={['hacker', 'island', 'horror'].includes(themeName) ? appTheme.colors.accent : undefined}
        tint={groupTint(item)}
        width={big ? bigTileWidth : tileWidth}
        active={!!item.screen && item.screen === activeRouteName && !item.params}
        badgeCount={
          !isSignedIn ? 0
            : item.screen === ScreenNames.DM ? messagesUnread
              : item.screen === ScreenNames.Notifications ? user?.notificationCount ?? 0
                : 0
        }
        lifted={live && menuReorder.draggingId === id}
        disabled={item.disabled}
        soonLabel={t("screens.soon")}
        skin={skin}
        hud={hud}
        square={square}
        line={line}
      />
    );
  };

  // Hold a tile outside the drag grid: pin it to Home, or take it off.
  const handlePlainLongPress = useCallback((item: DrawerItem) => {
    const id = navOrderId(item.labelKey);
    const action = t(pins.includes(id) ? "communities.unpin" : "communities.pin") + " · " + t("nav.home");
    Alert.alert(t(item.labelKey), undefined, [
      { text: t("common.cancel"), style: "cancel" },
      { text: action, onPress: () => toggleHomeShortcut(id, menuWallet) },
    ]);
  }, [t, pins, menuWallet]);

  // A tile outside the drag grid (Sections, an open folder): same look, no handle.
  const renderPlain = (item: DrawerItem, width: number, big: boolean) => {
    return (
      <PlainSlot
        key={item.labelKey}
        item={item}
        onItemPress={handleItemPress}
        onItemLongPress={handlePlainLongPress}
        big={big}
        label={t(item.labelKey)}
        labelSize={tileLabel.size}
        icon={item.icon}
        iconUrl={iconUrlFor(item.labelKey)}
        iconColor={['hacker', 'island', 'horror'].includes(themeName) ? appTheme.colors.accent : undefined}
        tint={groupTint(item)}
        width={width}
        active={!!item.screen && item.screen === activeRouteName && !item.params}
        badgeCount={
          !isSignedIn ? 0
            : item.screen === ScreenNames.DM ? messagesUnread
              : item.screen === ScreenNames.Notifications ? user?.notificationCount ?? 0
                : 0
        }
        disabled={item.disabled}
        soonLabel={t("screens.soon")}
        skin={skin}
        hud={hud}
        square={square}
        line={line}
      />
    );
  };

  const hairline = skin?.card?.borderColor ?? "rgba(255, 255, 255, 0.10)";
  const tileGrid = (tiles: React.ReactElement[], columns = BIG_COLUMNS) => (
    <View style={[styles.grid, line && styles.gridLine]}>
      {tiles}
      {line && tiles.length > 0 && <GridLines rows={Math.ceil(tiles.length / columns)} columns={columns} light={appTheme.isLight} />}
    </View>
  );
  // The tab a held tile was carried to: its tiles, with a gap where the finger
  // is; the tiles glide aside as the gap moves.
  const carryPage = (group: MenuGroup<DrawerItem>) => {
    const tiles = sortGroup(group).map((item) => renderItem(item, true, false, true));
    tiles.splice(Math.min(carrySlot, tiles.length), 0, (
      <Animated.View
        key="carry-gap"
        layout={CARRY_SLIDE}
        testID="menu-carry-gap"
        style={[styles.carryGap, { width: bigTileWidth, height: BIG_TILE_HEIGHT, borderColor: hairline }, square && styles.square]}
      />
    ));
    return tileGrid(tiles);
  };
  // A tab page that isn't being rearranged: the very same tiles as the drag
  // grid, so changing tab never takes the icons down and loads them again.
  const restGrid = (group: MenuGroup<DrawerItem>) => (
    tileGrid((group.id === "favorites" ? group.items : sortGroup(group)).map((item) => renderItem(item, true, false)))
  );
  const dragGrid = (big: boolean) => (
    tileGrid(menuReorder.order.map((id) => itemsById.get(id)).filter((item): item is DrawerItem => !!item).map((item) => renderItem(item, big)), big ? BIG_COLUMNS : GRID_COLUMNS)
  );
  // The gear in the footer opens Move a shortcut and Reset (every tile and
  // tab back in place), so nothing floats under the tiles.
  const menuCustomised = savedMenuOrder.length > 0 || Object.keys(groupMoves).length > 0 || groupOrder.length > 0;
  const resetMenu = () => menuReorder.animateChange(
    () => {
      resetNavOrder("menu", isSignedIn ? menuWallet : null);
      if (Object.keys(groupMoves).length) saveMenuGroupMoves({}, isSignedIn ? menuWallet : null);
      if (groupOrder.length) {
        jumpTab.current = true;
        saveMenuGroupOrder([], isSignedIn ? menuWallet : null);
      }
    },
    reorderPool.map((item) => navOrderId(item.labelKey)),
  );
  // Every tab as tall as the longest, so the sheet holds still between them.
  const longestGroup = Math.max(0, ...menuGroups.map((group) => group.items.length));
  const tabRows = Math.ceil(longestGroup / BIG_COLUMNS);
  const tabsMinHeight = tabRows * BIG_TILE_HEIGHT + Math.max(0, tabRows - 1) * gridGap;

  const menuTabs = (
    <MenuTabs
      tabRefs={tabRefs}
      ids={tabIds}
      onReorder={reorderTabs}
      labels={tabLabels}
      starFirst={withFavorites}
      pos={tabPos}
      onChange={setMenuTab}
      square={square}
      surface={searchField.surface}
      pillTint={colourful ? COLOURFUL_GROUPS[tabIds[tabIndex] as keyof typeof COLOURFUL_GROUPS] : undefined}
    />
  );

  return (
    <Animated.View
      style={[StyleSheet.absoluteFill, { zIndex: 999 }, handoffStyle]}
      pointerEvents={visible ? "auto" : "none"}
    >
      <Animated.View style={[StyleSheet.absoluteFill, backdropStyle]}>
        <TouchableOpacity
          activeOpacity={1}
          onPress={onClose}
          accessibilityLabel={t("common.close")}
          style={[StyleSheet.absoluteFill, { backgroundColor: "transparent" }]}
        >
          {frost ? <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: "rgba(0,0,0,0.12)" }]} /> : <SheetBackdrop backdrop={backdrop} />}
        </TouchableOpacity>
      </Animated.View>

      <View ref={target} collapsable={false} pointerEvents="none"
        onLayout={() => target.current?.measureInWindow((x, y, w, h) => { targetBounds.current = { x, y, w, h }; })}
        style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: SHEET_HEIGHT, alignItems: "center", justifyContent: "flex-end", paddingBottom: 8 }}>
        {/* The "pin to Home" drop target: only while a tile is held in the open menu, never left over on the page below. */}
        {visible && menuReorder.draggingId && (
          <Animated.View style={[backdropStyle, { flexDirection: "row", alignItems: "center", gap: 8, minHeight: 44, paddingHorizontal: 14, borderRadius: 10, borderWidth: 1, borderStyle: "dashed", borderColor: hairline, backgroundColor: appTheme.colors.background }]}>
            <Icon name="House" size={16} color={appTheme.colors.foreground} />
            <Text style={{ color: appTheme.colors.foreground, fontSize: 14, fontWeight: "600" }}>
              {t(pins.includes(menuReorder.draggingId) ? "homePin.dropToUnpin" : "homePin.dropToPin")}
            </Text>
          </Animated.View>
        )}
      </View>
      <MenuFrostAccent.Provider value={frostFills}>
      <GestureDetector gesture={panGesture}>
      <Animated.View
        testID="app-menu-sheet"
        style={[
          styles.sheet,
          {
            height: SHEET_HEIGHT,
            paddingBottom: bottom,
            backgroundColor: "transparent",
            borderColor: colourful ? "rgba(167,139,250,0.45)" : hairline,
            elevation: androidGlass ? 0 : 12,
          },
          frost ? styles.sheetFrost : null,
          mediaMenu && {
            borderWidth: 0,
            borderTopLeftRadius: 16,
            borderTopRightRadius: 16,
            elevation: 0,
          },
          square && styles.square,
          sheetStyle,
        ]}
      >
        {showGlass ? (
          <MenuFrost
            kind={frost}
            tint={skin?.veil}
            light={appTheme.isLight}
            base={appTheme.isLight ? "#FFFFFF" : skin?.navigationBase ?? skin?.page ?? (colourful ? "#1A1446" : "#0B0B0E")}
            blurred={backdrop.blurred}
          />
        ) : null}
        {/* The sheet clips the glass to its top corners without an outer shadow. */}
          <View>
            <View style={styles.handleZone}>
              <View style={styles.handle} />
            </View>

            {isSignedIn && user ? (
              <View style={styles.header}>
                <TouchableOpacity
                  style={styles.headerIdentity}
                  onPress={() => navigate(ScreenNames.Profile)}
                  activeOpacity={0.7}
                >
                  <Avatar uri={avatarUrl} size={44} name={displayName || handle} />
                  <View style={styles.headerText}>
                    <View style={styles.headerNameRow}>
                      <Text style={[styles.headerName, styles.headerNameText]} numberOfLines={1} maxFontSizeMultiplier={MENU_TEXT_MAX_SCALE}>{displayName}</Text>
                      <NameBadge address={user.address} badge={badgeImg} size={16} lineHeight={20} />
                    </View>
                    {typeof user.followers === "number" || typeof user.followings === "number" ? (
                      <View style={styles.headerCounts} testID="drawer-follow-counts">
                        <TouchableOpacity
                          style={styles.headerCount}
                          onPress={() => openFollowList("followers")}
                          activeOpacity={0.6}
                          hitSlop={{ top: 8, bottom: 8 }}
                          accessibilityRole="button"
                          testID="drawer-followers"
                        >
                          <Text style={styles.headerCountText} numberOfLines={1} maxFontSizeMultiplier={MENU_TEXT_MAX_SCALE}>
                            <Text style={styles.headerCountNumber}>{formatCompactNumber(user.followers ?? 0)}</Text> {countWord(t("profile.followers"), user.followers)}
                          </Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          style={styles.headerCount}
                          onPress={() => openFollowList("following")}
                          activeOpacity={0.6}
                          hitSlop={{ top: 8, bottom: 8 }}
                          accessibilityRole="button"
                          testID="drawer-following"
                        >
                          <Text style={styles.headerCountText} numberOfLines={1} maxFontSizeMultiplier={MENU_TEXT_MAX_SCALE}>
                            <Text style={styles.headerCountNumber}>{formatCompactNumber(user.followings ?? 0)}</Text> {t("profile.following")}
                          </Text>
                        </TouchableOpacity>
                      </View>
                    ) : handle ? <Text style={styles.headerHandle} numberOfLines={1}>{handle}</Text> : null}
                  </View>
                </TouchableOpacity>
                <MenuAccountSwitcher
                  avatarUrl={avatarUrl}
                  name={displayName || handle}
                  activeAddress={user.walletAddress || user.address}
                  ringColor={skin?.page ?? "#0B0B0E"}
                  square={square}
                  line={line}
                  onPicked={onClose}
                />
              </View>
            ) : (
              <View style={styles.header}>
                <TouchableOpacity style={styles.headerIdentity} onPress={handleSignIn} activeOpacity={0.7}>
                  <View style={[styles.signInIcon, square && styles.square]}>
                    <Icon name="User" size={22} color="#9CA3AF" />
                  </View>
                  <View style={styles.headerText}>
                    <Text style={styles.headerName}>{t("screens.signIn")}</Text>
                    <Text style={styles.headerHandle}>{t("screens.tapToGetStarted")}</Text>
                  </View>
                </TouchableOpacity>
              </View>
            )}

          </View>

        {/* Keep native input selection and taps outside the sheet's drag gesture. */}
        {tabsHeader && !searchOnTop && !searchOpen && !menuQuery ? (
          <View style={styles.tabsRow}>
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel={t("sidebar.searchMenu")}
              onPress={() => setSearchOpen(true)}
              activeOpacity={0.7}
              style={[styles.searchButton, square && styles.square, searchField.surface, frostFills ? { borderWidth: 0, backgroundColor: frostFills.idle } : null, line && styles.chipClear]}
            >
              {/* The fill sits inside, so the button matches the tabs bar beside it. */}
              {line && <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.chipFill]} />}
              <Icon name="Search" size={18} color="#D4D4D8" />
            </TouchableOpacity>
            {menuTabs}
          </View>
        ) : (
          <View style={[styles.searchWrap, square && styles.square, searchField.surface, frostFills ? { borderWidth: 0, backgroundColor: frostFills.idle } : null]}>
            <Icon name="Search" size={16} color="#808089" />
            <TextInput
              ref={searchRef}
              editable={visible}
              value={menuQuery}
              onChangeText={setMenuQuery}
              placeholder={t("sidebar.searchMenu")}
              placeholderTextColor="#808089"
              style={[styles.searchInput, SEARCH_INPUT_CLEAR]}
              cursorColor={appTheme.colors.foreground}
              selectionColor={Platform.OS === "ios" ? appTheme.colors.foreground : undefined}
              onFocus={onSearchFocus}
              onBlur={searchField.onBlur}
              returnKeyType="search"
              onSubmitEditing={runFullSearch}
              autoCorrect={false}
              autoCapitalize="none"
              accessibilityLabel={t("sidebar.searchMenu")}
              autoFocus={tabsHeader && searchOpen}
            />
            {(menuQuery.length > 0 || (tabsHeader && searchOpen)) && (
              <TouchableOpacity
                onPress={closeSearch}
                accessibilityRole="button"
                accessibilityLabel={t("sidebar.clearSearch")}
                style={styles.searchClose}
              >
                <Icon name="X" size={15} color="#A1A1AA" />
              </TouchableOpacity>
            )}
          </View>
        )}
        {searchOnTop && tabsHeader && !searching && <View style={styles.tabsRow}>{menuTabs}</View>}

        <GestureDetector gesture={gridGesture}>
        <Animated.ScrollView
          ref={menuReorder.scrollRef}
          {...panelEvents}
          onLayout={(event) => {
            gridTop.value = event.nativeEvent.layout.y;
            menuReorder.onViewportLayout(event);
          }}
          scrollEnabled={!menuReorder.draggingId}
          style={{ flex: 1 }}
          showsVerticalScrollIndicator={false}
          bounces={false}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ paddingHorizontal: GRID_PADDING, paddingBottom: 16 }}
        >
          {tileLabel.measurer}
          {searching || !grouped ? (
            <>
              {/* Search results, ranked: one grid whatever the layout. */}
              {orderedItems.length > 0 && dragGrid(bigTiles)}
            </>
          ) : menuLayout === "sections" ? (
            menuGroups.map((group, i) => (
              <View key={group.id}>
                <View style={[styles.sectionHead, i === 0 && { marginTop: 2 }]}>
                  <Text style={styles.sectionTitle}>{t(group.labelKey, group.fallback)}</Text>
                  <Text style={styles.sectionCount}>{group.items.length}</Text>
                </View>
                {tileGrid(sortGroup(group).map((item) => renderPlain(item, tileWidth, false)), GRID_COLUMNS)}
                {moneyExtra(group.id)}
              </View>
            ))
          ) : menuLayout === "folders" ? (
            <>
              {dragGrid(true)}
              <View style={{ marginTop: GRID_GAP }}>
                {tileGrid(menuGroups.slice(1).map((group) => {
                  const isOpen = openFolder === group.id;
                  return (
                    <TouchableOpacity
                      key={group.id}
                      accessibilityRole="button"
                      accessibilityLabel={t(group.labelKey, group.fallback)}
                      accessibilityState={{ expanded: isOpen }}
                      activeOpacity={0.7}
                      onPress={() => setOpenFolder(isOpen ? null : group.id)}
                      style={[
                        styles.tile,
                        styles.folderTile,
                        { width: tileWidth },
                        Platform.OS === "android" ? skin?.strip : skin?.card,
                        isOpen && styles.tileActive,
                        isOpen && skin?.stripActive,
                        square && styles.square,
                        line && styles.tileLine,
                        line && !isOpen && styles.tileLineIdle,
                      ]}
                    >
                      <View style={[styles.folderIcons, square && styles.square]}>
                        {group.items.slice(0, 4).map((item) => {
                          const uri = iconUrlFor(item.labelKey);
                          return uri
                            ? <Image key={item.labelKey} source={{ uri }} style={styles.folderIcon} contentFit="contain" cachePolicy="memory-disk" />
                            : <Icon key={item.labelKey} name={item.icon} size={16} color="#D4D4D8" />;
                        })}
                      </View>
                      <Text style={styles.folderName} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85}>{t(group.labelKey, group.fallback)}</Text>
                      <Text style={styles.folderCount}>{group.items.length}</Text>
                    </TouchableOpacity>
                  );
                }), GRID_COLUMNS)}
              </View>
              {(() => {
                const open = menuGroups.find((group) => group.id === openFolder);
                if (!open) return null;
                return (
                  <View style={[styles.folderPanel, square && styles.square, { borderColor: hairline }]}>
                    <Text style={styles.folderPanelTitle}>{t(open.labelKey, open.fallback)}</Text>
                    {tileGrid(sortGroup(open).map((item) => renderPlain(item, panelTileWidth, true)))}
                    {moneyExtra(open.id)}
                  </View>
                );
              })()}
            </>
          ) : (
            <>
              {/* Tabs: the groups side by side; a sideways drag moves them. */}
              <GestureDetector gesture={tabSwipe}>
                <View ref={tabsAreaRef} collapsable={false} style={{ minHeight: tabsMinHeight, marginHorizontal: -GRID_PADDING, overflow: "hidden" }}>
                  <Animated.View style={[{ flexDirection: "row", width: tabPageWidth * tabCount }, tabStripStyle]}>
                    {menuGroups.map((group, i) => {
                      const current = i === tabIndex;
                      // The held tile's own tab keeps its drag grid while the tile is carried away.
                      const dragHere = i === gridTab;
                      // Keep neighbours ready for a swipe and retain the held
                      // tile's grid across a multi-tab carry.
                      const near = Math.abs(i - tabIndex) <= 1;
                      // A page once drawn stays: taken down, the way back to it
                      // showed an empty frame before its tiles were built again.
                      if (near) drawnTabs.current.add(group.id);
                      const mounted = near || dragHere || carry?.to === i || drawnTabs.current.has(group.id);
                      return (
                        <View
                          key={group.id}
                          collapsable={false}
                          style={{ width: tabPageWidth, paddingHorizontal: GRID_PADDING }}
                          accessibilityElementsHidden={!current}
                          importantForAccessibility={current ? "auto" : "no-hide-descendants"}
                          pointerEvents={current ? "auto" : "none"}
                        >
                          {!mounted ? null : group.id === "favorites"
                            ? (
                              <View>
                                {group.items.length > 0 && (dragHere ? dragGrid(true) : restGrid(group))}
                                {group.items.length === 0 ? (
                                  // Nothing starred yet: say so where the icons go, not a bare pencil over an empty page.
                                  <TouchableOpacity
                                    activeOpacity={0.7}
                                    testID="menu-favorites-empty"
                                    accessible
                                    accessibilityRole="button"
                                    accessibilityLabel={t("nav.favorites.edit", "Edit favorites")}
                                    accessibilityState={{ expanded: favoritesEditOpen }}
                                    onPress={() => setFavoritesEditOpen(true)}
                                    style={[styles.favoritesEmpty, { minHeight: tabsMinHeight }]}
                                  >
                                    <Icon name="Star" size={32} color={appTheme.colors.foreground} />
                                    <Text style={[styles.favoritesEmptyTitle, { color: appTheme.colors.foreground }]}>{t("nav.favorites.emptyTitle", "Add your favorites")}</Text>
                                    <Text style={[styles.favoritesEmptyHint, { color: appTheme.colors.mutedForeground }]}>{t("nav.favorites.emptyHint")}</Text>
                                    <View style={styles.favoritesEmptyEdit}>
                                      <Icon name="Pencil" size={16} color={appTheme.colors.foreground} />
                                      <Text style={[styles.favoritesEmptyWord, { color: appTheme.colors.foreground }]}>{t("nav.favorites.edit", "Edit favorites")}</Text>
                                    </View>
                                  </TouchableOpacity>
                                ) : (
                                <TouchableOpacity
                                  testID="menu-favorites-edit"
                                  accessible
                                  accessibilityRole="button"
                                  accessibilityLabel={t("nav.favorites.edit", "Edit favorites")}
                                  accessibilityState={{ expanded: favoritesEditOpen }}
                                  activeOpacity={0.7}
                                  onPress={() => setFavoritesEditOpen(true)}
                                  style={styles.favoritesEdit}
                                >
                                  <Icon name="Pencil" size={18} color={appTheme.colors.foreground} />
                                </TouchableOpacity>
                                )}
                              </View>
                            )
                            // The same views whether the page is on show, beside it, or has a
                            // held tile over it (a gap opens where that one will land).
                            : (
                              <View>
                                {dragHere ? dragGrid(true) : carry && carry.to === i ? carryPage(group) : restGrid(group)}
                                {moneyExtra(group.id)}
                              </View>
                            )}
                        </View>
                      );
                    })}
                  </Animated.View>
                  {/* The side a held tile waits at. */}
                  <Animated.View pointerEvents="none" style={[styles.edgeGlow, { left: 0 }, edgeLeftStyle]}>
                    <LinearGradient colors={["rgba(255,255,255,0.18)", "rgba(255,255,255,0)"]} start={{ x: 0, y: 0.5 }} end={{ x: 1, y: 0.5 }} style={StyleSheet.absoluteFill} />
                    <Icon name="ChevronLeft" size={20} color="#FFFFFF" strokeWidth={2.2} />
                  </Animated.View>
                  <Animated.View pointerEvents="none" style={[styles.edgeGlow, { right: 0 }, edgeRightStyle]}>
                    <LinearGradient colors={["rgba(255,255,255,0)", "rgba(255,255,255,0.18)"]} start={{ x: 0, y: 0.5 }} end={{ x: 1, y: 0.5 }} style={StyleSheet.absoluteFill} />
                    <Icon name="ChevronRight" size={20} color="#FFFFFF" strokeWidth={2.2} />
                  </Animated.View>
                </View>
              </GestureDetector>
              <View style={styles.dots}>
                {menuGroups.map((group, i) => (
                  <View key={group.id} style={[styles.dot, i === tabIndex && styles.dotOn, i === tabIndex && colourful && group.id in COLOURFUL_GROUPS ? { backgroundColor: COLOURFUL_GROUPS[group.id as keyof typeof COLOURFUL_GROUPS], opacity: 1 } : null]} />
                ))}
              </View>
            </>
          )}

          {searching && (
            <>
              {visibleItems.length === 0 && (
                menuQuery.trim().length >= 2 ? (
                  <View style={{ marginTop: 4, marginBottom: 8 }}>
                    <SearchRequestPrompt query={menuQuery} source="menu" onOpenRequests={() => navigate(ScreenNames.FeatureRequests)} />
                  </View>
                ) : (
                  <Text style={styles.noMatches}>{t("sidebar.noMenuMatches")}</Text>
                )
              )}
              <TouchableOpacity
                accessibilityRole="button"
                activeOpacity={0.6}
                onPress={runFullSearch}
                style={[styles.handoff, { borderTopColor: hairline }]}
              >
                <Icon name="Search" size={18} color="#A1A1AA" strokeWidth={1.8} />
                <Text style={styles.handoffText} numberOfLines={1}>
                  {t("sidebar.searchDehubFor", { query: menuQuery.trim() })}
                </Text>
                <Icon name="ChevronRight" size={16} color="#808089" />
              </TouchableOpacity>
            </>
          )}
        </Animated.ScrollView>
        </GestureDetector>

        {isSignedIn && (
          <View style={styles.footer}>
            <View style={[styles.footerSide, { alignItems: "flex-start" }]}>
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel={t("sidebar.logOut")}
              activeOpacity={0.6}
              disabled={isSigningOut}
              onPress={() => void handleSignOut()}
              style={[styles.logoutButton, isSigningOut && styles.logoutButtonDisabled]}
            >
              <Icon name="LogOut" size={20} color="#A1A1AA" strokeWidth={1.8} />
              <Text style={styles.logoutLabel} numberOfLines={1}>{t("sidebar.logOut")}</Text>
            </TouchableOpacity>
            </View>
            {/* Your balance, in the middle between Log out and Post. */}
            <View style={styles.footerMiddle} pointerEvents="box-none">
            {TOKEN_SPENDING_ENABLED && Number.isFinite(walletBalance) && (walletBalance > 0 || legacyBalance > 0) && (
              <View style={styles.balanceControls}>
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel={balanceHidden ? t("wallet.showBalance", { defaultValue: "Show balance" }) : t("wallet.hideBalance", { defaultValue: "Hide balance" })}
                  accessibilityState={{ selected: balanceHidden }}
                  onPress={() => setBalanceHidden(!balanceHidden)}
                  activeOpacity={0.6}
                  style={styles.balanceEye}
                  testID="drawer-balance-eye"
                >
                  <Icon name={balanceHidden ? "EyeOff" : "Eye"} size={20} color={appTheme.colors.foreground} />
                </TouchableOpacity>
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel={balanceHidden ? t("nav.wallet") : `${t("nav.wallet")} ${walletBalanceText}`}
                  onPress={() => navigate(ScreenNames.Dpay, { initialTab: "wallet" })}
                  activeOpacity={0.7}
                  style={[styles.balanceChip, square && styles.square, frostFills ? { borderWidth: 0, backgroundColor: "rgba(255,255,255,0.07)" } : null]}
                >
                  <DhbCoin size={16} />
                  {/* Compact from 10k up, so it always fits between Log out and Post. */}
                  <Text style={styles.balanceText}>{balanceHidden ? HIDDEN_BALANCE : walletBalance >= 10_000 ? formatCompactNumber(walletBalance) : walletBalanceText}</Text>
                </TouchableOpacity>
              </View>
            )}
            </View>
            <View style={styles.footerSide}>
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel={t("sidebar.menuSettings")}
                activeOpacity={0.7}
                onPress={() => setMenuSettingsOpen(true)}
                style={styles.postButton}
                testID="menu-settings"
              >
                <Icon name="SettingsCog" size={20} color="#FFFFFF" strokeWidth={2} />
              </TouchableOpacity>
            </View>
          </View>
        )}
      </Animated.View>
      </GestureDetector>
      </MenuFrostAccent.Provider>
      <WhenOpened open={visible && favoritesEditOpen}>
        {() => (
          <GlassModal visible={visible && favoritesEditOpen} onClose={() => setFavoritesEditOpen(false)} scrollable>
            <View className="gap-1 px-2 py-3">
              <Text accessibilityRole="header" style={{ color: appTheme.colors.foreground }} className="mb-1 text-lg font-semibold">
                {t("nav.favorites.edit", "Edit favorites")}
              </Text>
              {homeGroups.map((group) => (
                <View key={group.id}>
                  <Text accessibilityRole="header" style={{ color: appTheme.colors.foreground }} className="my-2 text-sm font-semibold">
                    {t(group.labelKey, group.fallback)}
                  </Text>
                  {[...group.items, ...(group.extras ?? [])].map((item) => {
                    const id = navOrderId(item.labelKey);
                    const on = favoriteIds.includes(id);
                    return (
                      <TouchableOpacity
                        key={item.labelKey}
                        accessibilityRole="button"
                        accessibilityState={{ selected: on }}
                        testID={`menu-favorite-toggle-${id}`}
                        onPress={() => toggleMenuFavorite(id, isSignedIn ? menuWallet : null)}
                        style={styles.favoriteRow}
                      >
                        <Text style={{ color: appTheme.colors.foreground, flex: 1 }} numberOfLines={1}>{t(item.labelKey)}</Text>
                        <View style={[styles.favoriteMark, on ? { backgroundColor: appTheme.colors.foreground } : { borderWidth: 1, borderColor: "rgba(255,255,255,0.25)" }]}>
                          <Icon name={on ? "Check" : "Plus"} size={15} color={on ? appTheme.colors.background : appTheme.colors.foreground} />
                        </View>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              ))}
              <PrimaryButton title={t("common.done", "Done")} onPress={() => setFavoritesEditOpen(false)} style={{ marginTop: 8 }} />
            </View>
          </GlassModal>
        )}
      </WhenOpened>
      <WhenOpened open={visible && menuSettingsOpen}>
        {() => (
          <GlassModal visible={visible && menuSettingsOpen} onClose={() => setMenuSettingsOpen(false)}>
            <View className="gap-1 px-2 py-3">
              <Text accessibilityRole="header" style={{ color: appTheme.colors.foreground }} className="mb-1 text-lg font-semibold">
                {t("sidebar.menuSettings")}
              </Text>
              <TouchableOpacity
                accessibilityRole="button"
                testID="menu-move-shortcut"
                style={[styles.favoriteRow, { gap: 12 }]}
                onPress={() => {
                  setMenuSettingsOpen(false);
                  // One sheet at a time: open the picker once this one has gone.
                  setTimeout(() => setMovePickerOpen(true), 320);
                }}
              >
                <Icon name="ArrowLeftRight" size={18} color={appTheme.colors.foreground} strokeWidth={2} />
                <Text style={{ color: appTheme.colors.foreground, flex: 1, fontSize: 15, fontWeight: "600" }} numberOfLines={1}>{t("nav.shortcutPicker.title")}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityState={{ disabled: !menuCustomised }}
                disabled={!menuCustomised}
                testID="menu-reset"
                style={[styles.favoriteRow, { gap: 12 }, !menuCustomised && { opacity: 0.4 }]}
                onPress={() => {
                  setMenuSettingsOpen(false);
                  resetMenu();
                }}
              >
                <Icon name="RotateCcw" size={18} color={appTheme.colors.foreground} strokeWidth={2} />
                <Text style={{ color: appTheme.colors.foreground, flex: 1, fontSize: 15, fontWeight: "600" }} numberOfLines={1}>{t("nav.reorderReset", { defaultValue: "Reset" })}</Text>
              </TouchableOpacity>
            </View>
          </GlassModal>
        )}
      </WhenOpened>
      <WhenOpened open={visible && movePickerOpen}>
        {() => (
          <GlassModal visible={visible && movePickerOpen} onClose={closeMovePicker} scrollable>
            <View className="gap-2 px-2 py-3">
              <Text accessibilityRole="header" style={{ color: appTheme.colors.foreground }} className="text-lg font-semibold">
                {moveItem ? t("nav.shortcutPicker.destination", { name: t(moveItem.labelKey) }) : t("nav.shortcutPicker.title")}
              </Text>
              {moveItem && moveItemId
                ? MENU_GROUPS.filter((group) => group.id !== moveSource?.id).map((group) => (
                    <PrimaryButton
                      key={group.id}
                      neutral
                      title={t(group.labelKey, group.fallback)}
                      onPress={() => {
                        moveMenuTile(moveItemId, group.id, defaultMenuGroupOf(moveItem.labelKey) ?? "riftn", isSignedIn ? menuWallet : null);
                        closeMovePicker();
                      }}
                    />
                  ))
                : homeGroups.map((group) => (
                    <View key={group.id}>
                      <Text accessibilityRole="header" style={{ color: appTheme.colors.foreground }} className="my-2 text-sm font-semibold">
                        {t(group.labelKey, group.fallback)}
                      </Text>
                      {group.items.map((item) => (
                        <TouchableOpacity
                          key={item.labelKey}
                          accessibilityRole="button"
                          onPress={() => setMoveItemId(navOrderId(item.labelKey))}
                          className="px-2 py-3"
                        >
                          <Text style={{ color: appTheme.colors.foreground }}>{t(item.labelKey)}</Text>
                        </TouchableOpacity>
                      ))}
                    </View>
                  ))}
              <PrimaryButton neutral title={t(moveItem ? "profile.back" : "common.cancel")} onPress={moveItem ? () => setMoveItemId(null) : closeMovePicker} />
            </View>
          </GlassModal>
        )}
      </WhenOpened>
      <WhenOpened open={visible && showSignOutOptions}>
        {() => (
          <GlassModal visible={visible && showSignOutOptions} onClose={() => setShowSignOutOptions(false)}>
            <View className="px-2 py-3 gap-2">
              <Text accessibilityRole="header" style={{ color: appTheme.colors.foreground }} className="text-lg font-semibold">
                {t("settings.logOut")}
              </Text>
              <Text style={{ color: appTheme.colors.neutrals[400] }} className="text-sm mb-2">
                {t("settings.logOutScopeDescription", "Choose which accounts to log out of on this device.")}
              </Text>
              <PrimaryButton
                neutral
                title={t("settings.logOutThisAccount", "Log out of this account")}
                onPress={() => void handleSignOut(false)}
              />
              <PrimaryButton
                neutral
                title={t("settings.logOutAllAccounts", "Log out of all accounts")}
                onPress={() => void handleSignOut(true)}
              />
              <TouchableOpacity
                accessibilityRole="button"
                activeOpacity={0.7}
                onPress={() => setShowSignOutOptions(false)}
                className="h-10 rounded-xl items-center justify-center"
              >
                <Text style={{ color: appTheme.colors.foreground }} className="text-sm font-medium">{t("common.cancel")}</Text>
              </TouchableOpacity>
            </View>
          </GlassModal>
        )}
      </WhenOpened>
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  homeShortcut: {
    flexDirection: "row", alignItems: "center", gap: 6,
    borderWidth: 1, borderRadius: 24, paddingHorizontal: 12, paddingVertical: 8,
  },
  // Frost-over sheet: no outline, bleeds to the edges, big top corners.
  sheetFrost: {
    backgroundColor: "transparent",
    borderWidth: 0,
    elevation: 0,
    borderTopLeftRadius: 34,
    borderTopRightRadius: 34,
  },
  sheet: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    overflow: "hidden",
    zIndex: 999,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderWidth: 1,
    borderBottomWidth: 0,
  },
  square: {
    borderRadius: 0,
    borderTopLeftRadius: 0,
    borderTopRightRadius: 0,
  },
  handleZone: {
    alignItems: "center",
    paddingTop: 10,
    paddingBottom: 12,
  },
  handle: {
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: "rgba(255, 255, 255, 0.28)",
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: GRID_PADDING,
    marginBottom: 14,
    gap: 12,
  },
  headerIdentity: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  headerText: {
    flex: 1,
    minWidth: 0,
  },
  headerName: {
    color: "#FFFFFF",
    fontSize: 16,
    fontWeight: "700",
  },
  headerNameRow: {
    flexDirection: "row",
    alignItems: "center",
    minWidth: 0,
  },
  headerNameText: {
    flexShrink: 1,
    minWidth: 0,
  },
  headerHandle: {
    color: "#A1A1AA",
    fontSize: 13,
    marginTop: 1,
  },
  // Wraps rather than squeezing: on a narrow phone Following drops to its own
  // line next to the balance chip (Requests eaf824e2).
  headerCounts: {
    flexDirection: "row",
    flexWrap: "nowrap",
    alignItems: "center",
    columnGap: 12,
    marginTop: 3,
    minWidth: 0,
  },
  headerCount: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    flexShrink: 1,
    minWidth: 0,
  },
  headerCountText: {
    color: "#A1A1AA",
    fontSize: 13,
    fontWeight: "600",
    flexShrink: 1,
  },
  headerCountNumber: {
    color: "#E4E4E7",
    fontWeight: "700",
  },
  signInIcon: {
    width: 44,
    height: 44,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255, 255, 255, 0.10)",
  },
  balanceControls: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    flexShrink: 0,
  },
  balanceEye: {
    width: 36,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  balanceChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    height: 34,
    paddingHorizontal: 12,
    borderRadius: 10,
    backgroundColor: "rgba(255, 255, 255, 0.08)",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.16)",
  },
  balanceText: {
    color: "#FFFFFF",
    fontSize: 13,
    fontWeight: "700",
    fontVariant: ["tabular-nums"],
  },
  searchWrap: {
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
    height: 42,
    marginHorizontal: GRID_PADDING,
    marginBottom: 14,
    paddingHorizontal: 12,
    borderRadius: 12,
    backgroundColor: "rgba(255, 255, 255, 0.06)",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.10)",
  },
  searchInput: {
    flex: 1,
    color: "#FFFFFF",
    fontSize: 15,
    // Android's TextInput carries its own vertical padding, which pushes the
    // text off-centre inside a fixed-height row.
    paddingVertical: 0,
  },
  searchClose: {
    width: 42,
    height: 42,
    marginLeft: -9,
    marginRight: -12,
    alignItems: "center",
    justifyContent: "center",
  },
  tabsRow: {
    flexDirection: "row",
    gap: 6,
    height: 42,
    marginHorizontal: GRID_PADDING,
    marginBottom: 14,
  },
  searchButton: {
    width: 42,
    height: 42,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 12,
    backgroundColor: "rgba(255, 255, 255, 0.06)",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.10)",
  },
  tabsBar: {
    flex: 1,
    flexDirection: "row",
    alignItems: "stretch",
    padding: 3,
    borderRadius: 12,
    backgroundColor: "rgba(255, 255, 255, 0.06)",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.10)",
  },
  tabsPillBeam: { backgroundColor: "transparent", borderWidth: 0 },
  // Same 2px line as the profile tabs, 1px above the bar's bottom edge.
  tabsBeam: { position: "absolute", bottom: -2, left: "30%", right: "30%", height: 2, borderRadius: 2 },
  tabsPill: {
    position: "absolute",
    top: 3,
    bottom: 3,
    left: 0,
    borderRadius: 9,
    backgroundColor: "rgba(255, 255, 255, 0.16)",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.28)",
  },
  tabButtonStar: { flexGrow: 0, paddingHorizontal: 10 },
  // A movable tab's wrapper (the drag handle): grows like the words did.
  tabSlot: { flexGrow: 1 },
  categorySlot: { flexShrink: 1, minWidth: 0 },
  categoryButton: { paddingHorizontal: 2 },
  categoryLabel: { fontSize: 10, lineHeight: 12, maxWidth: "100%", includeFontPadding: false },
  categoryMark: { width: 20, height: 11, marginVertical: 2 },
  categoryMarkIdle: { opacity: 0.7 },
  // While tabs are rearranged the pill waits; the lit word keeps a faint fill.
  tabButtonHeld: { backgroundColor: "rgba(255, 255, 255, 0.08)", borderRadius: 9 },
  tabButtonLifted: {
    backgroundColor: "rgba(255, 255, 255, 0.18)",
    borderRadius: 9,
    shadowColor: "#000",
    shadowOpacity: 0.35,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 6 },
  },
  favoritesEdit: {
    alignSelf: "flex-end",
    alignItems: "center",
    justifyContent: "center",
    width: 44,
    height: 44,
  },
  favoritesEmpty: { alignItems: "center", justifyContent: "center", paddingHorizontal: 24, paddingBottom: 24 },
  favoritesEmptyTitle: { fontSize: 16, fontWeight: "700", marginTop: 12, textAlign: "center" },
  favoritesEmptyHint: { fontSize: 13, lineHeight: 19, marginTop: 6, textAlign: "center", maxWidth: 300 },
  favoritesEmptyEdit: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: 44, marginTop: 8, paddingHorizontal: 12 },
  favoritesEmptyWord: { fontSize: 14, fontWeight: "600" },
  favoriteRow: { flexDirection: "row", alignItems: "center", paddingVertical: 10, paddingHorizontal: 8 },
  favoriteMark: { width: 28, height: 28, borderRadius: 14, alignItems: "center", justifyContent: "center" },
  tabButton: {
    flexGrow: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 5,
  },
  tabText: {
    color: "#A1A1AA",
    fontSize: 13,
    fontWeight: "600",
  },
  tabTextActive: {
    color: "#FFFFFF",
  },
  dots: {
    flexDirection: "row",
    justifyContent: "center",
    gap: 6,
    marginTop: 14,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: "#A1A1AA",
    opacity: 0.35,
  },
  dotOn: {
    width: 18,
    opacity: 0.9,
  },
  sectionHead: {
    flexDirection: "row",
    alignItems: "baseline",
    justifyContent: "space-between",
    marginTop: 16,
    marginBottom: 8,
    marginHorizontal: 2,
  },
  sectionTitle: {
    color: "#E4E4E7",
    fontSize: 12.5,
    fontWeight: "800",
    letterSpacing: 0.8,
    textTransform: "uppercase",
  },
  sectionCount: {
    color: "#71717A",
    fontSize: 12,
  },
  folderTile: {
    minHeight: 96,
    gap: 5,
    paddingVertical: 9,
  },
  folderIcons: {
    width: 50,
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 3,
    padding: 4,
    borderRadius: 10,
    backgroundColor: "rgba(255, 255, 255, 0.06)",
  },
  folderIcon: {
    width: 19,
    height: 19,
  },
  folderName: {
    color: "#F4F4F5",
    fontSize: 12,
    fontWeight: "700",
    textAlign: "center",
    alignSelf: "stretch",
  },
  folderCount: {
    color: "#71717A",
    fontSize: 10.5,
    marginTop: -3,
  },
  folderPanel: {
    marginTop: 12,
    padding: 12,
    borderRadius: 18,
    borderWidth: 1,
    backgroundColor: "rgba(255, 255, 255, 0.04)",
  },
  folderPanelTitle: {
    color: "#F4F4F5",
    fontSize: 15,
    fontWeight: "800",
    marginBottom: 10,
    marginHorizontal: 2,
  },
  grid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: GRID_GAP,
  },
  tileLifted: {
    backgroundColor: "rgba(255, 255, 255, 0.16)",
    borderColor: "rgba(255, 255, 255, 0.30)",
    shadowColor: "#000",
    shadowOpacity: 0.45,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 10 },
    elevation: 10,
  },
  edgeGlow: {
    position: "absolute",
    top: 0,
    bottom: 0,
    width: 30,
    alignItems: "center",
    justifyContent: "center",
  },
  carryGap: {
    borderRadius: 14,
    borderWidth: 1,
    borderStyle: "dashed",
  },
  tile: {
    alignItems: "center",
    // Top-aligned so icons stay in line across a row where one name wraps.
    justifyContent: "flex-start",
    gap: 6,
    paddingHorizontal: 4,
    paddingVertical: 10,
    minHeight: 84,
    borderRadius: 14,
    backgroundColor: "rgba(255, 255, 255, 0.04)",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.08)",
  },
  tileBig: {
    gap: 8,
    paddingTop: 13,
    paddingBottom: 11,
    minHeight: BIG_TILE_HEIGHT,
  },
  chipClear: { backgroundColor: "transparent", borderWidth: 0 },
  chipFill: { backgroundColor: "rgba(255, 255, 255, 0.06)", borderWidth: 1, borderColor: "rgba(255, 255, 255, 0.10)" },
  gridLine: { gap: 0 },
  tileLine: { borderWidth: 0, borderRadius: 0, shadowOpacity: 0, elevation: 0 },
  tileLineIdle: { backgroundColor: "transparent" },
  // The icon and a one-line name sit in the middle; a second line uses the room below.
  tileLineBig: { gap: 10, paddingTop: 23, paddingBottom: 6 },
  tileLineSmall: { paddingTop: 18, paddingBottom: 2 },
  tileIconLine: { width: 28, height: 28 },
  tileIconBig: {
    width: BIG_ICON_SIZE,
    height: BIG_ICON_SIZE,
  },
  tileActive: {
    backgroundColor: "rgba(255, 255, 255, 0.12)",
    borderColor: "rgba(255, 255, 255, 0.24)",
  },
  tileIcon: {
    width: ICON_SIZE,
    height: ICON_SIZE,
    alignItems: "center",
    justifyContent: "center",
  },
  labelMeasure: {
    position: "absolute",
    top: 0,
    left: 0,
    width: 10000,
    alignItems: "flex-start",
    opacity: 0,
  },
  labelMeasureText: {
    alignSelf: "flex-start",
  },
  tileLabel: {
    color: "rgba(255, 255, 255, 0.9)",
    fontSize: 11.5,
    fontWeight: "500",
    textAlign: "center",
    alignSelf: "stretch",
  },
  tileLabelActive: {
    color: "#FFFFFF",
    fontWeight: "700",
  },
  soon: {
    color: "#A1A1AA",
    fontSize: 10,
    fontWeight: "500",
  },
  noMatches: {
    color: "#71717A",
    fontSize: 14,
    paddingVertical: 12,
  },
  handoff: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginTop: 10,
    paddingVertical: 14,
    paddingHorizontal: 4,
    borderTopWidth: 1,
  },
  handoffText: {
    flex: 1,
    color: "#A1A1AA",
    fontSize: 15,
  },
  footer: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 10,
    paddingTop: 8,
    paddingBottom: 10,
  },
  logoutButton: {
    height: 48,
    paddingHorizontal: 10,
    borderRadius: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  // Log out and Post take equal sides so the balance sits in the true middle.
  footerSide: { flexBasis: 0, flexGrow: 1, alignItems: "flex-end" },
  footerMiddle: { flexShrink: 0, alignItems: "center", justifyContent: "center" },
  postButton: {
    width: 48,
    height: 48,
    alignItems: "center",
    justifyContent: "center",
  },
  logoutButtonDisabled: {
    opacity: 0.5,
  },
  logoutLabel: {
    color: "#A1A1AA",
    fontSize: 15,
    fontWeight: "500",
  },
});

export default memo(AppDrawer, perfPropsEqual("SideMenu"));
