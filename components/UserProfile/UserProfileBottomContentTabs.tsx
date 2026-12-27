import { TAB_BAR_PAGE_END } from "../../navigation/tabBarPageEnd";
import { inSentence } from "../../libs/in-sentence";
import { PROFILE_BAR_HEIGHT, PROFILE_TABS_TOP_GAP, PINNED_PROFILE_TABS_HEIGHT } from '../Profile/useProfileCollapse';
import { useSaveProfileView } from "../../hooks/useSaveProfileView";
import { ProfileViewModeContext, getProfileViewDefault, getProfileViewReaderPref, startingProfileView, useProfileViewState, type ProfileViewMode } from "../../libs/profileViewMode";
import { useUser } from "../../context/AuthContext";
import type { SharedValue } from 'react-native-reanimated';
import { translateCopy as _translateCopy } from '../../i18n/copy';
import React, {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  Platform,
  Dimensions,
  Text,
  View,
  FlatList,
  TouchableOpacity,
  useWindowDimensions,
  type NativeSyntheticEvent,
  type NativeScrollEvent,
  type LayoutChangeEvent,
} from "react-native";
import Animated, {
  runOnUI,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
} from "react-native-reanimated";
import Icon from "../ui/Icon";
import { SubscriptionDestinationContext, LinkedPlaylistContext, useUserProfileSheet } from "../../context/UserProfileSheetContext";
import AccentButtonGradient from "../ui/AccentButtonGradient";
import { theme as palette } from "../../theme";
import ImagesRoute from "../Profile/ImagesRoute";
import PlanCard from "../Subscription/PlanCard";
import VideosRoute from "../Profile/VideosRoute";
import LivestreamsRoute from "../Profile/LivestreamsRoute";
import FractionsRoute from "../Profile/FractionsRoute";
import CollectedRoute from "../Profile/CollectedRoute";
import PinnedRoute from "../Profile/PinnedRoute";
import DislikesRoute from "../Profile/DislikesRoute";
import PlaylistsRoute from "../Profile/PlaylistsRoute";
import ProfileFeedTypeRoute from "../Profile/ProfileFeedTypeRoute";
import PostsRoute from "../Profile/PostsRoute";
import FeedRoute from "../Profile/FeedRoute";
import ProfileTabBar, { type ProfileTabItem } from "../Profile/ProfileTabBar";
import ProfileScrollViewport from "../Profile/ProfileScrollViewport";
import ProfileStickyOverlay from "../Profile/ProfileStickyOverlay";
import ProfilePinnedBar, { type ProfilePinnedIdentity } from "../Profile/ProfilePinnedBar";
import ProfileEmptyState from "../Profile/ProfileEmptyState";
import { PlansLoading, ProfileTabError } from "../Profile/ProfileTabNote";
import { PaneAnimatedFlatList, ProfilePane, noteProfileTabSwitch, profileTabTarget, useProfilePaneScrolls, type ProfilePaneScrollHandlers } from "../Profile/profilePaneScroll";
import { usePaneHandover } from "../Profile/usePaneHandover";
import { runOnUISync } from "react-native-worklets";
import ProfileContentToolbar from "../Profile/ProfileContentToolbar";
import ProfileBooksRow from "../Books/ProfileBooksRow";
import ProfileArrangeSheet from "../Profile/ProfileArrangeSheet";
import ProfileSelectSheet from "../Profile/ProfileSelectSheet";
import ProfileFilterDrawer from "../Profile/ProfileFilterDrawer";
import {
  CONTENT_BACKED_TABS,
  useProfileContentFilters,
} from "../Profile/useProfileContentFilters";
import { useProfileContentCounts, useSteadyTabs } from "../Profile/useProfileContentCounts";
import { useProfileDislikesCount, useProfileLikesCount } from "../Profile/useProfileDislikesCount";
import { getPlans, type SubscriptionPlan } from "../../services/subscription.service";
import { useTranslation } from "react-i18next";
import { toastError } from "../../libs/toast";
import { useAppTheme } from "../../context/ThemeContext";
import { useTabBarScrollHide } from "../../hooks/useTabBarScrollHide";
import { DEFAULT_PROFILE_TAB, type ProfileDefaultTab } from "../../libs/profile-default-tab";
import { IS_APP_STORE_BUILD } from "../../config/storefront";

interface UserProfileBottomContentTabsProps {
  pinnedIdentity?: ProfilePinnedIdentity;
  profileScrollY?: SharedValue<number>;
  profileActionsBottom?: SharedValue<number>;
  profileTabsPinned?: SharedValue<boolean>;
  /** Set while the tab row is in the floating Back's strip, just before it pins. */
  profileTabsNear?: SharedValue<boolean>;
  address: string;
  onClose: () => void;
  /** Back in the pinned bar. Falls back to onClose. */
  onBack?: () => void;
  scrollEnabled: boolean;
  isFullScreen: boolean;
  onScroll: (event: NativeSyntheticEvent<NativeScrollEvent>) => void;
  registerScrollToTop: (handler: (() => void) | null) => void;
  isPrivate?: boolean;
  canViewContent?: boolean;
  isFollowRequestPending?: boolean;
  onFollow?: () => void;
  isOwnProfile?: boolean;
  onEditProfile?: () => void;
  /** In fullscreen, the profile header is rendered inside the FlatList for unified scroll. */
  profileHeader?: React.ReactNode;
  /** Block state flags */
  isBlocked?: boolean;
  youBlocked?: boolean;
  blockedYou?: boolean;
  /** One-shot tab request from the header (the Subscribe CTA). */
  pendingTab?: string | null;
  onPendingTabConsumed?: () => void;
  /** The tab the owner chose for visitors to land on (`customs.defaultProfileTab`). */
  defaultTab?: ProfileDefaultTab;
  /** Grid or list the owner chose for the All tab (`customs.defaultProfileView`). */
  defaultView?: ProfileViewMode;
  /** The owner keeps their books on their profile (on unless they hid them). */
  showBooks?: boolean;
  /** Someone else's profile whose owner made their Dislikes tab public. */
  showDislikesTab?: boolean;
  /** Someone else's profile whose owner made their Likes tab public (private by default). */
  showLikesTab?: boolean;
  /** The owner keeps their replies on their profile (on unless they made them private). */
  showReplies?: boolean;
  /** The owner left their Collected tab (NFTs on every chain) on. Absent means shown. */
  showCollectedTab?: boolean;
  /**
   * Likes this account's posts got from other people (the leaderboard number,
   * updated daily). The Likes tab shows it as its count.
   */
  likesReceived?: number;
  /** The creator arranged their posts in their own order; the profile opens in it. */
  hasCustomOrder?: boolean;
}

