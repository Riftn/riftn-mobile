import { namedFeedLabel } from '../i18n/named-feed-label';
import { useUprightWindow } from "../hooks/useUprightWindow";
import React, { useState, useMemo, useCallback, useRef, useEffect, useLayoutEffect, useDeferredValue } from "react";
import { PixelRatio, Platform, Pressable, View, StyleSheet, InteractionManager, type LayoutChangeEvent, type StyleProp, type ViewStyle } from "react-native";
import { useSwipeBackAction } from '../hooks/useSwipeBack';
import { completesHomeMenuSwipe } from '../libs/swipe-back';
import { useBackPress } from "../hooks/useBackPress";
import { useTranslation } from "react-i18next";
import { useNavigation, useRoute, type RouteProp } from "@react-navigation/native";
import { useKidsModeLock } from "../hooks/useKidsModeLock";
import { useIsFocusedLazy } from "../hooks/useIsFocusedLazy";
import type { BottomTabNavigationProp } from "@react-navigation/bottom-tabs";
import Animated, {
  cancelAnimation,
  runOnJS,
  useAnimatedReaction,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSpring,
  withTiming,
  Easing,
  type SharedValue,
} from "react-native-reanimated";
import { Gesture, GestureDetector, type GestureType } from "react-native-gesture-handler";
import { PagerGestureProvider } from "../context/PagerGestureContext";
import InfiniteVideoFeed, { type InfiniteVideoFeedHandle } from "../components/Home/InfiniteVideoFeed";
import { HomeShortcuts } from "../components/Home/AppDrawer";
import { FrostPage } from "../components/theme/CardFrost";
import { TodayBarScroll } from "../components/Stories/TodayBar";
import SharedMediaLink from "../components/SharedMediaLink";
import StoryShelf, { StoryShelfWarm } from "../components/Stories/StoryShelf";
import HomeImageGrid, { type HomeImageGridHandle } from "../components/Home/HomeImageGrid";
import ImageFeedDrawer, { type ImageFeedDrawerHandle } from "../components/Home/ImageFeedDrawer";
import ShortsGrid, { type ShortsGridHandle } from "../components/Home/ShortsGrid";
import MusicFeed, { type MusicFeedHandle } from "../components/Music/MusicFeed";
import ImmersiveMusic from "../components/Music/ImmersiveMusic";
import CinematicLive from "../components/Home/CinematicLive";
import { CINEMATIC_PHONE_MAX_WIDTH, useCinematicPhone } from "../hooks/useCinematicPhone";
import HomeHeader from "../components/HomeHeader";
import ScreenHeader from "../components/ScreenHeader";
import { useChristmasDecor } from "../components/Christmas/XmasDecor";
import NewYearMotionToast from '../components/NewYear/NewYearMotionToast';
import NewYearSky from "../components/NewYear/NewYearSky";
import { useNewYear } from "../components/NewYear/useNewYear";
import { IslandCapsule, PHONE_FEED_HEIGHT, ISLAND_CAPSULE_GAP } from "../components/Home/IslandTopBar";
import NewPostsBead, { CHIP_GAP, CHIP_HEIGHT, type FeedDrawerFilters } from "../components/Home/NewPostsBead";
import { useNewPostsBead } from "../libs/new-posts-bead";
import FeedSearchResults from "../components/Home/FeedSearchResults";
import FeedSearchLens, { LENS_DOCK_SPACE } from "../components/Home/FeedSearchLens";
import { feedSearchParams, feedSearchTabFor, homeFeedOrder, type FeedSearchTab, type HomeFeedKey as TabKey } from "../libs/feed-search";
import { useSolidTop } from "../components/page/openPage";
import FeedNavBar, { NAV_PILL_RADIUS, NAV_PILL_SIDE_INSET, NAV_PILL_TOP_INSET } from "../components/Home/FeedNavBar";
import { useDrawerActions } from "../context/DrawerContext";
import { useTabBarHide } from "../context/TabBarHideContext";
import FeedFilterPanel, { FeedFilters, PostTypeOption, FEED_FILTER_MAX_HEIGHT } from "../components/Home/FeedFilterPanel";
import { getCategoriesCached } from "../services/nft.service";
import { storage } from "../libs/storage";
import { feedDefaultsEvents, getAppFeedToggles, getDefaultFeedTab, setAppFeedToggles } from "../libs/feed-defaults";
import { useFeedDefaultsSync } from "../hooks/useFeedDefaultsSync";
import { homeTabEvents, promptFeedEvents } from "../libs/eventBus";
import { useCollapsibleHeader } from "../hooks/useCollapsibleHeader";
import { useAppPrefs } from "../hooks/useAppPrefs";
import { useShortsServerSync } from "../hooks/useShortsEnabled";
import { useFeedInterestsServerSync } from "../hooks/useFeedInterestsServerSync";
import { useNavOrderServerSync } from "../hooks/useNavOrderServerSync";
import { useHomePullRefresh } from '../hooks/useHomePullRefresh';
import { useHoldLaunchForFeed } from "../hooks/useHoldLaunchForFeed";
import FeedPillGlow from '../components/Home/FeedPillGlow';
import { HomePullRefreshContext } from '../context/HomePullRefreshContext';
import { useQueryClient, type Query } from "@tanstack/react-query";
import FeedFilterLoader from "../components/Home/FeedFilterLoader";
import { useFeedFilterTransition } from "../hooks/useFeedFilterTransition";
import type {
  FeedRange,
  FeedSortBy,
  FeedPostType,
  UnifiedFeedItem,
} from "../services/feed.unified.service";
import { TAB_BAR_PAGE_END } from "../navigation/tabBarPageEnd";
import { tabPressIntentOf } from "../navigation/tabPressIntent";
import { ScreenNames } from "../navigation/ScreenNames";
import type { AppStackNavigationProp, BottomTabParamList } from "../navigation/types";
import { isKidsModeLocked } from "../libs/kids-mode-lock";
import {
  useFeedProfilePresentation,
  useUserProfileSheet,
} from "../context/UserProfileSheetContext";
import { FeedPlaybackActiveContext } from "../libs/visualActivity";
import { usePerfProbe, usePerfWhy } from "../libs/perfTrace";
import { useAfterLaunch } from "../libs/bootReveal";
import { recallLayout, recalledSize, rememberLayout } from "../libs/launchLayoutMemo";
import { homeHeaderY, homePillBottom } from "../libs/homeChromeMetrics";
import UserProfileBottomSheet from "../components/UserProfile/UserProfileBottomSheet";
import GettingStartedCard from "../components/Onboarding/GettingStartedCard";
import ReviewPromptCard from "../components/Home/ReviewPromptCard";
import StoreUpdateToast from "../components/Home/StoreUpdateToast";
import { pagerPageIntersectsViewport } from "../libs/pagerVisibility";
import { useAppTheme } from "../context/ThemeContext";
import { FrostedBackground, FrostedContent } from "../components/ui/FrostedBackdrop";
import { holdThemeBackdrop } from "../libs/themeBackdrop";
import { sceneMovesOnScroll } from "../libs/deviceTier";
import { useAuthActions, useAuthState } from "../context/AuthContext";
import { useFollowTag } from "../components/Home/FollowTagBar";
import { FeedPresetsRow, NamedFeedsRow, type FeedFilterLineItem } from "../components/Home/FeedFilterLine";
import { MODERATE_FEED, deleteFeedPreset, feedPresetsEvents, namedFeedFor, presetMatches, readFeedPresets, saveFeedPreset, type AppFeedPreset } from "../libs/feed-presets";
import { setFeedPostHost } from "../libs/feedPostHost";
import { revealNavChrome } from "../libs/nav-chrome-reveal";
import { ScrollerSlideSkeleton } from "../components/Shorts/ScrollerSlideSkeleton";
import { useClockRoom } from "../libs/clockRoom";
import { useSafeAreaInsets } from "react-native-safe-area-context";

// The post page Home opens in place. Required on first use so the screen's
// code stays off Home's first render, the same as its stack route.
let FeedDetailEmbeddedImpl: typeof import("./FeedDetailScreen").FeedDetailEmbedded | null = null;
function FeedPostSurface(props: { tokenId: string; onClose: () => void; bottomInset: number }) {
  FeedDetailEmbeddedImpl ??= require("./FeedDetailScreen").FeedDetailEmbedded;
  const Impl = FeedDetailEmbeddedImpl!;
  return <Impl {...props} />;
}
/**
 * The post page over the feed. Rises in the way a pushed page does and sinks
 * back out on Back. The page stays mounted until it has gone: removed first,
 * its posts vanished at once and left a black page to fade over the feed.
 */
function FeedPostLayer({ tokenId, onClose, style }: { tokenId: string | null; onClose: () => void; style: StyleProp<ViewStyle> }) {
  const [held, setHeld] = useState(tokenId);
  if (tokenId && tokenId !== held) setHeld(tokenId);
  const gone = useSharedValue(1);
  useEffect(() => {
    if (tokenId) {
      gone.value = withTiming(0, { duration: 220, easing: Easing.out(Easing.cubic) });
      return;
    }
    gone.value = withTiming(1, { duration: 160 }, (finished) => {
      'worklet';
      if (finished) runOnJS(setHeld)(null);
    });
  }, [tokenId, gone]);
  const motion = useAnimatedStyle(() => ({
    opacity: 1 - gone.value,
    transform: [{ translateY: 25 * gone.value }],
  }));
  const shown = tokenId ?? held;
  if (!shown) return null;
  return (
    <Animated.View
      pointerEvents={tokenId ? "auto" : "none"}
      style={[style, motion]}
      accessibilityViewIsModal={!!tokenId}
      importantForAccessibility={tokenId ? "auto" : "no-hide-descendants"}
      testID="home-feed-post"
    >
      <FeedPostSurface key={shown} tokenId={shown} onClose={onClose} bottomInset={TAB_BAR_PAGE_END} />
    </Animated.View>
  );
}
/** Phones only, the width the post page uses its phone layout under. */
const FEED_POST_MAX_WIDTH = 640;

const FALLBACK_CATEGORIES: string[] = [];
// The feed tabs beside the open one are built this long after the app is in view.
const TABS_BESIDE_AFTER_LAUNCH_MS = 500;
const SHUFFLE_SEED_EXPIRY_MS = 30 * 60 * 1000;
const SEED_CHECK_INTERVAL_MS = 60_000;
/** Past this, the lit tab tapped again glides to the top before it opens search. */
const SCROLL_TOP_FIRST_PX = 48;

const generateShuffleSeed = () => String(Date.now());

const isHomeFeedQuery = (query: Query) => {
  const family = query.queryKey?.[0];
  return family === "home-feed" || family === "home-images" || family === "home-shorts";
};
const ignoreQueries = () => () => {};

/** Whether any of Home's feeds is fetching; only follows the cache while `enabled`. */
function useFeedQueriesBusy(enabled: boolean): boolean {
  const queryClient = useQueryClient();
  const subscribe = useCallback(
    (onChange: () => void) => (enabled ? queryClient.getQueryCache().subscribe(onChange) : ignoreQueries()),
    [enabled, queryClient],
  );
  const busy = useCallback(
    () => enabled && queryClient.isFetching({ predicate: isHomeFeedQuery }) > 0,
    [enabled, queryClient],
  );
  return React.useSyncExternalStore(subscribe, busy, busy);
}

const CATEGORY_STORAGE_KEY = "dehub:defaultCategory";

/** The category outlives the session, so resetting filters has to clear it. */
const clearPersistedCategory = () => {
  try { storage.set(CATEGORY_STORAGE_KEY, ""); } catch {}
};

const DEFAULT_FILTERS: FeedFilters = {
  // Default home sort is chronological latest; "For You" (score) remains a filter option.
  sortBy: "createdAt",
  dateRange: "",
  postType: "all",
  contentAccess: [],
};

// The six tabs of the nav bar, in pager order. Every one of them is a page in
// the horizontal pager below, which is what makes a swipe track the finger
// instead of waiting for a fling to be recognised and then swapping lists.
// Keep the slot and React state, but draw a page only while it intersects the
// pager viewport. Idle neighbours otherwise retain hundreds of GPU textures
// throughout vertical scrolling. Progress also reveals both sides of a swipe
// and every intermediate page of a tab animation on the UI thread.
type PagerPageProps = {
  index: number;
  progress: SharedValue<number>;
  landed: SharedValue<number>;
  children: React.ReactNode;
};

