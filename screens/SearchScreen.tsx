import { useVideoRefresh } from '../hooks/useVideoRefresh';
import { scopeSearchPage, parseAuthorSearch } from '../libs/author-search';
import { UnderHeader } from "../components/common/UnderHeader";
import { MenuViewport } from "../components/Chat/MenuViewport";
import { usePanelScrollEvents } from "../hooks/useFeedScrollLifecycle";
import { createSearchRequestGuard } from '../libs/search-request-guard';
import ThemePanel from '../components/ui/ThemePanel';
import { useSurfaceDraft } from '../hooks/useSurfaceDraft';
import { useSwipeBackAction } from '../hooks/useSwipeBack';
import React, { useState, useEffect, useCallback, useRef, useMemo } from "react";
import { useTranslation } from "react-i18next";
import {
  AppState,
  View,
  TextInput,
  ScrollView,
  Text,
  TouchableOpacity,
  StyleSheet,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator,
  FlatList,
  Alert,
  type LayoutChangeEvent,
  useWindowDimensions,
} from "react-native";
import { useBackPress } from "../hooks/useBackPress";

import { DeHubRefreshControl, DeHubRefreshMark } from "../components/Feed/DeHubRefreshControl";
import PageContentSkeleton from "../components/common/PageContentSkeleton";
import Animated, { useAnimatedReaction, useAnimatedStyle, useSharedValue, withTiming, Easing } from "react-native-reanimated";
import Svg, { Defs, RadialGradient, Rect, Stop } from "react-native-svg";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Icon from "../components/ui/Icon";
import FeedFilterPanel, { type FeedFilters } from "../components/Home/FeedFilterPanel";
import { getCategoriesCached, peekCategories } from "../services/nft.service";
import {
  search,
  fetchSuggestions,
  searchAccounts,
  getHistory,
  addToHistory,
  removeFromHistory,
  clearHistory,
  logSearchAnalytics,
  topHistorySubset,
  SearchContentResult,
  SearchAccountResult,
  SearchPostType,
  SearchPagination,
  type SearchLogType,
} from "../services/search.service";
import {
  getUnifiedFeed,
  type UnifiedFeedItem,
  type UnifiedFeedResponse,
  type FeedPostType,
} from "../services/feed.unified.service";
import { useNavigation, useRoute, useFocusEffect } from "@react-navigation/native";
import { ScreenNames } from "../navigation/ScreenNames";
import { useIsFocusedLazy } from "../hooks/useIsFocusedLazy";
import { useQueryClient } from '@tanstack/react-query';
import ScreenHeader from "../components/ScreenHeader";
import { PILL_ROW_HEIGHT } from "../components/page/pillMetrics";
import { PageEmpty, PageTabs, PaneRow, useFlatPage, useSideGap } from "../components/page/PageKit";
import { EXPLORE_GUTTER, ExploreSection } from "../components/Search/ExploreSection";
import { CHIP_FADE, FadeEdgeRow } from "../components/ui/FadeEdgeRow";
import LoadErrorState from "../components/ui/LoadErrorState";
import SwipeableRow from "../components/common/SwipeableRow";
import { useKeyboardOffset } from "../hooks/useKeyboardLayout";
import { useCollapsibleHeader } from "../hooks/useCollapsibleHeader";
import { useTabBarHide } from "../context/TabBarHideContext";
import { useFeedCardVisibility } from "../hooks/useFeedCardVisibility";
import { createFeedVisibilityStore, useRowVisibility, type FeedVisibilityStore } from "../libs/feedVisibility";
import { toastError, toastInfo } from "../libs/toast";
import FeedCard from "../components/Home/FeedCard";
import { resolveViewCount } from "../libs/numbers.util";
import { useExploreDestinations } from "../components/Search/ExploreDestinations";
import SearchAccountCard from "../components/Search/SearchAccountCard";
import SearchAccountChip from "../components/Search/SearchAccountChip";
import FeedCardSkeleton from "../components/Feed/FeedCardSkeleton";
import type { FollowState } from "../components/Search/SearchAccountChip";
import { useUser } from "../context/AuthContext";
import { useUserProfileSheet } from '../context/UserProfileSheetContext';
import { usePerfProbe } from '../libs/perfTrace';
import DeferredTextInput from "../components/ui/DeferredTextInput";
import ExploreCleanList, { ExploreCategoryWords } from "../components/Search/ExploreCleanList";
import HeldPostMenu, { useHeldPostMenu } from "../components/Home/HeldPostMenu";
import { ScrollerTileRow, ScrollerWallLoading, useOpenTile, useScrollerWall, wallRowKey, wallRows } from "../components/Search/ScrollerWall";
import { DhbListingSoon } from "../components/Home/DhbListingSoon";
import { isDhbListingQuery } from "../libs/dhb-listing";
import { DIGITAL_PURCHASES_ENABLED } from "../config/storefront";
import { EarnedEmpty, EarnedLine, TrendSortWords, type TrendSort } from "../components/Search/TrendingEarned";
import { useAppTheme } from "../context/ThemeContext";
import { SEARCH_INPUT_CLEAR } from '../hooks/useSearchFieldMaterial';
import {
  MINIMAL_HAIRLINE,
  minimalRow,
} from "../theme/minimal";
import { growingPage, MOST_TILES, PAGE_LEAD } from "../libs/pageLead";
import { newRows } from "../libs/feed-pages";
import { useAskAhead } from "../hooks/useAskAhead";
import { TAB_BAR_CONTENT_INSET, TAB_BAR_HIDDEN } from "../navigation/tabBarLayout";

/** The filter panel draws its own translated "All" pill, so the list never carries one. */
const withoutAll = (list: string[]) => list.filter((c) => c && c.toLowerCase() !== "all");

const trendingRowId = (item: UnifiedFeedItem) => String(item.tokenId ?? item.id);

/** Fresh rows in the order already shown; rows new to the list go last. */
function keepShownOrder(shown: UnifiedFeedItem[], fresh: UnifiedFeedItem[]): UnifiedFeedItem[] {
  const byId = new Map(fresh.map((item) => [trendingRowId(item), item]));
  // Only rows still returned by the server, including when the week is empty.
  const kept = shown.flatMap((item) => byId.get(trendingRowId(item)) ?? []);
  return [...kept, ...newRows(kept, fresh, trendingRowId)];
}

type TabKey = "all" | "accounts" | "posts" | "images" | "videos" | "voice" | "live";

const VisibleExploreCard = React.memo(function VisibleExploreCard({ item, rowKey, store, autoplay = false }: {
  item: UnifiedFeedItem;
  rowKey: string;
  store: FeedVisibilityStore;
  autoplay?: boolean;
}) {
  const { isVisible, isAutoplay } = useRowVisibility(store, rowKey);
  const side = useSideGap();
  return <View style={{ paddingHorizontal: side }}><FeedCard item={item} isVisible={isVisible} isAutoplayActive={autoplay && isAutoplay} /></View>;
});

const VisibleSearchCard = React.memo(function VisibleSearchCard({ item, rowKey, store }: {
  item: SearchContentResult;
  rowKey: string;
  store: FeedVisibilityStore;
}) {
  const feedItem = useMemo(() => toFeedItem(item), [item]);
  return <VisibleExploreCard item={feedItem} rowKey={rowKey} store={store} autoplay />;
});

interface Tab {
  key: TabKey;
  /** i18n key, resolved at render so the tabs follow the app language. */
  labelKey: string;
  icon: React.ComponentProps<typeof Icon>["name"];
  postType?: SearchPostType;
  searchType?: "accounts" | "content";
}

const TABS: Tab[] = [
  { key: "all", labelKey: "explore.all", icon: "Search" },
  { key: "accounts", labelKey: "screens.accounts", icon: "Users", searchType: "accounts" },
  { key: "posts", labelKey: "explore.posts", icon: "FileText", postType: "feed-simple" },
  { key: "images", labelKey: "explore.images", icon: "Image", postType: "feed-images" },
  { key: "videos", labelKey: "explore.videos", icon: "Video", postType: "video" },
  { key: "voice", labelKey: "search.tabVoice", icon: "Play", postType: "feed-audio" },
  { key: "live", labelKey: "explore.live", icon: "Radio", postType: "live" },
];

/** Maps a search tab to the analytics bucket the backend expects. */
const SEARCH_LOG_TYPE: Record<TabKey, SearchLogType> = {
  all: "all",
  accounts: "accounts",
  posts: "videos",
  images: "videos",
  videos: "videos",
  voice: "videos",
  live: "livestreams",
};

const PAGE_SIZE = 20;
/** People still to be drawn when the next page is asked for: a hard flick passes about seventy. */
const PEOPLE_AHEAD = 48;
const NO_PAGES: SearchContentResult[][] = [];

