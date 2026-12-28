import CollapsingProfileHeader from './CollapsingProfileHeader';
import ProfileScrollViewport from './ProfileScrollViewport';
import { PROFILE_BAR_HEIGHT, PROFILE_TABS_TOP_GAP, useProfileCollapse } from './useProfileCollapse';
import { getCoverUrl, getDefaultBanner } from '../../libs/misc';
import ProfileStickyOverlay from "./ProfileStickyOverlay";
import ProfilePinnedBar from './ProfilePinnedBar';
import { ProfilePane, noteProfileTabSwitch, profileTabTarget, useProfilePaneScrolls, type ProfilePaneScrollHandlers } from './profilePaneScroll';
import { usePaneHandover } from './usePaneHandover';
import { runOnUISync } from 'react-native-worklets';
import { useTranslation as _useCopy } from 'react-i18next';
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Platform, View, useWindowDimensions } from "react-native";
import { useAuthActions } from "../../context/AuthContext";
import { ProfilePullFrame, useProfilePullRefresh } from "./ProfilePullRefresh";
import Animated, { runOnUI, useSharedValue, useAnimatedStyle } from "react-native-reanimated";
import { useTranslation } from "react-i18next";

import ProfileHeader from "./ProfileHeader";
import { ProfilePostBgArtContext, ProfilePostBgContext, useResolvedPostBg } from "./PostBackground";
import { getAvatarUrl } from "../../libs/misc";
import { ProfileArticleTileContext, useResolvedArticleTile } from "./ArticleTile";
import type { IconName } from "../ui/Icon";
import PinnedCommunities from "../Communities/PinnedCommunities";
import FeedRoute from "./FeedRoute";
import ImagesRoute from "./ImagesRoute";
import VideosRoute from "./VideosRoute";
import LivestreamsRoute from "./LivestreamsRoute";
import ProfileFeedTypeRoute from "./ProfileFeedTypeRoute";
import PostsRoute from "./PostsRoute";
import SubscribersRoute from "./SubscribersRoute";
import PinnedRoute from "./PinnedRoute";
import PlaylistsRoute from "./PlaylistsRoute";
import DislikesRoute from "./DislikesRoute";
import FractionsRoute from "./FractionsRoute";
import CollectedRoute from "./CollectedRoute";
import { useCollectedNfts } from "../../hooks/useCollectedNfts";
import { isSpamNft } from "../../services/nft-market.service";
import OwnerDraftsRoute from "./OwnerDraftsRoute";
import OwnerScheduledRoute from "./OwnerScheduledRoute";
import { useQuery } from "@tanstack/react-query";
import { useDrafts } from "../../hooks/useDrafts";
import { getMyScheduledPosts } from "../../services/scheduled.service";
import ProfileTabBar, { type ProfileTabItem } from "./ProfileTabBar";
import ProfileContentToolbar from "./ProfileContentToolbar";
import { ProfileSongProvider } from "./ProfileSongRow";
import ProfileBooksRow from "../Books/ProfileBooksRow";
import { booksRowShown } from "../../libs/profile-cards";
import ProfileArrangeSheet from "./ProfileArrangeSheet";
import ProfileSelectSheet from "./ProfileSelectSheet";
import ProfileFilterDrawer from "./ProfileFilterDrawer";
import {
  CONTENT_BACKED_TABS,
  useProfileContentFilters,
} from "./useProfileContentFilters";
import { useUser } from "../../context/AuthContext";
import { useProfileContentCounts, useSteadyTabs } from "./useProfileContentCounts";
import { likesReceivedOf, useProfileDislikesCount, useProfileLikesCount } from "./useProfileDislikesCount";
import { useTabBarScrollHide } from "../../hooks/useTabBarScrollHide";
import { getDefaultProfileTab } from "../../libs/profile-default-tab";
import { ProfileViewModeContext, getProfileViewDefault, useProfileViewState } from "../../libs/profileViewMode";
import { useAppTheme } from "../../context/ThemeContext";
import { useSaveProfileView } from "../../hooks/useSaveProfileView";

type ProfileRoute = { key: string; title: string; icon: IconName };

/** Opened tabs kept mounted (hidden), the active one included. */
const MAX_KEPT_TABS = 4;
/** Busiest other tabs built in the background once the profile settles. */
const PRERENDERED_TABS = 2;
const PRERENDER_DELAY_MS = 1200;