/** Horizontal padding for post cards. Kept tight so content isn't crowded by
 *  large left/right gaps inside the profile sheet. */
const CONTENT_PX = 12;

/** Stable contentContainerStyle (same identity across renders to avoid FlatList churn). */
const LIST_CONTENT_STYLE = { paddingBottom: TAB_BAR_PAGE_END } as const;
const LIST_CONTENT_STYLE_COLLAPSED = { paddingBottom: 24 } as const;
const PLAN_ROW_STYLE = { paddingHorizontal: CONTENT_PX, marginBottom: 8 } as const;

/** Visited tabs kept mounted (hidden) per profile, the active one included. */
const MAX_KEPT_TABS = 4;
/** Busiest other tabs built in the background once the profile settles. */
const PRERENDERED_TABS = 2;
const PRERENDER_DELAY_MS = 1200;

type ContentTab =
  | "home"
  | "posts"
  | "images"
  | "videos"
  | "songs"
  | "live"
  | "fractions"
  | "collected"
  | "subscribers"
  | "pinned"
  | "playlists"
  | "articles"
  | "likes"
  | "dislikes";

const BASE_TAB_ITEMS: ProfileTabItem<ContentTab>[] = [
  { key: "home", get label() { return _translateCopy("copy.a52ace420f21", { defaultValue: "All" }); }, icon: "House" },
  { key: "posts", get label() { return _translateCopy("copy.a80811cf6889", { defaultValue: "Posts" }); }, icon: "MessageSquare" },
  { key: "images", get label() { return _translateCopy("copy.be7e2f201293", { defaultValue: "Images" }); }, icon: "Image" },
  { key: "videos", get label() { return _translateCopy("copy.c9a9639463c2", { defaultValue: "Videos" }); }, icon: "Film" },
  { key: "subscribers", get label() { return _translateCopy("copy.17371507e9f7", { defaultValue: "Subs" }); }, icon: "Star" },
  { key: "songs", get label() { return _translateCopy("copy.bc1b88907d3b", { defaultValue: "Audio" }); }, icon: "Play" },
  { key: "live", get label() { return _translateCopy("copy.b64ac05f17e6", { defaultValue: "Live" }); }, icon: "Radio" },
  { key: "fractions", get label() { return _translateCopy("cards.tab", { defaultValue: "Cards" }); }, icon: "ChartPie" },
  { key: "pinned", get label() { return _translateCopy("copy.f20c87946555", { defaultValue: "Pinned" }); }, icon: "Pin" },
  { key: "collected", get label() { return _translateCopy("collected.tab", { defaultValue: "Collected" }); }, icon: "Gem" },
  { key: "playlists", get label() { return _translateCopy("copy.dcd0a4d2c65a", { defaultValue: "Playlists" }); }, icon: "ListVideo" },
  { key: "articles", get label() { return _translateCopy("profile.tabArticles", { defaultValue: "Articles" }); }, icon: "Blog" },
];

/** Subs tab rows. Module-level so the list is not handed new functions on every render. */
const planKey = (item: SubscriptionPlan) => String(item._id || item.id || Math.random());
const renderPlan = ({ item }: { item: SubscriptionPlan }) => (
  <View style={PLAN_ROW_STYLE}><PlanCard plan={item} /></View>
);

const UserProfileBottomContentTabsInner: React.FC<
  UserProfileBottomContentTabsProps