/** One page of a bucket, numbered as the screen counts them: later pages are bigger than the server's own. */
function numbered<T>(bucket: { items: T[]; pagination: SearchPagination } | null, page: number) {
  return bucket && { ...bucket, pagination: { ...bucket.pagination, page } };
}

async function fetchSearchPage(q: string, tab: TabKey, page: number) {
  const tabConfig = TABS.find((t) => t.key === tab);

  // Build search params based on active tab
  const type =
    tab === "all" ? undefined : tab === "accounts" ? "accounts" : "content";
  const postType: SearchPostType | undefined =
    tab === "accounts" || tab === "all" ? undefined : tabConfig?.postType;

  const authorSearch = tab === "accounts" ? null : parseAuthorSearch(q);
  // Videos keep even pages: pulling to refresh walks on from the same number.
  const asked = tab === "videos"
    ? { page: page - 1, limit: PAGE_SIZE }
    : growingPage(page - 1, PAGE_SIZE, tab === "accounts" ? MOST_TILES : undefined);
  const found = await search({
    q: authorSearch?.keywords ?? q,
    page: asked.page + 1,
    limit: asked.limit,
    type: authorSearch ? "content" : type,
    postType,
  });

  if (!found.status) throw new Error('Search request failed');
  const response = { ...found, accounts: numbered(found.accounts, page), content: numbered(found.content, page) };
  return authorSearch ? scopeSearchPage(response, authorSearch.author) : response;
}

/** Last trending list per Explore tab, so a tab seen before opens without a placeholder. */
const trendingCache = new Map<string, { rows: UnifiedFeedItem[]; fetchedAt: number }>();

type IdleList = { key: string; rows: UnifiedFeedItem[]; loading: boolean; failed?: boolean };
const NO_ROWS: UnifiedFeedItem[] = [];
const exploreListKey = (tab: TabKey, sort: TrendSort) => `${tab}|${sort}`;
/** What a tab opens with: its last list, or the placeholder. */
function openIdleList(key: string): IdleList {
  const cached = trendingCache.get(key);
  const seen = cached && Date.now() - cached.fetchedAt < DATE_RANGE_MS.week ? cached.rows : undefined;
  return { key, rows: seen ?? NO_ROWS, loading: !seen };
}

/** Scroller's Explore: rows of the wall above the lists, and of the week's posts in them. */
const WALL_LEAD_ROWS = 4;
const WALL_WEEK_ROWS = 2;
/** Rows of tiles still to be drawn when the next page is asked for: a hard flick passes about ten. */
const WALL_ROWS_AHEAD = 14;

/** Tabs shown on the default explore screen (no accounts) */
const EXPLORE_TABS = TABS.filter((t) => t.key !== "accounts");

/**
 * Search opens newest-first. The API answers in relevance order, which reads
 * as arbitrary once you are past the first couple of rows — the same reason
 * the home feed opens on Latest.
 */
const DEFAULT_SEARCH_FILTERS: FeedFilters = {
  sortBy: "createdAt",
  dateRange: "",
  postType: "all",
  contentAccess: [],
};

const DATE_RANGE_MS: Record<string, number> = {
  day: 24 * 60 * 60 * 1000,
  week: 7 * 24 * 60 * 60 * 1000,
  month: 30 * 24 * 60 * 60 * 1000,
  year: 365 * 24 * 60 * 60 * 1000,
};

/** i18n key for the trending section label per tab */
const TRENDING_LABEL: Record<TabKey, string> = {
  all: "search.trendingThisWeek",
  accounts: "",
  posts: "search.trendingPosts",
  images: "search.trendingImages",
  videos: "search.trendingVideos",
  voice: "search.trendingVoicePosts",
  live: "search.trendingLive",
};

/** Map a SearchContentResult → UnifiedFeedItem for card components */
const toFeedItem = (item: SearchContentResult): UnifiedFeedItem => ({
  tokenId: item.tokenId,
  id: String(item.tokenId),
  name: item.name,
  title: item.name,
  description: item.description,
  imageUrl: item.imageUrl,
  videoUrl: item.videoUrl,
  hlsUrl: item.hlsUrl,
  videoDuration: item.videoDuration,
  thumbnailUrl: item.thumbnailUrl || item.imageUrl,
  imageUrls: item.imageUrls,
  audioUrl: item.audioUrl,
  audioDuration: item.audioDuration,
  listens: item.listens,
  postType: (item.postType as UnifiedFeedItem["postType"]) ?? "video",
  // Canonical summed count (views + anonViews + badgeViews), never the raw
  // `views` half — reading that here made a search result report fewer views
  // than the same post in the feed, and fewer than the web.
  views: resolveViewCount(item),
  likes: item.totalVotes?.for ?? item.likes ?? 0,
  dislikes: item.totalVotes?.against ?? item.dislikes ?? 0,
  createdAt: item.createdAt,
  minter: item.minter || item.minterUser?.address,
  minterUser: item.minterUser,
  minterUsername: item.minterUsername || item.minterUser?.username,
  minterDisplayName: item.minterDisplayName || item.minterUser?.displayName,
  minterAvatarUrl: item.minterAvatarUrl || item.minterUser?.avatarImageUrl,
  minterStaked: item.minterUser?.badgeBalance ?? item.minterStaked ?? 0,
  stream: item.stream,
  isLiked: item.isLiked,
  isDisliked: item.isDisliked,
  isSaved: item.isSaved,
  isFollowing: item.isFollowing,
  isOwner: item.isOwner,
  isUnlocked: item.isUnlocked,
  commentCount: item.commentCount ?? 0,
  category: item.category,
});

/**
 * Plays the lists' media only while Explore is the page being looked at.
 * A part of its own that draws nothing: read in the screen itself, the focus
 * drew the whole page again on every switch to or from Explore (every row of
 * every list), for the sake of this one effect.
 */
function LiveWhileFocused({ content, trending, hasSearched, inputFocused }: {
  content: FeedVisibilityStore;
  trending: FeedVisibilityStore;
  hasSearched: boolean;
  inputFocused: boolean;
}) {
  const focused = useIsFocusedLazy();
  useEffect(() => {
    content.setLive(focused && hasSearched);
    trending.setLive(focused && !hasSearched && !inputFocused);
  }, [focused, hasSearched, inputFocused, content, trending]);
  return null;
}