function HidingPagerPage({ index, progress, landed, children }: PagerPageProps) {
  const style = useAnimatedStyle(() => ({
    display: pagerPageIntersectsViewport(index, progress.value) ? 'flex' : 'none',
  }));
  const page = useMemo(() => ({ index, progress, landed }), [index, progress, landed]);
  return (
    <Animated.View style={[{ flex: 1 }, style]}>
      <FrostPage.Provider value={page}>{children}</FrostPage.Provider>
    </Animated.View>
  );
}

function KeptPagerPage({ children }: PagerPageProps) {
  return <View style={{ flex: 1 }}>{children}</View>;
}

// Android keeps a `display: none` subtree's native views (they only stop
// drawing), which is what frees the off-screen pages' textures. iOS does not:
// React Native skips producing views for a hidden subtree, so every page turn
// destroyed the page being left and rebuilt the one arriving — its scroll
// view, video players, blurs and images — from nothing. That was the Audio
// tab "loading again" on an iPhone every time it came back, and the rebuilt
// scroll view starting over. Core Animation already skips drawing layers that
// are off screen, so on iOS a visited page simply stays.
const PagerPage = Platform.OS === "ios" ? KeptPagerPage : HidingPagerPage;

/**
 * One scroll handler per page. All pages share Home's header, and a page that
 * is not the one on screen (still coasting after a page turn, or its content
 * resizing) used to slide the header away under a page that never scrolled,
 * leaving no pill to get back with. Only the page under the viewport drives it,
 * and its first event after taking over only sets the starting point.
 */
function usePageScrollHandler(
  key: TabKey,
  progress: SharedValue<number>,
  tabOrder: SharedValue<readonly TabKey[]>,
  driverKey: SharedValue<string>,
  drive: (scrollY: number) => void,
  rebase: (scrollY: number) => void,
) {
  return useAnimatedScrollHandler(
    {
      onScroll: (event) => {
        'worklet';
        if (tabOrder.value[Math.round(progress.value)] !== key) return;
        const y = event.contentOffset.y;
        if (driverKey.value !== key) {
          driverKey.value = key;
          rebase(y);
          return;
        }
        drive(y);
      },
    },
    [],
  );
}

// The four tabs served by InfiniteVideoFeed (images and shorts have their own
// grid components). Each gets its own kept-mounted list so switching never
// re-creates a FlatList.
const FEED_LIST_TYPES = ["all", "video", "feed-simple", "live"] as const;

// The Glass Shelf (your day, everyone live, people's 24-hour moments) sits at the
// top of every list feed. One element for the life of the app so
// InfiniteVideoFeed's memoised list header never churns.
const LIVE_STAGES_HEADER = <><HomeShortcuts /><StoryShelf /></>;
type FeedListType = (typeof FEED_LIST_TYPES)[number];

// Page-turn animation. Short and front-loaded: the page should be visibly
// settling by the time the finger leaves the glass.
const PAGE_ANIM = { duration: 260, easing: Easing.bezier(0.22, 1, 0.36, 1) } as const;
// How far past the first/last tab a drag is allowed to pull, as a fraction of
// the real distance — the give is what tells you there is nothing beyond.
const EDGE_RESISTANCE = 0.28;
/** Travel before a drag is judged a page turn or a feed scroll, in points. */
const PAGE_TURN_DECIDE_PX = 14;
/**
 * A page turn must be at least this many times more sideways than vertical.
 * A thumb's upward flick starts with a sideways drift; with plain 14pt offsets
 * that drift reached the X threshold first and flipped the tab mid-scroll.
 */
const PAGE_TURN_RATIO = 2;
// Seconds of flick velocity folded into the release position, so a fast short
// swipe turns the page instead of snapping back. Waiting for half a screen of
// travel is precisely what read as slow.
const VELOCITY_PROJECTION = 0.12;

/**
 * The filters Home opens with: the viewer's default tab (Settings > Appearance)
 * and the toggles they left on (libs/feed-defaults), else the stock defaults.
 */
const savedFilters = (): FeedFilters => {
  const saved = getAppFeedToggles();
  return {
    ...DEFAULT_FILTERS,
    postType: getDefaultFeedTab(),
    ...(saved.sortBy ? { sortBy: saved.sortBy as FeedFilters["sortBy"] } : null),
    ...(saved.dateRange !== undefined ? { dateRange: saved.dateRange as FeedFilters["dateRange"] } : null),
    ...(saved.contentAccess ? { contentAccess: saved.contentAccess as FeedFilters["contentAccess"] } : null),
  };
};

const indexForPostType = (postType: PostTypeOption, tabOrder: readonly TabKey[]): number => {
  const i = tabOrder.indexOf(postType as TabKey);
  return i >= 0 ? i : 0;
};

/**
 * Payload for the image drawer. Held here rather than in the grid because the
 * drawer has to be a sibling of the header — it hangs off the bottom of it and
 * must not be clipped by, or paint over, the nav bar.
 */
type ImageFeedRequest = {
  items: UnifiedFeedItem[];
  index: number;
  /** Remount key, so re-opening always starts a fresh sheet at the new post. */
  token: number;
};

/** How far the chip travels to sit fully behind the pill. */
const CHIP_TUCK = CHIP_GAP + CHIP_HEIGHT + 2;
// Room under the New posts / filters drawer inside its clipped host, so the
// light drawer's drop shadow (about 40pt deep) fades out before the clip.
const BEAD_SHADOW_ROOM = 48;
/** The drawer pulls out from under the pill, and slides back in. */
const beadEnter = () => {
  "worklet";
  return {
    initialValues: { transform: [{ translateY: -CHIP_TUCK }] },
    animations: { transform: [{ translateY: withSpring(0, { damping: 20, stiffness: 240, mass: 0.8 }) }] },
  };
};
const beadExit = () => {
  "worklet";
  return {
    initialValues: { transform: [{ translateY: 0 }] },
    animations: { transform: [{ translateY: withTiming(-CHIP_TUCK, { duration: 170, easing: Easing.in(Easing.quad) }) }] },
  };
};

/** Hands its page whether a profile is covering it. See renderPage. */
function UncoveredPage({ children }: { children: (uncovered: boolean) => React.ReactNode }) {
  return <>{children(React.useContext(FeedPlaybackActiveContext))}</>;
}

const ScrollerHome = React.lazy(() => import("./ShortsViewerScreen").then(m => ({ default: m.ScrollerHome })));

function ScrollerViewport() {
  // On Android Home extends behind the system keys. The pager already
  // reserves the app bar, so add only its lift.
  const insets = useSafeAreaInsets();
  // On iPhone its black and its videos run up behind the clock.
  const up = useClockRoom();
  return <View style={{ flex: 1, backgroundColor: "#000", marginTop: -up, paddingTop: up, paddingBottom: insets.bottom }}><ScrollerHome /></View>;
}

export default function HomeScreen() {
  const { theme } = useAppTheme();
  const kids = useKidsModeLock();
  return (
    <>
      <SharedMediaLink />
      {theme !== "scroller" || kids ? <StandardHomeScreen /> : (
        <React.Suspense fallback={<View style={{ flex: 1, backgroundColor: "#000" }}><ScrollerSlideSkeleton /></View>}>
          <ScrollerViewport />
        </React.Suspense>
      )}
    </>
  );
}