> = ({
  pinnedIdentity,
  profileScrollY,
  profileActionsBottom,
  profileTabsPinned,
  profileTabsNear,
  address,
  onClose,
  onBack = onClose,
  scrollEnabled,
  isFullScreen,
  onScroll,
  registerScrollToTop,
  isPrivate = false,
  canViewContent = true,
  isFollowRequestPending = false,
  onFollow,
  isOwnProfile = false,
  onEditProfile,
  profileHeader,
  isBlocked = false,
  youBlocked = false,
  blockedYou = false,
  pendingTab = null,
  onPendingTabConsumed,
  defaultTab = DEFAULT_PROFILE_TAB,
  showBooks = true,
  showDislikesTab = false,
  showLikesTab = false,
  showReplies = true,
  showCollectedTab = true,
  likesReceived,
  hasCustomOrder = false,
}) => {
  // The App Store build lists nobody else's paid plans (3.1.1), so another
  // creator's Subs tab, and a profile that opens on it, are left out.
  const subsHidden = IS_APP_STORE_BUILD && !isOwnProfile;
  const linkedPlaylistId = React.useContext(LinkedPlaylistContext);
  const openPlans = React.useContext(SubscriptionDestinationContext) && !subsHidden;
  const { theme, isMinimal } = useAppTheme();
  const startTab: ContentTab = linkedPlaylistId ? "playlists" : openPlans ? "subscribers" : theme === "scroller" ? "home" : subsHidden && defaultTab === "subscribers" ? DEFAULT_PROFILE_TAB : defaultTab;
  const { t, i18n } = useTranslation();
  const { hideUserProfile } = useUserProfileSheet();
  // One list ref per kept tab: a hidden tab detaches its refs, so a shared
  // ref could end up empty or pointing at a list that is not on screen.
  const listRefs = useRef(new Map<ContentTab, React.RefObject<FlatList<any> | null>>());
  const listRefFor = useCallback((tab: ContentTab) => {
    let ref = listRefs.current.get(tab);
    if (!ref) {
      ref = React.createRef<FlatList<any>>();
      listRefs.current.set(tab, ref);
    }
    return ref;
  }, []);
  const counts = useProfileContentCounts(address);
  const dislikesCount = useProfileDislikesCount(address, isOwnProfile || showDislikesTab);
  const likesCount = useProfileLikesCount(address, isOwnProfile || showLikesTab);

  // Active content tab
  const [activeTab, setActiveTab] = useState<ContentTab>(startTab);
  const railSelection = useRef<{ key: string; x: number } | null>(null);

  // Tabs already opened on this profile stay mounted but hidden, so going
  // back to one is instant and lands where it was left, instead of rebuilding
  // the list and the whole profile header behind it. Capped, most recent last.
  const [keptTabs, setKeptTabs] = useState<{ address: string; tabs: ContentTab[] }>(
    () => ({ address, tabs: [activeTab] }),
  );
  useEffect(() => {
    setKeptTabs((kept) => {
      const tabs = kept.address === address ? kept.tabs : [];
      if (tabs[tabs.length - 1] === activeTab && kept.address === address) return kept;
      return { address, tabs: [...tabs.filter((tab) => tab !== activeTab), activeTab].slice(-MAX_KEPT_TABS) };
    });
  }, [activeTab, address]);
  const paneTabs = keptTabs.address === address
    ? keptTabs.tabs.includes(activeTab) ? keptTabs.tabs : [...keptTabs.tabs, activeTab]
    : [activeTab];
  const { shown: shownTab, onArt } = usePaneHandover(address, activeTab, paneTabs, isFullScreen);

  // Open each profile on the tab its owner picked. Applied once per address:
  // one sheet instance is reused for every profile, and a visitor's own tab
  // taps afterwards must not be undone when the account record refreshes.
  const appliedDefaultFor = useRef<string | null>(null);
  useEffect(() => {
    const destination = JSON.stringify([address, linkedPlaylistId, openPlans, theme]);
    if (!address || appliedDefaultFor.current === destination) return;
    appliedDefaultFor.current = destination;
    setActiveTab(startTab);
  }, [address, startTab, linkedPlaylistId, openPlans, theme]);

  // The header's Subscribe CTA lives one level up, so it asks for a tab rather
  // than owning one. Cleared immediately so a second press still works.
  useEffect(() => {
    if (!pendingTab) return;
    setActiveTab(pendingTab as ContentTab);
    onPendingTabConsumed?.();
  }, [pendingTab, onPendingTabConsumed]);

  // Sort, search and filter over this creator's channel — the same hook the
  // signed-in user's own profile uses, so the two surfaces stay identical.
  // Keyed on address: one sheet instance is reused for every profile opened,
  // so without that the last person's filters would carry over to the next.
  const [arrangeOpen, setArrangeOpen] = useState(false);
  const [selectOpen, setSelectOpen] = useState(false);
  const [savedOrder, setSavedOrder] = useState<boolean | null>(null);
  useEffect(() => { setSavedOrder(null); }, [address]);
  const customOrder = savedOrder ?? hasCustomOrder;
  const { toolbar, panel, contentQuery, homePostType } =
    useProfileContentFilters(activeTab, address, customOrder);
  const openArrange = useCallback(() => setArrangeOpen(true), []);
  const closeArrange = useCallback(() => setArrangeOpen(false), []);
  const openSelect = useCallback(() => setSelectOpen(true), []);
  const closeSelect = useCallback(() => setSelectOpen(false), []);
  const handleOrderSaved = useCallback((custom: boolean) => {
    setSavedOrder(custom);
    toolbar.onSortChange(custom ? "custom" : "newest");
  }, [toolbar]);

  const orderedItems = useMemo<ProfileTabItem<ContentTab>[]>(() => {
    const withCounts = BASE_TAB_ITEMS.map((item) => ({
      ...item,
      label: item.key === "playlists" ? t("profile.tabPlaylists") : item.key === "articles" ? t("profile.tabArticles") : item.label,
      count: (counts as Record<string, number | undefined>)[item.key] ?? (item.key === "fractions" || item.key === "collected" || !counts.loaded ? undefined : 0),
    }))
      // Owners can create their first playlist here.
      .filter((item) => (item.key !== "articles" && (item.key !== "playlists" || isOwnProfile)) || (item.count ?? 0) > 0)
      .filter((item) => !(subsHidden && item.key === "subscribers"))
      .filter((item) => item.key !== "collected" || isOwnProfile || showCollectedTab)
      // Fractions are shares of minted posts, bought and sold: not in the iPhone app (App Store 3.1.1).
      .filter((item) => !(IS_APP_STORE_BUILD && item.key === "fractions"));
    const home = withCounts.find((item) => item.key === "home")!;
    const rest = withCounts
      .filter((item) => item.key !== "home")
      .sort((a, b) => (b.count ?? 0) - (a.count ?? 0));
    // Dislikes: always on your own profile, on anyone else's only if they made it public. Last, unsorted.
    const dislikes: ProfileTabItem<ContentTab>[] = isOwnProfile || showDislikesTab
      ? [{ key: "dislikes", label: t("profile.tabDislikes"), icon: "ThumbsDown", count: dislikesCount }]
      : [];
    const likes: ProfileTabItem<ContentTab>[] = isOwnProfile || showLikesTab
      ? [{ key: "likes", label: t("profile.tabLikes"), icon: "Heart", count: likesReceived ?? likesCount }]
      : [];
    return [home, ...rest, ...likes, ...dislikes];
  }, [counts, t, isOwnProfile, showDislikesTab, dislikesCount, showLikesTab, showCollectedTab, likesCount, likesReceived, subsHidden]);
  const settling = !counts.settled;
  const tabItems = useSteadyTabs(orderedItems, !settling, address);

  // A timer can land in the middle of the first fling. On Android only
  // mount a tab when selected, then retain it for the same fast return.
  useEffect(() => {
    if (Platform.OS === "android") return;
    if (!isFullScreen || !canViewContent) return;
    const timer = setTimeout(() => {
      const next = tabItems
        .filter((item) => item.key !== activeTab && item.key !== "dislikes" && item.key !== "likes" && (item.count ?? 0) > 0)
        .slice(0, PRERENDERED_TABS)
        .map((item) => item.key);
      setKeptTabs((kept) => {
        if (kept.address !== address) return kept;
        const missing = next.filter((tab) => !kept.tabs.includes(tab));
        if (!missing.length) return kept;
        return { address, tabs: [...missing, ...kept.tabs].slice(-MAX_KEPT_TABS) };
      });
    }, PRERENDER_DELAY_MS);
    return () => clearTimeout(timer);
  }, [address, isFullScreen, canViewContent, tabItems, activeTab]);

  // Track scroll offset for the sticky bar

  // Mirrors of the state above, read and written from the UI thread inside the
  // worklet below. React state can't be read there, and a plain ref written
  // from the UI thread wouldn't be visible to JS reliably.
  const headerHeightShared = useSharedValue(0);
  const stickyVisibleShared = useSharedValue(false);
  // Preserve header geometry while removing its offscreen masks from drawing.
  const expandedHeaderStyle = useAnimatedStyle(() => ({ opacity: stickyVisibleShared.value ? 0 : 1 }));
  const isFullScreenShared = useSharedValue(isFullScreen);
  // Where each kept tab was left, written by the scroll worklet. A tab opened
  // for the first time starts at the top; one kept from earlier comes back at
  // its own offset, and the pinned bar follows whichever is on screen.
  const activeTabShared = useSharedValue<string>(activeTab);
  const tabOffsets = useSharedValue<Record<string, number>>({});
  useEffect(() => {
    tabOffsets.value = {};
  }, [address, tabOffsets]);
  useEffect(() => {
    activeTabShared.value = activeTab;
    runOnUI((tab: string) => {
      'worklet';
      const y = tabOffsets.value[tab] ?? 0;
      if (profileScrollY) profileScrollY.value = y;
      const threshold = headerHeightShared.value;
      const stuck = threshold > 0 && y >= threshold + PROFILE_TABS_TOP_GAP - 4;
      if (profileTabsPinned) profileTabsPinned.value = stuck;
      if (profileTabsNear) profileTabsNear.value = threshold > 0 && y >= threshold + PROFILE_TABS_TOP_GAP - PROFILE_BAR_HEIGHT;
      stickyVisibleShared.value = stuck;
    })(activeTab);
  }, [activeTab, address, activeTabShared, tabOffsets, profileScrollY, profileTabsPinned, profileTabsNear, headerHeightShared, stickyVisibleShared]);
  useEffect(() => {
    isFullScreenShared.value = isFullScreen;
  }, [isFullScreen, isFullScreenShared]);

  // The Subs tab's plans, read when it is first opened. Kept with whose they
  // are: one sheet is reused for every profile.
  const [loadedPlans, setLoadedPlans] = useState<{ address: string; plans: SubscriptionPlan[]; failed: boolean } | null>(null);
  const plansRead = loadedPlans?.address === address ? loadedPlans : null;
  useEffect(() => {
    if (plansRead || activeTab !== "subscribers" || !address) return;
    let stale = false;
    getPlans(address)
      .then((plans) => { if (!stale) setLoadedPlans({ address, plans, failed: false }); })
      .catch(() => { if (!stale) setLoadedPlans({ address, plans: [], failed: true }); });
    return () => { stale = true; };
  }, [activeTab, plansRead, address]);

  // Reset sticky state when switching between fullscreen and collapsed
  useEffect(() => {
    if (!isFullScreen) {
      stickyVisibleShared.value = false;
    }
  }, [isFullScreen, stickyVisibleShared]);

  // When collapsed, constrain height; fullscreen fills available space
  const listHeight = useMemo(() => {
    if (isFullScreen) return undefined;
    const winH = Dimensions.get("window").height;
    return Math.min(560, Math.max(360, Math.round(winH * 0.55)));
  }, [isFullScreen]);

  // Custom fetcher that uses the /feed endpoint
  const scrollToTop = useCallback(() => {
    listRefFor(activeTab).current?.scrollToOffset({ offset: 0, animated: true });
  }, [activeTab, listRefFor]);

  useEffect(() => {
    registerScrollToTop(scrollToTop);
    return () => {
      registerScrollToTop(null);
    };
  }, [registerScrollToTop, scrollToTop]);

  // The viewer must open above the dismissed profile sheet.
  const beforeImagePress = useCallback(() => {
    hideUserProfile();
    onClose();
  }, [hideUserProfile, onClose]);

  // Measure profile header height to know when to show sticky bar
  const handleHeaderLayout = useCallback((e: LayoutChangeEvent) => {
    // A kept tab's copy of the header measures 0 while that tab is hidden.
    const height = e.nativeEvent.layout.height;
    if (height > 0) {
      headerHeightShared.value = height;
      setHeaderH(Math.round(height));
    }
  }, [headerHeightShared]);

  // Sticky bar + back-to-top, entirely on the UI thread. This used to be a
  // plain JS onScroll: every one of the profile's lists (Posts, Home, the
  // subscribers list, the image grid) crossed the bridge on every scroll
  // event, at any scroll speed, to run two threshold comparisons that only
  // ever changed state a few times per scroll. `onScroll` (the prop from
  // UserProfileBottomSheet) has always been a no-op stub — there is nothing
  // real to forward here, so this drops the per-frame JS hop entirely rather
  // than paying it to call a function that does nothing.
  const { drive: driveTabBar } = useTabBarScrollHide();
  const driveProfile = useCallback((tab: string, y: number) => {
    'worklet';
    if (!isFullScreenShared.value || tab !== activeTabShared.value) return;

    if (profileScrollY) profileScrollY.value = y;
    if (tabOffsets.value[tab] !== y) {
      tabOffsets.modify((offsets) => {
        'worklet';
        (offsets as Record<string, number>)[tab] = y;
        return offsets;
      });
    }
    // Bottom nav hides on scroll down and returns on scroll up, as on home.
    driveTabBar(y);

    const threshold = headerHeightShared.value;
    if (threshold > 0) {
      const shouldStick = y >= threshold + PROFILE_TABS_TOP_GAP - 4;
      if (profileTabsPinned) profileTabsPinned.value = shouldStick;
      if (profileTabsNear) {
        const near = y >= threshold + PROFILE_TABS_TOP_GAP - PROFILE_BAR_HEIGHT;
        if (near !== profileTabsNear.value) profileTabsNear.value = near;
      }
      if (shouldStick !== stickyVisibleShared.value) {
        stickyVisibleShared.value = shouldStick;
      }
    }
  }, [activeTabShared, driveTabBar, headerHeightShared, isFullScreenShared, profileScrollY, profileTabsPinned, profileTabsNear, stickyVisibleShared, tabOffsets]);
  const privateProfileScroll = useAnimatedScrollHandler({
    onScroll: (event) => driveProfile(activeTabShared.value, event.contentOffset.y),
  });

  // Underline indicator for tabs
  // Tab change: the pane and the pinned bar are brought in line with that
  // tab's own offset by the effect on activeTab above.
  // The header stays where it is on a switch: above the pinned bar the new tab
  // opens at the same height; once the bar is pinned it stays pinned and the
  // new tab starts right under it (or where it was left, if further down).
  // The spot is handed to the tab's list before it shows (profilePaneScroll),
  // so it is drawn there from its first frame.
  const [headerH, setHeaderH] = useState(0);
  const [restores, setRestores] = useState<Record<string, { y: number; seq: number }>>({});
  useEffect(() => { setRestores({}); }, [address]);
  const handleTabChange = useCallback(
    (tab: ContentTab) => {
      if (tab === activeTab) return;
      if (isFullScreen) {
        // Read and written on the UI thread in one go, so the new tab's lists
        // see the spot as they mount (a plain .value write lands later).
        const placed = runOnUISync((from: string, to: string) => {
          'worklet';
          const offsets = tabOffsets.value;
          const pinAt = headerHeightShared.value > 0 ? headerHeightShared.value + PROFILE_TABS_TOP_GAP : 0;
          const current = offsets[from] ?? 0;
          const y = profileTabTarget(current, offsets[to], pinAt);
          tabOffsets.value = { ...offsets, [to]: y };
          activeTabShared.value = to;
          return { y, pinAt, current };
        }, activeTab, tab);
        noteProfileTabSwitch({ own: false, from: activeTab, to: tab, ...placed });
        setRestores((prev) => ({ ...prev, [tab]: { y: placed.y, seq: (prev[tab]?.seq ?? 0) + 1 } }));
      }
      setActiveTab(tab);
    },
    [activeTab, isFullScreen, tabOffsets, headerHeightShared, activeTabShared],
  );
  // Read through the hook: this component is memoised, so it has to hear of a
  // window size change itself instead of through its parent's render.
  const { height: windowHeight } = useWindowDimensions();
  const paneMinHeight = isFullScreen && headerH > 0 ? headerH + PROFILE_TABS_TOP_GAP + windowHeight : 0;
  const paneScroll = useProfilePaneScrolls((key) => tabOffsets.value[key] ?? 0, restores, paneMinHeight);

  // Someone else's empty tab says so instead of opening a blank page.
  const handleEmptyTab = useCallback((item: ProfileTabItem<ContentTab>) => {
    toastError(null, t("profile.tabEmptyToast", { tab: inSentence(item.label, i18n.language), defaultValue: "No {{tab}} here yet" }));
  }, [t, i18n.language]);
  const onEmptyTab = isOwnProfile ? undefined : handleEmptyTab;

  // Clean underline tab bar — horizontally scrollable so all content tabs fit.
  const TabBar = useMemo(
    () => (
      <ProfileTabBar
        items={tabItems}
        activeKey={activeTab}
        onChange={handleTabChange}
        onEmptyPress={onEmptyTab}
        railSelection={railSelection}
        settling={settling}
      />
    ),
    [activeTab, handleTabChange, tabItems, onEmptyTab, settling],
  );

  // Empty state for Reposts tab
  // Private/blocked account message component
  const PrivateAccountMessage = useMemo(() => {
    if (canViewContent) return null;

    // Blocked state takes precedence over private
    // Minimal: the icon sits bare on black — no tinted tile around it.
    const iconBox = isMinimal ? "p-5 mb-5" : "bg-theme-neutrals-800/50 rounded-2xl p-5 mb-5";

    if (isBlocked) {
      return (
        <View className="flex-1 items-center justify-center px-6 py-12">
          <View className={iconBox}>
            <Icon name="Ban" size={40} color={palette.colors.neutrals[500]} />
          </View>
          {!youBlocked && (
            <Text className="text-white text-lg font-bold text-center mb-2">
              {t("follow.contentUnavailable")}
            </Text>
          )}
          <Text className="text-gray-400 text-center text-sm leading-5 mb-5">
            {youBlocked
              ? t("follow.youBlockedBody")
              : t("follow.restrictedBody")}
          </Text>
        </View>
      );
    }

    return (
      <View className="flex-1 items-center justify-center px-6 py-12">
        <View className={iconBox}>
          <Icon name="Lock" size={40} color={palette.colors.neutrals[500]} />
        </View>
        <Text className="text-white text-lg font-bold text-center mb-2">
          {t("follow.privateTitle")}
        </Text>
        <Text className="text-gray-400 text-center text-sm leading-5 mb-5">
          {isFollowRequestPending
            ? t("follow.requestPendingBody")
            : t("follow.followToSeePosts")}
        </Text>
        {!isFollowRequestPending && onFollow && (
          <AccentButtonGradient>
            <TouchableOpacity
              onPress={onFollow}
              className="bg-transparent px-8 py-3 rounded-xl"
              activeOpacity={0.8}
            >
              <Text className="text-white font-semibold text-sm">{t("follow.follow")}</Text>
            </TouchableOpacity>
          </AccentButtonGradient>
        )}
      </View>
    );
  }, [
    canViewContent,
    isFollowRequestPending,
    onFollow,
    isBlocked,
    youBlocked,
    blockedYou,
    isMinimal,
  ]);

  /**
   * Sort / search / filter, on the tabs actually served by this creator's feed
   * query. Fullscreen only: collapsed, the sheet is a fixed 360–560pt preview,
   * and a 420pt filter panel inside it would be taller than the sheet. The
   * state survives the collapse, so expanding again brings it back.
   */
  // The toolbar row belongs to the tabs it serves, in each of those tabs' own
  // header, built once. It used to follow the active tab in a header every
  // tab shared, so switching between a content tab and Posts, Fractions,
  // Subs or Audio added or removed the row in every mounted tab at the tap:
  // the list under the tab bar jumped by a row and each header laid out again.
  const revealSearch = useCallback((distance: number) => {
    const tab = activeTabShared.value as ContentTab;
    const list = listRefFor(tab).current;
    if (!list) return undefined;
    const start = tabOffsets.value[tab] ?? 0;
    const target = start + distance;
    list.scrollToOffset({ offset: target, animated: true });
    return () => {
      // Keep any scrolling the reader did while looking through results.
      if (activeTabShared.value !== tab || listRefFor(tab).current !== list) return;
      if (Math.abs((tabOffsets.value[tab] ?? 0) - target) > 2) return;
      list.scrollToOffset({ offset: start, animated: true });
    };
  }, [activeTabShared, listRefFor, tabOffsets]);
  const ContentToolbar = useMemo(() => {
    if (!isFullScreen) return null;
    return <ProfileContentToolbar {...toolbar} revealSearch={revealSearch} showViewToggle onArrange={isOwnProfile && address ? openArrange : undefined} onSelect={isOwnProfile && address ? openSelect : undefined} />;
  }, [isFullScreen, toolbar, revealSearch, isOwnProfile, address, openArrange, openSelect]);
  const ContentToolbarSheets = isFullScreen && CONTENT_BACKED_TABS.includes(activeTab) ? (
    <>
      <ProfileFilterDrawer {...panel} onClose={toolbar.onFiltersClose} />
      {arrangeOpen && !!address && (
        <ProfileArrangeSheet visible onClose={closeArrange} address={address} hasCustomOrder={customOrder} onSaved={handleOrderSaved} />
      )}
      {selectOpen && !!address && <ProfileSelectSheet visible onClose={closeSelect} address={address} />}
    </>
  ) : null;

  // Simple white activity indicator for loading state (preserves header visibility)
  // Fullscreen list header: profile header + optional Edit Profile + tab bar inside FlatList
  const plainListHeader = useMemo(() => {
    if (!profileHeader) return undefined;
    return (
      <View>
        <Animated.View style={expandedHeaderStyle} onLayout={handleHeaderLayout}>{profileHeader}</Animated.View>
        {TabBar}
      </View>
    );
  }, [profileHeader, handleHeaderLayout, TabBar, expandedHeaderStyle]);
  const contentListHeader = useMemo(() => {
    if (!profileHeader) return undefined;
    return (
      <View>
        <Animated.View style={expandedHeaderStyle} onLayout={handleHeaderLayout}>{profileHeader}</Animated.View>
        {TabBar}
        {ContentToolbar}
      </View>
    );
  }, [profileHeader, handleHeaderLayout, TabBar, ContentToolbar, expandedHeaderStyle]);
  const homeListHeader = useMemo(() => {
    if (!profileHeader) return undefined;
    return (
      <View>
        <Animated.View style={expandedHeaderStyle} onLayout={handleHeaderLayout}>{profileHeader}</Animated.View>
        {TabBar}
        {ContentToolbar}
        {showBooks ? <ProfileBooksRow address={address} /> : null}
      </View>
    );
  }, [profileHeader, handleHeaderLayout, TabBar, ContentToolbar, expandedHeaderStyle, address, showBooks]);

  if (!address) return null;

  // Keep the pinned tabs outside the native clipping layer so their elevation
  // can place them above the joined Back plate, as on the own-profile screen.
  const renderScrollViewport = (content: React.ReactNode) =>
    isFullScreen && profileScrollY && profileActionsBottom ? (
      <ProfileScrollViewport scrollY={profileScrollY} actionsBottom={profileActionsBottom} tabsPinned={profileTabsPinned}>
        {content}
      </ProfileScrollViewport>
    ) : content;

  // Private account: show header + message, no feed
  if (!canViewContent) {
    return (
      <View style={isFullScreen ? { flex: 1 } : { height: listHeight }}>
        {renderScrollViewport(
          <Animated.ScrollView onScroll={privateProfileScroll} scrollEventThrottle={16} showsVerticalScrollIndicator={false}>
            {isFullScreen && profileHeader}
            {PrivateAccountMessage}
          </Animated.ScrollView>,
        )}
      </View>
    );
  }

  /*
   * Single InfiniteFeed instance for Posts — always mounted so data survives
   * collapsed ↔ fullscreen transitions (no skeleton flash).
   *
   * Fullscreen: profileHeader + TabBar flow inside the FlatList header
   *             so the whole page scrolls as one (Twitter-like).
   * Collapsed:  no list header; posts shown in a compact fixed-height area.
   *
   * Replies & Reposts tabs show placeholder empty states.
   */
  // Content for one tab. Only tabs already opened are mounted (see keptTabs),
  // and every one but the active tab sits in a hidden ProfilePane: off screen,
  // effects (players, viewability, view tracking) stopped, state kept.
  const renderTabContent = (tab: ContentTab, { onAnimatedScroll: scrollHandler }: ProfilePaneScrollHandlers) => {
    const mt = isFullScreen ? 0 : 4;
    const fullScreenListHeader = CONTENT_BACKED_TABS.includes(tab) ? contentListHeader : plainListHeader;
    switch (tab) {
      case "home":
        return (
          <View style={{ flex: 1, marginTop: mt }}>
            <FeedRoute
              listRef={listRefFor(tab)}
              address={address}
              onScroll={scrollHandler}
              scrollEnabled={scrollEnabled}
              listHeader={isFullScreen ? homeListHeader : undefined}
              onBeforeNavigate={onClose}
              postType={homePostType}
              hasCustomOrder={customOrder}
              onOrderSaved={handleOrderSaved}
              {...contentQuery}
            />
          </View>
        );
      case "posts":
        return (
          <View style={{ flex: 1, marginTop: mt }}>
            <PostsRoute
              listRef={listRefFor(tab)}
              address={address}
              onScroll={scrollHandler}
              scrollEnabled={scrollEnabled}
              listHeader={isFullScreen ? fullScreenListHeader : undefined}
              onBeforeNavigate={onClose}
              showReplies={isOwnProfile || showReplies}
            />
          </View>
        );
      case "images":
        return (
          <View style={{ flex: 1, marginTop: mt }}>
            <ImagesRoute
              address={address}
              listRef={listRefFor(tab)}
              onBeforeNavigate={onClose}
              onBeforeImagePress={beforeImagePress}
              scrollEnabled={scrollEnabled}
              onScroll={scrollHandler}
              listHeader={isFullScreen ? fullScreenListHeader : undefined}
              {...contentQuery}
            />
          </View>
        );
      case "subscribers":
        return (
          <View style={{ flex: 1, marginTop: mt }}>
            <PaneAnimatedFlatList
              ref={listRefFor(tab)}
              ListHeaderComponent={isFullScreen ? fullScreenListHeader : undefined}
              data={plansRead?.plans}
              keyExtractor={planKey}
              renderItem={renderPlan}
              ListEmptyComponent={!plansRead ? <View style={PLAN_ROW_STYLE}><PlansLoading /></View>
                : plansRead.failed ? <ProfileTabError onRetry={() => setLoadedPlans(null)} />
                : <ProfileEmptyState kind="subscribers" title={t("profile.noPlans")} subtitle={t("profile.noPlansSub")} />}
              scrollEnabled={scrollEnabled}
              onScroll={scrollHandler}
              scrollEventThrottle={16}
              contentContainerStyle={isFullScreen ? LIST_CONTENT_STYLE : LIST_CONTENT_STYLE_COLLAPSED}
              showsVerticalScrollIndicator={false}
            />
          </View>
        );
      case "videos":
        return (
          <View style={{ flex: 1, marginTop: mt }}>
            <VideosRoute listRef={listRefFor(tab)} address={address} onBeforeNavigate={onClose} onScroll={scrollHandler} listHeader={isFullScreen ? fullScreenListHeader : undefined} {...contentQuery} />
          </View>
        );
      case "songs":
        return (
          <View style={{ flex: 1, marginTop: mt }}>
            <ProfileFeedTypeRoute
              listRef={listRefFor(tab)}
              onScroll={scrollHandler}
              listHeader={isFullScreen ? fullScreenListHeader : undefined}
              address={address}
              postType="feed-audio"
              onBeforeNavigate={onClose}
            />
          </View>
        );
      case "articles":
        return (
          <View style={{ flex: 1, marginTop: mt }}>
            <ProfileFeedTypeRoute
              listRef={listRefFor(tab)}
              onScroll={scrollHandler}
              listHeader={isFullScreen ? fullScreenListHeader : undefined}
              address={address}
              postType="article"
              emptyKind="posts"
              emptyTitle={t("profile.articlesEmptyTitle")}
              onBeforeNavigate={onClose}
            />
          </View>
        );
      case "live":
        return (
          <View style={{ flex: 1, marginTop: mt }}>
            <LivestreamsRoute listRef={listRefFor(tab)} address={address} onBeforeNavigate={onClose} onScroll={scrollHandler} listHeader={isFullScreen ? fullScreenListHeader : undefined} />
          </View>
        );
      case "collected":
        return (
          <View style={{ flex: 1, marginTop: mt }}>
            <CollectedRoute address={address} isOwnProfile={isOwnProfile} onScroll={scrollHandler} listHeader={isFullScreen ? fullScreenListHeader : undefined} />
          </View>
        );
      case "fractions":
        return (
          <View style={{ flex: 1, marginTop: mt }}>
            <FractionsRoute listRef={listRefFor(tab)} address={address} isOwnProfile={isOwnProfile} profileName={pinnedIdentity?.handle ? `@${pinnedIdentity.handle.replace(/^@/, "")}` : undefined} onScroll={scrollHandler} listHeader={isFullScreen ? fullScreenListHeader : undefined} />
          </View>
        );
      case "pinned":
        return (
          <View style={{ flex: 1, marginTop: mt }}>
            <PinnedRoute listRef={listRefFor(tab)} address={address} onBeforeNavigate={onClose} onScroll={scrollHandler} listHeader={isFullScreen ? fullScreenListHeader : undefined} />
          </View>
        );
      case "likes":
        return (
          <View style={{ flex: 1, marginTop: mt }}>
            <DislikesRoute kind="likes" listRef={listRefFor(tab)} address={address} isOwnProfile={isOwnProfile} onBeforeNavigate={onClose} onScroll={scrollHandler} listHeader={isFullScreen ? fullScreenListHeader : undefined} />
          </View>
        );
      case "dislikes":
        return (
          <View style={{ flex: 1, marginTop: mt }}>
            <DislikesRoute listRef={listRefFor(tab)} address={address} isOwnProfile={isOwnProfile} onBeforeNavigate={onClose} onScroll={scrollHandler} listHeader={isFullScreen ? fullScreenListHeader : undefined} />
          </View>
        );
      case "playlists":
        return (
          <View style={{ flex: 1, marginTop: mt }}>
            <PlaylistsRoute key={linkedPlaylistId ?? "grid"} initialPlaylistId={linkedPlaylistId} listRef={listRefFor(tab)} address={address} isOwnProfile={isOwnProfile} onBeforeNavigate={onClose} onScroll={scrollHandler} listHeader={isFullScreen ? fullScreenListHeader : undefined} />
          </View>
        );
      default:
        return null;
    }
  };

  return (
    <View
      style={isFullScreen ? { flex: 1 } : { height: listHeight, marginTop: 16 }}
    >
      {!isFullScreen && TabBar}
      {renderScrollViewport(paneTabs.map((tab) => (
        <ProfilePane key={`${address}:${tab}`} active={tab === activeTab} shown={tab === shownTab} tab={tab} onArt={onArt} scroll={isFullScreen ? paneScroll(tab) : null} onScrollY={driveProfile}>
          {(handlers) => renderTabContent(tab, handlers)}
        </ProfilePane>
      )))}
      {ContentToolbarSheets}

      {isFullScreen && (
        <ProfileStickyOverlay pinned={stickyVisibleShared} height={PROFILE_BAR_HEIGHT}>
          <ProfilePinnedBar {...pinnedIdentity} onBackPress={onBack}>
            <ProfileTabBar items={tabItems} activeKey={activeTab} onChange={handleTabChange} onEmptyPress={onEmptyTab} railSelection={railSelection} settling={settling} pinned embedded />
          </ProfilePinnedBar>
        </ProfileStickyOverlay>
      )}
    </View>
  );
};