const SearchScreen: React.FC = () => {
  usePerfProbe("SearchScreen");
  const reading = useRef(false);
  const readingEvents = useMemo(() => ({ onScrollBeginDrag: () => { reading.current = true; } }), []);
  const panelEvents = usePanelScrollEvents(readingEvents);
  const { t } = useTranslation();
  const { isLight, theme, skin } = useAppTheme();
  const flat = useFlatPage();
  const scroller = theme === "scroller" && skin;
  const insets = useSafeAreaInsets();
  // The header floats over the KeyboardAvoidingView rather than sitting above
  // it, so the view starts at the top of the screen and the only chrome above
  // it is the inset the root SafeAreaView already spent.
  const keyboardOffset = useKeyboardOffset(0);

  // The header is positioned over the content and measured from its own
  // layout, so every scrollable below pads itself by exactly the space it
  // covers. It stays pinned, like web's Explore island: the title, tabs and
  // search box are one capsule, and part-way down a list of results is exactly
  // when someone reaches back for the query.
  const {
    headerHeight,
    takeHeaderHeight,
    headerRef,
    scrollHandler,
    showHeader,
    visible: chromeVisible,
  } = useCollapsibleHeader();
  // The search box stays, the bottom bar goes on a scroll down as on Home.
  // Told by shown or hidden: this header is too short for its travel to count.
  const tabBarHide = useTabBarHide();
  useAnimatedReaction(
    () => chromeVisible.value === 1,
    (shown, before) => { if (tabBarHide && shown !== before) tabBarHide.value = shown ? 0 : TAB_BAR_HIDDEN; },
  );
  // The app drawer's menu search hands off here when what was typed is not a
  // page — see AppDrawer's runFullSearch.
  const route = useRoute<{ key: string; name: string; params?: { q?: string; section?: "newMembers" } }>();
  const navigation = useNavigation<any>();
  const routeParams = route.params;
  const authUser = useUser() as { address?: string } | null;
  const userAddress = authUser?.address;
  const queryClient = useQueryClient();
  const { subscribeProfileVisible } = useUserProfileSheet();
  const wasProfileVisible = useRef(false);
  // A profile sheet can change a follow while Explore stays mounted. Told
  // without a render: Explore stays mounted behind every other tab, and
  // re-rendering it put this page in the way of every profile's first frame.
  useEffect(() => subscribeProfileVisible((profileVisible) => {
    if (wasProfileVisible.current && !profileVisible && userAddress) {
      void queryClient.invalidateQueries({ queryKey: ['user-follow-status', userAddress.toLowerCase()] });
    }
    wasProfileVisible.current = profileVisible;
  }), [subscribeProfileVisible, queryClient, userAddress]);
  useFocusEffect(useCallback(() => {
    if (userAddress) void queryClient.invalidateQueries({ queryKey: ['user-follow-status', userAddress.toLowerCase()] });
  }, [queryClient, userAddress]));

  // Search state
  const [searchQuery, setSearchQuery] = useSurfaceDraft("screens/SearchScreen.tsx:searchQuery", "");
  const [activeTab, setActiveTab] = useState<TabKey>("all");
  const [hasSearched, setHasSearched] = useState(false);

  // Filters — the same panel the home feed opens, applied to the results in
  // hand: /api/search takes no sort or category parameter of its own.
  const [filterPanelVisible, setFilterPanelVisible] = useState(false);
  const [filters, setFilters] = useState<FeedFilters>(DEFAULT_SEARCH_FILTERS);
  const [selectedCategory, setSelectedCategory] = useState("All");
  const [categories, setCategories] = useState<string[]>(() => withoutAll(peekCategories()));

  // Result buckets
  const [accounts, setAccounts] = useState<SearchAccountResult[]>([]);
  // Page by page: each is put in order by itself, below the ones already read.
  const [contentPages, setContentPages] = useState(NO_PAGES);
  const [accountsPagination, setAccountsPagination] = useState<SearchPagination | null>(null);
  const [videoQuery, setVideoQuery] = useState<string | null>(null);
  const [contentPagination, setContentPagination] = useState<SearchPagination | null>(null);

  // Loading. A page opened with a search never shows the idle view first.
  const [loading, setLoading] = useState(() => !!routeParams?.q?.trim());
  const [loadingMore, setLoadingMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  // Suggestions & history
  const [suggestions, setSuggestions] = useState<string[]>([]);
  // People matching what is being typed, listed with their picture.
  const [typedPeople, setTypedPeople] = useState<SearchAccountResult[]>([]);
  const [searchHistory, setSearchHistory] = useState<string[]>([]);
  const [inputFocused, setInputFocused] = useState(false);

  // Trending: the rows, and the tab they belong to.
  const [idleList, setIdleList] = useState<IdleList>({ key: "", rows: [], loading: true });
  // Reactions is the list as it always was; PPV and Tips rank the same week by
  // what the posts earned. Live has no earnings tabs.
  const [trendSort, setTrendSort] = useState<TrendSort>("reactions");
  const earnedSort: TrendSort = activeTab === "live" ? "reactions" : trendSort;
  // A category word under the pill: the idle list shows its newest posts.
  const [browseCategory, setBrowseCategory] = useState<string | null>(null);
  // Pressing a tab drew one frame of the last tab's posts before its own.
  const idleKey = exploreListKey(activeTab, earnedSort);
  const idleNow = idleList.key === idleKey ? idleList : openIdleList(idleKey);
  const { rows: trendingVideos, loading: trendingLoading, failed: trendingFailed } = idleNow;

  // Refs
  const inputRef = useRef<TextInput>(null);
  const lastQuery = useRef("");
  const searchRequests = useRef(createSearchRequestGuard());
  const invalidateSearch = useCallback(() => {
    searchRequests.current.invalidate();
    setLoading(false);
    setLoadingMore(false);
    setRefreshing(false);
  }, []);
  // A layout effect runs again whenever this page comes back from under another
  // one. Only a change of account may drop the search on it.
  const searchedAs = useRef<{ address: typeof userAddress } | null>(null);
  React.useLayoutEffect(() => {
    if (searchedAs.current && searchedAs.current.address === userAddress) return;
    searchedAs.current = { address: userAddress };
    invalidateSearch();
    if (videoQuery !== null) {
      setVideoQuery(null);
      setContentPages(NO_PAGES);
      setContentPagination(null);
      setHasSearched(false);
    }
  }, [userAddress, invalidateSearch]);
  useEffect(() => {
    const requests = searchRequests.current;
    return () => requests.invalidate();
  }, []);

  useEffect(() => {
    getHistory(userAddress).then(setSearchHistory);
  }, [userAddress]);

  // One tap (the X) or a swipe drops a single search; no confirm, it is one
  // line of history. Clearing everything asks first.
  const handleRemoveHistory = useCallback((term: string) => {
    setSearchHistory((prev) => prev.filter((x) => x !== term));
    removeFromHistory(term, userAddress).then(setSearchHistory);
  }, [userAddress]);

  const handleClearHistory = useCallback(() => {
    Alert.alert(t("search.clearHistoryTitle"), t("search.clearHistoryBody"), [
      { text: t("common.cancel"), style: "cancel" },
      {
        text: t("search.clearHistory"),
        style: "destructive",
        onPress: () => {
          setSearchHistory([]);
          clearHistory(userAddress);
        },
      },
    ]);
  }, [t, userAddress]);

  // The filter panel is an in-tree overlay, so Android back would otherwise
  // pop the whole screen. Close the panel first.
  const closeFilterPanel = useCallback(() => setFilterPanelVisible(false), []);
  useSwipeBackAction(closeFilterPanel, filterPanelVisible);
  useBackPress(closeFilterPanel, filterPanelVisible);

  // Shares the home feed's cached category list, so opening the panel here
  // after browsing Home costs no request.
  useEffect(() => {
    let mounted = true;
    (async () => {
      const list = await getCategoriesCached();
      if (mounted && list?.length) {
        // The filter panel draws its own translated "All" pill; an "All" entry here showed a second, English one.
        setCategories((shown) => {
          const next = withoutAll(list);
          return next.length === shown.length && next.every((c, i) => c === shown[i]) ? shown : next;
        });
      }
    })();
    return () => { mounted = false; };
  }, []);

  /**
   * The filter rows, applied to each page as it was pulled in: "most liked"
   * means the most liked of that page. Sorted all together, a page that landed
   * put its posts in between the ones on screen and pushed those away.
   */
  const filterContent = useCallback((rows: SearchContentResult[]) => {
    let items = rows;

    if (selectedCategory !== "All") {
      const wanted = selectedCategory.toLowerCase();
      items = items.filter((item) => {
        const cat = (item as { category?: string | string[] }).category;
        if (!cat) return false;
        const list = Array.isArray(cat) ? cat : [cat];
        return list.some((c) => String(c).toLowerCase() === wanted);
      });
    }

    const window = DATE_RANGE_MS[filters.dateRange];
    if (window) {
      const cutoff = Date.now() - window;
      items = items.filter((item) => {
        if (!item.createdAt) return false;
        return new Date(item.createdAt).getTime() >= cutoff;
      });
    }

    const value = (item: SearchContentResult) => {
      switch (filters.sortBy) {
        case "likes": return item.totalVotes?.for ?? 0;
        case "views": return item.views ?? 0;
        case "comments": return item.commentCount ?? 0;
        default: return new Date(item.createdAt || 0).getTime();
      }
    };

    // "score" and "random" are server rankings over the whole feed and mean
    // nothing applied to a page of matches — they leave the order alone.
    if (filters.sortBy === "score" || filters.sortBy === "random" || filters.sortBy === "tips") {
      return items;
    }

    return [...items].sort((a, b) => value(b) - value(a));
  }, [selectedCategory, filters.dateRange, filters.sortBy]);

  const orderedContent = useMemo(() => contentPages.flatMap(filterContent), [contentPages, filterContent]);
  const videoScope = activeTab === "videos" && hasSearched && !loading && videoQuery !== null && videoQuery === searchQuery.trim()
    ? JSON.stringify([videoQuery, userAddress, selectedCategory, filters])
    : null;
  const video = useVideoRefresh<SearchContentResult>(videoScope, {
    page: contentPagination?.page ?? 1,
    hasMore: !!contentPagination?.hasMore,
    items: orderedContent,
  }, async page => {
    const { content: bucket } = await fetchSearchPage(searchQuery.trim(), "videos", page);
    return { page: bucket?.pagination.page ?? page, hasMore: !!bucket?.pagination.hasMore, items: bucket?.items ?? [] };
  }, filterContent);
  const visibleContent = video.results?.items ?? orderedContent;
  const videoHasMore = video.results?.hasMore ?? contentPagination?.hasMore;
  useEffect(() => {
    if (video.notice === "error") toastError(t("explorePage.searchError"));
    if (video.notice === "end") toastInfo(t("search.endOfResults"));
    if (video.notice === "more") Alert.alert(t("explorePage.noResults"), undefined, [
      { text: t("common.cancel"), style: "cancel" },
      { text: t("common.loadMore"), onPress: () => void video.advance() },
    ]);
  }, [video.notice, video.advance, t]);

  const hasSearchFilters = selectedCategory !== "All"
    || filters.sortBy !== DEFAULT_SEARCH_FILTERS.sortBy || filters.dateRange !== DEFAULT_SEARCH_FILTERS.dateRange;
  const handleResetFilters = useCallback(() => {
    setFilters(DEFAULT_SEARCH_FILTERS);
    setSelectedCategory("All");
  }, []);

  // Fetch trending content based on active tab. A tab seen before
  // shows its last list at once (no placeholder) and refreshes quietly.
  const retryIdle = useRef(() => {});
  const loadExplore = useCallback(() => {
    if (hasSearched) return;
    let cancelled = false;
    let loading = false;
    let timer: ReturnType<typeof setTimeout>;
    const cacheKey = exploreListKey(activeTab, earnedSort);
    const tabConfig = TABS.find((t) => t.key === activeTab);
    const feedPostType: FeedPostType =
      activeTab === "all" ? "all" : (tabConfig?.postType as FeedPostType) ?? "all";
    const refresh = async () => {
      if (loading || cancelled) return;
      loading = true;
      const opening = openIdleList(cacheKey);
      const seen = opening.loading ? undefined : opening.rows;
      setIdleList(opening);
      let failed = true;
      try {
        const res: UnifiedFeedResponse = await getUnifiedFeed({
          postType: feedPostType,
          sortBy: "views",
          sortOrder: "desc",
          range: "week",
          limit: 10,
          page: 1,
          earned: earnedSort === "reactions" ? undefined : earnedSort,
        });
        if (cancelled || res.status === false) return;
        failed = false;
        const fresh = res.result || [];
        trendingCache.set(cacheKey, { rows: fresh, fetchedAt: Date.now() });
        // Keep surviving rows stable under a tap. Use server order on the next visit.
        setIdleList({ key: cacheKey, rows: seen ? keepShownOrder(seen, fresh) : fresh, loading: false });
      } catch {
        // Only a still-current snapshot can remain on screen after a failure.
      } finally {
        loading = false;
        if (!cancelled) {
          if (failed) setIdleList({ ...opening, loading: false, failed: !seen });
          const fetchedAt = trendingCache.get(cacheKey)?.fetchedAt ?? 0;
          const remaining = fetchedAt + DATE_RANGE_MS.week - Date.now();
          clearTimeout(timer);
          timer = setTimeout(refreshIfDue, remaining > 0 ? remaining : DATE_RANGE_MS.day);
        }
      }
    };
    function refreshIfDue() {
      if (AppState.currentState !== "active") return;
      const cached = trendingCache.get(cacheKey);
      if (!cached || Date.now() - cached.fetchedAt >= DATE_RANGE_MS.week) void refresh();
    }
    retryIdle.current = () => void refresh();
    void refresh();
    const subscription = AppState.addEventListener("change", refreshIfDue);
    return () => {
      cancelled = true;
      clearTimeout(timer);
      subscription.remove();
    };
  }, [activeTab, hasSearched, earnedSort]);

  // Explore stays mounted behind other tabs, so return visits must revalidate
  // the weekly list. A topic reads its own posts (useScrollerWall).
  useFocusEffect(useCallback(() => {
    if (!browseCategory) return loadExplore();
  }, [browseCategory, loadExplore]));

  useEffect(() => {
    let cancelled = false;
    const q = searchQuery.trim();
    if (!q) {
      setSuggestions([]);
      setTypedPeople([]);
      return;
    }
    if (hasSearched && q === lastQuery.current) return;

    const timer = setTimeout(async () => {
      // Together, so the words don't jump down when the people arrive.
      const [people, sugg] = await Promise.all([
        searchAccounts(q, { limit: 5 }),
        fetchSuggestions(q),
      ]);
      if (cancelled) return;
      setTypedPeople(people.items.slice(0, 5));
      setSuggestions(sugg.slice(0, 5));
    }, 300);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [searchQuery, hasSearched]);

  const executeSearch = useCallback(
    async (query: string, tab: TabKey = activeTab, page: number = 1, append: boolean = false) => {
      const q = query.trim();
      if (!q) return;
      const scope = JSON.stringify([q, tab, userAddress]);
      const request = searchRequests.current.begin(scope, page);
      if (!request) return;
      const current = request.current;
      if (page === 1) {
        setLoadingMore(false);
        reading.current = false;
      }

      if (page === 1) {
        setVideoQuery(null);
        setLoading(true);
        if (!append) {
          setAccounts([]);
          setContentPages(NO_PAGES);
        }
      } else {
        setLoadingMore(true);
      }

      try {
        const res = await fetchSearchPage(q, tab, page);
        if (!current()) return;
        if (res.accounts) {
          if (append) {
            // The All tab sends the same few people with every page.
            setAccounts((prev) => {
              const more = newRows(prev, res.accounts!.items, (a) => a.address.toLowerCase());
              return more.length ? [...prev, ...more] : prev;
            });
          } else {
            setAccounts(res.accounts.items);
          }
          setAccountsPagination(res.accounts.pagination);
        } else if (!append) {
          setAccounts([]);
          setAccountsPagination(null);
        }

        if (res.content) {
          if (append) {
            setContentPages((prev) => [...prev, newRows(prev.flat(), res.content!.items, (item) => item.tokenId)]);
          } else {
            setContentPages([res.content.items]);
          }
          setContentPagination(res.content.pagination);
        } else if (!append) {
          setContentPages(NO_PAGES);
          setContentPagination(null);
        }

        // History & state (first page only)
        if (page === 1) {
          logSearchAnalytics({
            query: q,
            type: SEARCH_LOG_TYPE[tab],
            resultCount:
              (res.accounts?.pagination?.totalCount ?? res.accounts?.items.length ?? 0) +
              (res.content?.pagination?.totalCount ?? res.content?.items.length ?? 0),
          });
          await addToHistory(q, userAddress);
          if (!current()) return;
          getHistory(userAddress).then(history => { if (current()) setSearchHistory(history); });
          setSuggestions([]);
          setTypedPeople([]);
          lastQuery.current = q;
        }

        if (tab === "videos") setVideoQuery(q);
        setHasSearched(true);
      } catch (e) {
        console.error("[SearchScreen] Search error:", e);
      } finally {
        if (current()) {
          request.finish();
          setLoading(false);
          setLoadingMore(false);
          setRefreshing(false);
        }
      }
    },
    [activeTab, userAddress],
  );

  // Arriving with a query from the drawer: fill the field and run it, rather
  // than dropping the user on an empty Explore tab having to retype what they
  // just typed. Keyed on the params OBJECT, not the string, so the same term
  // handed off twice still runs the second time (the drawer sends a nonce).
  useEffect(() => {
    const q = typeof routeParams?.q === "string" ? routeParams.q.trim() : "";
    if (!q) return;
    setSearchQuery.initialize(q);
    setInputFocused(false);
    executeSearch(q, activeTab, 1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [routeParams, setSearchQuery]);

  // Arriving from the Live Stats "New members" heading. The rail only exists
  // in the idle branch, so an open search is put away first — without the
  // focus `clearSearch` gives the box, which would swap in recent searches
  // instead — and the list then settles on the rail once it has laid out. It
  // renders nothing until the roster arrives, so this waits for a real height
  // and stops quietly when nobody joined recently. The timer lives in a ref
  // and the param is cleared only once it is done: clearing it first would
  // re-run this effect and tear the timer down before it ever fired.
  const newMembersLayout = useRef<{ y: number; height: number } | null>(null);
  const idleListRef = useRef<FlatList<UnifiedFeedItem>>(null);
  const pickBrowseCategory = useCallback((category: string | null) => {
    setBrowseCategory(category);
    reading.current = false;
    idleListRef.current?.scrollToOffset({ offset: 0, animated: false });
  }, []);
  const settleTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  useEffect(() => () => { if (settleTimer.current) clearInterval(settleTimer.current); }, []);
  useEffect(() => {
    if (routeParams?.section !== "newMembers") return;
    invalidateSearch();
    if (hasSearched || searchQuery.trim()) {
      showHeader();
      setSearchQuery.initialize("");
      setAccounts([]);
      setContentPages(NO_PAGES);
      setAccountsPagination(null);
      setContentPagination(null);
      setSuggestions([]);
      setTypedPeople([]);
      setHasSearched(false);
      lastQuery.current = "";
    }
    setInputFocused(false);
    inputRef.current?.blur();
    if (settleTimer.current) clearInterval(settleTimer.current);
    let attempts = 0;
    settleTimer.current = setInterval(() => {
      const rail = newMembersLayout.current;
      const list = idleListRef.current;
      const settled = !!rail && rail.height > 0 && !!list;
      if (settled) list.scrollToOffset({ offset: Math.max(0, rail.y - headerHeight), animated: true });
      if (settled || ++attempts >= 20) {
        if (settleTimer.current) clearInterval(settleTimer.current);
        settleTimer.current = null;
        navigation.setParams({ section: undefined });
      }
    }, 150);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [routeParams, setSearchQuery]);


  const closeKeyboard = useCallback(() => {
    inputRef.current?.blur();
    Keyboard.dismiss();
    setInputFocused(false);
  }, []);

  const handleSearch = useCallback(() => {
    if (!searchQuery.trim()) return;
    showHeader();
    if (videoScope) {
      if (!loadingMore) void video.advance();
      return;
    }
    executeSearch(searchQuery, activeTab, 1);
  }, [searchQuery, activeTab, executeSearch, showHeader, videoScope, loadingMore, video.advance]);

  const handleSuggestionClick = useCallback(
    (term: string) => {
      setSearchQuery(term);
      setInputFocused(false);
      inputRef.current?.blur();
      showHeader();
      executeSearch(term, activeTab, 1);
    },
    [activeTab, executeSearch, showHeader, setSearchQuery],
  );

  // A trending tag opens its category right here when there is one, the
  // same as web; anything else is searched as a hashtag.
  const handleExploreTopic = useCallback(
    (name: string) => {
      const match = categories.find((c) => c.toLowerCase() === name.toLowerCase());
      if (match) {
        setBrowseCategory(match);
        idleListRef.current?.scrollToOffset({ offset: 0, animated: false });
      } else {
        handleSuggestionClick(`#${name}`);
      }
    },
    [categories, handleSuggestionClick],
  );
  const cleanListY = useRef(0);


  const handleTabChange = useCallback(
    (tab: TabKey) => {
      if (tab === activeTab) return;
      invalidateSearch();
      setActiveTab(tab);
      // The new tab opens at the top of its own list, so the header belongs
      // back on screen however the last one was left.
      showHeader();
      if (hasSearched && searchQuery.trim()) {
        executeSearch(searchQuery, tab, 1);
      }
    },
    [activeTab, hasSearched, searchQuery, executeSearch, showHeader, invalidateSearch],
  );

  const handleLoadMore = useCallback(() => {
    if (loadingMore) return;
    if (activeTab === "videos") {
      if (!videoScope || !videoHasMore || video.pending) return;
      if (video.results) {
        void video.advance(true);
        return;
      }
    }

    if (activeTab === "accounts") {
      if (!accountsPagination?.hasMore) return;
      executeSearch(searchQuery, activeTab, accountsPagination.page + 1, true);
    } else {
      // "all" or content tabs — paginate content
      if (!contentPagination?.hasMore) return;
      executeSearch(searchQuery, activeTab, contentPagination.page + 1, true);
    }
  }, [loadingMore, activeTab, accountsPagination, contentPagination, searchQuery, executeSearch, videoScope, videoHasMore, video.results, video.pending, video.advance]);

  const scopedSearch = activeTab !== "accounts" && !!parseAuthorSearch(searchQuery);
  const askMore = useCallback(() => {
    if (!scopedSearch && !video.notice) handleLoadMore();
  }, [scopedSearch, video.notice, handleLoadMore]);
  const personDrawn = useAskAhead(accounts.length, askMore, PEOPLE_AHEAD);
  const postDrawn = useAskAhead(visibleContent.length, askMore);

  const handleRefresh = useCallback(() => {
    if (!searchQuery.trim()) return;
    if (activeTab === "videos") {
      handleSearch();
      return;
    }
    setRefreshing(true);
    executeSearch(searchQuery, activeTab, 1);
  }, [searchQuery, activeTab, executeSearch, handleSearch]);

  const resetSearch = useCallback(() => {
    invalidateSearch();
    showHeader();
    setSearchQuery.complete(searchQuery, "");
    setAccounts([]);
    setContentPages(NO_PAGES);
    setAccountsPagination(null);
    setContentPagination(null);
    setSuggestions([]);
    setTypedPeople([]);
    setHasSearched(false);
    lastQuery.current = "";
  }, [showHeader, setSearchQuery, searchQuery, invalidateSearch]);

  const clearSearchText = useCallback(() => {
    if (hasSearched) resetSearch();
    else setSearchQuery.complete(searchQuery, "");
  }, [hasSearched, resetSearch, setSearchQuery, searchQuery]);

  const handleReplaceSearchBox = useCallback((term: string) => {
    setSearchQuery(term);
    inputRef.current?.focus();
  }, [setSearchQuery]);

  // Propagate follow state changes to account list
  const handleFollowChange = useCallback((address: string, newState: FollowState) => {
    setAccounts((prev) =>
      prev.map((a) =>
        a.address.toLowerCase() === address.toLowerCase()
          ? { ...a, isFollowing: newState.isFollowing, isFollowRequestPending: newState.isFollowRequestPending }
          : a,
      ),
    );
  }, []);

  const contentKeyExtractor = useCallback(
    (item: SearchContentResult, index: number) => `content-${item.tokenId}-${index}`,
    [],
  );

  const contentVisibility = useMemo(() => createFeedVisibilityStore(false), []);
  const trendingVisibility = useMemo(() => createFeedVisibilityStore(false), []);
  const trendingKeyExtractor = useCallback(
    (item: UnifiedFeedItem, index: number) => `trending-${item.tokenId ?? item.id}-${index}`,
    [],
  );
  const trendingViewability = useFeedCardVisibility(
    trendingKeyExtractor as (item: unknown, index: number) => string,
    trendingVisibility,
  );
  const wall = useScrollerWall((!!scroller || !!browseCategory) && !hasSearched, browseCategory,
    activeTab === "all" ? "all" : (TABS.find((tab) => tab.key === activeTab)?.postType as FeedPostType) ?? "all", !scroller);
  const wallItems = useMemo(() => (scroller ? wallRows(wall.items) : []), [scroller, wall.items]);
  // The first rows of the popular wall stand above the lists.
  const wallListRows = useMemo(() => (browseCategory ? wallItems : wallItems.slice(WALL_LEAD_ROWS)), [browseCategory, wallItems]);
  const wallRowDrawn = useAskAhead(wallListRows.length, wall.loadMore, WALL_ROWS_AHEAD);
  const topicDrawn = useAskAhead(wall.items.length, wall.loadMore);
  const earnedRows = !browseCategory && earnedSort !== "reactions";
  const renderTrendingItem = useCallback(
    ({ item, index }: { item: UnifiedFeedItem; index: number }) => {
      if (browseCategory && reading.current) topicDrawn(index);
      return <>
        {earnedRows ? <EarnedLine item={item} sort={earnedSort} rank={index + 1} /> : null}
        <VisibleExploreCard item={item} rowKey={trendingKeyExtractor(item, index)} store={trendingVisibility} />
      </>;
    },
    [trendingKeyExtractor, trendingVisibility, earnedRows, earnedSort, browseCategory, topicDrawn],
  );

  // Only rows in view may hold a native player, and only one autoplays.
  // Without this FeedCard defaults to visible + autoplay for every row, so
  // every live card streamed and every video played at once.
  const {
    viewabilityConfig,
    onViewableItemsChanged,
  } = useFeedCardVisibility(contentKeyExtractor as (item: unknown, index: number) => string, contentVisibility);

  const renderContentItem = useCallback(
    ({ item, index }: { item: SearchContentResult; index: number }) => {
      // A search asks for what fills the screen. The rest once a finger moves it.
      if (reading.current) postDrawn(index);
      const key = contentKeyExtractor(item, index);
      return <VisibleSearchCard item={item} rowKey={key} store={contentVisibility} />;
    },
    [contentKeyExtractor, contentVisibility, postDrawn],
  );

  const renderAccountItem = useCallback(
    ({ item, index }: { item: SearchAccountResult; index: number }) => {
      if (reading.current) personDrawn(index);
      return (
        <PaneRow first={index === 0} last={index === accounts.length - 1}>
          <View style={{ paddingHorizontal: flat ? 16 : 12 }}>
            <SearchAccountCard account={item} onFollowChange={handleFollowChange} last={index === accounts.length - 1} />
          </View>
        </PaneRow>
      );
    },
    [handleFollowChange, personDrawn, accounts.length, flat],
  );

  const accountKeyExtractor = useCallback(
    (item: SearchAccountResult, index: number) => `account-${item.address}-${index}`,
    [],
  );

  const AccountsCarousel = useMemo(() => {
    if (activeTab !== "all" || accounts.length === 0) return null;

    return (
      <ExploreSection first icon="accounts" title={t("screens.accounts")} action={t("search.seeAll")} onAction={() => handleTabChange("accounts")}>
        <FadeEdgeRow
          fadeWidth={CHIP_FADE}
          style={{ marginHorizontal: flat ? -EXPLORE_GUTTER : -12 }}
          contentContainerStyle={{ paddingHorizontal: flat ? EXPLORE_GUTTER - 6 : 6 }}
        >
          {accounts.map((account) => (
            <SearchAccountChip
              key={account.address}
              account={account}
              onFollowChange={handleFollowChange}
            />
          ))}
        </FadeEdgeRow>
      </ExploreSection>
    );
  }, [activeTab, accounts, handleFollowChange, handleTabChange, flat, t]);

  // Scroller: posts are a two-column wall. With no topic picked the discovery
  // lists sit after its first rows, as on phone web.
  const { width: screenWidth } = useWindowDimensions();
  const { menu: tileMenu, hold: holdTile } = useHeldPostMenu();
  const openTile = useOpenTile();
  const weekRows = useMemo(() => wallRows(trendingVideos), [trendingVideos]);
  const resultRows = useMemo(() => (scroller ? wallRows(visibleContent.map(toFeedItem)) : []), [scroller, visibleContent]);
  const resultRowDrawn = useAskAhead(resultRows.length, askMore, WALL_ROWS_AHEAD);
  const renderTileRow = useCallback(({ item, index }: { item: UnifiedFeedItem[]; index: number }) => {
    if (reading.current) (hasSearched ? resultRowDrawn : wallRowDrawn)(index);
    return <ScrollerTileRow items={item} screenWidth={screenWidth} onOpen={openTile} onHold={holdTile} />;
  }, [screenWidth, openTile, holdTile, hasSearched, resultRowDrawn, wallRowDrawn]);
  const wallLead = useMemo(() => {
    if (!scroller) return null;
    if (wall.loading) return <ScrollerWallLoading screenWidth={screenWidth} />;
    if (wall.failed) {
      return <LoadErrorState art="search" onRetry={() => void wall.retry()} />;
    }
    return browseCategory ? null : wallItems.slice(0, WALL_LEAD_ROWS).map((row) => (
      <ScrollerTileRow key={wallRowKey(row)} items={row} screenWidth={screenWidth} onOpen={openTile} onHold={holdTile} />
    ));
  }, [scroller, wall.loading, wall.failed, wall.retry, browseCategory, wallItems, screenWidth, openTile, holdTile, t]);

  const ListFooter = useMemo(() => {
    if (loadingMore || video.pending === "append") {
      return (
        <View className="py-4">
          <FeedCardSkeleton count={3} />
        </View>
      );
    }

    const activePagination = activeTab === "accounts" ? accountsPagination : video.results ?? contentPagination;
    // A keyword page may be empty after narrowing to this author.
    if (scopedSearch && activePagination?.hasMore) {
      return (
        <TouchableOpacity accessibilityRole="button" className="py-4" onPress={handleLoadMore}>
          <Text className="text-center text-theme-neutrals-300">{t("common.loadMore")}</Text>
        </TouchableOpacity>
      );
    }

    return null;
  }, [loadingMore, video.results, video.pending, activeTab, accountsPagination, contentPagination, scopedSearch, handleLoadMore, t]);

  const handleCleanListLayout = useCallback((e: LayoutChangeEvent) => {
    cleanListY.current = e.nativeEvent.layout.y;
  }, []);
  const handleNewMembersLayout = useCallback((layout: { y: number; height: number }) => {
    newMembersLayout.current = { y: cleanListY.current + layout.y, height: layout.height };
  }, []);
  // Built once and kept while what it shows is unchanged. Inline, it was a new
  // header on every key typed in the search box, and the whole Explore list
  // under the keyboard was redrawn for each letter.
  const hasTrending = !trendingLoading && trendingVideos.length > 0;
  const idleHeader = useMemo(() => (
    <>
    {/* The clean list (web's ExplorePhoneHome): category words, then
        recent searches, trending tags, who is live, top tokens and
        people, one line each. A category word swaps it for that
        category's newest posts. */}
    {/* Always there, "For You" first: the words fill in sideways when they
        arrive and the page under them never moves. */}
    <ExploreCategoryWords
      categories={categories}
      value={browseCategory}
      onChange={pickBrowseCategory}
    />
    {wallLead}
    {!browseCategory && (
      <View onLayout={handleCleanListLayout}>
        <ExploreCleanList
          recentSearches={searchHistory}
          onSearch={handleSuggestionClick}
          onRemoveSearch={handleRemoveHistory}
          onClearSearches={handleClearHistory}
          onTopic={handleExploreTopic}
          onNewMembersLayout={handleNewMembersLayout}
        />
      </View>
    )}
    {/* Shown while the list loads too: arriving with the posts, it pushed
        the first of them down a row. */}
    {!browseCategory && (hasTrending || activeTab !== "live") && (
      <ExploreSection icon="posts" title={t(TRENDING_LABEL[activeTab] || "search.trendingThisWeek")}>
        {activeTab === "live" ? <View /> : <TrendSortWords value={earnedSort} onChange={setTrendSort} />}
      </ExploreSection>
    )}
    {scroller && !browseCategory && (hasTrending
      ? weekRows.slice(0, WALL_WEEK_ROWS).map((row) => (
        <ScrollerTileRow key={wallRowKey(row)} items={row} screenWidth={screenWidth} onOpen={openTile} onHold={holdTile} />
      ))
      : !trendingLoading && activeTab !== "live" && earnedRows ? <EarnedEmpty sort={earnedSort} /> : null)}
    </>
  ), [categories, browseCategory, pickBrowseCategory, searchHistory, handleSuggestionClick, handleRemoveHistory, handleClearHistory, handleExploreTopic, handleCleanListLayout, handleNewMembersLayout, hasTrending, trendingLoading, activeTab, earnedSort, earnedRows, wallLead, scroller, weekRows, screenWidth, openTile, holdTile, t]);

  const destinations = useExploreDestinations(activeTab === "all" ? searchQuery.trim() : "");

  const renderContent = () => {
    // Loading
    if (loading) {
      return (
        <View style={{ paddingTop: headerHeight + 8 }}>
          {destinations}
          <PageContentSkeleton count={8} style={{ paddingTop: destinations ? 0 : 8 }} />
        </View>
      );
    }

    if (hasSearched) {
      // "accounts" tab → vertical list of account cards
      if (activeTab === "accounts") {
        if (accounts.length === 0) {
          return (
            <View style={{ paddingTop: headerHeight }}>
              <PageEmpty icon="accounts" title={t("search.noAccountsFound")} />
            </View>
          );
        }

        return (
          <Animated.FlatList
            key="accounts"
            data={accounts}
            renderItem={renderAccountItem}
            keyExtractor={accountKeyExtractor}
            initialNumToRender={12}
            maxToRenderPerBatch={10}
            windowSize={9}
            removeClippedSubviews={false}
            onEndReached={handleLoadMore}
            onEndReachedThreshold={PAGE_LEAD}
            ListFooterComponent={ListFooter}
            {...panelEvents}
            onScroll={scrollHandler}
            scrollEventThrottle={16}
            scrollIndicatorInsets={{ top: headerHeight }}
            refreshControl={
              <DeHubRefreshControl
                refreshing={refreshing}
                onRefresh={handleRefresh}
                tintColor="#fff"
                progressViewOffset={headerHeight}
              />
            }
            showsVerticalScrollIndicator={false}
            contentContainerStyle={{ paddingHorizontal: 0, paddingTop: headerHeight + 8, paddingBottom: insets.bottom + 80 }}
          />
        );
      }

      // "all" or a content tab — horizontal accounts carousel + content list
      const refreshControl = (
        <DeHubRefreshControl
          refreshing={refreshing || video.pending === "refresh"}
          onRefresh={handleRefresh}
          tintColor="#fff"
          progressViewOffset={headerHeight}
        />
      );

      const renderEmptyState = () => (
        <View style={{ paddingTop: headerHeight }}>
          <PageEmpty icon="search" title={t("explorePage.noResults")} />
        </View>
      );

      const showRift = DIGITAL_PURCHASES_ENABLED && activeTab === "all" && isDhbListingQuery(searchQuery);
      const isEmpty = !destinations && !showRift && visibleContent.length === 0 && accounts.length === 0;

      if (isEmpty && !(scopedSearch && videoHasMore)) {
        return (
          activeTab === "videos" ? (
            <ScrollView contentContainerStyle={{ flexGrow: 1 }} refreshControl={refreshControl}>
              {renderEmptyState()}
            </ScrollView>
          ) : renderEmptyState()
        );
      }

      const shared = {
        onEndReached: askMore,
        onEndReachedThreshold: PAGE_LEAD,
        ListHeaderComponent: destinations || showRift
          ? <>{destinations}{showRift && <DhbListingSoon />}{AccountsCarousel}</>
          : AccountsCarousel,
        keyboardShouldPersistTaps: "handled" as const,
        ListFooterComponent: ListFooter,
        ...panelEvents,
        onScroll: scrollHandler,
        scrollEventThrottle: 16,
        scrollIndicatorInsets: { top: headerHeight },
        refreshControl,
        showsVerticalScrollIndicator: false,
        contentContainerStyle: { paddingHorizontal: 0, paddingTop: headerHeight + 8, paddingBottom: insets.bottom + 80 },
      };
      if (scroller) {
        return (
          <Animated.FlatList
            key="tiles"
            data={resultRows}
            renderItem={renderTileRow}
            keyExtractor={wallRowKey}
            initialNumToRender={4}
            maxToRenderPerBatch={3}
            windowSize={7}
            ListEmptyComponent={destinations ? null : (
              <PageEmpty icon="search" title={t("search.noContentResults")} />
            )}
            {...shared}
          />
        );
      }

      return (
        // Its own key: a list may not gain or lose its "what is on screen"
        // handler while mounted, and the others here have none.
        <Animated.FlatList
          key="results"
          data={visibleContent}
          initialNumToRender={2}
          maxToRenderPerBatch={1}
          windowSize={7}
          removeClippedSubviews={false}
          renderItem={renderContentItem}
          keyExtractor={contentKeyExtractor}
          viewabilityConfig={viewabilityConfig}
          onViewableItemsChanged={onViewableItemsChanged}
          ListEmptyComponent={
            !destinations && accounts.length > 0 ? (
              <PageEmpty icon="search" title={t("search.noContentResults")} />
            ) : null
          }
          {...shared}
        />
      );
    }

    const q = searchQuery.trim();
    const isTyping = q.length > 0;
    const SUGGEST_THRESHOLD = 2;

    // Focused + short query → recent searches
    if (inputFocused && q.length < SUGGEST_THRESHOLD && searchHistory.length > 0) {
      return (
        // Minimal and System: no grouped box, the rows run the full width, each
        // with its own hairline, and only the text keeps the 16pt inset.
        <ScrollView
          className={flat ? undefined : "px-4"}
          style={{ flex: 1 }}
          contentContainerStyle={{ paddingTop: headerHeight + 12, paddingBottom: TAB_BAR_CONTENT_INSET + 24 }}
          keyboardDismissMode="on-drag"
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <ThemePanel frost={12} className={flat ? undefined : "rounded-xl overflow-hidden bg-theme-neutrals-800"}>
          <View className="flex-row items-center justify-between px-4 pt-3 pb-1">
            <Text className="text-theme-neutrals-400 text-xs font-semibold">
              {t("search.recentSearches")}
            </Text>
            <TouchableOpacity
              onPress={handleClearHistory}
              accessibilityRole="button"
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              className="flex-row items-center"
            >
              <Icon name="Trash2" size={14} color="#9CA3AF" />
              <Text className="text-theme-neutrals-400 text-xs font-semibold ml-1">
                {t("search.clearHistory")}
              </Text>
            </TouchableOpacity>
          </View>
            {topHistorySubset(searchHistory, 5).map((item, index, shown) => (
              <SwipeableRow
                key={`history-${item}`}
                backgroundClassName="bg-transparent"
                actions={[{
                  key: "delete",
                  label: t("common.delete"),
                  icon: "Trash2",
                  color: "#DC2626",
                  destructive: true,
                  onPress: () => handleRemoveHistory(item),
                }]}
              >
                <TouchableOpacity
                  className="pl-4 pr-2 py-2.5 flex-row items-center"
                  onPress={() => handleSuggestionClick(item)}
                  activeOpacity={0.8}
                  style={flat ? minimalRow : {
                    borderBottomWidth: index === shown.length - 1 ? 0 : StyleSheet.hairlineWidth,
                    borderBottomColor: "#333",
                  }}
                >
                  <Icon name="Clock" size={18} color="#9CA3AF" />
                  <Text className="text-theme-neutrals-100 flex-1 ml-3" numberOfLines={1}>
                    {item}
                  </Text>
                  <TouchableOpacity
                    onPress={() => handleRemoveHistory(item)}
                    accessibilityRole="button"
                    accessibilityLabel={t("search.removeFromHistory", { query: item })}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    className="w-8 h-6 items-center justify-center"
                  >
                    <Icon name="X" size={16} color="#9CA3AF" />
                  </TouchableOpacity>
                </TouchableOpacity>
              </SwipeableRow>
            ))}
          </ThemePanel>
        </ScrollView>
      );
    }

    // Focused + >=threshold → suggestions
    const hasSuggestions = suggestions.length > 0 || typedPeople.length > 0;
    if (isTyping && (destinations || hasSuggestions)) {
      return (
        // Same flat, full-width hairline rows as recent searches.
        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={{ paddingTop: headerHeight + (destinations ? 8 : 12), paddingBottom: TAB_BAR_CONTENT_INSET + 24 }}
          keyboardDismissMode="on-drag"
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {destinations}
          {hasSuggestions && <ThemePanel frost={12} className={flat ? undefined : "mx-4 rounded-xl overflow-hidden bg-theme-neutrals-800"}>
            {typedPeople.map((person, index) => (
              <View key={`person-${person.address}`} className="px-4">
                <SearchAccountCard account={person} brief last={index === typedPeople.length - 1 && !suggestions.length} />
              </View>
            ))}
            {suggestions.map((item, index) => (
              <TouchableOpacity
                key={`sugg-${index}`}
                className="px-4 py-3 flex-row items-center"
                onPress={() => handleSuggestionClick(item)}
                activeOpacity={0.8}
                style={flat ? minimalRow : {
                  borderBottomWidth: index === suggestions.length - 1 ? 0 : StyleSheet.hairlineWidth,
                  borderBottomColor: "#333",
                }}
              >
                <Icon name="Search" size={18} color="#9CA3AF" />
                <Text className="text-theme-neutrals-100 flex-1 ml-3" numberOfLines={1}>
                  {item}
                </Text>
                <TouchableOpacity
                  className="w-8 h-8 rounded-xl bg-theme-neutrals-700 items-center justify-center"
                  style={flat ? styles.minimalOutlineBtn : undefined}
                  onPress={() => handleReplaceSearchBox(item)}
                  accessibilityRole="button"
                  accessibilityLabel={t("search.fillQuery", { query: item })}
                >
                  <Icon name="ArrowUpLeft" size={16} color="#E5E7EB" />
                </TouchableOpacity>
              </TouchableOpacity>
            ))}
          </ThemePanel>}
        </ScrollView>
      );
    }

    // Not typing / not focused → new members, then trending
    const idle = {
      ref: idleListRef,
      onTouchStart: () => {
        if (!settleTimer.current) return;
        clearInterval(settleTimer.current);
        settleTimer.current = null;
        navigation.setParams({ section: undefined });
      },
      keyboardDismissMode: "on-drag",
      keyboardShouldPersistTaps: "handled",
      style: { flex: 1 },
      showsVerticalScrollIndicator: false,
      ...panelEvents,
      onScroll: scrollHandler,
      scrollEventThrottle: 16,
      scrollIndicatorInsets: { top: headerHeight },
      contentContainerStyle: { paddingTop: headerHeight, paddingBottom: insets.bottom + 80 },
      ListHeaderComponent: idleHeader,
    } as const;
    if (scroller) {
      return (
        <Animated.FlatList
          key="wall"
          {...idle}
          data={wallListRows}
          renderItem={renderTileRow}
          keyExtractor={wallRowKey}
          initialNumToRender={browseCategory ? 4 : 1}
          maxToRenderPerBatch={3}
          windowSize={7}
          onEndReached={wall.loadMore}
          onEndReachedThreshold={PAGE_LEAD}
          ListEmptyComponent={browseCategory && !wall.loading && !wall.failed ? <PageEmpty icon="search" title={t("explorePage.noResults")} /> : null}
        />
      );
    }
    const list = browseCategory
      ? { rows: wall.items, loading: wall.loading, failed: wall.failed, retry: wall.retry }
      : { rows: trendingVideos, loading: trendingLoading, failed: trendingFailed, retry: () => retryIdle.current() };
    return (
      <Animated.FlatList
        key="idle"
        {...idle}
        data={list.loading ? NO_ROWS : list.rows}
        renderItem={renderTrendingItem}
        keyExtractor={trendingKeyExtractor}
        viewabilityConfig={trendingViewability.viewabilityConfig}
        onViewableItemsChanged={trendingViewability.onViewableItemsChanged}
        initialNumToRender={2}
        maxToRenderPerBatch={1}
        windowSize={7}
        removeClippedSubviews={false}
        onEndReached={browseCategory ? wall.loadMore : undefined}
        onEndReachedThreshold={PAGE_LEAD}
        ListEmptyComponent={list.loading ? (
          <View className="px-2 pt-2">
            <FeedCardSkeleton count={3} />
          </View>
        ) : list.failed ? (
          <LoadErrorState art="search" onRetry={() => void list.retry()} />
        ) : browseCategory ? (
          <PageEmpty icon="search" title={t("explorePage.noResults")} />
        ) : earnedRows ? (
          <EarnedEmpty sort={earnedSort} />
        ) : (
          <PageEmpty icon="search" title={t("search.noTrendingThisWeek")} />
        )}
      />
    );
  };

  return (
    <View className="flex-1 bg-theme-neutrals-900">
      <LiveWhileFocused
        content={contentVisibility}
        trending={trendingVisibility}
        hasSearched={hasSearched}
        inputFocused={inputFocused}
      />
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        keyboardVerticalOffset={Platform.OS === "ios" ? keyboardOffset : 0}
      >
        <MenuViewport><UnderHeader height={headerHeight}>{renderContent()}</UnderHeader></MenuViewport>
      </KeyboardAvoidingView>

      {/* Declared after the content on purpose: it is positioned over the
          lists, and on Android sibling order decides what draws on top. */}
      <View ref={headerRef} style={styles.header}>
        {/* Web's Explore island: title, icon tabs, then the search box and its
            filter square, all in one capsule that stays pinned while the
            results scroll underneath. */}
        <ScreenHeader
          icon="search"
          title={t("nav.explore")}
          canGoBack={route.name === ScreenNames.Search}
          // The pill is just the search, over everything. The sliders button
          // pulls the options out under it: what to search and the filters.
          pillLine={
            <>
              <DeferredTextInput
                ref={inputRef}
                className="flex-1 text-white"
                style={[SEARCH_INPUT_CLEAR, styles.pillInput, scroller ? { fontSize: 16, color: "#FFFFFF" } : null]}
                selectionColor={scroller ? scroller.tabIconActive : undefined}
                placeholder={theme === "immersive" ? t("common.search") : t("search.searchDehub")}
                placeholderTextColor="#9CA3AF"
                value={searchQuery}
                onChangeText={(next) => {
                  // Emptied with the keyboard: back to Explore, as the old
                  // clear button did.
                  if (!next && hasSearched) resetSearch();
                  else {
                    if (activeTab === "videos" && next.trim() !== searchQuery.trim()) {
                      invalidateSearch();
                      setVideoQuery(null);
                      setContentPages(NO_PAGES);
                      setContentPagination(null);
                    }
                    setSearchQuery(next);
                  }
                }}
                onSubmitEditing={handleSearch}
                onFocus={() => {
                  setInputFocused(true);
                  showHeader();
                }}
                onBlur={() => setInputFocused(false)}
                returnKeyType="search"
                autoCapitalize="none"
                autoCorrect={false}
              />
              {loading ? (
                <ActivityIndicator size="small" color="#9CA3AF" style={styles.fieldAction} />
              ) : null}
              {/* Text in the box: the X is always there and empties it, back to
                  Explore if a search had run. iPhone keyboards have no clear key. */}
              {searchQuery ? (
                <TouchableOpacity
                  testID="explore-clear-search"
                  accessibilityRole="button"
                  accessibilityLabel={t("common.clear")}
                  onPress={clearSearchText}
                  hitSlop={6}
                  style={styles.fieldAction}
                >
                  <View style={[styles.closeKeyboard, isLight && styles.closeKeyboardLight]}>
                    <Icon name="X" size={13} color={isLight ? "#3F3F46" : "#E4E4E7"} strokeWidth={2.6} />
                  </View>
                </TouchableOpacity>
              ) : null}
              {/* Keyboard up with an empty box: an X closes it, so the tab bar
                  and the page are never stuck under the keyboard. */}
              {inputFocused && !searchQuery ? (
                <TouchableOpacity
                  testID="explore-close-keyboard"
                  accessibilityRole="button"
                  accessibilityLabel={t("common.close")}
                  onPress={closeKeyboard}
                  hitSlop={6}
                  style={styles.fieldAction}
                >
                  <View style={[styles.closeKeyboard, isLight && styles.closeKeyboardLight]}>
                    <Icon name="X" size={13} color={isLight ? "#3F3F46" : "#E4E4E7"} strokeWidth={2.6} />
                  </View>
                </TouchableOpacity>
              ) : null}
              <TouchableOpacity
                testID="explore-options-toggle"
                accessibilityRole="button"
                accessibilityLabel={filterPanelVisible ? t("search.closeFilterOptions") : t("search.openFilterOptions")}
                accessibilityState={{ expanded: filterPanelVisible }}
                onPress={() => setFilterPanelVisible((v) => !v)}
                hitSlop={4}
                style={styles.fieldAction}
              >
                <FilterToggleIcon open={filterPanelVisible} />
              </TouchableOpacity>
            </>
          }
          drawerOpen={filterPanelVisible}
          onRestHeight={takeHeaderHeight}
        >
          <PageTabs
            iconOnly
            value={activeTab}
            onChange={handleTabChange}
            tabs={(hasSearched ? TABS : EXPLORE_TABS).map((tab) => ({
              id: tab.key,
              label: t(tab.labelKey),
              icon: (ink: string) => <Icon name={tab.icon} size={16} color={ink} />,
            }))}
          />

          {/* Sort, category and date, applied to the results below. Post type
              and content access stay hidden: the tab row above already is the
              post type, and search results carry no access flags. */}
          <FeedFilterPanel
            visible
            embedded
            fit
            filters={filters}
            onFiltersChange={setFilters}
            categories={categories}
            selectedCategory={selectedCategory === "All" ? undefined : selectedCategory}
            onCategoryPress={setSelectedCategory}
            onResetFilters={hasSearchFilters ? handleResetFilters : undefined}
            hidePostType
            hideContentAccess
            maxHeight={300}
          />
        </ScreenHeader>
      </View>
      <DeHubRefreshMark refreshing={refreshing} topInset={headerHeight} />
      {scroller ? <HeldPostMenu menu={tileMenu} /> : null}
    </View>
  );
};

/**
 * The filter toggle: open, the sliders spin into a glowing X that closes the
 * panel, the same turn web's toggle makes (and the home toggle into its back
 * arrow).
 */
const FilterToggleIcon = React.memo(({ open }: { open: boolean }) => {
  // The glow follows the ink, so it still shows on the light theme.
  const { isLight } = useAppTheme();
  const glow = isLight ? "#18181B" : "#F4F4F5";
  const progress = useSharedValue(open ? 1 : 0);
  useEffect(() => {
    progress.value = withTiming(open ? 1 : 0, { duration: 250, easing: Easing.inOut(Easing.ease) });
  }, [open, progress]);
  const slidersStyle = useAnimatedStyle(() => ({
    opacity: Math.max(0, 1 - progress.value * 2),
    transform: [{ rotate: `${progress.value * 180}deg` }],
  }));
  const closeStyle = useAnimatedStyle(() => ({
    opacity: Math.max(0, progress.value * 2 - 1),
    transform: [{ rotate: `${(progress.value - 1) * 180}deg` }],
  }));
  const glowStyle = useAnimatedStyle(() => ({
    opacity: progress.value,
    transform: [{ scale: 0.6 + progress.value * 0.4 }],
  }));
  return (
    <View style={styles.toggleIcon}>
      <Animated.View pointerEvents="none" style={[styles.toggleGlow, glowStyle]}>
        <Svg width="100%" height="100%">
          <Defs>
            <RadialGradient id="exploreFilterGlow" cx="50%" cy="50%" rx="50%" ry="50%">
              <Stop offset="0" stopColor={glow} stopOpacity={isLight ? 0.22 : 0.55} />
              <Stop offset="0.6" stopColor={glow} stopOpacity={isLight ? 0.06 : 0.15} />
              <Stop offset="1" stopColor={glow} stopOpacity={0} />
            </RadialGradient>
          </Defs>
          <Rect width="100%" height="100%" fill="url(#exploreFilterGlow)" />
        </Svg>
      </Animated.View>
      <Animated.View style={[styles.toggleGlyph, slidersStyle]}>
        <Icon name="SlidersHorizontal" size={18} color="#71717A" />
      </Animated.View>
      <Animated.View style={[styles.toggleGlyph, closeStyle]}>
        <Icon name="X" size={18} color="#F4F4F5" />
      </Animated.View>
    </View>
  );
});

const styles = StyleSheet.create({
  toggleIcon: { width: 28, height: 28, alignItems: "center", justifyContent: "center" },
  toggleGlow: { position: "absolute", top: 0, bottom: 0, left: 0, right: 0 },
  toggleGlyph: { position: "absolute" },
  // Over the content, not above it — so it can slide out without the lists
  // below resizing on every frame of the animation.
  header: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    zIndex: 10,
  },
  fieldAction: { width: 32, height: 32, alignItems: "center", justifyContent: "center" },
  closeKeyboard: {
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255,255,255,0.16)",
  },
  closeKeyboardLight: { backgroundColor: "rgba(0,0,0,0.10)" },
  pillInput: { height: PILL_ROW_HEIGHT, paddingVertical: 0, paddingHorizontal: 6, fontSize: 15, backgroundColor: "transparent" },
  minimalOutlineBtn: {
    backgroundColor: "transparent",
    borderWidth: 1,
    borderColor: MINIMAL_HAIRLINE,
  },
});

export default SearchScreen;