const ProfileTabs = ({ canGoBack, onBackPress, openTab }: { canGoBack: boolean; onBackPress: () => void; openTab?: string }) => {
  const { t: _copy } = _useCopy();
  const user = useUser() as any;
  const { t } = useTranslation();
  const address = useMemo(
    () => user?.walletAddress || user?.address || undefined,
    [user],
  );
  // Your toolbar choice also sets the public default for your profile.
  const { theme } = useAppTheme();
  const savedView = useSaveProfileView(useProfileViewState(null, getProfileViewDefault(user)), true);
  const scrollerView = useProfileViewState(address, "grid", "scroller:owner");
  const profileView = theme === "scroller" ? scrollerView : savedView;
  // Your text-post backdrop on your own tiles (customs.postBg).
  const postBg = useResolvedPostBg(address, user?.customs);
  const rawArt = user?.avatarImageUrl ? getAvatarUrl(user.avatarImageUrl, 96) : "";
  const postBgArt = /^https?:/.test(rawArt) ? rawArt : null;
  const articleTile = useResolvedArticleTile(address, user?.customs);
  const counts = useProfileContentCounts(address);
  const dislikesCount = useProfileDislikesCount(address, true);
  const likesCount = useProfileLikesCount(address, true);
  // Owner-only tab counts; the same draft store and Planned query the tabs read.
  const { drafts: myDrafts, loading: draftsLoading } = useDrafts(address);
  const scheduledQuery = useQuery({
    queryKey: ["planned-posts", (address || "").toLowerCase()],
    queryFn: getMyScheduledPosts,
    enabled: !!address,
    staleTime: 15_000,
  });
  const draftsCount = draftsLoading ? undefined : myDrafts.length;
  const scheduledCount = scheduledQuery.data ? scheduledQuery.data.length : undefined;
  const collapse = useProfileCollapse(address);
  // Pull down at the top to reload your header, counts and every tab's posts.
  const { refreshUser } = useAuthActions();
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const pull = useProfilePullRefresh(!!address, collapse.scrollY, refreshUser);
  const pullCover = user?.coverImageUrl ? { uri: getCoverUrl(user.coverImageUrl, windowWidth) } : getDefaultBanner(address || '');
  const profileScrollY = collapse.scrollY;
  const headerHeight = useSharedValue(0);
  const tabsStuck = collapse.tabsPinned;
  const tabsNear = collapse.tabsNear;
  // Keep the header's layout for scroll position, but stop drawing its masked
  // artwork once the joined navigation fully covers it.
  const expandedHeaderStyle = useAnimatedStyle(() => ({ opacity: tabsStuck.value ? 0 : 1 }));
  const ownDefaultTab = theme === "scroller" ? "home" : getDefaultProfileTab(user);
  const [activeKey, setActiveKey] = useState<string>(ownDefaultTab);
  // Read when the tab is opened, like the grid it fills; until then no number, never a wrong 0.
  const collected = useCollectedNfts(address, activeKey === "collected");
  const collectedCount = collected.data ? collected.items.filter((item) => !isSpamNft(item)).length : undefined;
  const railSelection = useRef<{ key: string; x: number } | null>(null);
  // Your own profile opens on the tab you picked for visitors, so you see it
  // the way they do. Re-applied only when the account or the choice changes,
  // so tapping other tabs afterwards sticks.
  const appliedDefaultFor = useRef<string | null>(null);
  useEffect(() => {
    const key = `${address}|${ownDefaultTab}`;
    if (!address || appliedDefaultFor.current === key) return;
    appliedDefaultFor.current = key;
    setActiveKey(ownDefaultTab);
  }, [address, ownDefaultTab]);
  // Opened from a notification that names a tab: land on it once.
  useEffect(() => {
    if (openTab && address) setActiveKey(openTab);
  }, [openTab, address]);
  // Opened tabs stay mounted but hidden (most recent last), so going back to
  // one is instant and lands where it was left. tabOffsets remembers where.
  // Starts with the opening tab already kept, so the effect below has nothing
  // to change on mount and the profile is not rendered a second time for it.
  const [keptKeys, setKeptKeys] = useState<{ address?: string; keys: string[] }>(() => ({ address, keys: [activeKey] }));
  useEffect(() => {
    setKeptKeys((kept) => {
      const keys = kept.address === address ? kept.keys : [];
      if (kept.address === address && keys[keys.length - 1] === activeKey) return kept;
      return { address, keys: [...keys.filter((key) => key !== activeKey), activeKey].slice(-MAX_KEPT_TABS) };
    });
  }, [activeKey, address]);
  const paneKeys = keptKeys.address === address
    ? keptKeys.keys.includes(activeKey) ? keptKeys.keys : [...keptKeys.keys, activeKey]
    : [activeKey];
  const { shown: shownKey, onArt } = usePaneHandover(address, activeKey, paneKeys);
  const activeKeyShared = useSharedValue(activeKey);
  const tabOffsets = useSharedValue<Record<string, number>>({});
  useEffect(() => {
    tabOffsets.value = {};
  }, [address, tabOffsets]);
  const { drive } = useTabBarScrollHide();
  const driveProfile = useCallback((key: string, y: number) => {
    'worklet';
    if (key !== activeKeyShared.value) return;
    drive(y);
    profileScrollY.value = y;
    if (tabOffsets.value[key] !== y) {
      tabOffsets.modify((offsets) => {
        'worklet';
        (offsets as Record<string, number>)[key] = y;
        return offsets;
      });
    }
    const stuck = headerHeight.value > 0 && y >= headerHeight.value + PROFILE_TABS_TOP_GAP - 4;
    if (stuck !== tabsStuck.value) {
      tabsStuck.value = stuck;
    }
    const near = headerHeight.value > 0 && y >= headerHeight.value + PROFILE_TABS_TOP_GAP - PROFILE_BAR_HEIGHT;
    if (near !== tabsNear.value) tabsNear.value = near;
  }, [drive, profileScrollY, headerHeight, tabsStuck, tabsNear, activeKeyShared, tabOffsets]);
  // Sort, search and filter over this creator's own posts — all server-side,
  // and shared with the other-user profile sheet so the two never drift.
  // The creator's own order of posts. Saving in the arrange sheet flips this
  // at once; the account record catches up on its next refresh.
  const [arrangeOpen, setArrangeOpen] = useState(false);
  const [selectOpen, setSelectOpen] = useState(false);
  const [savedOrder, setSavedOrder] = useState<boolean | null>(null);
  const hasCustomOrder = savedOrder ?? !!user?.profileOrderAt;
  const { toolbar, panel, contentQuery, homePostType } =
    useProfileContentFilters(activeKey, address, hasCustomOrder);
  const openArrange = useCallback(() => setArrangeOpen(true), []);
  const closeArrange = useCallback(() => setArrangeOpen(false), []);
  const openSelect = useCallback(() => setSelectOpen(true), []);
  const closeSelect = useCallback(() => setSelectOpen(false), []);
  const handleOrderSaved = useCallback((custom: boolean) => {
    setSavedOrder(custom);
    toolbar.onSortChange(custom ? "custom" : "newest");
  }, [toolbar]);

  // Keep the same information architecture as web: All stays first and the
  // remaining tabs are ordered by their content count.
  const routes = useMemo<ProfileRoute[]>(() => {
    const home: ProfileRoute = {
      key: "home",
      title: t("profile.tabHome", "All"),
      icon: "House",
    };
    const rest: ProfileRoute[] = [
      { key: "posts", title: t("profile.tabPosts", "Posts"), icon: "MessageSquare" },
      { key: "images", title: t("profile.tabImages", "Images"), icon: "Image" },
      { key: "videos", title: t("profile.tabVideos", "Videos"), icon: "Film" },
      { key: "subscribers", title: t("profile.tabSubscribers", "Subs"), icon: "Star" },
      { key: "songs", title: t("profile.tabAudio", "Audio"), icon: "Play" },
      { key: "live", title: t("profile.tabLive", "Live"), icon: "Radio" },
      { key: "fractions", title: _copy("cards.tab", { defaultValue: "Cards" }), icon: "ChartPie" },
      { key: "pinned", title: t("profile.tabPinned", "Pinned"), icon: "Pin" },
      { key: "collected", title: _copy("collected.tab", { defaultValue: "Collected" }), icon: "Gem" },
      { key: "playlists", title: t("profile.tabPlaylists"), icon: "ListVideo" },
    ];
    // Articles too: the tab shows once there is a published article.
    if ((counts.articles ?? 0) > 0) {
      rest.push({ key: "articles", title: t("profile.tabArticles"), icon: "Blog" });
    }
    rest.sort(
      (a, b) =>
        ((counts as Record<string, number | undefined>)[b.key] ?? 0) -
        ((counts as Record<string, number | undefined>)[a.key] ?? 0),
    );
    // Your own Likes and Dislikes are always here, last: they are what you reacted to, not what you made.
    // Drafts and Scheduled after them: what you have not posted yet. This
    // screen is only ever your own profile, so nobody else sees these tabs.
    return [
      home,
      ...rest,
      { key: "likes", title: t("profile.tabLikes"), icon: "Heart" },
      { key: "dislikes", title: t("profile.tabDislikes"), icon: "ThumbsDown" },
      { key: "drafts", title: t("profile.tabDrafts", { defaultValue: "Drafts" }), icon: "Pencil" },
      { key: "scheduled", title: t("profile.tabScheduled", { defaultValue: "Scheduled" }), icon: "Clock" },
    ];
  }, [counts, t, _copy]);

  const orderedItems = useMemo<ProfileTabItem[]>(
    () =>
      routes.map((route) => ({
        key: route.key,
        label: route.title,
        icon: route.icon,
        count: route.key === "collected" ? collectedCount : route.key === "drafts" ? draftsCount : route.key === "scheduled" ? scheduledCount : route.key === "dislikes" ? dislikesCount : route.key === "likes" ? likesReceivedOf(user) ?? likesCount : (counts as Record<string, number | undefined>)[route.key] ?? (route.key === "fractions" || !counts.loaded ? undefined : 0),
      })),
    [counts, routes, collectedCount, dislikesCount, likesCount, user, draftsCount, scheduledCount],
  );
  const settling = !counts.settled;
  const tabItems = useSteadyTabs(orderedItems, !settling, address);

  // A timer can land in the middle of the first fling. On Android only
  // mount a tab when selected, then retain it for the same fast return.
  useEffect(() => {
    if (Platform.OS === "android") return;
    const timer = setTimeout(() => {
      const next = tabItems
        .filter((item) => item.key !== activeKey && item.key !== "dislikes" && item.key !== "likes" && item.key !== "drafts" && item.key !== "scheduled" && (item.count ?? 0) > 0)
        .slice(0, PRERENDERED_TABS)
        .map((item) => item.key);
      setKeptKeys((kept) => {
        if (kept.address !== address) return kept;
        const missing = next.filter((key) => !kept.keys.includes(key));
        if (!missing.length) return kept;
        return { address, keys: [...missing, ...kept.keys].slice(-MAX_KEPT_TABS) };
      });
    }, PRERENDER_DELAY_MS);
    return () => clearTimeout(timer);
  }, [address, tabItems, activeKey]);

  // Switching tabs leaves the header where it is: while it is in view the
  // new tab opens at the same height; once the bar is pinned it stays pinned
  // and the new tab starts just under it (or where it was left, if lower).
  // The spot is set before the tab shows, in the same update (profilePaneScroll).
  const [headerH, setHeaderH] = useState(0);
  const [restores, setRestores] = useState<Record<string, { y: number; seq: number }>>({});
  // Nothing to clear on mount: a new empty object there re-rendered the profile.
  useEffect(() => { setRestores((prev) => (Object.keys(prev).length ? {} : prev)); }, [address]);
  const handleTabChange = useCallback((key: string) => {
    if (key === activeKey) return;
    // Read and written on the UI thread in one go, so the new tab's lists see
    // the spot as they mount (a plain .value write from here lands later).
    const placed = runOnUISync((from: string, to: string) => {
      'worklet';
      const offsets = tabOffsets.value;
      const pinAt = headerHeight.value > 0 ? headerHeight.value + PROFILE_TABS_TOP_GAP : 0;
      const current = offsets[from] ?? profileScrollY.value;
      const y = profileTabTarget(current, offsets[to], pinAt);
      tabOffsets.value = { ...offsets, [to]: y };
      activeKeyShared.value = to;
      return { y, pinAt, current };
    }, activeKey, key);
    noteProfileTabSwitch({ own: true, from: activeKey, to: key, ...placed });
    setRestores((prev) => ({ ...prev, [key]: { y: placed.y, seq: (prev[key]?.seq ?? 0) + 1 } }));
    setActiveKey(key);
  }, [activeKey, tabOffsets, headerHeight, profileScrollY, activeKeyShared]);
  const paneMinHeight = headerH > 0 ? headerH + PROFILE_TABS_TOP_GAP + windowHeight : 0;
  const paneScroll = useProfilePaneScrolls((key) => tabOffsets.value[key] ?? 0, restores, paneMinHeight);

  // The pinned bar and the collapse follow the tab now on screen: a kept tab
  // comes back at its own offset, a new one at the top.
  useEffect(() => {
    activeKeyShared.value = activeKey;
    runOnUI((key: string) => {
      'worklet';
      const y = tabOffsets.value[key] ?? 0;
      profileScrollY.value = y;
      const stuck = headerHeight.value > 0 && y >= headerHeight.value + PROFILE_TABS_TOP_GAP - 4;
      tabsStuck.value = stuck;
      tabsNear.value = headerHeight.value > 0 && y >= headerHeight.value + PROFILE_TABS_TOP_GAP - PROFILE_BAR_HEIGHT;
    })(activeKey);
  }, [activeKey, address, activeKeyShared, tabOffsets, profileScrollY, headerHeight, tabsStuck, tabsNear]);

  // Memoised: a new header element made the list re-render the whole profile
  // header every time this screen rendered, mid-fling included.
  //
  // Two headers, one per kind of tab: the sort / view / filter row belongs
  // only to the tabs served by this creator's content query (subscriptions,
  // live, fractions and pinned come from their own endpoints, where sorting
  // by "most viewed" would do nothing). It used to follow the ACTIVE tab in a
  // header every tab shared, so switching between Home, Images or Videos and
  // Posts, Fractions, Subs or Audio added or removed the row in every mounted
  // tab at the tap: the list under the tab bar jumped by a row and every
  // header laid out again, while Home / Images / Videos switched cleanly.
  const headerTop = useMemo(() => (
    <>
      {/* A kept tab's copy of the header measures 0 while that tab is hidden. */}
      <Animated.View style={expandedHeaderStyle} onLayout={(event) => { const height = event.nativeEvent.layout.height; if (height > 0) { headerHeight.value = height; setHeaderH(Math.round(height)); } }}><PinnedCommunities
        walletAddress={address || ""}
        isOwnProfile
        renderHeader={(community) => <ProfileHeader featuredCommunity={community} onIdentityBottom={collapse.onIdentityBottom} onActionsBottom={collapse.onActionsBottom} />}
      /></Animated.View>
      <ProfileTabBar
        items={tabItems}
        activeKey={activeKey}
        onChange={handleTabChange}
        railSelection={railSelection}
        settling={settling}
      />
    </>
  ), [expandedHeaderStyle, headerHeight, address, collapse.onIdentityBottom, collapse.onActionsBottom, tabItems, activeKey, handleTabChange, settling]);
  const plainListHeader = useMemo(() => <View>{headerTop}</View>, [headerTop]);
  const contentListHeader = useMemo(() => (
    <View>
      {headerTop}
      <ProfileContentToolbar {...toolbar} showViewToggle onArrange={address ? openArrange : undefined} onSelect={address ? openSelect : undefined} />
    </View>
  ), [headerTop, toolbar, address, openArrange, openSelect]);
  const showBooks = booksRowShown(user?.customs);
  const homeListHeader = useMemo(() => (
    <View>
      {headerTop}
      <ProfileContentToolbar {...toolbar} showViewToggle onArrange={address ? openArrange : undefined} onSelect={address ? openSelect : undefined} />
      {showBooks ? <ProfileBooksRow address={address} /> : null}
    </View>
  ), [headerTop, toolbar, address, openArrange, openSelect, showBooks]);

  const renderScene = (key: string, { onAnimatedScroll: workletScroll }: ProfilePaneScrollHandlers) => {
    const listHeader = key === "home" ? homeListHeader : CONTENT_BACKED_TABS.includes(key) ? contentListHeader : plainListHeader;
    switch (key) {
      case "home":
        return <FeedRoute address={address} listHeader={listHeader} onScroll={workletScroll} postType={homePostType} hasCustomOrder={hasCustomOrder} onOrderSaved={handleOrderSaved} {...contentQuery} />;
      case "posts":
        return <PostsRoute address={address} listHeader={listHeader} onScroll={workletScroll} />;
      case "images":
        return <ImagesRoute address={address} listHeader={listHeader} onScroll={workletScroll} {...contentQuery} />;
      case "videos":
        return <VideosRoute address={address} listHeader={listHeader} onScroll={workletScroll} {...contentQuery} />;
      case "subscribers":
        return <SubscribersRoute address={address} isOwnProfile listHeader={listHeader} onScroll={workletScroll} />;
      case "songs":
        return <ProfileFeedTypeRoute address={address} postType="feed-audio" listHeader={listHeader} onScroll={workletScroll} />;
      case "live":
        return <LivestreamsRoute address={address} listHeader={listHeader} onScroll={workletScroll} />;
      case "fractions":
        return <FractionsRoute address={address} isOwnProfile listHeader={listHeader} onScroll={workletScroll} />;
      case "collected":
        return <CollectedRoute address={address} isOwnProfile listHeader={listHeader} onScroll={workletScroll} />;
      case "pinned":
        return <PinnedRoute address={address} listHeader={listHeader} onScroll={workletScroll} />;
      case "articles":
        return <ProfileFeedTypeRoute address={address} postType="article" emptyKind="posts" emptyTitle={t("profile.articlesEmptyTitle")} listHeader={listHeader} onScroll={workletScroll} />;
      case "playlists":
        return <PlaylistsRoute address={address} listHeader={listHeader} onScroll={workletScroll} isOwnProfile />;
      case "likes":
        return <DislikesRoute kind="likes" address={address} listHeader={listHeader} onScroll={workletScroll} isOwnProfile />;
      case "dislikes":
        return <DislikesRoute address={address} listHeader={listHeader} onScroll={workletScroll} isOwnProfile />;
      case "drafts":
        return <OwnerDraftsRoute address={address} listHeader={listHeader} onScroll={workletScroll} />;
      case "scheduled":
        return <OwnerScheduledRoute address={address} listHeader={listHeader} onScroll={workletScroll} />;
      default:
        return null;
    }
  };

  return <ProfileSongProvider customs={user?.customs} isOwn><ProfileViewModeContext.Provider value={profileView}><ProfilePostBgContext.Provider value={postBg}><ProfilePostBgArtContext.Provider value={postBgArt}><ProfileArticleTileContext.Provider value={articleTile}><View className="flex-1 bg-theme-neutrals-900">
    <ProfilePullFrame pull={pull} cover={pullCover}>
    <ProfileScrollViewport {...collapse}>
      {paneKeys.map((key) => (
        <ProfilePane key={`${address}:${key}`} active={key === activeKey} shown={key === shownKey} tab={key} onArt={onArt} scroll={paneScroll(key)} onScrollY={driveProfile}>
          {(handlers) => renderScene(key, handlers)}
        </ProfilePane>
      ))}
    </ProfileScrollViewport>
    {CONTENT_BACKED_TABS.includes(activeKey) && (
      <>
        <ProfileFilterDrawer {...panel} onClose={toolbar.onFiltersClose} />
        {arrangeOpen && !!address && (
          <ProfileArrangeSheet visible onClose={closeArrange} address={address} hasCustomOrder={hasCustomOrder} onSaved={handleOrderSaved} />
        )}
        {selectOpen && !!address && <ProfileSelectSheet visible onClose={closeSelect} address={address} />}
      </>
    )}
    </ProfilePullFrame>
    <ProfileStickyOverlay pinned={tabsStuck}>
      <ProfilePinnedBar showIdentity={false} canGoBack={canGoBack} onBackPress={onBackPress}>
        <ProfileTabBar items={tabItems} activeKey={activeKey} onChange={handleTabChange} railSelection={railSelection} settling={settling} pinned embedded />
      </ProfilePinnedBar>
    </ProfileStickyOverlay>
    <CollapsingProfileHeader {...collapse} name={user?.displayName} handle={user?.username}
      cover={user?.coverImageUrl ? { uri: getCoverUrl(user.coverImageUrl) } : getDefaultBanner(address || '')}
      canGoBack={canGoBack} onBackPress={onBackPress} />
  </View></ProfileArticleTileContext.Provider></ProfilePostBgArtContext.Provider></ProfilePostBgContext.Provider></ProfileViewModeContext.Provider></ProfileSongProvider>;
};

export default ProfileTabs;
