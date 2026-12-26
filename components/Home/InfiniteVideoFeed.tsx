import { useHomePostFilter } from "../../hooks/useHomePostFilter";
import { useUprightWindow } from "../../hooks/useUprightWindow";
import { isPostAuthorMuted, useMutedAuthorsVersion } from "../../libs/muted-authors";
import { spaceHomeAuthors } from "./spaceHomeAuthors";
import { placeQueuedBoosts } from "./placeQueuedBoosts";
import { MenuViewport } from "../Chat/MenuViewport";
import { useFeedScrollLifecycle } from "../../hooks/useFeedScrollLifecycle";
import { useFlingSettle } from "../../hooks/useFlingSettle";
import { useFrostFollow } from "../../hooks/useFrostFollow";
import { FrostFollowContext } from "../theme/CardFrost";
import { usePerfProbe, perfPropsEqual } from "../../libs/perfTrace";
import { useLaunchMotionStarted } from "../../libs/bootReveal";
import { useTranslation as _useCopy } from 'react-i18next';
import React, {
  memo,
  useCallback,
  useContext,
  useEffect,
  useReducer,
  useRef,
  useState,
  useMemo,
} from "react";
import { useFeedSurfaceActive } from "../../libs/visualActivity";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useNavigation, useScrollToTop } from "@react-navigation/native";
import { useIsFocusedLazy } from "../../hooks/useIsFocusedLazy";
import {
  View,
  Text,
  Pressable,
  NativeSyntheticEvent,
  NativeScrollEvent,
  Image,
  StyleSheet,
  LayoutAnimation,
  Platform,
  AppState,
  type LayoutChangeEvent,
} from "react-native";
import { FlashList, type FlashListRef, type ListRenderItem, type ViewToken } from "@shopify/flash-list";
import { DeHubLoader } from "../DeHubLoader";
import { feedDrawDistance, feedRenderBudget } from "../../libs/feed-render-budget";
import Animated from "react-native-reanimated";
import EmptyFeedState from "./EmptyFeedState";
import FeedCard, { resolveContentType } from "./FeedCard";
import FeedPostBgHost from "./FeedPostBgHost";
import { firstExternalUrl } from "../common/LinkPreviewCard";
import { prefetchLinkPreviews } from "../../libs/link-preview";
import { runWhenSettled } from "../../libs/run-when-settled";
import FeedCardSkeleton from "../Feed/FeedCardSkeleton";
import { RouteBusyContext } from "../../context/RouteBusyContext";
import { FeedSplitCommentsContext, type FeedSplitComments } from "./feedSplitComments";
import { DeHubRefreshControl, DeHubRefreshMark } from "../Feed/DeHubRefreshControl";
import Icon from "../ui/Icon";
import { homeRecoveryDelay } from "../../libs/homeRecoveryDelay";
import { emptyFeedPending, emptyFeedRecheck, feedIsNarrowed } from "../../libs/empty-feed";
import { useTranslation } from "react-i18next";
import useNewPostsSignal, { feedRowId } from "../../hooks/useNewPostsSignal";
import { setNewPostsBead } from "../../libs/new-posts-bead";
import { useAuthState } from "../../context/AuthContext";
import {
  getUnifiedFeed,
  UnifiedFeedItem,
  UnifiedFeedParams,
  isVideoItem,
  isLiveItem,
} from "../../services/feed.unified.service";
import { secondsToHMMSS } from "../../libs/date.util";
import { buildFeedImageUrls, getAvatarUrl, resolveThumbnail, getImageUrl, getBadgeUrl } from "../../libs/misc";
import { settleNewPhotoShapes } from "../../libs/image-size-hints";
import { measureImageAspect } from "../common/SmartImage";
import { theme } from "../../theme";
import {
  createPostViewTracker,
  forceFlushBatchViews,
  type TokenId,
} from "../../services/view.service";
import { feedEvents } from "../../libs/eventBus";
import { capFeedByAuthorAllowance } from "../../libs/postQuota";
import { isPostDeletedSync, useDeletedPostsVersion, warmDeletedPosts } from "../../libs/deleted-posts-store";
import { isDislikeGoneSync, useDislikedPostsVersion } from "../../libs/disliked-posts-store";
import { DislikeVanish } from "./DislikeVanish";
import { createFeedPageReader, nextFeedPage } from "../../libs/feed-pages";
import { captureScrollStopTouch, notifyFeedContact } from "../../libs/scrollActivity";
import {
  createFeedVisibilityStore,
  useRowVisibility,
  type FeedVisibilityStore,
} from "../../libs/feedVisibility";
import { mergeLiveCounts } from "../../libs/liveCounts";
import { useWatchedVideoIds, filterWatched } from "../../hooks/useWatchedVideos";
import { useLiveStreams } from "../../hooks/useLiveStreams";
import { TAB_BAR_CONTENT_INSET } from "../../navigation/tabBarLayout";
import { tabPressIntentOf } from "../../navigation/tabPressIntent";
import SuggestedAccountsSection from "./SuggestedAccountsSection";
import FeedAd from "./FeedAd";
import type { ServedAd } from "../../hooks/useAds";
import { useFeedAds } from "../../hooks/useFeedAds";
import ShortsCarousel, { ShortsRailSeat, useHomeShortsCarousel } from "./ShortsCarousel";
import { shortsBatchIndex } from '../../libs/shortsRotation';
import { useInfiniteQuery, useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import { getNFT } from "../../services/nft.service";
import { useBoostQueue } from "../../hooks/useSuperpowers";
import { useBoostHold } from "../../hooks/useBoostHold";
import { useAppTheme } from "../../context/ThemeContext";
import FeedLoadError from "../Feed/FeedLoadError";
import { subscribe as subscribeStore, useSnapshot } from "valtio";
import PendingPostCard from "../Upload/PendingPostCard";
import { tokenIdOf } from "../Upload/PendingPostBody";
import { postLandingActions, postLandingEvents, postLandingState, type PostLanding } from "../../libs/postLanding";
import { uploadState } from "../../store/upload.store";
import { FeedGridRow, FeedListRow } from "./FeedViewParts";
import { useFeedViewMode, type FeedViewTab } from "../../libs/feedViewMode";
import { openPostInFeedHost } from "../../libs/feedPostHost";
import { seedPostDetail, warmRequest } from "../../libs/navPrefetch";
import { ScreenNames } from "../../navigation/ScreenNames";
import HeldPostMenu, { useHeldPostMenu } from "./HeldPostMenu";
import { FEED_PAGE_LEAD } from "../../libs/pageLead";

export interface InfiniteVideoFeedHandle {
  scrollToTopAndRefresh: () => void;
  scrollToTop: () => void;
}

interface InfiniteVideoFeedProps {
  params?: Partial<UnifiedFeedParams>;
  pageSize?: number;
  /** False when this list is a hidden (kept-mounted) tab — pauses videos and tab-press refresh. */
  active?: boolean;
  /**
   * Whether a press on the bottom tab scrolls this list up and refreshes it.
   * Home passes false for its Videos and Live feeds: a press there goes back
   * to the Home feed instead (HomeScreen).
   */
  answersTabPress?: boolean;
  /** Home's main feed: a post the reader just sent lands at its top (libs/postLanding). */
  showPendingPost?: boolean;
  contentContainerStyle?: any;
  /**
   * The list runs under the system buttons (Home on Android),
   * so its last row also clears the buttons' strip.
   */
  underSystemBar?: boolean;
  headerComponent?: React.ReactNode;
  headerInset?: number;
  /**
   * Chrome that floats over the top of the list without a spacer of its own
   * (the system theme's capsule). The list starts flush with the top and the
   * first row makes this much room itself: the live stages row when it shows,
   * the first post otherwise (a video still runs under the capsule; only its
   * author and buttons move down).
   */
  firstRowInset?: number;
  hideNewPosts?: boolean;
  onEndReachedAll?: () => void;
  /** Reanimated worklet scroll handler — when provided, scroll events stay on the UI thread. */
  scrollHandler?: any;
  onScrollOffset?: (offsetY: number, deltaY: number) => void;
  onScrollEnd?: () => void;
  onClearFilters?: () => void;
  onRetry?: () => void;
  onRefresh?: () => void;
  onScrollBegin?: () => void;
  onCategorySelect?: (category: string) => void;
  feedRef?: React.MutableRefObject<InfiniteVideoFeedHandle | null>;
  /** Home "all" tab only: the most-viewed-this-month shorts rail. */
  showShortsCarousel?: boolean;
  /**
   * Show the SuperPowers boost slot at the top of this list.
   *
   * Only the main home feed sets it. A filtered or profile-scoped list is
   * somebody asking for particular posts, and dropping an unrelated boosted one
   * into that reads as a bug rather than as a boost.
   */
  showBoostSlot?: boolean;
  /**
   * Home's main feed: the View row (Posts / List / Grid) sits under the
   * header and the list follows the reader's pick (libs/feedViewMode).
   */
  viewModeTab?: FeedViewTab;
}

// Reserved height for the footer so its three states are interchangeable
// without resizing the list. Sized to the Riftn mark plus the padding the
// spinner block used to carry.
const FOOTER_SLOT = { height: 84 } as const;

// Hoisted: a fresh object literal here would re-configure the native scroll
// view on every render.
// FlashList anchors on the first visible row's key, so a row prepended while
// the viewer sits at the very top (the boost slot arrives after the first
// page) would be inserted ABOVE the anchor and the offset raised to hold
// position, leaving the boosted card scrolled off the top of the screen. The
// header is data row 0 for that reason (see listData): at the top the anchor
// is the header, and the boost lands below it. The threshold keeps a viewer
// already at the top pinned to the top. There is no minIndexForVisible:
// FlashList sets its own.
//
// The header stays the anchor for as long as any of it is on screen, not just
// up to the threshold, so past it the post under the reader is held by hand
// (see heldOffset).
const MAINTAIN_POSITION = { autoscrollToTopThreshold: 100 } as const;
/** Time away from the app after which the feed at the top is fetched again on return. */
const FEED_RESUME_REFRESH_MS = 5 * 60_000;

// Rows the capped list needs before it can scroll at all. Below this the feed
// pulls another page rather than sitting on a screenful of nothing.
const MIN_SCROLLABLE_ROWS = 6;

// Ceiling on top-up fetches per query. Covers the real case — a filtered feed
// whose first page caps to roughly half — while stopping a feed dominated by
// one capped author, or a failing endpoint, from walking every page on mount.
const MAX_TOP_UP_FETCHES = 3;

const DEFAULT_AVATAR = require("../../assets/default-avatar.png");

// The slot opening under the card: the rows below glide down; the card
// brings itself in (PendingPostCard).
const LANDING_INSERT = {
  duration: 420,
  update: { type: LayoutAnimation.Types.easeInEaseOut },
};
// The card and the real post trading places: one fades out as the other
// fades in, and anything that moves glides.
const LANDING_SWAP = {
  duration: 340,
  create: { type: LayoutAnimation.Types.easeInEaseOut, property: LayoutAnimation.Properties.opacity },
  update: { type: LayoutAnimation.Types.easeInEaseOut },
  delete: { type: LayoutAnimation.Types.easeInEaseOut, property: LayoutAnimation.Properties.opacity },
};

type FeedRow = UnifiedFeedItem & { __listKey: string; __boosted?: boolean; __shortsIndex?: number; __synthetic?: "header" | "suggested" | "shorts" | "pending" | "gridrow" | "ad"; __ad?: ServedAd; __gridItems?: FeedRow[] };

// Reanimated's wrapper, created once. It attaches the header worklet through
// FlashList's getScrollableNode and gives FlashList a no-op onScroll; FlashList
// still sees every scroll event through its own listener. Never
// renderScrollComponent, and never created inside the component: the first
// FlashList attempt (#925) remounted the list on every render and was reverted
// in #930.
const AnimatedFlashList = Animated.createAnimatedComponent(
  FlashList as unknown as React.ComponentType<any>,
) as unknown as typeof FlashList;

// Cells kept for reuse, across all item types. The pool evicts the newest
// cells first, so the header and suggested-accounts rows (the oldest) go last.
const MAX_POOLED_CELLS = Platform.OS === "android" ? 6 : 10;

// Suggested accounts retain their current position after the fifth post.
const SUGGEST_AFTER_INDEX = 4;

// The header and the suggested-accounts carousel are rows of their own, so a
// recycled post cell is never asked to grow a carousel it did not have.
const HEADER_ROW = { __listKey: "__feed-header", __synthetic: "header" } as FeedRow;
const SUGGESTED_ROW = { __listKey: "__suggested-accounts", __synthetic: "suggested" } as FeedRow;
// A post of the reader's own landing at the top (libs/postLanding).
const PENDING_ROW = { __listKey: "__pending-post", __synthetic: "pending" } as FeedRow;

/** The landing card is in the list while it comes in and while it rests there. */
function landingInList(landing: Pick<PostLanding, "phase"> | null | undefined): boolean {
  return !!landing && (landing.phase === "arriving" || landing.phase === "shown");
}
const sameToken = (item: unknown, tokenId: number) => {
  const it = item as { tokenId?: unknown; id?: unknown };
  return String(it.tokenId ?? it.id ?? "") === String(tokenId);
};

const DEFAULT_CONTENT_STYLE = { paddingHorizontal: 8, paddingTop: 4, paddingBottom: TAB_BAR_CONTENT_INSET };
const FLUSH_CONTENT_STYLE = { ...DEFAULT_CONTENT_STYLE, paddingTop: 0 };
const styles = StyleSheet.create({
  placeholder: { ...StyleSheet.absoluteFillObject, overflow: "hidden" },
  // Still measuring its first screen of posts behind the placeholder.
  undrawn: { opacity: 0 },
});

// A cell is only reused for a row of the same type, so a video card is never
// rebuilt into a gallery. Shorts render as videos in this list.
function feedRowType(item: FeedRow): string {
  if (item.__synthetic) return item.__synthetic;
  const type = resolveContentType(item);
  if (type === "short") return "video";
  if (type !== "image") return type;
  const it = item as any;
  const n = Array.isArray(it.imageUrls) && it.imageUrls.length > 0 ? it.imageUrls.length : it.imageUrl || it.thumbnailUrl ? 1 : 0;
  return n > 1 ? "gallery" : n === 1 ? "image" : "text";
}

// The id flattenFeedPages de-duplicates on, so it is unique. __listKey folds in
// the page and index, so it renames on every page shift.
function feedRowKey(item: FeedRow): string {
  if (item.__synthetic || item.__boosted) return item.__listKey;
  const it = item as any;
  const id = it.tokenId ?? it.id ?? it.stream?.tokenId ?? it.streamKey ?? it.stream?.id;
  return id != null ? `post-${id}` : item.__listKey;
}

// What the list is handed while its page is off screen. HomeScreen hides
// pages with display:none, and nothing under display:none is laid out, so
// FlashList measures its window and every row it mounts there as 0x0. With
// every row at y=0 each one counts as on screen: the list mounts the whole
// page of cards, and the first swipe in draws them stacked at the top until
// it has re-measured. FlatList stopped at initialNumToRender there instead.
const NO_ROWS: FeedRow[] = [];

// Longest the placeholder cards may stay over a list that has its posts, in
// case it never says it has drawn them. Shorter than a slow phone needs to
// draw the first cards, and the page goes blank between the two.
const LIST_PAINT_CAP_MS = 6000;

// The page on screen gets the live rows. A page that has not been laid out
// since the list mounted (the warm-up, or a filter change while it is off
// screen) gets none until it is, and a page that has left the screen keeps
// the rows it had rather than re-laying out on every patch of its cache.
// A page that leaves before its first posts were drawn (a link to Shorts opens
// Home on its first tab for a moment) hands its rows back too: kept, they were
// measured at 0x0, and Back then showed an empty page while they drew again.
function rowsForList(shown: FeedRow[], live: FeedRow[], active: boolean, laidOut: boolean): FeedRow[] {
  if (active) return live;
  if (!laidOut) return NO_ROWS;
  return shown === NO_ROWS ? live : shown;
}

// FlashList holds the first row on screen in place, and while any of the
// header row is on screen that row is the header. So a change between the
// header and the first post (the boost arriving, rotating or ending, the live
// stages bar growing or shrinking) moves the post under the reader and
// nothing moves it back. FlatList held the first post itself
// (minIndexForVisible: 1). Returns the offset that puts it back, or null when
// there is nothing to do: the post did not move, the header row was already
// off screen (FlashList holds the post then), or the reader is at the top,
// where a new boost is meant to show.
function heldOffset(offset: number, headerBottom: number, moved: number): number | null {
  if (Math.abs(moved) < 1) return null;
  if (offset <= MAINTAIN_POSITION.autoscrollToTopThreshold || offset >= headerBottom) return null;
  return Math.max(0, offset + moved);
}

// The first organic post: what the reader is looking at while the header row
// is still on screen.
function firstPostIndex(rows: readonly FeedRow[]): number {
  return rows.findIndex(row => !row.__synthetic && !row.__boosted);
}

// One row. Subscribes to its own visibility so a tick that moves another row
// on or off screen never reaches this one. Whether the list as a whole is on
// screen (active pager page, focused tab) is folded into the same store — see
// setLive below — so a tab switch reaches only the rows that were playing.
const VisibleFeedCard = memo(function VisibleFeedCard({
  item,
  store,
  onCategorySelect,
  topChromeInset,
  firstInFeed,
  hideDivider,
  scrollFeed,
}: {
  item: UnifiedFeedItem & { __listKey: string };
  store: FeedVisibilityStore;
  onCategorySelect?: (category: string) => void;
  topChromeInset?: number;
  firstInFeed: boolean;
  hideDivider?: boolean;
  scrollFeed?: FeedScroller;
}) {
  const { isVisible, isAutoplay } = useRowVisibility(store, item.__listKey);
  // Split comments: the row slides up under the chrome before the sheet
  // covers the bottom half, so the post stays in view above it.
  const rowRef = useRef<View>(null);
  const split = useMemo<FeedSplitComments | null>(() => scrollFeed ? {
    bringToTop: (onPlaced) => {
      const row = rowRef.current;
      if (!row) { onPlaced?.(undefined); return; }
      row.measureInWindow((_x, y, _w, h) => {
        const dy = y - scrollFeed.topTarget();
        // The list can't scroll above its top, so a post near the top of the
        // feed lands lower than the chrome; report where it really ends up.
        const moved = Math.abs(dy) > 2 ? scrollFeed.scrollBy(dy) : 0;
        onPlaced?.(Number.isFinite(y) && Number.isFinite(h) ? y - moved + h : undefined);
      });
    },
  } : null, [scrollFeed]);
  return (
    <FeedSplitCommentsContext.Provider value={split}>
    <View ref={rowRef} collapsable={false}>
    {/* No key here: a key per post remounted the whole card (about 200
        native views) every time FlashList recycled a cell, which was most of
        the slow frames while scrolling Home. */}
    <DislikeVanish tokenId={(item as any).tokenId ?? (item as any).id}>
    <FeedPostBgHost item={item} active={isVisible} topChromeInset={topChromeInset}>
    <FeedCard
      item={item}
      onCategorySelect={onCategorySelect}
      // On screen, so it may hold a player and answer a tap. Autoplay is
      // the separate, exclusive flag below — conflating the two meant the
      // second video on screen could not be started at all.
      isVisible={isVisible}
      isAutoplayActive={isAutoplay}
      enablePreview
      // Home's own feed: under the system theme its posts go cinematic.
      cinematic
      topChromeInset={topChromeInset}
      firstInFeed={firstInFeed}
      hideDivider={hideDivider}
    />
    </FeedPostBgHost>
    </DislikeVanish>
    </View>
    </FeedSplitCommentsContext.Provider>
  );
}, perfPropsEqual("FeedRow"));

/** Scrolls the Home list for split comments; one stable object per list. */
interface FeedScroller {
  /** Scrolls by dy, clamped at the top; returns how far it really moved. */
  scrollBy: (dy: number) => number;
  /** Window y the post's top should land on: just under the top chrome. */
  topTarget: () => number;
}

/** A live post with its /live stream folded on, kept per source row so the card's props stay equal. */
const liveRowCache = new WeakMap<object, { stream: unknown; row: object }>();

export const InfiniteVideoFeed: React.FC<InfiniteVideoFeedProps> = ({
  params,
  pageSize = 10,
  active = true,
  answersTabPress = true,
  showPendingPost = false,
  contentContainerStyle,
  underSystemBar = false,
  headerComponent,
  headerInset = 0,
  firstRowInset = 0,
  hideNewPosts = false,
  onEndReachedAll,
  scrollHandler,
  onScrollOffset,
  onScrollEnd,
  onClearFilters,
  onRetry,
  onRefresh: onRefreshProp,
  onScrollBegin,
  onCategorySelect,
  feedRef,
  showShortsCarousel = false,
  showBoostSlot = false,
  viewModeTab,
}) => {
  usePerfProbe("InfiniteVideoFeed");
  const { t: _copy } = _useCopy();
  interface FeedItem extends UnifiedFeedItem {
    __listKey: string;
  }
  const [refreshing, setRefreshing] = useState(false);
  const { isMinimal, theme: appTheme, skin } = useAppTheme();
  // Row visibility lives outside React state so a viewability tick re-renders
  // only the rows it changed, not every mounted cell. See libs/feedVisibility.
  // Created dark when this list mounts as a hidden pager page (the warm-up
  // mounts five of them), so a row never sees a true it has to take back.
  const visibilityStore = useMemo(
    () => createFeedVisibilityStore(active, Platform.OS === "android"),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );
  const visibleKeysRef = useRef<Set<string>>(new Set());
  const visibleCountIdsRef = useRef<number[]>([]);
  const listRef = useRef<FlashListRef<FeedRow>>(null);
  // The last stretch of a fling, brought to rest cleanly (hooks/useFlingSettle).
  const flingSettle = useFlingSettle(listRef);
  // Each card's frosted back travels with the list itself (hooks/useFrostFollow).
  const frost = useFrostFollow(listRef);
  // Posts (not videos) currently reported to their view tracker, by list key.
  const visibleTokensRef = useRef<Map<string, TokenId>>(new Map());
  const prevYRef = useRef(0);
  // Android's maintainVisibleContentPosition can preserve the old first row
  // when an async prepend lands, even with autoscrollToTopThreshold set. Keep
  // a one-shot correction for the boost slot so a viewer who is still at the
  // top actually sees the new position-zero row.
  const pendingBoostRevealRef = useRef(false);
  const revealedBoostRef = useRef<string | undefined>(undefined);
  // The first post and where it sat after the last layout, for heldOffset.
  const firstPostRef = useRef<{ key: string; y: number; headerBottom: number } | null>(null);
  // The rows the list was last handed (see rowsForList).
  const listRowsRef = useRef<FeedRow[]>(NO_ROWS);
  // Whether the list's view has been laid out on screen since it mounted.
  const laidOutRef = useRef(false);
  const [, drawRows] = useReducer((n: number) => n + 1, 0);
  const wasActiveRef = useRef(active);
  // Whether the list has drawn its first screen of posts. Until then the
  // placeholder cards stay up, so a tab never opens as an empty page.
  const [painted, setPainted] = useState(false);
  const markPainted = useCallback(() => setPainted(true), []);
  // Where the list is scrolled, for the boost reveal. Home drives onScroll with
  // the header's worklet, so handleScroll never runs there and prevYRef stays
  // 0; read from it, a boosted post that arrived after the reader had started
  // scrolling threw them back to the top. FlashList tracks the offset through
  // its own scroll listener whatever onScroll is, so no second worklet is
  // needed beside the header's.
  const readOffset = useCallback(() => listRef.current?.getAbsoluteLastScrollOffset() ?? 0, []);
  // Where the first post sits under the chrome, read at tap time.
  const chromeInsetRef = useRef(0);
  const feedScroller = useMemo<FeedScroller>(() => ({
    scrollBy: (dy) => {
      const from = readOffset();
      const to = Math.max(0, from + dy);
      listRef.current?.scrollToOffset({ offset: to, animated: true });
      return to - from;
    },
    topTarget: () => chromeInsetRef.current,
  }), [readOffset]);
  // Set for the life of a drag or fling. Count patches that would rewrite
  // cached pages mid-scroll — the live-count poll, the counts a fetched page
  // carries — wait on this and land from settleScroll().
  const scrollingRef = useRef(false);
  // Counts carried by pages fetched while scrolling, merged once it settles.
  const pendingFetchedRowsRef = useRef<any[]>([]);

  // Fixed-height top spacer.
  //
  // This used to be an animated height driven by `headerTranslateY`, which made
  // the list's own content box grow and shrink *while the user was scrolling*:
  //   - every frame of the 380ms header animation relaid out the whole content
  //     view (the scroll-time stutter), and
  //   - the content below shifted by up to `headerInset` px on top of the
  //     scroll itself, so a drag that reversed direction moved the feed at
  //     double speed and then stopped dead (the "jumps around" symptom).
  // The header is `position: absolute` over the pager (HomeScreen.styles
  // .headerClip), so it can slide away on its own without the list resizing —
  // and useCollapsibleHeader only hides it once scrollY has passed
  // `headerInset`, which keeps this spacer off-screen whenever it is gone.
  const topSpacerStyle = useMemo(() => ({ height: headerInset }), [headerInset]);
  // How far down anything pinned to the top of the list (the refresh mark,
  // the skeleton) has to sit to clear the header.
  const chromeInset = headerInset + firstRowInset;
  chromeInsetRef.current = chromeInset;
  const skeletonSpacerStyle = useMemo(() => ({ height: appTheme === "system" && !skin && firstRowInset ? headerInset : chromeInset }), [appTheme, skin, firstRowInset, headerInset, chromeInset]);
  // Whether the header row drew anything, so the room under floating chrome
  // goes to it rather than to the first post.
  const [headerFilled, setHeaderFilled] = useState(false);
  const handleHeaderContentLayout = useCallback((e: LayoutChangeEvent) => {
    // A page Home hides with display:none reports 0x0. That is not an empty
    // header: reading it as one moved the inset onto the first card and back
    // on every swipe in, shifting the whole page.
    if (e.nativeEvent.layout.width === 0) return;
    setHeaderFilled(e.nativeEvent.layout.height > 0);
  }, []);
  const headerContentStyle = useMemo(
    () => (firstRowInset && headerFilled ? { paddingTop: firstRowInset } : null),
    [firstRowInset, headerFilled],
  );
  const firstCardInset = firstRowInset && !headerFilled ? firstRowInset : undefined;
  // The skeleton's own gap under an empty header row: what is left of its
  // spacer once the header row's top spacer is drawn.
  const skeletonGapStyle = useMemo(
    () => ({ height: Math.max(0, skeletonSpacerStyle.height - headerInset) }),
    [skeletonSpacerStyle.height, headerInset],
  );

  const navigation = useNavigation<any>();
  // Posts, List or Grid (libs/feedViewMode). Lists without the View row stay posts.
  const pickedView = useFeedViewMode(viewModeTab ?? "home");
  const viewMode = viewModeTab ? pickedView : "posts";
  // List and Grid open a post the way a card's caption does.
  const openViewItem = useCallback((item: UnifiedFeedItem) => {
    const it = item as any;
    const tokenId = it.tokenId ?? it.id;
    if (tokenId == null) return;
    seedPostDetail(tokenId, item);
    warmRequest(`nft:${tokenId}`, () => getNFT(tokenId));
    const type = resolveContentType(item);
    if (type === "image" && openPostInFeedHost(tokenId)) return;
    navigation.navigate(ScreenNames.FeedDetail, { postId: String(tokenId) });
  }, [navigation]);
  const { menu: postMenu, hold: holdViewItem } = useHeldPostMenu();
  const isFocused = useIsFocusedLazy();
  const surfaceActive = useFeedSurfaceActive();
  const { t } = useTranslation();
  const { isSignedIn } = useAuthState();

  // On screen at all: the active pager page, on the focused bottom tab. This
  // used to be a `live` prop on every row, built into renderItem, so a switch
  // of either kind rebuilt renderItem and re-rendered every mounted cell of
  // every feed list — three lists, eleven viewports each — to stop or start
  // the two or three rows that were actually playing. The store tells just
  // those rows.
  useEffect(() => {
    visibilityStore.setLive(active && isFocused && surfaceActive);
  }, [visibilityStore, active, isFocused, surfaceActive]);

  // View tracking: map of tokenId -> tracker (for feed posts only, not videos)
  const viewTrackersRef = useRef<Map<string, ReturnType<typeof createPostViewTracker>>>(new Map());

  // The onViewableItemsChanged handler is frozen in a ref on first render
  // (FlatList refused a changing one) — and it reaches getViewTracker, which
  // reads isSignedIn. Captured directly, that meant a session that signed in
  // without remounting the feed kept minting anonymous trackers for the rest of
  // its life. A ref is the only value the frozen handler can see change.
  const isSignedInRef = useRef(isSignedIn);
  useEffect(() => { isSignedInRef.current = isSignedIn; }, [isSignedIn]);

  // Signing in or out changes where a view is attributed, so trackers minted
  // under the old state are stale. Dropping them lets the next viewability tick
  // rebuild them; pending dwell time is flushed rather than silently binned.
  useEffect(() => {
    viewTrackersRef.current.forEach((tracker) => tracker.cleanup());
    viewTrackersRef.current.clear();
    forceFlushBatchViews();
    // Every visible post starts over under the new trackers.
    visibleTokensRef.current = new Map();
    try { listRef.current?.recomputeViewableItems(); } catch {}
  }, [isSignedIn]);

  // Cleanup view trackers and flush batch on unmount
  useEffect(() => {
    return () => {
      viewTrackersRef.current.forEach(tracker => tracker.cleanup());
      viewTrackersRef.current.clear();
      forceFlushBatchViews();
    };
  }, []);

  // Get or create a view tracker for a feed post token
  const getViewTracker = useCallback((tokenId: TokenId) => {
    const key = String(tokenId);
    let tracker = viewTrackersRef.current.get(key);
    if (!tracker) {
      tracker = createPostViewTracker(tokenId, isSignedInRef.current);
      viewTrackersRef.current.set(key, tracker);
    }
    return tracker;
  }, []);

  // Viewability config: item is "viewable" when 50% visible
  const viewabilityConfig = useRef({
    itemVisiblePercentThreshold: 50,
    // Debounce viewability during flings so a row passing through the viewport
    // mid-fling never counts; the view tracker still measures dwell time itself.
    minimumViewTime: 250,
  }).current;

  // A hidden pager page never scrolls, so its rows stay "viewable" forever and
  // every cache patch re-ran this handler on a list nobody was looking at —
  // minting view trackers and queueing views for posts nobody saw.
  const activeRef = useRef(active);
  activeRef.current = active;

  // Handle viewable items change for visibility and view tracking.
  //
  // FlashList compares viewability by index and never resets it when the data
  // changes, so a row that replaced another at the same index is never
  // reported as changed. Everything here is rebuilt from the full visible set
  // on each tick instead of patched from `changed`, and the list is asked for
  // a fresh tick whenever the rows change (see the recompute effect below).
  const onViewableItemsChanged = useRef(({ viewableItems }: {
    viewableItems: ViewToken<FeedRow>[];
    changed: ViewToken<FeedRow>[];
  }) => {
    if (!activeRef.current) return;

    // A card that renders nothing (a post deleted in place, or one the App
    // Store build does not show) is a 0px row, and FlashList counts a 0px row
    // inside the viewport as fully viewable where FlatList never did. Left in,
    // it took the autoplay slot from the video under it and had a view
    // recorded that nobody saw.
    const hasHeight = (v: ViewToken<FeedRow>) =>
      v.index == null || (listRef.current?.getLayout(v.index)?.height ?? 1) > 0;

    // FlashList can report rows out of order. Pick the first live and video
    // by position while each row's layout is in hand.
    const next = new Set<string>();
    const nextTokens = new Map<string, TokenId>();
    const countIds = new Set<number>();
    let firstLive: ViewToken<FeedRow> | undefined;
    let firstVideo: ViewToken<FeedRow> | undefined;
    for (const token of viewableItems) {
      const item = token.item;
      if (!token.isViewable || !item?.__listKey) continue;
      if (item.__synthetic && item.__synthetic !== "gridrow") continue;
      if (!hasHeight(token)) continue;
      next.add(item.__listKey);
      if (item.__synthetic) continue;

      const countId = Number(feedRowId(item));
      if (countIds.size < 20 && Number.isSafeInteger(countId) && countId > 0) countIds.add(countId);
      const video = isVideoItem(item);
      const position = token.index ?? 0;
      if (isLiveItem(item)) {
        if (!firstLive || position < (firstLive.index ?? 0)) firstLive = token;
      } else if (video && (!firstVideo || position < (firstVideo.index ?? 0))) {
        firstVideo = token;
      }

      // Videos report playback separately. Other posts count on entry.
      const id = item.tokenId || (item as any).id;
      if (!video && id) nextTokens.set(item.__listKey, id);
    }
    visibleCountIdsRef.current = Array.from(countIds);
    visibleKeysRef.current = next;
    const autoplay = firstLive ?? firstVideo;
    visibilityStore.update(next, autoplay?.item.__listKey ?? null);

    const prevTokens = visibleTokensRef.current;
    prevTokens.forEach((id, key) => {
      if (nextTokens.has(key)) return;
      const tracker = getViewTracker(id);
      tracker.onVisibilityChange(0);
      tracker.cleanup();
      viewTrackersRef.current.delete(String(id));
    });
    nextTokens.forEach((id, k) => { if (!prevTokens.has(k)) getViewTracker(id).onVisibilityChange(0.6); });
    visibleTokensRef.current = nextTokens;
  }).current;

  useScrollToTop(listRef as any);

  // Cached + revalidated by react-query: switching tabs re-renders instantly
  // from cache (no skeleton flash) and refetches in the background when stale,
  // matching the web app's seamless tab switching.
  const queryClient = useQueryClient();
  const queryKey = useMemo(() => ["home-feed", params ?? {}, pageSize], [params, pageSize]);
  // Stable string form, so the top-up counter resets on a real query change
  // (filter, tab, refresh) rather than on every render that rebuilds the array.
  const queryKeyString = useMemo(() => JSON.stringify(queryKey), [queryKey]);

  const narrowed = feedIsNarrowed(params);
  const {
    data,
    // Read so a second empty answer, which looks the same, still draws again.
    dataUpdatedAt: _answeredAt,
    error: queryError,
    isLoading: initialLoading,
    isFetchingNextPage: loadingMore,
    hasNextPage,
    fetchNextPage,
    refetch,
  } = useInfiniteQuery({
    queryKey,
    queryFn: async ({ pageParam }) => {
      const response = await getUnifiedFeed({ ...(params || {}), limit: pageSize, page: pageParam });
      if (response.status === false || !Array.isArray(response.result)) {
        throw new Error("Invalid Home feed response");
      }
      if (pageParam === 1) await settleNewPhotoShapes(response.result, url => measureImageAspect(buildFeedImageUrls([url])[0] ?? url, 400));
      // Merging walks every cached feed page of every mounted list. The rows
      // this page renders are fresh already; the other lists can wait until the
      // finger is off the screen.
      if (scrollingRef.current) pendingFetchedRowsRef.current.push(...(response.result || []));
      else mergeLiveCounts(queryClient, response.result);
      return response;
    },
    initialPageParam: 1,
    refetchIntervalInBackground: false,
    refetchInterval: active && isFocused && surfaceActive ? ({ state }) => {
      const hasRows = !!state.data?.pages.some(page => page.result.length > 0);
      if (hasRows) return false;
      // Recheck a cached empty first page briefly. Never keep polling a
      // successful empty result, including a filter with no matches.
      const again = state.status === "success" && emptyFeedRecheck(state.dataUpdateCount, narrowed);
      if (again) return again;
      return homeRecoveryDelay(state.status === "error", hasRows, state.errorUpdateCount);
    } : false,
    getNextPageParam: (lastPage, _allPages, lastPageParam) => {
      return nextFeedPage(lastPage, lastPageParam, pageSize);
    },
  });

  // Locally-deleted posts keep coming back from cached pages until a refetch;
  // the tombstone store exists for exactly this and was written but never read.
  const { watchedIds, hideWatched } = useWatchedVideoIds();

  const [tombstonesReady, setTombstonesReady] = useState(false);
  useEffect(() => {
    warmDeletedPosts().then(() => setTombstonesReady(true)).catch(() => {});
  }, []);
  // A post deleted from its card leaves the rows at once. The card only hides
  // itself, and under FlashList that lasts until its cell is handed another
  // post: the deleted post then came back further down the scroll.
  const deletedVersion = useDeletedPostsVersion();
  // Same for a post the viewer disliked, once its card has folded away.
  const dislikedVersion = useDislikedPostsVersion();

  // Pages repeat rows across the offset boundary; flattenFeedPages keeps the
  // first copy and drops tombstoned posts (see libs/feed-pages.ts).
  const readPages = useMemo(
    () => createFeedPageReader<FeedItem>(id => isPostDeletedSync(id) || isDislikeGoneSync(id)),
    // A changed moderation decision must recheck existing pages too.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [tombstonesReady, deletedVersion, dislikedVersion],
  );
  const publicPost = useHomePostFilter();
  // A boost is fetched on its own, so a mute has to be read here too.
  const mutedVersion = useMutedAuthorsVersion();
  const cachedItems = useMemo(() => readPages(data?.pages ?? []), [readPages, data?.pages]);
  const rawItems = useMemo(
    () => params?.followingOnly ? cachedItems : cachedItems.filter(publicPost),
    [cachedItems, params?.followingOnly, publicPost],
  );

  // Warm link previews for the visible feed after the current interaction.
  // Cached pager tabs can retain rows without fetching their optional previews.
  const linkPrefetchSeenRef = useRef(new Set<string>());
  useEffect(() => {
    if (!active || !isFocused || !surfaceActive || rawItems.length === 0) return;
    return runWhenSettled(() => {
      const seen = linkPrefetchSeenRef.current;
      const urls: string[] = [];
      for (const item of rawItems as any[]) {
        const key = String(item?.tokenId ?? item?.id ?? item?.__listKey ?? "");
        if (!key || seen.has(key)) continue;
        seen.add(key);
        const url = firstExternalUrl(item?.description || item?.stream?.description, item?.hiddenLinkPreviews);
        if (url) urls.push(url);
      }
      if (urls.length) prefetchLinkPreviews(urls);
    });
  }, [active, isFocused, surfaceActive, rawItems]);

  // Videos already played, dropped only when the reader asked for that in
  // Settings. Kept as its own memo so the expensive flatMap above does not
  // re-run when the watch history refreshes.
  const watchedFiltered = useMemo<FeedItem[]>(
    () => filterWatched(rawItems, watchedIds, hideWatched),
    [rawItems, watchedIds, hideWatched],
  );

  // ── Live posts get their broadcast back ───────────────────────────────
  //
  // The feed serves live posts as bare tokens: a title, a creator, and nothing
  // about the stream. So the card could not say whether it was running, had no
  // frame to show, and navigated to the viewer with no stream id — a titled
  // grey box that went nowhere. `/live` carries all of that in one small
  // response; folding it onto `item.stream` is enough for the existing card to
  // draw a poster, a LIVE badge and real viewer counts, and to open.
  //
  // A live token with NO stream row is one nobody can ever watch — a launch
  // that minted the post and then failed, the strand backend#279 and #309
  // stopped creating and a prod sweep cleaned up. Those are dropped rather
  // than rendered, but only when the list is known complete: a failed or
  // truncated fetch must not empty the Live tab, so a missing row then means
  // "unknown", and unknown renders.
  const liveStreams = useLiveStreams(active && isFocused && surfaceActive);

  // The live bar refreshes independently of the posts. Keep the same array
  // so an unrelated broadcast doesn't rebuild the ranked rows and FlashList.
  const hasLivePosts = useMemo(() => watchedFiltered.some(isLiveItem), [watchedFiltered]);

  const items = useMemo<FeedItem[]>(() => {
    if (!hasLivePosts) return watchedFiltered;
    // Nothing to fold in, and nothing proven about what is missing.
    if (!liveStreams.complete && liveStreams.byToken.size === 0) return watchedFiltered;

    const out: FeedItem[] = [];
    for (const item of watchedFiltered) {
      if ((item as any).postType !== "live") {
        out.push(item);
        continue;
      }
      const id = (item as any).tokenId ?? (item as any).id;
      const streamRow = id == null ? undefined : liveStreams.byToken.get(String(id));
      // The post stays the source of truth for everything a post owns (text,
      // counts, gating); the stream only answers for the broadcast. The feed
      // already joins the stream onto the row, so the post's own copy is the
      // first choice and /live is the fallback for a row that lacks one.
      const stream = (item as any).stream ?? streamRow;
      if (stream) {
        if (!params?.followingOnly && !publicPost(stream)) continue;
        // Hide a stream that never aired, not one that has ended. /live lists
        // only LIVE/PAUSED/SCHEDULED/OFFLINE, so keying the strand rule on
        // "absent from /live" dropped every finished broadcast: a stream that
        // ran for 40 minutes reached neither Home nor the Live tab, on a post
        // that was public, undeleted and carrying a ready replay. A failed Go
        // Live launch is still dropped, on the predicate web settled on in
        // dehubweb#890.
        if (!(stream as any).startedAt) continue;
        // Same row object while the same stream is folded on: a fresh copy
        // per pass re-rendered every mounted live card on each page append
        // and each count patch.
        if ((item as any).stream === stream) {
          out.push(item);
          continue;
        }
        const folded = liveRowCache.get(item);
        if (folded && folded.stream === stream) {
          out.push(folded.row as FeedItem);
          continue;
        }
        const row = { ...(item as any), stream } as FeedItem;
        liveRowCache.set(item, { stream, row });
        out.push(row);
      } else if (!liveStreams.complete) {
        out.push(item);
      }
    }
    return out;
  }, [watchedFiltered, hasLivePosts, liveStreams, params?.followingOnly, publicPost]);

  // Tiered home-feed visibility, matching web's HomeFeed. Posting is unlimited,
  // profiles show everything, and followers keep seeing all of it — but the
  // general home feed carries only each author's first `postsPerDay` posts per
  // UTC day, from their own badge tier. Without this the app showed one author
  // holding 14 of the first 30 rows while the site showed 2.
  //
  // Capping across the flattened pages rather than per page keeps the rule
  // stable as more pages load. A creator- or search-scoped list is somebody
  // asking for one person's posts, so it is never capped.
  // Live is exempt. Web has no cap on its LiveFeed either, and the rule exists
  // to stop one author flooding a scroll of recorded posts — a second stream
  // someone is broadcasting right now is time-critical and there are few of
  // them, so hiding it costs a viewer the thing they came for and buys no
  // anti-spam benefit.
  const capExempt = !!(params?.followingOnly || params?.minter || params?.owner || params?.search) || params?.postType === 'live';

  const cappedItems = useMemo<FeedItem[]>(() => {
    if (capExempt) return items;
    const eligible = capFeedByAuthorAllowance(items as any[]);
    const sort = params?.sortBy ?? "createdAt";
    if (viewModeTab !== "home" || (sort !== "createdAt" && sort !== "score")) return eligible;
    // Page by page: a post the reader already has keeps its place.
    const pages = new Map<string, number>();
    data?.pages.forEach((page, index) => page.result?.forEach(post => {
      const id = feedRowId(post as FeedItem);
      if (id && !pages.has(id)) pages.set(id, index);
    }));
    return spaceHomeAuthors(eligible, item =>
      item.author?.id ?? item.creatorId ?? item.minterUser?.address ?? item.minter,
      item => pages.get(feedRowId(item) ?? ""),
    );
  }, [items, data?.pages, capExempt, viewModeTab, params?.sortBy]);

  // ── The boost slot ────────────────────────────────────────────────────
  // A badge holder spends an allowance to put one of their posts at the top of
  // the feed for a window. When several are running the server deals one
  // weighted by tier, so what arrives here is this viewer's draw rather than
  // "the" boosted post — see `useBoostSlot`, where the cache window IS the
  // rotation.
  //
  // Prepended as an ordinary row rather than pushed into the list header: the
  // header's height is load-bearing for the collapsible chrome, and growing it
  // asynchronously moves every row below it. A row costs the list nothing —
  // `maintainVisibleContentPosition` already holds the viewport against
  // exactly this kind of prepend.
  //
  // It arrives after the first page, so the feed never waits on it and never
  // breaks without it.
  // Boosts queue in the order they were booked: the oldest holds the top
  // row, each later one sits three posts below the one before, and when the
  // oldest ends everything moves up. A newer boost never pushes an older one out.
  const { data: boostQueue, isLoading: boostQueueLoading } = useBoostQueue(showBoostSlot && active && isFocused && surfaceActive);
  const boostSlot = showBoostSlot ? boostQueue?.[0] : undefined;
  const queuedBoostIds = useMemo(
    () => (showBoostSlot ? (boostQueue ?? []).slice(1).map(b => String(b.tokenId)) : []),
    [showBoostSlot, boostQueue],
  );
  const queuedBoostQueries = useQueries({
    queries: queuedBoostIds.map(id => ({
      queryKey: ["boosted-post", id],
      queryFn: () => getNFT(Number(id)),
      staleTime: 5 * 60 * 1000,
      retry: false,
    })),
  });
  const queuedSignature = queuedBoostQueries.map(q => q.dataUpdatedAt).join(",");
  const queuedBoostPosts = useMemo(
    () =>
      queuedBoostQueries
        .map((q, i) => {
          const post = (q.data as any)?.result;
          return post && publicPost(post) && !isPostAuthorMuted(post)
            ? ({ ...post, __boosted: true, __listKey: `boost-${queuedBoostIds[i]}` } as FeedItem)
            : null;
        })
        .filter(Boolean) as FeedItem[],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [queuedSignature, queuedBoostIds, publicPost, mutedVersion],
  );

  // `showBoostSlot` gates the READ as well as the render. All three feed types
  // stay mounted at once and share one react-query key, so the Video and Live
  // lists — which opt out — would still see whatever the Home list had already
  // written into that cache and render it. Gating only the fetch is not enough.
  const boostedTokenId = showBoostSlot ? boostSlot?.tokenId : undefined;

  const { data: boostedPost, isLoading: boostedPostLoading } = useQuery({
    // String key, matching BoostSheet's. Keyed on the raw number, the two
    // caches could never share and boosting from the sheet immediately refetched
    // a payload the sheet had just warmed.
    queryKey: ["boosted-post", String(boostedTokenId ?? "")],
    queryFn: () => getNFT(boostedTokenId!),
    enabled: !!boostedTokenId,
    staleTime: 5 * 60 * 1000,
    retry: false,
  });

  // The first posts wait a moment for the boosted one, so it is there with them
  // instead of dropping in on top and pushing the feed down.
  const holdForBoost = useBoostHold(cappedItems.length > 0, boostQueueLoading || boostedPostLoading);

  // The top boost's row, built once per post and booking. Rebuilt inside
  // rankedItems it was a new object on every page append and count patch,
  // which re-rendered the boosted card each time.
  const boostedRow = useMemo<FeedItem | null>(() => {
    const post = (boostedPost as any)?.result;
    if (!boostedTokenId || !post || !publicPost(post) || isPostAuthorMuted(post)) return null;
    return {
      ...post,
      // Read by FeedCard to draw the "Boosted" label. Paid placement at the
      // top of the feed says so, on every client — the feed's whole pitch is
      // that engagement decides reach, and an unlabelled paid slot at
      // position zero makes that untrue.
      __boosted: true,
      __listKey: `boost-${boostedTokenId}-${boostSlot?.bookingId ?? ""}`,
    } as FeedItem;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [boostedTokenId, boostedPost, boostSlot?.bookingId, publicPost, mutedVersion]);

  const rankedItems = useMemo<FeedItem[]>(() => {
    // Nothing to prepend, so leave the list exactly as it was. Filtering the
    // boosted id out here regardless would DELETE the post from the organic
    // feed whenever its fetch failed — a transient 5xx and the creator's post
    // silently disappears from a feed it had legitimately ranked into.
    // Boost N (after the top one) goes after N×3 posts.
    const queuedIds = new Set(queuedBoostPosts.map(p => String((p as any).tokenId)));
    const withQueued = (list: FeedItem[]) => {
      if (!queuedBoostPosts.length) return list;
      const organic = list.filter(it => !queuedIds.has(String((it as any).tokenId ?? (it as any).id ?? "")));
      return placeQueuedBoosts(organic, queuedBoostPosts, !!hasNextPage);
    };

    if (!boostedTokenId || !boostedRow) return withQueued(cappedItems);

    // Filter so a post that is both boosted and in the page it would have
    // appeared in does not render twice.
    const rest = withQueued(cappedItems.filter(
      it => String((it as any).tokenId ?? (it as any).id ?? "") !== String(boostedTokenId),
    ));

    return [boostedRow, ...rest];
  }, [cappedItems, boostedTokenId, boostedRow, queuedBoostPosts, hasNextPage]);

  // A post the reader just sent. Its card stands in at the top while the
  // feed catches up, with the real post held back so it never shows twice;
  // once they trade places the real post stays first until a refresh.
  const { landing, pinnedTokenId } = useSnapshot(postLandingState);
  const pendingShown = showPendingPost && landingInList(landing);
  const pendingJobId = pendingShown ? landing!.jobId : undefined;
  const [pendingTokenId, setPendingTokenId] = useState<number | undefined>(undefined);
  useEffect(() => {
    // Only the post's id, not every progress tick, reaches the list.
    const read = () => setPendingTokenId(tokenIdOf(uploadState.jobs.find(j => j.id === pendingJobId)));
    read();
    if (!pendingJobId) return;
    return subscribeStore(uploadState, read);
  }, [pendingJobId]);
  const pendingRealItem = useMemo(
    () => pendingShown && pendingTokenId != null ? rankedItems.find(it => !(it as FeedRow).__boosted && sameToken(it, pendingTokenId)) : undefined,
    [pendingShown, pendingTokenId, rankedItems],
  );
  const feedItems = useMemo<FeedItem[]>(() => {
    if (!showPendingPost) return rankedItems;
    // The card takes the first post's place, the one the real post takes
    // after it, so the shorts and suggestions below stay where they are.
    if (pendingShown) {
      const rest = pendingTokenId == null ? rankedItems : rankedItems.filter(it => !sameToken(it, pendingTokenId));
      return [PENDING_ROW as FeedItem, ...rest];
    }
    if (pinnedTokenId == null) return rankedItems;
    const pinned = rankedItems.find(it => !(it as FeedRow).__boosted && sameToken(it, pinnedTokenId));
    return pinned ? [pinned, ...rankedItems.filter(it => it !== pinned)] : rankedItems;
  }, [showPendingPost, pendingShown, pendingTokenId, pinnedTokenId, rankedItems]);

  // The card coming in, and the card giving way, animate the rows around
  // them. Configured as the landing changes and before React renders it.
  useEffect(() => {
    if (!showPendingPost) return;
    let shown = landingInList(postLandingState.landing);
    return subscribeStore(postLandingState, () => {
      const next = landingInList(postLandingState.landing);
      if (next === shown) return;
      shown = next;
      if (!activeRef.current) return;
      try { listRef.current?.prepareForLayoutAnimationRender(); } catch {}
      LayoutAnimation.configureNext(next ? LANDING_INSERT : LANDING_SWAP);
    }, true);
  }, [showPendingPost]);

  // A landing starts with the composer still over the list: go back to the
  // top so the card lands in view.
  useEffect(() => {
    if (!showPendingPost) return;
    return postLandingEvents.onBegin(() => {
      listRef.current?.scrollToOffset({ offset: 0, animated: false });
      prevYRef.current = 0;
    });
  }, [showPendingPost]);

  const shortsRotation = useHomeShortsCarousel(showShortsCarousel, feedItems.length, active, !!data || !!queryError);
  const shortsBatches = shortsRotation.batches;
  const holdShortsSeats = shortsRotation.holdSeats;

  // Runs once the list has laid out a change: on every content size change,
  // and a frame after a new boost.
  const handleContentSizeChange = useCallback(() => {
    const list = listRef.current;
    if (!list) return;

    // A boost that arrived with the reader at the top: show it.
    if (pendingBoostRevealRef.current) {
      pendingBoostRevealRef.current = false;
      // The reader may have started scrolling since; leave them where they are.
      if (readOffset() <= MAINTAIN_POSITION.autoscrollToTopThreshold) {
        list.scrollToOffset({ offset: 0, animated: false });
        prevYRef.current = 0;
      }
    }

    // Anywhere else in the header row's band, keep the post that was first
    // where it was.
    const rows = listRowsRef.current;
    const before = firstPostRef.current;
    firstPostRef.current = null;
    const header = rows[0] === HEADER_ROW ? list.getLayout(0) : undefined;
    if (!header) return;
    if (before) {
      const was = rows.findIndex(row => feedRowKey(row) === before.key);
      const layout = was > 0 ? list.getLayout(was) : undefined;
      const to = layout ? heldOffset(readOffset(), before.headerBottom, layout.y - before.y) : null;
      if (to !== null) list.scrollToOffset({ offset: to, animated: false });
    }
    const index = firstPostIndex(rows);
    const post = index > 0 ? list.getLayout(index) : undefined;
    if (post) {
      firstPostRef.current = {
        key: feedRowKey(rows[index]),
        y: post.y,
        headerBottom: list.getFirstItemOffset() + header.y + header.height,
      };
    }
  }, [readOffset]);

  useEffect(() => {
    const post = (boostedPost as any)?.result;
    if (!boostedTokenId || !post || revealedBoostRef.current === String(boostedTokenId)) return;

    revealedBoostRef.current = String(boostedTokenId);
    // At the top the boost should show. Further down, the post under the
    // reader is held instead (heldOffset).
    if (readOffset() <= MAINTAIN_POSITION.autoscrollToTopThreshold) pendingBoostRevealRef.current = true;

    // Also a frame from now, because the content height can come out the same
    // (a boost that replaces its own organic copy further down), and then no
    // size change arrives.
    const frame = requestAnimationFrame(() => handleContentSizeChange());
    return () => cancelAnimationFrame(frame);
  }, [boostedPost, boostedTokenId, readOffset, handleContentSizeChange]);

  // A page lands in the list the moment it arrives, mid-fling or not, as on
  // web. Holding it until the scroll settled meant a continuous fling ran past
  // the last row into the loading footer: onEndReached had already fired for
  // that content length, so nothing released the held rows until the list
  // stopped. Rows keep their wrapper across pages (libs/feed-pages), so an
  // append renders only the new cells.
  //
  // The header is row 0 and the suggested-accounts carousel a row after the
  // third post. An empty feed has neither; ListHeaderComponent carries the
  // header then, above the empty state.
  const gridRows = useMemo(() => new WeakMap<FeedRow, FeedRow>(), []);
  const listData = useMemo<FeedRow[]>(() => {
    if (feedItems.length === 0) return feedItems;
    const rows: FeedRow[] = [HEADER_ROW];
    // Grid: the posts three to a row, without the rails between them.
    if (viewMode === "grid") {
      for (let i = 0; i < feedItems.length; i += 3) {
        const first = feedItems[i];
        let row = gridRows.get(first);
        if (!row || row.__gridItems?.[1] !== feedItems[i + 1] || row.__gridItems?.[2] !== feedItems[i + 2]) {
          row = { __listKey: `__grid-${feedRowKey(first)}`, __synthetic: "gridrow", __gridItems: feedItems.slice(i, i + 3) } as FeedRow;
          gridRows.set(first, row);
        }
        rows.push(row);
      }
      return rows;
    }
    feedItems.forEach((row, i) => {
      rows.push(row);
      const shortsIndex = shortsBatchIndex(i + 1);
      // The rail has its row from the feed's first frame: empty tiles hold its
      // place until its posts arrive, so nothing under it is pushed down later.
      if (showShortsCarousel && shortsIndex >= 0 && (shortsBatches[shortsIndex]?.length || holdShortsSeats)) rows.push({
        __listKey: shortsBatches[shortsIndex]?.length ? `__shorts-${shortsRotation.generation}-${shortsIndex}` : `__shorts-seat-${shortsIndex}`,
        __synthetic: 'shorts', __shortsIndex: shortsIndex,
      } as FeedRow);
      if (i === SUGGEST_AFTER_INDEX) rows.push(SUGGESTED_ROW);
    });
    return rows;
  }, [feedItems, showShortsCarousel, shortsBatches, shortsRotation.generation, holdShortsSeats, viewMode, gridRows]);

  // Sponsored posts belong to Home's main feed, and only where posts are drawn whole.
  const adRows = useFeedAds(listData, { shown: showShortsCarousel && viewMode === "posts", active });

  // Ticks are skipped while hidden, and FlashList only reports rows whose
  // index changed viewability, so a new page, a prepended boost or a filter
  // swap can leave the wrong card playing. Ask for a full tick when the page
  // is shown and whenever the rows change. Once its last report is cleared an
  // empty list reports nothing at all, so the rows that were visible are let
  // go here instead.
  useEffect(() => {
    if (!active) return;
    if (adRows.length === 0) {
      onViewableItemsChanged({ viewableItems: [], changed: [] });
      return;
    }
    try { listRef.current?.recomputeViewableItems(); } catch {}
  }, [active, adRows, onViewableItemsChanged]);

  // How far ahead FlashList renders: 1.5 screens, or 1 for gallery-heavy feeds
  // (bitmaps stay resident on the GPU while their row is mounted).
  const { height: screenHeight, width: screenWidth } = useUprightWindow();
  const renderBudget = useMemo(() => feedRenderBudget(cappedItems), [cappedItems]);
  // While the launch cover is still up only the rows on screen are drawn: the
  // rows ahead used to render behind the logo and held it for half a second.
  // They fill in as the cover lifts, before anything can be scrolled.
  const launchMotionStarted = useLaunchMotionStarted();
  const drawDistance = launchMotionStarted
    ? feedDrawDistance(screenHeight, renderBudget.windowSize, Platform.OS === "android", active && isFocused)
    : 0;

  const endReached = hasNextPage === false;
  const error = queryError ? (queryError as Error).message || t("copy.3d2301d732a7", { defaultValue: "Couldn't load" }) : null;

  // The rows the list is handed (see rowsForList).
  // An inactive pager can retain a previous account's grid or Following rows.
  const visibility = params?.followingOnly ? null : publicPost;
  const previousVisibility = useRef(visibility);
  if (previousVisibility.current !== visibility) listRowsRef.current = NO_ROWS;
  if (wasActiveRef.current && !active && !painted) laidOutRef.current = false;
  wasActiveRef.current = active;
  const rows = rowsForList(listRowsRef.current, adRows, active, laidOutRef.current);
  previousVisibility.current = visibility;
  listRowsRef.current = rows;
  // No posts yet, and more are still being asked for.
  const topUpAttemptsRef = useRef(0);
  const emptyPending = cappedItems.length === 0 && !initialLoading && !queryError && emptyFeedPending({
    answers: queryClient.getQueryState(queryKey)?.dataUpdateCount ?? 0,
    narrowed,
    fetchingMore: loadingMore,
    canTopUp: !!hasNextPage && topUpAttemptsRef.current < MAX_TOP_UP_FETCHES,
  });
  // Mirrors the early returns below: the skeleton and the error screen
  // unmount the list, and the next one may mount off screen.
  const listMounted = !holdForBoost && !emptyPending && (cappedItems.length > 0 || (!initialLoading && !error));
  useEffect(() => {
    if (listMounted) return;
    listRowsRef.current = NO_ROWS;
    firstPostRef.current = null;
    laidOutRef.current = false;
    setPainted(false);
  }, [listMounted]);
  // A hidden page is first laid out when a swipe reveals it. The page on
  // screen has its rows already and needs no render for this.
  const placeFrost = frost.place;
  const handleListLayout = useCallback((e: LayoutChangeEvent) => {
    placeFrost();
    if (laidOutRef.current || e.nativeEvent.layout.height <= 0) return;
    laidOutRef.current = true;
    if (!activeRef.current) drawRows();
  }, [placeFrost]);

  useEffect(() => {
    if (endReached) onEndReachedAll?.();
  }, [endReached, onEndReachedAll]);

  const loadMore = useCallback(() => {
    if (initialLoading || loadingMore || refreshing || !hasNextPage) return;
    fetchNextPage().catch(() => {});
  }, [initialLoading, loadingMore, refreshing, hasNextPage, fetchNextPage]);

  // Top up when the allowance cap leaves too little to scroll.
  //
  // One prolific author can hold most of a page, and capping them removes those
  // rows AFTER the fetch — so a 10-row page can arrive as two visible cards. A
  // list that short never scrolls, `onEndReached` never fires again, and the
  // feed sits there looking finished. This pulls further pages until there is
  // enough to scroll or the server runs out.
  //
  // It is BOUNDED, for two reasons found the hard way:
  //
  //  - If one capped author owns every row of every page, the condition never
  //    clears and the effect fires once per page for as long as the server has
  //    pages. On the all tab that is totalCount / limit — up to ~300 sequential
  //    requests on mount, from a screen that has six of these mounted.
  //  - If `fetchNextPage` REJECTS, TanStack leaves `hasNextPage` true and
  //    returns `isFetchingNextPage` to false with the data unchanged, so every
  //    dependency is back where it started and the effect fires again with no
  //    delay. That is a tight retry loop against a failing endpoint.
  //
  // A handful of attempts covers the real case (a filtered feed whose first
  // page caps to about half) and turns both runaways into "the user scrolls,
  // onEndReached takes over". The counter resets whenever the query itself
  // resets — a pull-to-refresh or a filter change — so a later short page is
  // still topped up.
  useEffect(() => {
    topUpAttemptsRef.current = 0;
  }, [queryKeyString]);

  useEffect(() => {
    if (feedItems.length >= MIN_SCROLLABLE_ROWS) return;
    if (!hasNextPage || initialLoading || loadingMore || refreshing) return;
    // A rejected fetch must not be retried from here; the footer's retry and
    // the user's own scroll are the recovery paths.
    if (queryError) return;
    if (topUpAttemptsRef.current >= MAX_TOP_UP_FETCHES) return;
    topUpAttemptsRef.current += 1;
    loadMore();
  }, [
    feedItems.length,
    hasNextPage,
    initialLoading,
    loadingMore,
    refreshing,
    queryError,
    loadMore,
  ]);

  const onRefresh = useCallback(async () => {
    // Call external refresh callback (e.g., to refresh shuffle seed)
    onRefreshProp?.();
    shortsRotation.refresh();
    // A refresh the reader asked for lets their new post fall into its place.
    if (showPendingPost) postLandingActions.unpin();
    // Keep existing items so the RefreshControl spinner is visible (no skeleton snap).
    setRefreshing(true);
    try {
      // Drop everything past the first page before refetching. React Query
      // refetches every loaded page of an infinite query, so without this a
      // pull-to-refresh deep into the feed fires one request per loaded page.
      queryClient.setQueryData(queryKey, (old: any) =>
        old?.pages?.length > 1
          ? { ...old, pages: old.pages.slice(0, 1), pageParams: old.pageParams.slice(0, 1) }
          : old,
      );
      // The boosted posts are each a query of their own, kept out of the list
      // above. Without this a refresh left the top card on whatever views and
      // reactions it was first fetched with, while the opened post was current.
      void queryClient.invalidateQueries({ queryKey: ["boosted-post"] });
      await refetch();
    } finally {
      setRefreshing(false);
    }
  }, [refetch, onRefreshProp, queryClient, queryKey, shortsRotation.refresh, showPendingPost]);

  useEffect(() => {
    const unsubscribe = navigation.addListener("tabPress", (event) => {
      if (!answersTabPress || !isFocused || !active) return;
      listRef.current?.scrollToOffset({ offset: 0, animated: true });
      // First press on the focused tab is the cheap one — return to the top and
      // stop there. Only a repeat press refetches; see navigation/tabPressIntent.
      if (tabPressIntentOf(event) !== "refresh") return;
      onRefresh();
    });
    return unsubscribe;
  }, [navigation, answersTabPress, isFocused, active, onRefresh]);

  // Listen for feed refresh requests (e.g., after a new post is uploaded)
  useEffect(() => {
    return feedEvents.onRefreshRequested(({ quiet }) => {
      if (!quiet) {
        onRefresh();
        return;
      }
      // A reader who has scrolled on keeps their place; the list picks the
      // post up the next time it is fetched.
      if (readOffset() > MAINTAIN_POSITION.autoscrollToTopThreshold) {
        void queryClient.invalidateQueries({ queryKey, refetchType: 'none' });
        return;
      }
      queryClient.setQueryData(queryKey, (old: any) =>
        old?.pages?.length > 1
          ? { ...old, pages: old.pages.slice(0, 1), pageParams: old.pageParams.slice(0, 1) }
          : old,
      );
      void refetch();
    });
  }, [onRefresh, readOffset, queryClient, queryKey, refetch]);

  // Back after a while away: the list still held what it fetched before the
  // phone was put down, and nothing asked again (refetchOnWindowFocus is off),
  // so a phone that kept the app open overnight came back to last night's feed
  // at the top. A reader at the top gets the current feed, quietly, the way
  // X does; one who had scrolled down keeps their place and gets the
  // "new posts" pill from the head poll.
  const resumeRef = useRef({ active, isFocused, onTop: () => readOffset() <= MAINTAIN_POSITION.autoscrollToTopThreshold });
  resumeRef.current.active = active;
  resumeRef.current.isFocused = isFocused;
  useEffect(() => {
    let leftAt = AppState.currentState === "background" ? Date.now() : 0;
    const sub = AppState.addEventListener("change", (status) => {
      if (status === "background") {
        if (!leftAt) leftAt = Date.now();
        return;
      }
      if (status !== "active" || !leftAt) return;
      const away = Date.now() - leftAt;
      leftAt = 0;
      if (away < FEED_RESUME_REFRESH_MS) return;
      const { active: shown, isFocused: focused, onTop } = resumeRef.current;
      if (!shown || !focused || !onTop()) {
        void queryClient.invalidateQueries({ queryKey, refetchType: "none" });
        return;
      }
      queryClient.setQueryData(queryKey, (old: any) =>
        old?.pages?.length > 1
          ? { ...old, pages: old.pages.slice(0, 1), pageParams: old.pageParams.slice(0, 1) }
          : old,
      );
      void refetch();
    });
    return () => sub.remove();
  }, [queryClient, queryKey, refetch]);

  const handleRetry = useCallback(() => {
    try { onRetry && onRetry(); } catch {}
    refetch();
  }, [onRetry, refetch]);

  const handleScroll = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      const y = e.nativeEvent.contentOffset.y;
      const prevY = prevYRef.current;
      const delta = y - prevY;
      prevYRef.current = y;
      onScrollOffset?.(y, delta);
    },
    [onScrollOffset]
  );

  // "N new posts" — the chronological feed's only cue that the timeline moved
  // on. Only for the default createdAt sort: under the ranked sorts position
  // isn't time, so the pill would promise something the list can't honour.
  const newestRenderedCreatedAt = useMemo(() => {
    const first = data?.pages?.[0]?.result?.[0] as
      | { createdAt?: string; created_at?: string }
      | undefined;
    return first?.createdAt || first?.created_at || undefined;
  }, [data]);

  // The poll also refreshes the counts on the cards already rendered, so it
  // runs under every sort now — only the pill is held back to the chronological
  // one.
  // Everything the list already holds, at every depth. A post the reader has
  // scrolled past is not new because a poll of the head happens to rank it
  // above the top row.
  const knownIds = useMemo(() => {
    // Most polls contain nothing newer. Only build the index if a candidate
    // actually passes the timestamp check, once per snapshot of the pages.
    const pages = data?.pages;
    let ids: Set<string> | undefined;
    return {
      has(candidate: string) {
        if (!ids) {
          ids = new Set<string>();
          for (const page of pages ?? []) {
            for (const row of page.result ?? []) {
              const id = feedRowId(row);
              if (id) ids.add(id);
            }
          }
        }
        return ids.has(candidate);
      },
    };
  }, [data?.pages]);

  // The list's own filters, asked of a row the poll found. Counting a row the
  // list would throw away promises a post that refreshing can never produce.
  const isRenderable = useCallback(
    (row: any) => {
      const id = row?.tokenId ?? row?.id ?? row?.stream?.tokenId;
      if (id != null && (isPostDeletedSync(id) || isDislikeGoneSync(id))) return false;
      if (row?.postType === "live" && liveStreams.complete) {
        return id != null && liveStreams.byToken.has(String(id));
      }
      return true;
    },
    [liveStreams],
  );

  const { newPostCount, newPostAuthors, latestNewAt, flushLiveCounts } = useNewPostsSignal({
    enabled: active && isFocused,
    scrolling: scrollingRef,
    visibleTokenIds: visibleCountIdsRef,
    chronological: (params?.sortBy ?? "createdAt") === "createdAt",
    params,
    newestCreatedAt: newestRenderedCreatedAt,
    knownIds,
    isRenderable,
  });

  // A tapped chip goes away at once and stays away until a post newer than
  // the ones it offered turns up, even when the refreshed list still renders
  // an older head (a filter or the ranking keeps those posts off the top).
  const [newPostsTappedAt, setNewPostsTappedAt] = useState(0);
  const showNewPosts = useCallback(() => {
    setNewPostsTappedAt(latestNewAt);
    // onRefresh already drops every page past the first before refetching, so
    // this is the same work pull-to-refresh does, minus the gesture.
    void onRefresh();
    listRef.current?.scrollToOffset({ offset: 0, animated: true });
  }, [onRefresh, latestNewAt]);
  // The finger is up and the list has stopped: apply everything that waited.
  const settleScroll = useCallback(() => {
    scrollingRef.current = false;
    onScrollEnd?.();
    flushLiveCounts();
    const fetched = pendingFetchedRowsRef.current;
    if (fetched.length) {
      pendingFetchedRowsRef.current = [];
      mergeLiveCounts(queryClient, fetched);
    }
  }, [flushLiveCounts, queryClient, onScrollEnd]);

  const {
    begin: handleScrollBeginDrag,
    endDrag: handleScrollEndDrag,
    momentumBegin: handleMomentumScrollBegin,
    momentumEnd: handleMomentumScrollEnd,
  } = useFeedScrollLifecycle(() => {
    scrollingRef.current = true;
    onScrollBegin?.();
  }, settleScroll, active && isFocused);

  useEffect(() => {
    if (!feedRef) return;
    feedRef.current = {
      scrollToTopAndRefresh: () => {
        onRefresh();
        listRef.current?.scrollToOffset({ offset: 0, animated: true });
      },
      scrollToTop: () => {
        listRef.current?.scrollToOffset({ offset: 0, animated: true });
      },
    };
  }, [feedRef, onRefresh]);

  // Inline JSX here was a fresh element on every render — including the two
  // renders per viewability change — so the list re-rendered the header cell
  // (and re-measured it, moving every row below) mid-fling.
  const headerBlock = useMemo(
    () => (
      <View>
        <View style={topSpacerStyle} />
        <View style={headerContentStyle}>
          <View onLayout={firstRowInset ? handleHeaderContentLayout : undefined}>
            {headerComponent as any}
          </View>
        </View>
      </View>
    ),
    [topSpacerStyle, headerContentStyle, firstRowInset, handleHeaderContentLayout, headerComponent],
  );

  // The post straight under the header row, which makes room for floating
  // chrome (firstRowInset).
  const firstRowKey = feedItems[0]?.__listKey;
  // The post straight above the who-to-follow row, which carries the one
  // hairline there (under itself), so the post drops its own.
  const beforeSuggestedKey = feedItems[SUGGEST_AFTER_INDEX]?.__listKey;
  // The shorts rail separates the posts itself, from the moment its row is there.
  const beforeShortsKeys = useMemo(() => new Set(feedItems.flatMap((item, index) => {
    const batch = shortsBatchIndex(index + 1);
    return showShortsCarousel && batch >= 0 && (shortsBatches[batch]?.length || holdShortsSeats) ? [item.__listKey] : [];
  })), [feedItems, showShortsCarousel, shortsBatches, holdShortsSeats]);
  const renderItem = useCallback<ListRenderItem<FeedRow>>(
    ({ item }) => {
      if (item.__synthetic === "header") return headerBlock;
      if (item.__synthetic === "gridrow") return <FeedGridRow tileWidth={Math.ceil(screenWidth / 3)} rowKey={item.__listKey} store={visibilityStore} items={item.__gridItems ?? []} onOpen={openViewItem} onHold={holdViewItem} />;
      if (item.__synthetic === "suggested") return <SuggestedAccountsSection />;
      if (item.__synthetic === "ad" && item.__ad) return <FeedAd ad={item.__ad} />;
      if (item.__synthetic === "pending") {
        return landing ? (
          <PendingPostCard jobId={landing.jobId} style={landing.style} realItem={pendingRealItem} topInset={firstCardInset} />
        ) : null;
      }
      if (item.__synthetic === "shorts" && !shortsBatches[item.__shortsIndex ?? 0]?.length) return <ShortsRailSeat />;
      if (item.__synthetic === "shorts") return <ShortsCarousel
        key={item.__listKey}
        items={shortsBatches[item.__shortsIndex ?? 0] ?? []}
        onViewerOpen={shortsRotation.onViewerOpen}
        initialOffset={shortsRotation.offsets.current.get(item.__listKey) ?? 0}
        onOffset={offset => shortsRotation.offsets.current.set(item.__listKey, offset)}
      />;
      if (viewMode === "list" && !item.__synthetic) return <FeedListRow thumbnailWidth={screenWidth} item={item} onOpen={openViewItem} onHold={holdViewItem} />;
      return (
        <VisibleFeedCard
          item={item}
          store={visibilityStore}
          onCategorySelect={onCategorySelect}
          topChromeInset={item.__listKey === firstRowKey ? firstCardInset : undefined}
          firstInFeed={item.__listKey === firstRowKey && !!headerComponent}
          hideDivider={item.__listKey === beforeSuggestedKey || beforeShortsKeys.has(item.__listKey)}
          scrollFeed={feedScroller}
        />
      );
    },
    // Stable across a tab switch on purpose: `active` and focus reach the rows
    // through the store (see setLive above), never through this callback.
    [visibilityStore, feedScroller, onCategorySelect, headerBlock, headerComponent, firstCardInset, firstRowKey, beforeSuggestedKey, beforeShortsKeys, shortsBatches, shortsRotation.onViewerOpen, shortsRotation.offsets, landing, pendingRealItem, viewMode, openViewItem, holdViewItem, screenWidth],
  );

  // One fixed-height slot for all three footer states. Previously the footer
  // swapped between a spinner block, a text block and `null`, each a different
  // height — so the content size changed underneath a user who was, by
  // definition, sitting at the bottom of the list. Android clamps the scroll
  // offset when content shrinks, which showed up as a jump every time a page
  // finished loading.
  const listFooter = useMemo(
    () => (
      <View style={FOOTER_SLOT} className="items-center justify-center">
        {loadingMore ? (
          <DeHubLoader size={32} />
        ) : endReached && feedItems.length > 0 ? (
          <Text className="text-theme-neutrals-400 text-xs">{t("feed.noMoreContent")}</Text>
        ) : null}
      </View>
    ),
    [loadingMore, endReached, feedItems.length],
  );

  // Held stable so a render of this component is not a new prop on the list,
  // which under FlashList re-measures every mounted cell.
  const { bottom: systemBarInset } = useSafeAreaInsets();
  const systemBarPad = underSystemBar ? systemBarInset : 0;
  const listContentStyle = useMemo(() => {
    const base = contentContainerStyle || (firstRowInset ? FLUSH_CONTENT_STYLE : DEFAULT_CONTENT_STYLE);
    return systemBarPad && !contentContainerStyle
      ? { ...base, paddingBottom: TAB_BAR_CONTENT_INSET + systemBarPad }
      : base;
  }, [contentContainerStyle, firstRowInset, systemBarPad]);
  const refreshControl = useMemo(
    () => (
      <DeHubRefreshControl
        refreshing={refreshing}
        onRefresh={onRefresh}
        tintColor={theme.colors.accent}
        progressViewOffset={chromeInset}
      />
    ),
    [refreshing, onRefresh, chromeInset],
  );
  const followingOnly = !!params?.followingOnly;
  const listEmpty = useMemo(
    () =>
      !initialLoading && !error ? (
        <EmptyFeedState
          message={followingOnly ? t("feed.followingEmpty") : narrowed ? t("feed.noFilterMatches") : t("feed.noPostsYet")}
          onClear={narrowed ? onClearFilters : undefined}
          clearLabel={t("feed.clearFilters")}
        />
      ) : null,
    [initialLoading, error, onClearFilters, followingOnly, narrowed, t],
  );
  // A list still waiting for its first layout draws nothing, not a header
  // over an empty state that is not true. An empty feed has no header row, so
  // the header rides ListHeaderComponent above the empty state.
  const unshown = rows === NO_ROWS;
  const listHeader = unshown || rows.length > 0 ? null : headerBlock;

  // Waiting for posts, or for the list to draw the ones it has. A page that is
  // off screen keeps the placeholder ready, so the first frame of a tab change
  // already shows it.
  const waiting = holdForBoost || emptyPending || (initialLoading && cappedItems.length === 0);
  const drawing = !waiting && (unshown || (!painted && rows.length > 0));
  // The list is taken away with its rows, so the next one has drawn nothing yet.
  useEffect(() => { if (unshown) setPainted(false); }, [unshown]);
  useEffect(() => {
    if (!drawing || unshown) return;
    const id = setTimeout(markPainted, LIST_PAINT_CAP_MS);
    return () => clearTimeout(id);
  }, [drawing, unshown, markPainted]);
  const routeBusy = useContext(RouteBusyContext);

  // Handle touch start to close filter panel immediately
  const handleTouchStart = useCallback(() => {
    if (appTheme === "winter") notifyFeedContact();
    flingSettle.cancel();
    onScrollBegin?.();
  }, [appTheme, onScrollBegin, flingSettle]);

  // HomeScreen draws the bead over the header, joined to the pill.
  const beadOwner = useRef(Symbol("new-posts-bead")).current;
  const beadPressRef = useRef(showNewPosts);
  beadPressRef.current = showNewPosts;
  const beadVisible = active && !refreshing && !hideNewPosts && newPostCount > 0 && latestNewAt > newPostsTappedAt;
  const beadLabel = _copy("copy.85ee77346f10", { defaultValue: "{{value1}} new posts, tap to refresh", value1: newPostCount });
  useEffect(() => {
    setNewPostsBead(beadOwner, beadVisible
      ? { count: newPostCount, authors: newPostAuthors, label: beadLabel, onPress: () => beadPressRef.current() }
      : null);
  }, [beadOwner, beadVisible, newPostCount, newPostAuthors, beadLabel]);
  useEffect(() => () => setNewPostsBead(beadOwner, null), [beadOwner]);

  // Both guards count ORGANIC rows. A live boost is one item in the list, so
  // measuring `feedItems` let a boost mask a completely failed feed — the
  // viewer got the paid post and "No more content", with no error and no
  // retry, which turns an outage into a page that is only an advert.
  if (error && cappedItems.length === 0) {
    return <FeedLoadError message={error} onRetry={handleRetry} />;
  }

  // The feed of written posts waits on rows without pictures.
  const words = params?.postType === "feed-simple";
  return (
    <View className="flex-1">
    {waiting || drawing ? (
      // Minimal: no side padding, so the skeleton rows span the screen the
      // way minimal FeedCards do once they step out over the list gutter.
      <View key="feed-placeholder" collapsable={false} style={[styles.placeholder, listContentStyle]} pointerEvents={waiting ? "auto" : "none"}>
        {/* The header row (shortcuts, Moments) is drawn over the skeleton
            exactly as it sits above the first post, so it is there from the
            first frame and nothing moves when the posts swap in. With nothing
            in it, the room it would take goes back to the first card. */}
        {headerBlock}
        {headerFilled ? null : <View style={skeletonGapStyle} />}
        {/* Only the wait for posts holds the route's opening shell: a tab
            waiting off screen must not. */}
        <RouteBusyContext.Provider value={waiting ? routeBusy : null}>
          <FeedCardSkeleton count={words ? 6 : 4} words={words} cinematic topChromeInset={headerFilled ? 0 : firstRowInset} edgeInset={8} />
        </RouteBusyContext.Provider>
      </View>
    ) : null}
    {/* A view of its own, so a list that mounts off screen has its first
        layout reported. */}
    {waiting ? null : (
    <View key="feed-list" className="flex-1" style={drawing ? styles.undrawn : undefined} onTouchStart={handleTouchStart} onStartShouldSetResponderCapture={captureScrollStopTouch} onLayout={handleListLayout}>
      {unshown ? null : (
      <MenuViewport>
      <FrostFollowContext.Provider value={frost.follow}>
      <AnimatedFlashList
        ref={listRef}
        showsVerticalScrollIndicator={false}
        data={rows}
        // The post's id, not __listKey: a cell and its measured height follow
        // the post, and the scroll anchor below survives a page shift.
        keyExtractor={feedRowKey}
        getItemType={feedRowType}
        renderItem={renderItem}
        ListHeaderComponent={listHeader}
        // Anchors the scroll position to the first visible row, so anything that
        // changes size *above* the viewport adjusts contentOffset instead of
        // shoving the user. Several things in this feed do exactly that: the
        // suggested-accounts row renders null until its fetch resolves, the live
        // stages bar in the header appears mid-feed, and a card can measure
        // differently once its thumbnail decodes. While any of the header row is
        // on screen the anchor is the header itself, so a change above the
        // first post is held by handleContentSizeChange instead.
        maintainVisibleContentPosition={MAINTAIN_POSITION}
        onContentSizeChange={handleContentSizeChange}
        // Replaces initialNumToRender/windowSize/maxToRenderPerBatch: FlashList
        // renders this many pixels past each edge and reuses cells that leave.
        // No removeClippedSubviews either: FlashList turns it off itself, which
        // its MVCP needs for the same reason FlatList's did.
        drawDistance={drawDistance}
        maxItemsInRecyclePool={MAX_POOLED_CELLS}
        contentContainerStyle={listContentStyle}
        onEndReached={endReached ? undefined : loadMore}
        // Two viewports of runway, about web's 1500px prefetch margin: a fling
        // covers 1.5 viewports before a page can come back, and a 10-post page
        // returns faster than the 20-post one this was sized for.
        onEndReachedThreshold={FEED_PAGE_LEAD}
        onScroll={scrollHandler ?? handleScroll}
        onScrollBeginDrag={handleScrollBeginDrag}
        onScrollEndDrag={handleScrollEndDrag}
        onMomentumScrollBegin={handleMomentumScrollBegin}
        onMomentumScrollEnd={handleMomentumScrollEnd}
        // The Home header follows native scrolling on the UI thread, including on 120 Hz phones.
        // Standalone lists use the less frequent JS offset callback.
        // A settling fling reads every offset back (hooks/useFlingSettle).
        scrollEventThrottle={scrollHandler || flingSettle.active || frost.follow ? 16 : 24}
        decelerationRate={flingSettle.rate}
        // Visibility, autoplay and view tracking for feed posts
        viewabilityConfig={viewabilityConfig}
        onViewableItemsChanged={onViewableItemsChanged}
        refreshControl={refreshControl}
        ListFooterComponent={listFooter}
        ListEmptyComponent={listEmpty}
        onCommitLayoutEffect={frost.follow ? frost.place : undefined}
        onLoad={markPainted}
      />
      </FrostFollowContext.Provider>
      </MenuViewport>
      )}
      <DeHubRefreshMark pill={active} refreshing={refreshing} topInset={chromeInset} />
      <HeldPostMenu menu={postMenu} />
    </View>
    )}
    </View>
  );
};

// Home keeps all six tab pages mounted, so without this every tab switch
// re-rendered five off-screen feeds along with the one the user asked for.
// HomeScreen holds every prop stable across a switch except `active`.
export default memo(InfiniteVideoFeed, perfPropsEqual("InfiniteVideoFeed"));