function StandardHomeScreen() {
  usePerfProbe("HomeScreen");
  const [filterPanelVisible, setFilterPanelVisible] = useState(false);
  const [imageFeed, setImageFeed] = useState<ImageFeedRequest | null>(null);
  const imageFeedRef = useRef(imageFeed);
  imageFeedRef.current = imageFeed;
  // A text, image or audio post opened in place: Home's logo bar and pill stay
  // exactly where they are and the pill's filter slot becomes Back.
  const [feedPost, setFeedPost] = useState<string | null>(null);
  const imageFeedToken = useRef(0);
  const [filters, setFilters] = useState<FeedFilters>(savedFilters);
  const [selectedCategory, setSelectedCategory] = useState<string | undefined>(undefined);
  const { width: pageWidth, height: pageHeight } = useUprightWindow();
  const isFocused = useIsFocusedLazy();
  const { skin, theme, colors, accent, isLight } = useAppTheme();
  const solidTop = useSolidTop();
  const { t, i18n } = useTranslation();
  const { isSignedIn } = useAuthState();
  const { requireAuth } = useAuthActions();
  // System floats its glass pill over the feed like the canvas themes do, so
  // it gets the same clear header and the same cut around the pill.
  const glassNav = !!skin || theme === "system" || theme === "immersive";
  // Immersive's island: the whole top bar is one small capsule, with nothing
  // painted around it, that slides away on a scroll down and back on a
  // scroll up like the old bar; the feed runs under it to the top
  // of the screen. Its chevron opens a feed menu rather than the tab pill;
  // the pill only comes back for a sub-view's back slot.
  const island = theme === "immersive" && !skin;
  // Phones only (web's useCinematicPhone): the Music and Live tabs' own layouts.
  const cinematicPhone = useCinematicPhone();
  const [islandMenuOpen, setIslandMenuOpen] = useState(false);
  const { hideUserProfile, isProfileVisible, setFeedProfileHostActive } = useUserProfileSheet();
  // Only a profile drawn inside the feed re-renders Home. One opened over it
  // pauses the pages through FeedPlaybackActiveContext once its entrance is
  // done (see UserProfileSheetProvider), never in the render the tap starts.
  const { feedProfileVisible, feedProfileIdentifier: profileIdentifier } = useFeedProfilePresentation();

  // Only the focused Home tab may claim profile opens for the persistent feed
  // surface. Other screens keep the standalone profile presentation.
  useEffect(() => {
    setFeedProfileHostActive(isFocused);
    return () => setFeedProfileHostActive(false);
  }, [isFocused, setFeedProfileHostActive]);

  useEffect(() => {
    if (!isFocused && feedProfileVisible) hideUserProfile();
  }, [feedProfileVisible, hideUserProfile, isFocused]);

  // Load persisted category on mount (MMKV is sync — no async race). The
  // account's saved toggles win over this device's last category.
  useEffect(() => {
    try {
      const val = getAppFeedToggles().category ?? storage.getString(CATEGORY_STORAGE_KEY);
      if (val) setSelectedCategory(val);
    } catch {}
  }, []);
  const [categories, setCategories] = useState<string[]>(FALLBACK_CATEGORIES);
  // True from the start: the list is asked for as Home mounts.
  const [categoriesLoading, setCategoriesLoading] = useState(true);
  const { openDrawer } = useDrawerActions();
  // One handle per feed-list tab; stable ref objects so InfiniteVideoFeed's
  // feedRef effect never re-fires from a new ref identity.
  const feedRefs = useRef<Record<FeedListType, { current: InfiniteVideoFeedHandle | null }>>({
    all: { current: null },
    video: { current: null },
    "feed-simple": { current: null },
    live: { current: null },
  });
  const imageGridRef = useRef<HomeImageGridHandle | null>(null);
  const shortsGridRef = useRef<ShortsGridHandle | null>(null);
  const musicFeedRef = useRef<MusicFeedHandle | null>(null);
  // Published to the page tree so horizontally-scrolling descendants (image
  // galleries, the suggestions carousel) can block the page turn while they are
  // scrolling — see PagerGestureContext.
  const pagerGestureRef = useRef<GestureType | undefined>(undefined);
  // The same page turn, started on the Images scroll view that covers the pager.
  const drawerPagerRef = useRef<GestureType | undefined>(undefined);

  useShortsServerSync();
  useFeedInterestsServerSync();
  useNavOrderServerSync();
  useHoldLaunchForFeed();
  const { shorts: shortsEnabled, homeSwipeCreate } = useAppPrefs();
  const stack = useNavigation<AppStackNavigationProp<typeof ScreenNames.Root>>();
  const kidsLocked = useKidsModeLock();
  const onHomeSwipe = useCallback(() => {
    if (homeSwipeCreate && isSignedIn && !kidsLocked) stack.navigate(ScreenNames.Upload);
    else openDrawer();
  }, [homeSwipeCreate, isSignedIn, kidsLocked, stack, openDrawer]);
  const TAB_ORDER = homeFeedOrder(island, shortsEnabled);
  const hasVideoTab = TAB_ORDER.includes("video");
  const isHomeSlotFilter = useCallback((postType: PostTypeOption) =>
    postType === "article" || (!hasVideoTab && postType === "video") || !!namedFeedFor(postType), [hasVideoTab]);
  const LAST_INDEX = TAB_ORDER.length - 1;
  const activeIndex = indexForPostType(filters.postType, TAB_ORDER);
  const activeTabKey = TAB_ORDER[activeIndex];
  // Starting and stopping video playback is the expensive half of a tab switch
  // and none of it is on screen yet — the pager translate already moved. Let it
  // ride a deferred value so the tap itself never waits on it.
  const deferredIndex = useDeferredValue(activeIndex);

  // Pages mount on first approach and stay mounted. Keep unvisited pages out
  // of startup work, matching web's navigation-intent loading. PagerPage
  // controls drawing while preserving each visited list's state.
  // At launch only the open tab: the ones beside it are off screen and used to
  // hold the logo up. They follow as soon as the feed is in view.
  const besideDue = useAfterLaunch(TABS_BESIDE_AFTER_LAUNCH_MS);
  const [mountedTabs, setMountedTabs] = useState<ReadonlySet<TabKey>>(() => {
    const first = new Set<TabKey>(["all"]);
    first.add(TAB_ORDER[activeIndex]);
    if (besideDue && activeIndex > 0) first.add(TAB_ORDER[activeIndex - 1]);
    if (besideDue && activeIndex < LAST_INDEX) first.add(TAB_ORDER[activeIndex + 1]);
    return first;
  });

  // Derived during render, not in an effect, so a tab tapped from across the bar
  // mounts in the same commit that moves the pager — an effect would paint one
  // blank frame first. Neighbours are included because a drag reveals them.
  const visibleTabs = useMemo(() => {
    // Mount the destination immediately. Prepare its neighbours with playback
    // so the first frame of a tab change doesn't build three feeds at once.
    const warm = besideDue && deferredIndex === activeIndex;
    if (mountedTabs.has(TAB_ORDER[activeIndex]) &&
        (!warm || activeIndex === 0 || mountedTabs.has(TAB_ORDER[activeIndex - 1])) &&
        (!warm || activeIndex === LAST_INDEX || mountedTabs.has(TAB_ORDER[activeIndex + 1]))) {
      return mountedTabs;
    }
    const next = new Set(mountedTabs);
    next.add(TAB_ORDER[activeIndex]);
    if (warm && activeIndex > 0) next.add(TAB_ORDER[activeIndex - 1]);
    if (warm && activeIndex < LAST_INDEX) next.add(TAB_ORDER[activeIndex + 1]);
    return next;
  }, [mountedTabs, activeIndex, deferredIndex, besideDue, TAB_ORDER, LAST_INDEX]);

  useEffect(() => {
    if (visibleTabs.size !== mountedTabs.size) setMountedTabs(visibleTabs);
  }, [visibleTabs, mountedTabs]);

  // Last run's measurements for this theme and screen width (launchLayoutMemo).
  const layoutKey = `home|${theme}|${skin ? "skin" : "plain"}|${Math.round(pageWidth)}|${Math.round(PixelRatio.getFontScale() * 100)}`;
  const layoutMemo = useMemo(() => recallLayout(layoutKey), [layoutKey]);
  const {
    translateY: headerTranslateY,
    scrollOffset,
    headerHeight,
    headerAnimatedStyle,
    onHeaderLayout,
    scrollHandler,
    handleScrollEnd,
    showHeader,
    driveWorklet: driveHeader,
    rebaseWorklet: rebaseHeader,
  } = useCollapsibleHeader({ initialHeight: recalledSize(layoutMemo, "headerHeight", 0), held: !!feedPost });
  // Every theme pulls the feed down itself (not the native spinner), so the
  // pill can glow with the pull as the immersive capsule does.
  // Any phone, any theme: useCinematicPhone is Immersive-only.
  const phone = Math.min(pageWidth, pageHeight) <= CINEMATIC_PHONE_MAX_WIDTH;
  const homePull = useHomePullRefresh(phone && isFocused && !islandMenuOpen && !filterPanelVisible && !feedProfileVisible && !imageFeed && !feedPost, scrollOffset, activeIndex);
  const pullDistance = homePull.motion.distance;

  // Sync header translateY to the bottom tab bar context
  const tabBarHide = useTabBarHide();
  useAnimatedReaction(
    () => headerTranslateY.value,
    (val) => {
      if (tabBarHide) tabBarHide.value = val;
      homeHeaderY.value = val;
    },
  );

  const [shuffleSeed, setShuffleSeed] = useState<string>(generateShuffleSeed);
  const shuffleSeedTimestamp = useRef<number>(Date.now());

  useEffect(() => {
    const checkSeedExpiry = () => {
      const now = Date.now();
      if (now - shuffleSeedTimestamp.current >= SHUFFLE_SEED_EXPIRY_MS) {
        setShuffleSeed(generateShuffleSeed());
        shuffleSeedTimestamp.current = now;
      }
    };
    checkSeedExpiry();
    const interval = setInterval(checkSeedExpiry, SEED_CHECK_INTERVAL_MS);
    return () => clearInterval(interval);
  }, []);

  const refreshShuffleSeed = useCallback(() => {
    setShuffleSeed(generateShuffleSeed());
    shuffleSeedTimestamp.current = Date.now();
  }, []);

  // Deliberately carries no postType: every consumer overrides it with its own
  // (HomeImageGrid → feed-images, ShortsGrid → short, each feed list → its own
  // key), so including it here only rebuilt this object on every tab switch and
  // re-rendered all six lists for nothing.
  const feedParams = useMemo(() => {
    // "Following" is Latest narrowed to followed creators, as on web.
    const following = filters.sortBy === "following";
    const params: Record<string, any> = {
      category: selectedCategory,
      sortBy: (following ? "createdAt" : filters.sortBy) as FeedSortBy,
      sortOrder: "desc" as const,
      status: "all" as const,
    };

    if (following) params.followingOnly = true;
    if (filters.sortBy === "random") params.shuffleSeed = shuffleSeed;
    if (filters.dateRange) params.range = filters.dateRange as FeedRange;
    if (filters.contentAccess.includes("ppv")) params.isPPV = true;
    if (filters.contentAccess.includes("bounty")) params.hasBounty = true;
    if (filters.contentAccess.includes("locked")) params.isLocked = true;

    return params;
  }, [selectedCategory, filters.sortBy, filters.dateRange, filters.contentAccess, shuffleSeed]);

  // The Home slot doubles as the target for filter-panel post types with no tab
  // of their own, so it is the one list whose postType isn't simply its own key.
  const homeSlotPostType = useMemo<FeedPostType | undefined>(
    () =>
      TAB_ORDER.includes(filters.postType as TabKey) || filters.postType === "short"
        ? undefined
        : ((namedFeedFor(filters.postType)?.apiPostType ?? filters.postType) as FeedPostType),
    [filters.postType, TAB_ORDER],
  );

  // Each feed list has a hard-wired postType and its own stable query key.
  const feedListParamsByType = useMemo(() => {
    return {
      all: homeSlotPostType ? { ...feedParams, postType: homeSlotPostType } : feedParams,
      video: { ...feedParams, postType: "video" as const },
      "feed-simple": { ...feedParams, postType: "feed-simple" as const },
      live: { ...feedParams, postType: "live" as const },
    } satisfies Record<FeedListType, Record<string, any>>;
  }, [feedParams, homeSlotPostType]);

  // ── Pager ────────────────────────────────────────────────────────────────
  // progress is the pager position in page units (2.4 = 40% of the way from the
  // Images tab to Shorts). It is the single source of truth for both the page
  // translate and the nav bar's glass indicator, so they can never disagree —
  // the old build animated the indicator on one clock and swapped the list on
  // another, which is why the highlight moved while the feed below sat still.
  const progress = useSharedValue(activeIndex);
  // Two frames after a slide has ended, once its last step is on the screen.
  const landed = useSharedValue(0);
  useAnimatedReaction(() => progress.value, (now, before) => {
    if (before === null || now === before || !Number.isInteger(now)) return;
    requestAnimationFrame(() => { requestAnimationFrame(() => { landed.value += 1; }); });
  });
  const tabOrderSV = useSharedValue<readonly TabKey[]>(TAB_ORDER);
  useEffect(() => { tabOrderSV.value = TAB_ORDER; }, [TAB_ORDER, tabOrderSV]);
  const headerDriverKey = useSharedValue<string>("");
  const pageScroll: Record<TabKey, ReturnType<typeof useAnimatedScrollHandler>> = {
    all: usePageScrollHandler("all", progress, tabOrderSV, headerDriverKey, driveHeader, rebaseHeader),
    video: usePageScrollHandler("video", progress, tabOrderSV, headerDriverKey, driveHeader, rebaseHeader),
    short: usePageScrollHandler("short", progress, tabOrderSV, headerDriverKey, driveHeader, rebaseHeader),
    "feed-images": usePageScrollHandler("feed-images", progress, tabOrderSV, headerDriverKey, driveHeader, rebaseHeader),
    "feed-simple": usePageScrollHandler("feed-simple", progress, tabOrderSV, headerDriverKey, driveHeader, rebaseHeader),
    "feed-audio": usePageScrollHandler("feed-audio", progress, tabOrderSV, headerDriverKey, driveHeader, rebaseHeader),
    live: usePageScrollHandler("live", progress, tabOrderSV, headerDriverKey, driveHeader, rebaseHeader),
  };
  const dragStart = useSharedValue(activeIndex);
  const pagerTouch = useSharedValue({ x: 0, y: 0, decided: false });
  // Index the gesture has already animated to, so the sync effect below doesn't
  // restart the same animation a frame later.
  const animatedToRef = useRef(activeIndex);

  // 1 while a page turn takes the photo sheet with it: the pager beside it
  // shows, and the sheet slides with the Images page.
  const drawerSwipe = useSharedValue(0);
  /** A tab was pressed over the photo sheet: it goes once it has slid away. */
  const sheetLeavingRef = useRef(false);

  // With the commit, so the highlight and the page never start apart.
  useLayoutEffect(() => {
    if (animatedToRef.current === activeIndex) return;
    const from = animatedToRef.current;
    animatedToRef.current = activeIndex;
    cancelAnimation(progress);
    // Jumping more than one tab lands immediately. Sliding four screens of feed
    // past the eye takes longer than the tap saved and reads as lag, not motion.
    const jump = Math.abs(activeIndex - from) > 1;
    if (sheetLeavingRef.current) {
      sheetLeavingRef.current = false;
      const gone = () => setImageFeed(null);
      progress.value = withTiming(activeIndex, jump ? { duration: 0 } : PAGE_ANIM, () => { runOnJS(gone)(); });
    } else if (jump) progress.value = activeIndex;
    else progress.value = withTiming(activeIndex, PAGE_ANIM);
  }, [activeIndex, progress]);

  const setPostType = useCallback((postType: PostTypeOption) => {
    setFilterPanelVisible(false);
    // The sheet covers the page the tap asks for, and taking it away first left
    // an empty page until the turn began. It slides out with its own page.
    const index = TAB_ORDER.indexOf(postType as TabKey);
    if (imageFeedRef.current && index >= 0 && index !== animatedToRef.current) {
      dragStart.value = animatedToRef.current;
      drawerSwipe.value = 1;
      sheetLeavingRef.current = true;
    } else setImageFeed(null);
    setFilters((prev) => (prev.postType === postType ? prev : { ...prev, postType }));
  }, [TAB_ORDER, dragStart, drawerSwipe]);

  // The lit tab pressed again turns the pill into a search of that feed
  // (Home, Shorts, Images, Videos, Music), as on web. Live has no search.
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const searchTab = searchOpen ? feedSearchTabFor(activeTabKey) : null;
  // Words put aside by the bottom Home button, handed back on the next open.
  const parkedQueryRef = useRef("");
  const closeSearch = useCallback(() => {
    parkedQueryRef.current = "";
    setSearchOpen(false);
    setSearchQuery("");
  }, []);
  const searchRef = useRef({ open: searchOpen, query: searchQuery });
  searchRef.current = { open: searchOpen, query: searchQuery };
  useEffect(() => {
    if (searchOpen && !feedSearchTabFor(activeTabKey)) closeSearch();
  }, [searchOpen, activeTabKey, closeSearch]);

  const handleNavPostTypeChange = useCallback(
    (postType: PostTypeOption) => {
      if (feedProfileVisible) hideUserProfile();
      setFeedPost(null);
      setPostType(postType);
    },
    [feedProfileVisible, hideUserProfile, setPostType],
  );
  const scrollActiveFeedToTop = useCallback((key: PostTypeOption) => {
    if (key === "feed-images") imageGridRef.current?.scrollToTop();
    else if (key === "short") shortsGridRef.current?.scrollToTop();
    else if (key === "feed-audio") musicFeedRef.current?.scrollToTop();
    else feedRefs.current[key as FeedListType]?.current?.scrollToTop();
  }, []);
  // Only the pill's own buttons open search; other routes here (deep links,
  // the island menu, the bottom bar) just switch feeds.
  const handlePillPostTypeChange = useCallback(
    (postType: PostTypeOption) => {
      // The lens leaves the tab row tappable: the lit tab again closes it.
      if (postType === activeTabKey && searchOpen) {
        closeSearch();
        return;
      }
      if (postType === activeTabKey && !feedProfileVisible && !feedPost && !imageFeed && feedSearchTabFor(postType)) {
        // Scrolled down, the first tap only glides the feed back to the top;
        // the next one (at the top) opens the search.
        if (headerDriverKey.value === postType && scrollOffset.value > SCROLL_TOP_FIRST_PX) {
          showHeader();
          scrollActiveFeedToTop(postType);
          return;
        }
        setFilterPanelVisible(false);
        setSearchOpen(true);
        const parked = parkedQueryRef.current;
        parkedQueryRef.current = "";
        if (parked) setSearchQuery((q) => q || parked);
        return;
      }
      handleNavPostTypeChange(postType);
    },
    [activeTabKey, searchOpen, closeSearch, feedProfileVisible, feedPost, imageFeed, handleNavPostTypeChange, headerDriverKey, scrollOffset, showHeader, scrollActiveFeedToTop],
  );
  const pickSearchFeed = useCallback(
    (tab: FeedSearchTab) => {
      const key = ({ home: "all", shorts: "short", images: "feed-images", videos: hasVideoTab ? "video" : "short", text: "feed-simple", music: "feed-audio" } as const)[tab];
      handleNavPostTypeChange(key as PostTypeOption);
    },
    [handleNavPostTypeChange, hasVideoTab],
  );

  const handleOpenImageFeed = useCallback(
    (index: number, items: UnifiedFeedItem[]) => {
      // The sheet rests against the bottom of the header, so the header has to
      // be down before it opens — otherwise it docks to a bar that isn't there.
      showHeader();
      setFilterPanelVisible(false);
      imageFeedToken.current += 1;
      setImageFeed({ items, index, token: imageFeedToken.current });
    },
    [showHeader],
  );

  const handleCloseImageFeed = useCallback(() => setImageFeed(null), []);

  const closeFeedPost = useCallback(() => setFeedPost(null), []);
  // A profile (in place or in its own sheet) covers the feed. Its cards' comment
  // buttons must keep their own sheet: a post opened in place here would sit
  // under the profile, and its comments sheet came up as an invisible window
  // that took every touch, so the app looked frozen.
  useEffect(() => {
    if (!isFocused || pageWidth >= FEED_POST_MAX_WIDTH) return;
    setFeedPostHost((tokenId, options) => {
      if (options?.comments && isProfileVisible()) return false;
      showHeader();
      setFilterPanelVisible(false);
      setImageFeed(null);
      setFeedPost(tokenId);
      return true;
    });
    return () => setFeedPostHost(null);
  }, [isFocused, pageWidth, showHeader, isProfileVisible]);
  // Again once the post is up: a glide in the last frames before that could
  // still have sent the header away.
  useEffect(() => { if (feedPost) showHeader(); }, [feedPost, showHeader]);
  // The filters hang from the bar, and its button closes them: a scroll that
  // had just put the bar away left them open with no way out in sight.
  useEffect(() => { if (filterPanelVisible) showHeader(); }, [filterPanelVisible, showHeader]);
  // The edge swipe is the same Back as the pill's arrow and the system back.
  useSwipeBackAction(closeFeedPost, !!feedPost && !feedProfileVisible);
  useBackPress(closeFeedPost, !!feedPost && !feedProfileVisible);

  // The nav bar's back arrow asks the sheet to slide out first; unmounting it
  // straight away would make the one deliberate control the only abrupt exit.
  const imageDrawerRef = useRef<ImageFeedDrawerHandle>(null);
  const handleImageFeedBack = useCallback(() => {
    if (imageDrawerRef.current) imageDrawerRef.current.close();
    else setImageFeed(null);
  }, []);
  useSwipeBackAction(handleImageFeedBack, !!imageFeed && !feedProfileVisible);

  useEffect(() => {
    if (!feedProfileVisible) return;
    showHeader();
    setFilterPanelVisible(false);
    setImageFeed(null);
  }, [feedProfileVisible, showHeader]);

  // Closing a layer that sits over the feed in place (a profile, a post, the
  // photo sheet) is a Back to the feed: its header and the bottom nav return,
  // even if the profile's own scroll had put the bottom nav away.
  const inPlaceLayersRef = useRef({ profile: feedProfileVisible, post: !!feedPost, photos: !!imageFeed });
  useEffect(() => {
    const prev = inPlaceLayersRef.current;
    const next = { profile: feedProfileVisible, post: !!feedPost, photos: !!imageFeed };
    inPlaceLayersRef.current = next;
    if ((prev.profile && !next.profile) || (prev.post && !next.post) || (prev.photos && !next.photos)) revealNavChrome();
  }, [feedProfileVisible, feedPost, imageFeed]);

  // Back on another feed goes to the feed Home opens on before it leaves the
  // app. The callback never changes, so a layer opened over the feed (comments,
  // the menu) has always registered later and takes the press first.
  // Scrolled down on that feed the top bar is away. The feed Back lands on may
  // stand at its top, where an empty band was left in the bar's place.
  const backToHomeFeed = () => { showHeader(); handleNavPostTypeChange(getDefaultFeedTab()); };
  const switchFeedRef = useRef(backToHomeFeed);
  switchFeedRef.current = backToHomeFeed;
  const toHomeFeed = useCallback(() => switchFeedRef.current(), []);
  useBackPress(toHomeFeed, activeIndex !== indexForPostType(getDefaultFeedTab(), TAB_ORDER) && !feedPost && !imageFeed && !feedProfileVisible && !searchOpen && !filterPanelVisible);

  useBackPress(hideUserProfile, feedProfileVisible);
  useSwipeBackAction(closeSearch, searchOpen && !feedProfileVisible && !filterPanelVisible);
  useBackPress(closeSearch, searchOpen && !feedProfileVisible && !filterPanelVisible);

  // The filter panel is an in-tree overlay, not a Modal, so Android back would
  // otherwise skip it and leave the app. Close the panel first.
  const closeFilterPanel = useCallback(() => setFilterPanelVisible(false), []);
  useSwipeBackAction(closeFilterPanel, filterPanelVisible && !feedProfileVisible);
  useBackPress(closeFilterPanel, filterPanelVisible && !feedProfileVisible);

  // Called from the UI thread once a drag has picked its landing page. The
  // animation is already running by then; this only catches React up.
  const commitIndex = useCallback(
    (index: number) => {
      animatedToRef.current = index;
      setPostType(TAB_ORDER[index]);
    },
    [setPostType, TAB_ORDER],
  );

  const canOpenHomeMenu = isFocused && activeIndex === 0 && !searchOpen && !filterPanelVisible &&
    !feedProfileVisible && !feedPost && !imageFeed && !islandMenuOpen;
  const buildPageTurn = useCallback(
    (ref: React.MutableRefObject<GestureType | undefined>, fromDrawer: boolean) =>
      Gesture.Pan()
        // Horizontal intent only: a vertical drag belongs to the feed's own
        // scroll view and must never be stolen by the pager.
        // Decided by angle, not by which axis crosses 14pt first: only a
        // clearly sideways drag turns the page.
        .manualActivation(true)
        .maxPointers(1)
        .withRef(ref)
        .onTouchesDown((event, manager) => {
          const point = event.allTouches[0];
          if (!point || event.numberOfTouches !== 1) { manager.fail(); return; }
          pagerTouch.value = { x: point.absoluteX, y: point.absoluteY, decided: false };
        })
        .onTouchesMove((event, manager) => {
          const origin = pagerTouch.value;
          if (origin.decided) return;
          const point = event.allTouches[0];
          if (!point || event.numberOfTouches !== 1) { manager.fail(); return; }
          const dx = Math.abs(point.absoluteX - origin.x);
          const dy = Math.abs(point.absoluteY - origin.y);
          if (Math.max(dx, dy) < PAGE_TURN_DECIDE_PX) return;
          pagerTouch.value = { ...origin, decided: true };
          if (dx >= dy * PAGE_TURN_RATIO) manager.activate();
          else manager.fail();
        })
        .onStart(() => {
          cancelAnimation(progress);
          dragStart.value = progress.value;
          if (fromDrawer) drawerSwipe.value = 1;
          // The header hides on the vertical scroll of the page being left.
          // Carried hidden into the next page, that page's top spacer shows as
          // a blank band above its first post, so a page turn brings it back.
          runOnJS(showHeader)();
        })
        .onUpdate((e) => {
          if (pageWidth <= 0) return;
          const raw = dragStart.value - e.translationX / pageWidth;
          if (raw < 0) progress.value = raw * EDGE_RESISTANCE;
          else if (raw > LAST_INDEX)
            progress.value = LAST_INDEX + (raw - LAST_INDEX) * EDGE_RESISTANCE;
          else progress.value = raw;
        })
        .onEnd((e, success) => {
          if (pageWidth <= 0) return;
          const from = Math.round(dragStart.value);
          const projected = progress.value - (e.velocityX / pageWidth) * VELOCITY_PROJECTION;
          let target = Math.round(projected);
          // One page per gesture, however hard it was thrown.
          if (target > from + 1) target = from + 1;
          if (target < from - 1) target = from - 1;
          if (target < 0) target = 0;
          if (target > LAST_INDEX) target = LAST_INDEX;
          if (!fromDrawer) {
            progress.value = withTiming(target, PAGE_ANIM);
            if (target !== from) runOnJS(commitIndex)(target);
            else if (success && canOpenHomeMenu && from === 0 &&
              completesHomeMenuSwipe(pagerTouch.value.x, e.translationX, e.translationY, e.velocityX)) {
              runOnJS(onHomeSwipe)();
            }
            return;
          }
          // Off the Images scroll view the tab changes once the sheet has slid
          // away; changing tab closes it, and closing it mid-slide would swap
          // the sheet for the grid under it.
          progress.value = withTiming(target, PAGE_ANIM, (finished) => {
            if (finished && target !== from) runOnJS(commitIndex)(target);
            else drawerSwipe.value = 0;
          });
        }),
    [pageWidth, commitIndex, progress, dragStart, pagerTouch, showHeader, LAST_INDEX, drawerSwipe, canOpenHomeMenu, onHomeSwipe],
  );
  const pagerGesture = useMemo(() => buildPageTurn(pagerGestureRef, false), [buildPageTurn]);
  // Single photos and text on the Images scroll view turn the tab like the
  // feed does; galleries in it block this through PagerGestureProvider.
  const drawerPagerGesture = useMemo(() => buildPageTurn(drawerPagerRef, true), [buildPageTurn]);
  // The feed under the sheet is hidden while the sheet covers it. The style is
  // always attached and reads whether the sheet is open: dropping an animated
  // style from the array leaves its last value on the native view, so the
  // feed stayed at opacity 0 (all black) after backing out of the sheet.
  // How far the sheet covers the feed is the sheet's own position
  // (imageFeedCover), so the photos fade under it as it rises and are back
  // while it slides away. They used to vanish at the tap, leaving an empty page.
  // Set with the commit, not after it: the sheet leaves in that same commit.
  const imageFeedOpen = useSharedValue(0);
  const imageFeedCover = useSharedValue(0);
  useLayoutEffect(() => {
    imageFeedOpen.value = imageFeed ? 1 : 0;
    if (!imageFeed) drawerSwipe.value = 0;
  }, [imageFeed, drawerSwipe, imageFeedOpen]);
  const drawerRevealStyle = useAnimatedStyle(() => ({
    opacity: imageFeedOpen.value ? Math.max(drawerSwipe.value, 1 - imageFeedCover.value) : 1,
  }));
  // The grid under a sliding sheet stays put away: on the see-through sheets of
  // the scene themes it showed behind the post.
  const coveredGridStyle = useAnimatedStyle(() => ({ opacity: imageFeedOpen.value && drawerSwipe.value ? 0 : 1 }));
  const drawerSlideStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: drawerSwipe.value ? (dragStart.value - progress.value) * pageWidth : 0 }],
  }));
  const homeGestures = useMemo(() => Gesture.Race(pagerGesture, homePull.gesture), [pagerGesture, homePull.gesture]);

  // Canvas themes draw the header translucent over the live backdrop, and
  // Android has no backdrop blur to soften what scrolls under it, so posts
  // showed sharp behind the avatar, logo and bell. Web's glass themes cut the
  // feed off at the top edge of the nav pill instead; this does the same. The
  // viewport slides down to the pill's top and its content slides back up by
  // the same amount: two transforms on the UI thread, no layout per frame.
  const rememberedPillTop = recalledSize(layoutMemo, "pillTopInHeader", 0);
  const navPillTop = useSharedValue(rememberedPillTop > 0 ? rememberedPillTop - 4 + NAV_PILL_RADIUS : 0);
  const navPillBottom = useSharedValue(recalledSize(layoutMemo, "pillBottom", 0));
  const [pillTopInHeader, setPillTopInHeader] = useState(() => recalledSize(layoutMemo, "pillTopInHeader", 0));
  const [navOverlap, setNavOverlap] = useState(() => recalledSize(layoutMemo, "navOverlap", 38));
  const [pillBottom, setPillBottom] = useState(() => recalledSize(layoutMemo, "pillBottom", 0));
  useEffect(() => {
    if (headerHeight <= 0) return;
    rememberLayout(layoutKey, { headerHeight, pillTopInHeader, navOverlap, pillBottom });
  }, [layoutKey, headerHeight, pillTopInHeader, navOverlap, pillBottom]);
  const onNavLayout = useCallback((e: LayoutChangeEvent) => {
    setNavOverlap(e.nativeEvent.layout.height - NAV_PILL_TOP_INSET);
    setPillTopInHeader(e.nativeEvent.layout.y + NAV_PILL_TOP_INSET + 4);
    // Match web's full-width cutoff below the rounded top corners, so nothing
    // peeks past them on any tab. Both layers follow the header on the UI
    // thread, even while JavaScript is busy.
    navPillTop.value = e.nativeEvent.layout.y + NAV_PILL_TOP_INSET + NAV_PILL_RADIUS;
    // Minimal's tab bar sits flush; the pill themes keep 2pt under the pill.
    navPillBottom.value = e.nativeEvent.layout.y + e.nativeEvent.layout.height - (theme === 'minimal' ? 0 : 2);
    setPillBottom(navPillBottom.value);
    homePillBottom.value = navPillBottom.value;
  }, [navPillTop, navPillBottom, theme]);
  const clipOn = glassNav && !island;
  const feedClipStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: clipOn ? Math.max(0, navPillTop.value + headerTranslateY.value) : 0 }],
  }));
  // Christmas lights hang under the header: gone before it finishes hiding.
  const xmas = useChristmasDecor();
  const newYear = useNewYear();
  const xmasStyle = useAnimatedStyle(() => ({
    opacity: headerHeight > 0 ? Math.min(1, Math.max(0, (headerHeight + headerTranslateY.value) / 40)) : 1,
  }), [headerHeight]);
  const feedUnclipStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: (clipOn ? -Math.max(0, navPillTop.value + headerTranslateY.value) : 0) + pullDistance.value }],
  }));

  // Under the island nothing is reserved for the capsule: the home feed
  // starts at the top of the screen and its first row makes room under the
  // capsule itself (firstRowInset). Media grids start behind the capsule like
  // the video feed. The tab pill, when open, hangs over the
  // feed rather than pushing it down, and the capsule slides away and back
  // with the same scroll signal the old header used.
  // Where the clear header lets the feed show (its cut across the pill's
  // middle), an open post starts at that same cut, so the hidden feed can't
  // peek through the gap between the pill and the post.
  const postSurfaceTop = clipOn && pillTopInHeader > 0
    ? Math.min(headerHeight, pillTopInHeader - 4 + NAV_PILL_RADIUS)
    : headerHeight;
  const islandHeight = PHONE_FEED_HEIGHT;
  const feedInset = island ? islandHeight : headerHeight;
  const mediaGridInset = feedInset;
  const postFeedInset = feedInset;

  // While words are typed the feed under the pill gives way to a results grid
  // that follows the same filters (libs/feed-search).
  const searching = !!searchTab && searchQuery.trim().length > 0;
  // Colour themes search through a lens that drops out of the pill (System and
  // Minimal melt the pill into the box instead), as on web.
  const searchLens = theme !== "system" && theme !== "minimal";
  const [searchLoading, setSearchLoading] = useState(false);
  const lensOpen = !!searchTab && searchLens;
  const searchFeedParams = useMemo(
    () => (searchTab ? feedSearchParams(searchTab, searchTab === "home" ? feedListParamsByType.all : feedParams, searchQuery.trim()) : null),
    [searchTab, searchQuery, feedListParamsByType.all, feedParams],
  );
  const searchResults = searching && searchTab && searchFeedParams ? (
    <View style={styles.searchResults}>
      <FeedSearchResults
        tab={searchTab}
        query={searchQuery}
        params={searchFeedParams}
        topInset={(searchTab === "home" || searchTab === "text" ? feedInset : mediaGridInset) + (searchLens ? LENS_DOCK_SPACE : 0)}
        onSearchEverything={() => pickSearchFeed("home")}
        lens={searchLens}
        onLoadingChange={setSearchLoading}
      />
    </View>
  ) : null;
  const showNavPill = !island || feedProfileVisible || !!imageFeed || !!feedPost;
  const newPostsBead = useNewPostsBead();
  // The pill's bottom edge. The chip's window starts there, so anything above
  // it is behind the pill.
  const beadTop = island ? islandHeight - ISLAND_CAPSULE_GAP : pillBottom;
  // Dual hide: as the pill starts to hide, the drawer slides back under it
  // first; once the pill is back, the drawer waits a beat and pulls back out.
  const chipTuck = useSharedValue(0);
  useAnimatedReaction(
    () => headerTranslateY.value < -1,
    (hiding, was) => {
      if (hiding === was) return;
      chipTuck.value = hiding
        ? withTiming(1, { duration: 170, easing: Easing.in(Easing.quad) })
        : withDelay(180, withSpring(0, { damping: 20, stiffness: 240, mass: 0.8 }));
    },
  );
  const chipTuckStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: -CHIP_TUCK * chipTuck.value }],
  }));
  const showBead = isFocused && !filterPanelVisible && !feedProfileVisible && !imageFeed && !feedPost
    && !(island && islandMenuOpen);
  // A scroll that hides the capsule puts its menu away too (a touch on the
  // feed already does, through handleScrollBegin).
  useAnimatedReaction(
    () => headerTranslateY.value < 0,
    (hiding, was) => {
      if (island && hiding && !was) runOnJS(setIslandMenuOpen)(false);
    },
    [island],
  );
  const closeIslandMenu = useCallback(() => setIslandMenuOpen(false), []);

  useSwipeBackAction(closeIslandMenu, islandMenuOpen && !feedProfileVisible);

  useBackPress(closeIslandMenu, islandMenuOpen);
  // A pick switches feeds exactly as the pill's buttons did.
  const handleIslandSelect = useCallback((index: number) => {
    setIslandMenuOpen(false);
    // Picking the feed already showing opens its search, as the pill's lit tab does.
    handlePillPostTypeChange(TAB_ORDER[index]);
  }, [handlePillPostTypeChange, TAB_ORDER]);
  const handleIslandFilters = useCallback(() => {
    setIslandMenuOpen(false);
    setFilterPanelVisible(true);
  }, []);

  const pagerStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: -progress.value * pageWidth }],
  }));

  // ── Filter loader ────────────────────────────────────────────────────────
  // A filter change re-keys every mounted page at once (four feed lists plus
  // the image and shorts grids), so "is the feed still working" is a property
  // of the whole screen, not of one list. Counting in-flight queries across the
  // three feed families is the only place that view exists.
  //
  // Only watched while the loader is up: every page the feed loads while you
  // scroll starts and ends a fetch, and following those re-rendered Home and
  // its feed list twice per page (~0.2s of work on a Galaxy S24+, mid-fling).
  const [watchFeedFetches, setWatchFeedFetches] = useState(false);
  const feedQueriesBusy = useFeedQueriesBusy(watchFeedFetches);
  // Destructured, never held as an object: `begin` is the only stable half.
  // The six pager pages are memo()'d precisely so they do not re-render with
  // the shell, so any handler passed down to them must depend on `begin` alone
  // — depending on the whole object gave every one of them a fresh identity per
  // render and re-rendered all six video lists on every tick.
  const { active: filterLoaderActive, begin: beginFilterLoader } =
    useFeedFilterTransition(feedQueriesBusy);
  const beginFilterTransition = useCallback(() => {
    setWatchFeedFetches(true);
    beginFilterLoader();
  }, [beginFilterLoader]);
  useEffect(() => {
    if (!filterLoaderActive) setWatchFeedFetches(false);
  }, [filterLoaderActive]);

  // ── Navigation ───────────────────────────────────────────────────────────
  const tabNavigation = useNavigation<BottomTabNavigationProp<BottomTabParamList>>();
  const homeRoute = useRoute<RouteProp<BottomTabParamList, typeof ScreenNames.Home>>();

  // A post page keeps this feed\'s pill. Its tabs pop to this existing Home,
  // then apply the requested feed, rather than stacking a second tab navigator.
  useEffect(() => {
    const requested = homeRoute.params?.feedTab;
    if (!requested) return;
    const next = TAB_ORDER.includes(requested as TabKey) || isHomeSlotFilter(requested) ? requested : "all";
    handleNavPostTypeChange(next);
    setFilterPanelVisible(!!homeRoute.params?.openFeedFilters);
    showHeader();
    tabNavigation.setParams({ feedTab: undefined, openFeedFilters: undefined });
  }, [homeRoute.params?.feedTab, homeRoute.params?.openFeedFilters, TAB_ORDER, isHomeSlotFilter, handleNavPostTypeChange, showHeader, tabNavigation]);

  // Each pager page mounts on its first visit. Gesture handlers select the
  // intended page before the animation commits; hidden screens do no boot work.

  const hasActiveFilters = useMemo(() => {
    return (
      filters.sortBy !== DEFAULT_FILTERS.sortBy ||
      filters.dateRange !== DEFAULT_FILTERS.dateRange ||
      filters.contentAccess.length > 0 ||
      !!selectedCategory
    );
  }, [filters, selectedCategory]);

  const applyFilters = useCallback((newFilters: FeedFilters) => {
    // Only the chips that re-run the query arm the loader. postType is a pager
    // page turn — its destination list carries its own skeleton, and covering
    // the pager mid-slide would hide the very animation that answers the tap.
    const changesQuery =
      newFilters.sortBy !== filters.sortBy ||
      newFilters.dateRange !== filters.dateRange ||
      newFilters.contentAccess.length !== filters.contentAccess.length ||
      newFilters.contentAccess.some((a) => !filters.contentAccess.includes(a));
    if (changesQuery) beginFilterTransition();
    setFilters(newFilters);
  }, [filters, beginFilterTransition]);

  // The Following feed is personal, so a signed-out tap asks for sign-in
  // first and lands on the feed once it succeeds.
  const handleFiltersChange = useCallback((newFilters: FeedFilters) => {
    if (newFilters.sortBy === "following" && filters.sortBy !== "following" && !isSignedIn) {
      setFilterPanelVisible(false);
      requireAuth(() => {
        beginFilterTransition();
        setFilters((prev) => ({ ...prev, sortBy: "following" }));
      });
      return;
    }
    applyFilters(newFilters);
  }, [filters.sortBy, isSignedIn, requireAuth, applyFilters, beginFilterTransition]);

  // Signing out leaves nobody to follow: fall back to the default sort.
  useEffect(() => {
    if (!isSignedIn && filters.sortBy === "following") {
      setFilters((prev) => ({ ...prev, sortBy: DEFAULT_FILTERS.sortBy }));
    }
  }, [isSignedIn, filters.sortBy]);

  const handleFilterPress = useCallback(() => {
    setFilterPanelVisible((prev) => !prev);
  }, []);

  const handleScrollBegin = useCallback(() => {
    setFilterPanelVisible(false);
    // Moving the feed puts the capsule's menu away.
    setIslandMenuOpen(false);
    if (!sceneMovesOnScroll()) holdThemeBackdrop();
  }, []);

  const handleCategorySelect = useCallback((category: string) => {
    const value = category === "All" ? undefined : category;
    beginFilterTransition();
    setSelectedCategory(value);
    try { storage.set(CATEGORY_STORAGE_KEY, value ?? ""); } catch {}
    setFilterPanelVisible(false);
  }, [beginFilterTransition]);

  // Every active filter shows as words in the drawer under the nav pill
  // (NewPostsBead), with saved presets in the filter panel.
  const [feedPresets, setFeedPresets] = useState<AppFeedPreset[]>(readFeedPresets);
  useEffect(() => feedPresetsEvents.subscribe(() => setFeedPresets(readFeedPresets())), []);
  usePerfWhy("HomeScreen", {
    isFocused, theme, skin, isSignedIn, filters, selectedCategory, categories, categoriesLoading, mountedTabs,
    shuffleSeed, searchOpen, searchQuery, pillTopInHeader, navOverlap, pillBottom, searchLoading, watchFeedFetches,
    feedPresets, filterPanelVisible, imageFeed, feedPost, islandMenuOpen, pageWidth, pageHeight,
  });
  const homeFilterPostType = isHomeSlotFilter(filters.postType) ? filters.postType : undefined;
  const currentPreset = useMemo<Omit<AppFeedPreset, "name">>(() => ({
    sortBy: filters.sortBy !== DEFAULT_FILTERS.sortBy ? filters.sortBy : undefined,
    dateRange: filters.dateRange || undefined,
    postType: homeFilterPostType,
    category: selectedCategory,
    contentAccess: filters.contentAccess.length ? [...filters.contentAccess] : undefined,
  }), [filters.sortBy, filters.dateRange, filters.contentAccess, homeFilterPostType, selectedCategory]);
  const activePresetName = useMemo(
    () => feedPresets.find((p) => presetMatches(p, currentPreset))?.name ?? null,
    [feedPresets, currentPreset],
  );
  const clearAllFilters = useCallback(() => {
    beginFilterTransition();
    setSelectedCategory(undefined);
    clearPersistedCategory();
    setFilters((prev) => ({
      ...DEFAULT_FILTERS,
      postType: isHomeSlotFilter(prev.postType) ? "all" : prev.postType,
    }));
  }, [beginFilterTransition, isHomeSlotFilter]);
  // A named filter re-runs the Home list in place, so it gets the filter
  // loader there; from another tab it is a page turn to Home like Videos.
  const handleNamedFeedSelect = useCallback((postType: PostTypeOption) => {
    if (TAB_ORDER[activeIndex] === "all") beginFilterTransition();
    applyFilters({ ...filters, postType });
  }, [activeIndex, TAB_ORDER, beginFilterTransition, applyFilters, filters]);
  const applyPreset = useCallback((name: string) => {
    const preset = feedPresets.find((p) => p.name === name);
    if (!preset) return;
    beginFilterTransition();
    setSelectedCategory(preset.category);
    try { storage.set(CATEGORY_STORAGE_KEY, preset.category ?? ""); } catch {}
    setFilters((prev) => ({
      sortBy: (preset.sortBy ?? DEFAULT_FILTERS.sortBy) as FeedFilters["sortBy"],
      dateRange: (preset.dateRange ?? "") as FeedFilters["dateRange"],
      postType: (preset.postType ?? (isHomeSlotFilter(prev.postType) ? "all" : prev.postType)) as FeedFilters["postType"],
      contentAccess: (preset.contentAccess ?? []) as FeedFilters["contentAccess"],
    }));
  }, [feedPresets, beginFilterTransition, isHomeSlotFilter]);
  const filterLineItems = useMemo<FeedFilterLineItem[]>(() => {
    const items: FeedFilterLineItem[] = [];
    const named = namedFeedFor(homeFilterPostType);
    if (homeFilterPostType) items.push({
      key: "type",
      group: t("feedFilters.groupType", "Type"),
      // A named filter reads as its name and purpose: "Motion · Watch".
      label: named ? `${namedFeedLabel(named.value, i18n.language)} · ${t(named.purposeKey)}` : homeFilterPostType === "article" ? t("articles.label") : t("filters.videos", "Videos"),
      onRemove: () => applyFilters({ ...filters, postType: "all" }),
    });
    if (selectedCategory) items.push({
      key: "tag",
      group: t("feedFilters.groupTag", "Tag"),
      label: `#${selectedCategory.replace(/^#+/, "")}`,
      onRemove: () => handleCategorySelect("All"),
    });
    if (filters.dateRange) items.push({
      key: "date",
      group: t("feedFilters.groupDate", "Date"),
      label: t(`leaderboard.${filters.dateRange}`),
      onRemove: () => applyFilters({ ...filters, dateRange: "" }),
    });
    if (filters.sortBy !== DEFAULT_FILTERS.sortBy) {
      const sortLabels: Record<string, string> = {
        score: t("filters.forYou", "For You"), following: t("filters.following"), likes: t("filters.mostLiked"),
        tips: t("filters.mostTips"), views: t("filters.mostViewed"), comments: t("filters.mostComments"), random: t("filters.random"),
      };
      items.push({
        key: "sort",
        group: t("feedFilters.groupSort", "Sort"),
        label: sortLabels[filters.sortBy] ?? filters.sortBy,
        onRemove: () => applyFilters({ ...filters, sortBy: DEFAULT_FILTERS.sortBy }),
      });
    }
    filters.contentAccess.forEach((a) => items.push({
      key: `access:${a}`,
      group: t("feedFilters.groupAccess", "Access"),
      label: t(`filters.${a}`),
      onRemove: () => applyFilters({ ...filters, contentAccess: filters.contentAccess.filter((x) => x !== a) }),
    }));
    return items;
  }, [t, i18n.language, filters, homeFilterPostType, selectedCategory, applyFilters, handleCategorySelect]);
  const onlyTag = selectedCategory && filterLineItems.length === 1 ? selectedCategory : "";
  const tagFollow = useFollowTag(onlyTag);
  const showFilterDrawer = filterLineItems.length > 0;
  // The filters drawer belongs to the lists that carry the room for it.
  const tabKey = TAB_ORDER[activeIndex];
  const drawerOnTab = tabKey === "all" || tabKey === "feed-simple";
  const drawerFilters = useMemo<FeedDrawerFilters | null>(() => (showFilterDrawer && drawerOnTab ? {
    labels: filterLineItems.map((item) => item.label),
    presetName: activePresetName,
    onOpen: handleFilterPress,
    onClearAll: clearAllFilters,
    follow: onlyTag && tagFollow.isSignedIn
      ? { following: tagFollow.following, pending: tagFollow.pending, onToggle: tagFollow.toggle }
      : null,
  } : null), [showFilterDrawer, drawerOnTab, filterLineItems, activePresetName, handleFilterPress, clearAllFilters, onlyTag, tagFollow.isSignedIn, tagFollow.following, tagFollow.pending, tagFollow.toggle]);
  // The drawer floats over the top of the feed; the feed leaves it room so the
  // first post sits the usual 12pt under it.
  const feedHeader = useMemo(() => (
    <>
      {showFilterDrawer && <View testID="feed-drawer-room" style={{ height: CHIP_HEIGHT }} />}
      {LIVE_STAGES_HEADER}
    </>
  ), [showFilterDrawer]);

  const handleRefresh = useCallback(() => {
    showHeader();
    refreshShuffleSeed();
  }, [showHeader, refreshShuffleSeed]);

  const handleLogoPress = useCallback(() => {
    showHeader();
    if (activeTabKey === "feed-images") {
      imageGridRef.current?.scrollToTopAndRefresh();
    } else if (activeTabKey === "short") {
      shortsGridRef.current?.scrollToTopAndRefresh();
    } else if (activeTabKey === "feed-audio") {
      musicFeedRef.current?.scrollToTop();
    } else {
      feedRefs.current[activeTabKey as FeedListType]?.current?.scrollToTopAndRefresh();
    }
  }, [showHeader, activeTabKey]);

  // Immersive's mark: another feed goes back to the Home feed at its top; the
  // Home feed itself scrolls up and refreshes.
  const handleIslandLogo = useCallback(() => {
    setIslandMenuOpen(false);
    if (activeIndex !== 0) {
      showHeader();
      handleNavPostTypeChange("all");
      feedRefs.current.all?.current?.scrollToTop();
      return;
    }
    handleLogoPress();
  }, [activeIndex, showHeader, handleNavPostTypeChange, handleLogoPress]);

  // The Home button in the bottom bar, pressed while Home is showing another
  // feed (Shorts, Images, Videos, Music, Live): back to the Home feed, at its
  // top. On the Home feed itself the list's own listener scrolls up and, on a
  // second press, refreshes.
  const activeIndexRef = useRef(activeIndex);
  activeIndexRef.current = activeIndex;
  // A post, profile or photo sheet opened in place over the feed. Home on the
  // Home feed used to stop at "already on Home" and leave it covering the feed.
  const coverRef = useRef({ feedPost, feedProfileVisible, imageFeed });
  coverRef.current = { feedPost, feedProfileVisible, imageFeed };
  useEffect(() => {
    return tabNavigation.addListener("tabPress", (event) => {
      if (tabPressIntentOf(event) === "navigate") return;
      const cover = coverRef.current;
      if (cover.feedPost || cover.feedProfileVisible || cover.imageFeed) {
        setIslandMenuOpen(false);
        showHeader();
        if (cover.feedProfileVisible) hideUserProfile();
        if (cover.imageFeed) handleImageFeedBack();
        setFeedPost(null);
        if (activeIndexRef.current === 0) return;
      }
      // A feed search is up: Home puts it away and shows the Home feed. The
      // words are kept, so tapping the lit tab again brings the same search
      // (and its cached results) straight back.
      if (searchRef.current.open) {
        parkedQueryRef.current = searchRef.current.query;
        setSearchOpen(false);
        setSearchQuery("");
      }
      if (activeIndexRef.current === 0) return;
      setIslandMenuOpen(false);
      showHeader();
      handleNavPostTypeChange("all");
      feedRefs.current.all?.current?.scrollToTop();
    });
  }, [tabNavigation, showHeader, handleNavPostTypeChange, hideUserProfile, handleImageFeedBack]);

  const handleRetry = useCallback(async () => {
    setCategoriesLoading(true);
    try {
      const list = await getCategoriesCached({ forceRefresh: true });
      if (list?.length) {
        const cleaned = list.filter((c) => c && c.toLowerCase() !== "all");
        setCategories(cleaned);
        if (selectedCategory && !cleaned.includes(selectedCategory)) setSelectedCategory(undefined);
      }
    } finally {
      setCategoriesLoading(false);
    }
  }, [selectedCategory]);

  const handleClearFilters = useCallback(() => {
    beginFilterTransition();
    setSelectedCategory(undefined);
    clearPersistedCategory();
    setFilters(DEFAULT_FILTERS);
    refreshShuffleSeed();
  }, [refreshShuffleSeed, beginFilterTransition]);

  const handleCategoryPress = useCallback((cat: string) => {
    const value = cat === "All" ? undefined : cat;
    if (value === selectedCategory) return;
    beginFilterTransition();
    setSelectedCategory(value);
    try { storage.set(CATEGORY_STORAGE_KEY, value ?? ""); } catch {}
    if (!value) setFilters(DEFAULT_FILTERS);
  }, [selectedCategory, beginFilterTransition]);

  // Leaves the panel open, so the pills visibly snap back to their defaults
  // instead of the panel vanishing with no sign anything happened (web does the
  // same). Clearing the persisted category matters too: without it the category
  // comes straight back on the next launch, which reads as a reset that didn't
  // take.
  const handleResetFilters = useCallback(() => {
    beginFilterTransition();
    setSelectedCategory(undefined);
    clearPersistedCategory();
    setFilters(DEFAULT_FILTERS);
    refreshShuffleSeed();
  }, [refreshShuffleSeed, beginFilterTransition]);

  // PromptScreen tunes the feed on a separate route, and this screen only reads
  // the persisted category on mount — so the result arrives over the event bus
  // rather than through MMKV, which would otherwise only apply next cold start.
  useEffect(
    () =>
      promptFeedEvents.onCategoryChosen((category) => {
        beginFilterTransition();
        setSelectedCategory(category);
        if (!category) setFilters(DEFAULT_FILTERS);
      }),
    [beginFilterTransition],
  );

  useEffect(() => homeTabEvents.setVisibleTab(activeTabKey), [activeTabKey]);

  // Toggles the viewer sets stay as their defaults until they reset them.
  // Post type is the tab, not a toggle; the default tab is its own setting.
  const categoryLoadedRef = useRef(false);
  useEffect(() => {
    // The first pass runs before the persisted category is read back.
    if (!categoryLoadedRef.current) { categoryLoadedRef.current = true; return; }
    setAppFeedToggles({
      sortBy: filters.sortBy,
      dateRange: filters.dateRange,
      contentAccess: filters.contentAccess,
      category: selectedCategory,
    });
  }, [filters.sortBy, filters.dateRange, filters.contentAccess, selectedCategory]);

  // Saved toggles changed elsewhere (reset in Settings, or the account's
  // arriving on sign-in): put the feed on them.
  const applySavedToggles = useCallback(() => {
    const saved = getAppFeedToggles();
    const next = savedFilters();
    setFilters((prev) => {
      const same =
        prev.sortBy === next.sortBy &&
        prev.dateRange === next.dateRange &&
        prev.contentAccess.length === next.contentAccess.length &&
        prev.contentAccess.every((a) => next.contentAccess.includes(a));
      return same ? prev : { ...prev, sortBy: next.sortBy, dateRange: next.dateRange, contentAccess: next.contentAccess };
    });
    setSelectedCategory(saved.category);
    try { storage.set(CATEGORY_STORAGE_KEY, saved.category ?? ""); } catch {}
  }, []);
  useEffect(() => feedDefaultsEvents.subscribe(applySavedToggles), [applySavedToggles]);
  useFeedDefaultsSync(applySavedToggles);

  useEffect(() => {
    let mounted = true;
    (async () => {
      const list = await getCategoriesCached();
      if (mounted && list?.length) {
        const cleaned = list.filter((c) => c && c.toLowerCase() !== "all");
        setCategories(cleaned);
        // Read through the updater rather than the closure. This effect runs
        // once, and the effect that restores the persisted category runs before
        // it — so the `selectedCategory` captured here was always the initial
        // `undefined`, and a persisted category the backend has since dropped
        // was never cleared. The feed then filtered on a dead category with no
        // sign of why it was empty.
        setSelectedCategory((current) =>
          current && !cleaned.includes(current) ? undefined : current,
        );
      }
      if (mounted) setCategoriesLoading(false);
    })();
    return () => { mounted = false; };
  }, []);

  // Whether a profile covers the page is read by each page (UncoveredPage),
  // not by Home: going to a profile and back then re-renders the one feed
  // that has to pause and resume, instead of Home and everything under it.
  const renderPage = (key: TabKey, index: number) => {
    if (!visibleTabs.has(key)) return null;
    return <UncoveredPage>{(uncovered) => renderPageWhen(key, index, uncovered)}</UncoveredPage>;
  };
  const renderPageWhen = (key: TabKey, index: number, pageUncovered: boolean) => {
    // `active` gates video playback, not visibility, so it rides the deferred
    // index — see deferredIndex above.
    const isPlaybackActive = index === deferredIndex && pageUncovered && !feedProfileVisible && !feedPost;

    if (key === "feed-images") {
      return (
        <HomeImageGrid
          active={isPlaybackActive}
          gridRef={imageGridRef}
          params={feedParams}
          pageSize={20}
          headerInset={mediaGridInset}
          onRefresh={handleRefresh}
          onScrollBegin={handleScrollBegin}
          scrollHandler={pageScroll[key]}
          onScrollEnd={handleScrollEnd}
          onOpenImageFeed={handleOpenImageFeed}
        />
      );
    }

    // The Audio tab is a browse surface, not a list of audio posts. It used to
    // be the plain `feed-audio` feed, which is why it read as nothing but voice
    // recordings while web's Music tab carried shelves of videos, radio, audio
    // uploads and live stages.
    if (key === "feed-audio") {
      // Immersive phones: the deck and its song chart (ImmersiveMusic).
      if (cinematicPhone) {
        return (
          <ImmersiveMusic
            active={isPlaybackActive}
            feedRef={musicFeedRef}
            scrollHandler={pageScroll[key]}
            onScrollBegin={handleScrollBegin}
            onScrollEnd={handleScrollEnd}
            onRefresh={handleRefresh}
          />
        );
      }
      return (
        <MusicFeed
          active={isPlaybackActive}
          feedRef={musicFeedRef}
          headerInset={feedInset}
          scrollHandler={pageScroll[key]}
          onScrollBegin={handleScrollBegin}
          onScrollEnd={handleScrollEnd}
          onRefresh={handleRefresh}
        />
      );
    }

    if (key === "short") {
      // No automatic open of the first Short on Immersive: the grid showed
      // first and the player slid in a beat later, which read as lag. The
      // viewer is warmed, so a tap opens at once.
      return (
        <ShortsGrid
          gridRef={shortsGridRef}
          active={isPlaybackActive}
          params={feedParams}
          pageSize={20}
          headerInset={island ? 50 : mediaGridInset}
          onRefresh={handleRefresh}
          onScrollBegin={handleScrollBegin}
          scrollHandler={pageScroll[key]}
          onScrollEnd={handleScrollEnd}
        />
      );
    }

    // "Moderate" (the fourth named filter): the moderation hub in place of
    // posts. Loaded on first use so Home's start stays light.
    if (key === "all" && filters.postType === MODERATE_FEED) {
      const { ModerationList } = require("../components/Moderation/ModerationHub") as typeof import("../components/Moderation/ModerationHub");
      return (
        <ModerationList
          topInset={postFeedInset}
          header={feedHeader}
          active={isPlaybackActive}
          scrollHandler={pageScroll[key]}
          onScrollBegin={handleScrollBegin}
          onScrollEnd={handleScrollEnd}
        />
      );
    }

    const feedType = key as FeedListType;
    // System theme on phones: who is live, the top games and a grid of
    // streams (CinematicLive) instead of the list of live posts.
    if (feedType === "live" && cinematicPhone) {
      return (
        <CinematicLive
          feedRef={feedRefs.current.live}
          active={isPlaybackActive}
          scrollHandler={pageScroll[key]}
          onScrollBegin={handleScrollBegin}
          onScrollEnd={handleScrollEnd}
          onRefresh={handleRefresh}
        />
      );
    }
    return (
      <InfiniteVideoFeed
        feedRef={feedRefs.current[feedType]}
        active={isPlaybackActive}
        params={feedListParamsByType[feedType]}
        // Pulse, Motion and Echo each ask for a few formats only.
        showShortsCarousel={feedType === "all" && !namedFeedFor(filters.postType)}
        showPendingPost={feedType === "all"}
        answersTabPress={feedType === "all"}
        // Ten posts a page: half the first-load work, and later pages arrive
        // in small steps while the reader is still a couple of screens away.
        pageSize={10}
        headerInset={postFeedInset}
        hideNewPosts={islandMenuOpen}
        onRefresh={handleRefresh}
        onScrollBegin={handleScrollBegin}
        scrollHandler={pageScroll[key]}
        onScrollEnd={handleScrollEnd}
        onCategorySelect={handleCategorySelect}
        onRetry={handleRetry}
        onClearFilters={handleClearFilters}
        // The boost slot belongs on the main mixed feed only. "video" and
        // "live" are somebody asking for one format, and a boosted text post
        // arriving at the top of those reads as a bug rather than as a boost.
        showBoostSlot={feedType === "all" && !namedFeedFor(filters.postType)}
        // Home's View row: Posts, List or Grid (libs/feedViewMode).
        viewModeTab={feedType === "all" ? "home" : feedType === "video" ? "videos" : undefined}
        // Home runs under Android's system buttons.
        underSystemBar
        headerComponent={feedHeader}
      />
    );
  };

  const filterPanel = (
    <FeedFilterPanel
      visible={!feedProfileVisible && filterPanelVisible}
      filters={filters}
      onFiltersChange={handleFiltersChange}
      categories={categories}
      selectedCategory={selectedCategory}
      onCategoryPress={handleCategoryPress}
      onResetFilters={hasActiveFilters || namedFeedFor(filters.postType) ? handleResetFilters : undefined}
      showFollowingSort
      viewModeTab={activeTabKey === "all" ? "home" : activeTabKey === "video" ? "videos" : undefined}
      topSlot={
        <>
        <NamedFeedsRow value={filters.postType} onSelect={handleNamedFeedSelect} />
        <FeedPresetsRow
          presets={feedPresets}
          activeName={activePresetName}
          onApply={applyPreset}
          onDelete={deleteFeedPreset}
          canSaveCurrent={filterLineItems.length > 0 && !activePresetName}
          onSaveCurrent={(name) => saveFeedPreset({ name, ...currentPreset })}
        />
        </>
      }
      navOverlap={theme === 'system' ? navOverlap : undefined}
      chipRadius={theme === 'system' ? 8 : undefined}
    />
  );

  return (
    <View className="flex-1">
      <NewYearSky place="page" />
      {/* Moments load with the first feed page, not after it paints. */}
      <StoryShelfWarm />
      {(island && islandMenuOpen) || (theme === 'system' && filterPanelVisible) ? (
        // A tap anywhere outside the menu closes it, and does nothing else.
        <Pressable
          style={styles.menuScrim}
          onPress={island ? closeIslandMenu : () => setFilterPanelVisible(false)}
          accessibilityRole="button"
          accessibilityLabel={t("common.close")}
        />
      ) : null}
      <FrostedContent>
      <GestureDetector gesture={homeGestures}>
        <Animated.View
          collapsable={false}
          pointerEvents={imageFeed ? "none" : "auto"}
          accessibilityElementsHidden={!!imageFeed}
          importantForAccessibility={imageFeed ? "no-hide-descendants" : "auto"}
          style={[styles.pagerViewport, feedClipStyle, drawerRevealStyle]}
        >
          <Animated.View style={[styles.feedUnclip, feedUnclipStyle]}>
          <PagerGestureProvider gestureRef={pagerGestureRef}>
            <Animated.View
              style={[styles.pagerRow, { width: pageWidth * TAB_ORDER.length }, pagerStyle, searching ? styles.underSearch : null]}
              collapsable={false}
              pointerEvents={searching ? "none" : "auto"}
            >
              {TAB_ORDER.map((key, index) => (
                <View
                  key={key}
                  // Off-screen is not free on Android. The renderer prepares
                  // every bitmap in every drawn child before each frame, and a
                  // page that sits a screen-width to the side is still drawn
                  // into the row. Six mounted feeds put ~340 image textures in
                  // the GPU cache — 112MB of a 121MB budget on a fresh launch,
                  // measured on a Galaxy S24+ — and once a session tipped over
                  // the budget every frame evicted and re-uploaded, which was
                  // the "slow bitmap upload" jank on every tab and the taps
                  // that would not land. `display: none` maps to INVISIBLE on
                  // Android: skipped at draw, so its textures become
                  // purgeable, while React state and the query cache stay put.
                  // PagerPage reveals neighbours only as a drag reaches them.
                  // The slot itself always keeps its width. Hiding the slot
                  // took it out of the row's layout, every page after it slid
                  // one slot left, and the pager's translate — index times
                  // pageWidth — then landed on the wrong list: the Images tab
                  // showed the video feed and the Video tab an empty slot. The
                  // hide lives on the inner wrapper instead.
                  style={{ width: pageWidth }}
                  // A view that only lays out is flattened away, and turning
                  // its touches off brings it back: everything inside is taken
                  // off the screen and put back, and a playing clip shows its
                  // cover for a frame. Never flattened, nothing inside moves.
                  collapsable={false}
                  pointerEvents={index === activeIndex ? "auto" : "none"}
                >
                  <PagerPage index={index} progress={progress} landed={landed}>
                    <HomePullRefreshContext.Provider value={index === activeIndex ? homePull.provider : null}>
                      <TodayBarScroll.Provider value={
                        isFocused && index === activeIndex && !feedProfileVisible && !feedPost && !imageFeed &&
                        !filterPanelVisible && !islandMenuOpen && !searchOpen ? scrollOffset : null
                      }>
                        {key === "feed-images"
                          ? <Animated.View collapsable={false} style={[styles.coveredGrid, coveredGridStyle]}>{renderPage(key, index)}</Animated.View>
                          : renderPage(key, index)}
                      </TodayBarScroll.Provider>
                    </HomePullRefreshContext.Provider>
                  </PagerPage>
                </View>
              ))}
            </Animated.View>
          </PagerGestureProvider>

          {/* Covers the pager, never the header: the filter panel and nav bar
              stay live so the user can keep adjusting while this is up. */}
          {searchResults}
          {filterLoaderActive && <FeedFilterLoader topInset={feedInset} />}
          </Animated.View>
        </Animated.View>
      </GestureDetector>
      </FrostedContent>

      {/* Under the header, so the pill and its filter panel stay above it. */}
      {lensOpen && searchTab ? (
        <FeedSearchLens
          tab={searchTab}
          query={searchQuery}
          onChangeQuery={setSearchQuery}
          onClose={closeSearch}
          onPickFeed={pickSearchFeed}
          onFilterPress={handleFilterPress}
          filterActive={filterPanelVisible || hasActiveFilters}
          dockY={Math.max(pillBottom, feedInset)}
          fromX={pageWidth * (activeIndex + 1.5) / (TAB_ORDER.length + 1)}
          fromY={Math.max(pillBottom, feedInset) - 20}
          accent={`rgb(${accent.join(",")})`}
          loading={searchLoading}
        />
      ) : null}

      <Animated.View
        style={[styles.headerClip, glassNav ? styles.headerClear : null, island || xmas || newYear || (isLight && !skin) ? styles.headerUnclipped : null, headerAnimatedStyle]}
        // The island's header is mostly empty space around the capsule; taps
        // there belong to the feed underneath.
        pointerEvents={island ? "box-none" : "auto"}
      >
        {/* Measured without the filter panel below it: the panel hangs over the
            feed, and counting it pushed the posts down and left a hole behind. */}
        <View pointerEvents={island ? "box-none" : "auto"} collapsable={false} onLayout={onHeaderLayout}>
        {theme === "system" && pillTopInHeader > 0 ? (
          <View
            pointerEvents="none"
            // Solid down past the pill where the tabs are plain System, so
            // posts never show beside or under them.
            style={[
              { position: "absolute", top: 0, left: 0, right: 0 },
              solidTop ? { bottom: 0, backgroundColor: solidTop } : { height: pillTopInHeader, backgroundColor: colors.background },
            ]}
          />
        ) : null}
        {island ? (
          <IslandCapsule
            onSelectFeed={handleIslandSelect}
            onShortsFilters={activeTabKey === "short" ? handleIslandFilters : undefined}
            activeIndex={activeIndex}
            menuOpen={islandMenuOpen}
            onLogoPress={handleIslandLogo}
            onAvatarPress={openDrawer}
            pullMotion={homePull.motion}
          />
        ) : (
          // Over the feed tabs, so the logo's New Year sparks fall in front of them.
          <View pointerEvents="box-none" style={newYear ? { zIndex: 1 } : undefined}>
            <HomeHeader
              pullDistance={pullDistance}
              onLogoPress={handleLogoPress}
              onMenuPress={openDrawer}
            />
          </View>
        )}


        {showNavPill ? (
        <View onLayout={onNavLayout}>
        {/* The pill only blurs feed you can see around it. Under the opaque
            header (no glassNav) the feed still scrolls on beneath it, and so
            does a feed covered by a post or profile opened in place; blurring
            those smeared hidden images through the pill. */}
        <FrostedBackground when={!glassNav || !!feedPost || feedProfileVisible}>
        {/* Immersive has its tabs in the row above already: the pill put the
            same tabs there twice. Its pages have an arrow and a name. */}
        {island ? (
          <ScreenHeader
            title={feedProfileVisible ? t("nav.profile", "Profile") : t("screens.post", "Post")}
            canGoBack
            onBackPress={feedProfileVisible ? hideUserProfile : imageFeed ? handleImageFeedBack : closeFeedPost}
          />
        ) : (
        <FeedNavBar
          xmasStyle={xmasStyle}
          activeIndex={activeIndex}
          progress={progress}
          isFilterOpen={filterPanelVisible}
          hasActiveFilters={hasActiveFilters}
          onPostTypeChange={handlePillPostTypeChange}
          onFilterPress={handleFilterPress}
          lensOpen={lensOpen}
          search={searchTab && !searchLens ? { tab: searchTab, query: searchQuery, onChangeQuery: setSearchQuery, onClose: closeSearch, onPickFeed: pickSearchFeed } : null}
          onActiveTabLongPress={handleIslandFilters}
          backMode={feedProfileVisible || !!imageFeed || !!feedPost}
          onBackPress={feedProfileVisible ? hideUserProfile : imageFeed ? handleImageFeedBack : closeFeedPost}
        />
        )}
        </FrostedBackground>
        </View>
        ) : null}
        </View>

        {theme !== 'system' ? filterPanel : null}
      </Animated.View>

      {!island && showNavPill && !filterPanelVisible ? (
        <FeedPillGlow
          distance={pullDistance}
          pillBottom={navPillBottom}
          headerY={headerTranslateY}
          width={pageWidth}
          inset={theme === 'minimal' ? 0 : NAV_PILL_SIDE_INSET}
        />
      ) : null}

      {/* Over the header, not inside the feed. The drawer's window starts at
          the pill's bottom edge, so it pulls out from under the pill and
          slides back behind it, and never covers the pill's own border. */}
      {island || pillBottom > 0 ? (
        <Animated.View
          pointerEvents="box-none"
          style={[styles.beadHost, { top: beadTop, height: CHIP_GAP + CHIP_HEIGHT + BEAD_SHADOW_ROOM, paddingTop: CHIP_GAP }, headerAnimatedStyle]}
        >
          {showBead && (newPostsBead || drawerFilters) ? (
            <Animated.View entering={beadEnter} exiting={beadExit}>
              <Animated.View style={chipTuckStyle}>
              <NewPostsBead
                count={newPostsBead?.count ?? 0}
                authors={newPostsBead?.authors ?? []}
                islandChrome={island}
                onPress={newPostsBead?.onPress ?? clearAllFilters}
                label={newPostsBead?.label ?? ""}
                filters={drawerFilters}
              />
            </Animated.View>
            </Animated.View>
          ) : null}
        </Animated.View>
      ) : null}

      {/* A sibling keeps the drawer below the pill and its complete touch
          area inside its parent without changing the measured feed inset. */}
      {theme === 'system' ? (
        <Animated.View
          pointerEvents={filterPanelVisible ? 'box-none' : 'none'}
          style={[styles.systemFilterOverlay, {
            top: Math.max(0, pillTopInHeader - NAV_PILL_TOP_INSET - 1),
            height: FEED_FILTER_MAX_HEIGHT + navOverlap + NAV_PILL_TOP_INSET,
          }, headerAnimatedStyle]}
        >
          {filterPanel}
        </Animated.View>
      ) : null}


      {/* Under the header like the profile below, so the logo bar and pill do
          not move or redraw. A profile opened from the post sits on top of it
          and Back returns to the post. */}
      <FeedPostLayer
        tokenId={feedPost}
        onClose={closeFeedPost}
        style={[styles.profileSurface, { top: postSurfaceTop, paddingTop: headerHeight - postSurfaceTop }, skin ? { backgroundColor: skin.page } : null]}
      />

      {feedProfileVisible ? (
        <View
          style={[styles.profileSurface, { top: headerHeight }]}
          accessibilityViewIsModal
        >
          <UserProfileBottomSheet
            embedded
            visible
            usernameOrAddress={profileIdentifier}
            onClose={hideUserProfile}
          />
        </View>
      ) : null}

      {/* Outside the pager's GestureDetector: the sheet has its own page turn,
          which slides the sheet with the Images page so the tab change is
          seen, and which a post's photo gallery blocks while it scrolls. */}
      {imageFeed ? (
        <GestureDetector gesture={drawerPagerGesture}>
        <Animated.View pointerEvents="box-none" style={[styles.drawerLayer, drawerSlideStyle]}>
        <PagerGestureProvider gestureRef={drawerPagerRef}>
        <ImageFeedDrawer
          key={imageFeed.token}
          ref={imageDrawerRef}
          showCloseButton={false}
          publicHome={!feedParams.followingOnly}
          initialItems={imageFeed.items}
          initialIndex={imageFeed.index}
          feedParams={feedParams}
          pageSize={20}
          topInset={headerHeight}
          headerTranslateY={headerTranslateY}
          cover={imageFeedCover}
          bottomInset={TAB_BAR_PAGE_END}
          scrollHandler={scrollHandler}
          onScrollBegin={handleScrollBegin}
          onScrollEnd={handleScrollEnd}
          onClose={handleCloseImageFeed}
        />
        </PagerGestureProvider>
        </Animated.View>
        </GestureDetector>
      ) : null}

      {/* Draws nothing at all unless this account is mid-walkthrough or has
          just been offered one. Outside the pager so it is the same card on
          every tab rather than a header in one of six lists. */}
      <GettingStartedCard />
      {/* "Enjoying Riftn?" Shows rarely (see libs/review-prompt), never with the card above. */}
      <ReviewPromptCard />
      {/* "Update available" when the store has a newer build; the review card waits until it is gone. */}
      <StoreUpdateToast />
      {/* New Year only: the phone asks for less motion, offer the moving fireworks once. */}
      <NewYearMotionToast />
    </View>
  );
}

