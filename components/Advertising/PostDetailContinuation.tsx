import React, { memo, startTransition, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { ActivityIndicator, Text, TouchableOpacity, View, type LayoutChangeEvent } from "react-native";
import { useInfiniteQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { useSceneText } from "../../theme/sceneText";
import FeedCard from "../Home/FeedCard";
import FeedCardSkeleton from "../Feed/FeedCardSkeleton";
import { getUnifiedFeed, type UnifiedFeedItem } from "../../services/feed.unified.service";
import { useAppTheme } from "../../context/ThemeContext";
import { MINIMAL_TAB_LINE } from "../../theme/minimal";
import {
  ProfileFeedOriginContext,
  profileFeedParams,
  useProvidedProfileFeed,
  type ProfileFeedOrigin,
} from "../../libs/profileFeedOrigin";
import { ALWAYS_OPEN, type DrawGate } from "../../libs/drawGate";
import { growingPage } from "../../libs/pageLead";
import { createSectionPlace, type SectionPlace } from "../../libs/sectionPlace";

const HOUSE_AD_POST_ID = "2008";
/** On the first pages; later ones are bigger. Fewer than ten and the first flick ran out of them. */
const POSTS_PER_PAGE = 10;
/** Posts drawn as soon as the list arrives; the rest follow one at a time. */
const FIRST_POSTS = 1;
/** Gap between two posts being drawn, so taps and scrolls get a turn. */
const NEXT_POST_AFTER_MS = 50;
/** Posts still to be drawn when a scrolling reader's next page is asked for. */
const POSTS_AHEAD = 12;
const RETRY_AFTER_MS = 3000;
const MOST_RETRIES = 5;
/** Screens over and under the reader that keep their cards. Under is further than cards are drawn ahead. */
const KEPT_ABOVE = 3;
const KEPT_BELOW = 6;
const UNPLACED = createSectionPlace();
const NOT_READING: DrawGate = { get: () => false, set: () => {}, subscribe: () => () => {} };
/** Pages read while looking for the opened post in its profile list. */
const MAX_SEARCH_PAGES = 5;

interface PostDetailContinuationProps {
  currentPostId: string;
  /**
   * Opened from a profile tab: continue through that tab's list, after this
   * post, instead of the latest posts everywhere.
   */
  profileFeed?: ProfileFeedOrigin | null;
  /**
   * When set, more posts load by themselves: the list bumps this as the reader
   * nears the end, and the "Load more" button goes away.
   */
  loadMoreSignal?: number;
  /**
   * When given, a card past the first is drawn only while the gate is open:
   * the posts far below the screen wait until the reader scrolls toward them.
   */
  drawGate?: DrawGate;
  /** Where the reader is in this list. When given, cards far from them are put away. */
  place?: SectionPlace;
  /** Whether the reader has started down the page: then pages are asked for ahead of them. */
  reading?: DrawGate;
}

/**
 * One post under the opened one. This list lives in another list's footer, so
 * nothing takes its cards away: a long read kept every post and picture it had
 * passed. Far from the reader a card gives way to a space of its own height.
 */
const ContinuationPost = memo(function ContinuationPost({ post, flush, place }: {
  post: UnifiedFeedItem;
  flush: boolean;
  place: SectionPlace;
}) {
  const box = useRef<{ y: number; height: number } | null>(null);
  const putAwayAt = useRef<number | undefined>(undefined);
  const near = useCallback(
    () => !box.current || place.near(box.current.y, box.current.height, KEPT_ABOVE, KEPT_BELOW),
    [place],
  );
  const drawn = useSyncExternalStore(place.subscribe, near, near);
  const onLayout = useCallback((event: LayoutChangeEvent) => {
    const { y, height } = event.nativeEvent.layout;
    box.current = { y, height };
  }, []);
  if (!drawn) putAwayAt.current = box.current?.height;
  // Back again, it holds at least the height it had, so nothing under it moves.
  const held = drawn ? { minHeight: putAwayAt.current } : { height: putAwayAt.current };
  return (
    // Minimal: FeedCards draw their own hairline, so no vertical gap between them.
    <View onLayout={onLayout} className={flush ? "px-4" : "px-4 py-2"} style={held}>
      {drawn ? <FeedCard item={post} isAutoplayActive={false} /> : null}
    </View>
  );
});

/** An explicitly paginated continuation of recent posts (no ad on post pages). */
function PostDetailContinuation({ currentPostId, profileFeed, loadMoreSignal, drawGate = ALWAYS_OPEN, place = UNPLACED, reading = NOT_READING }: PostDetailContinuationProps) {
  const { t } = useTranslation();
  const onScene = useSceneText();
  const { isMinimal } = useAppTheme();
  // A post that turns out not to be in the profile list (a pinned post from
  // another creator, say) falls back to the latest posts.
  const [profileMiss, setProfileMiss] = useState(false);
  const fromProfile = !!profileFeed && !profileMiss;
  const feedSource = useProvidedProfileFeed(fromProfile ? profileFeed ?? null : null);

  const {
    data,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
    isFetchNextPageError,
    errorUpdateCount,
    isLoading: postsLoading,
  } = useInfiniteQuery({
    queryKey: fromProfile ? ["post-detail-profile-feed", currentPostId, profileFeed] : ["post-detail-more-posts", currentPostId, POSTS_PER_PAGE],
    initialPageParam: 1,
    queryFn: ({ pageParam }) => {
      const asked = growingPage(pageParam - 1, POSTS_PER_PAGE);
      return fromProfile && profileFeed
        ? getUnifiedFeed(profileFeedParams(profileFeed, asked.page + 1, asked.limit))
        : getUnifiedFeed({
          page: asked.page + 1,
          limit: asked.limit,
          sortBy: "createdAt",
          sortOrder: "desc",
          status: "all",
        });
    },
    getNextPageParam: (lastPage, _pages, lastPageParam) =>
      lastPage.pagination.hasMore ? lastPageParam + 1 : undefined,
    staleTime: 5 * 60 * 1000,
  });

  const autoLoad = loadMoreSignal !== undefined;

  const loaded = useMemo(() => data?.pages.flatMap((page) => page.result) ?? [], [data]);
  const profileIndex = useMemo(
    () => (fromProfile ? loaded.findIndex((post) => String(post.tokenId ?? post.id ?? "") === currentPostId) : -1),
    [fromProfile, loaded, currentPostId],
  );
  // The opened post can sit past the first pages: read on until it turns up.
  const searched = useRef(0);
  const searching = fromProfile && !!data && profileIndex < 0;
  useEffect(() => {
    if (!searching || isFetchingNextPage) return;
    if (hasNextPage && searched.current < MAX_SEARCH_PAGES) {
      searched.current += 1;
      void fetchNextPage();
    } else {
      setProfileMiss(true);
    }
  }, [searching, hasNextPage, isFetchingNextPage, fetchNextPage]);

  const posts = useMemo(() => {
    const seen = new Set<string>();
    if (fromProfile && profileIndex < 0) return [];
    const source = fromProfile ? loaded.slice(profileIndex + 1) : loaded;
    return source.filter((post) => {
      const id = String(post.tokenId ?? post.id ?? "");
      if (!id || id === currentPostId || id === HOUSE_AD_POST_ID || seen.has(id)) return false;
      seen.add(id);
      return true;
    });
  }, [currentPostId, loaded, fromProfile, profileIndex]);

  // These posts sit below the fold. Drawn together they held the page still
  // for a moment right after it opened, so they come in one at a time, and
  // only as far ahead of the reader as the gate allows.
  const [drawn, setDrawn] = useState(FIRST_POSTS);
  const drawing = drawn < posts.length;
  const gateOpen = useSyncExternalStore(drawGate.subscribe, drawGate.get, drawGate.get);
  useEffect(() => {
    if (!drawing || !gateOpen) return;
    const timer = setTimeout(() => startTransition(() => setDrawn((n) => n + 1)), NEXT_POST_AFTER_MS);
    return () => clearTimeout(timer);
  }, [drawing, drawn, gateOpen]);

  useEffect(() => {
    // A list still being drawn is short, which reads as "near the end"; the
    // list asks again once it has its full height.
    if (!loadMoreSignal || !hasNextPage || isFetchingNextPage || drawing) return;
    void fetchNextPage();
    // Only a new signal asks for a page; the fetch state just gates it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadMoreSignal]);

  // A reader on the way down is served ahead: waiting for the last card meant
  // every flick ran out of posts.
  const onTheWay = useSyncExternalStore(reading.subscribe, reading.get, reading.get);
  const fewLeft = posts.length - drawn < POSTS_AHEAD;
  useEffect(() => {
    if (!autoLoad || !onTheWay || !gateOpen || !fewLeft || !hasNextPage || isFetchingNextPage || isFetchNextPageError || searching) return;
    void fetchNextPage();
    // posts.length: a page that lands at once never shows as being fetched.
  }, [autoLoad, onTheWay, gateOpen, fewLeft, posts.length, hasNextPage, isFetchingNextPage, isFetchNextPageError, searching, fetchNextPage]);

  // A page that failed is asked for again after a pause, a few times in a row.
  // After that it waits for the next signal.
  useEffect(() => {
    if (!onTheWay || !isFetchNextPageError || errorUpdateCount % MOST_RETRIES === 0) return;
    const timer = setTimeout(() => void fetchNextPage(), RETRY_AFTER_MS);
    return () => clearTimeout(timer);
  }, [onTheWay, isFetchNextPageError, errorUpdateCount, fetchNextPage]);

  const waiting = postsLoading || searching;
  // Nothing more to read: no heading over an empty space.
  if (!posts.length && !waiting && !hasNextPage) return null;
  const nextCard = (
    <View className={isMinimal ? "px-4" : "px-4 py-2"}>
      <FeedCardSkeleton count={1} words below />
    </View>
  );

  return (
    <ProfileFeedOriginContext.Provider value={feedSource}>
    <View className="pt-5">
      <Text className="px-4 pb-1 pt-2 text-sm font-semibold text-theme-neutrals-100" style={onScene}>
        {t("ads.morePosts")}
      </Text>

      {/* These render in the detail list's footer with no viewability tracking,
          so none of them may autoplay: a video here would start below the fold
          and take playback focus from the post being viewed. Tap to play. */}
      {posts.slice(0, drawn).map((post) => (
        <ContinuationPost key={String(post.tokenId ?? post.id)} post={post} flush={isMinimal} place={place} />
      ))}

      {(waiting && !posts.length) || (autoLoad && (isFetchingNextPage || (drawing && gateOpen))) ? nextCard : null}

      {hasNextPage && !autoLoad && !drawing && (
        <TouchableOpacity
          onPress={() => void fetchNextPage()}
          disabled={isFetchingNextPage}
          activeOpacity={0.75}
          accessibilityRole="button"
          accessibilityLabel={t("ads.loadMorePosts")}
          className={isMinimal
            ? "mx-4 my-4 items-center border py-3"
            : "mx-4 my-4 items-center rounded-xl border border-theme-neutrals-700 bg-theme-neutrals-800/60 py-3"}
          style={isMinimal ? { borderColor: MINIMAL_TAB_LINE } : undefined}
        >
          {isFetchingNextPage ? (
            <ActivityIndicator size="small" color="#E4E4E7" />
          ) : (
            <Text className="text-sm font-medium text-theme-neutrals-100">{t("ads.loadMorePosts")}</Text>
          )}
        </TouchableOpacity>
      )}
    </View>
    </ProfileFeedOriginContext.Provider>
  );
}

export default React.memo(PostDetailContinuation);