/**
 * Content tabs share the reader's account layout.
 *
 * Memoised: the page above re-renders for its own menus and sheets (the ⋮
 * menu, tip, report, block), and without this each of those taps first redrew
 * every kept tab's list and header.
 */
const UserProfileBottomContentTabs: React.FC<UserProfileBottomContentTabsProps> = memo((props) => {
  const me = useUser();
  const mine = (me?.walletAddress || me?.address || "").toLowerCase();
  const isOwn = !!mine && !!props.address && props.address.toLowerCase() === mine;
  const { theme } = useAppTheme();
  const scrollerView = useProfileViewState(props.address, "grid", isOwn ? "scroller:owner" : `scroller:${mine || "guest"}`);
  const profileView = useSaveProfileView(useProfileViewState(
    mine ? null : props.address,
    startingProfileView(isOwn ? getProfileViewDefault(me) : props.defaultView ?? "grid", getProfileViewReaderPref(me), isOwn),
  ), isOwn);
  return (
    <ProfileViewModeContext.Provider value={theme === "scroller" ? scrollerView : profileView}>
      <UserProfileBottomContentTabsInner {...props} />
    </ProfileViewModeContext.Provider>
  );
});
UserProfileBottomContentTabs.displayName = "UserProfileBottomContentTabs";

export default UserProfileBottomContentTabs;