const styles = StyleSheet.create({
  // The row is six screens wide and slides under a clipped viewport, so the
  // five inactive pages are outside the visible bounds and cost no compositing.
  pagerViewport: { flex: 1, overflow: "hidden" },
  coveredGrid: { flex: 1 },
  underSearch: { opacity: 0 },
  searchResults: { ...StyleSheet.absoluteFillObject },
  // ImageFeedDrawer's own layer (absolute fill, above the pager), carried here
  // so the sheet can slide sideways with a page turn.
  drawerLayer: { ...StyleSheet.absoluteFillObject, zIndex: 9 },
  feedUnclip: { flex: 1 },
  pagerRow: {
    position: "absolute",
    top: 0,
    bottom: 0,
    left: 0,
    flexDirection: "row",
  },
  beadHost: {
    position: "absolute",
    left: 0,
    right: 0,
    alignItems: "center",
    overflow: "hidden",
    zIndex: 11,
  },
  headerClip: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    zIndex: 10,
    overflow: "hidden",
    backgroundColor: "#010305",
  },
  // Canvas themes draw no band behind the logo row and feed tabs: both float
  // straight over the backdrop, as on web.
  headerClear: {
    backgroundColor: "transparent",
  },
  // Light themes hang a soft drop shadow under the pill (LIGHT_PILL_SHADOW).
  // A clipped header cut it off in a hard line just under the pill.
  headerUnclipped: {
    overflow: "visible",
  },
  menuScrim: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 9,
  },
  systemFilterOverlay: {
    position: 'absolute',
    left: 0,
    right: 0,
    zIndex: 9,
  },
  profileSurface: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 9,
    backgroundColor: "#010305",
  },
});
