import { MenuViewport } from "../Chat/MenuViewport";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  View,
  Text,
  Pressable,
  ActivityIndicator,
  useWindowDimensions,
  type NativeSyntheticEvent,
  type NativeScrollEvent,
} from "react-native";
import { DeHubRefreshControl, DeHubRefreshMark } from "../Feed/DeHubRefreshControl";
import Animated from "react-native-reanimated";
import { useNavigation } from "@react-navigation/native";
import { useTranslation } from "react-i18next";
import UserReplyCard from "../UserProfile/UserReplyCard";
import {
  getUnifiedFeed,
  type UnifiedFeedItem,
} from "../../services/feed.unified.service";
import { getMyPosts, getUserReplies, type UserReplyItem } from "../../services/user.service";
import { warmInitialReplyPosts } from "../../libs/replyPostDisplay";
import { useUser } from "../../context/AuthContext";
import { theme } from "../../theme";
import VisibleFeedCard, { useVisibleFeedCards } from "../Feed/VisibleFeedCard";
import { useCinematicPhone } from "../../hooks/useCinematicPhone";
import { TAB_BAR_CONTENT_INSET } from "../../navigation/tabBarLayout";
import { ScreenNames } from "../../navigation/ScreenNames";
import ProfileEmptyState from "./ProfileEmptyState";
import { gridTileKind } from "./ProfileGridTile";
import { openPostBgPicker } from "./PostBgPicker";
import Icon from "../ui/Icon";
import { isPostDeletedSync, useDeletedPostsVersion } from "../../libs/deleted-posts-store";
import { isTabListFresh, readTabList, writeTabList } from "../../libs/tab-list-cache";
import { useFeedScrollLifecycle } from "../../hooks/useFeedScrollLifecycle";
import { ProfileFeedOriginContext, useProvidedProfileFeed } from "../../libs/profileFeedOrigin";
import { PaneAnimatedScrollView } from "./profilePaneScroll";
import { PaneAnimatedFlashList } from "./profilePaneFlashList";
import { resolveContentType } from "../Home/FeedCard";
import { profileHeaderBleed } from "./profileHeaderBleed";
import ProfilePagingFooter from "./ProfilePagingFooter";
import { PAGE_LEAD } from "../../libs/pageLead";

const noopScroll = () => {};

const PAGE_SIZE = 20;
// Drops the press event a Pressable hands its onLongPress. One handler per
// post, kept: a new one on each render of a row broke the card's memo, so
// every row coming into view redrew all of your own posts on screen.
const makeHoldForBackground = (post: Record<string, any>) => () =>
  openPostBgPicker(typeof post.description === "string" ? post.description : undefined, post);
const holdHandlers = new WeakMap<object, ReturnType<typeof makeHoldForBackground>>();
const holdForBackground = (post: Record<string, any>) => {
  let hold = holdHandlers.get(post);
  if (!hold) {
    hold = makeHoldForBackground(post);
    holdHandlers.set(post, hold);
  }
  return hold;
};
const MAX_REPLY_PAGES = 10;

type ProfilePostRow =
  | {
      kind: "post";
      key: string;
      createdAt: string;
      item: UnifiedFeedItem;
    }
  | {
      kind: "reply";
      key: string;
      createdAt: string;
      item: UserReplyItem;
    };

interface PostsRouteProps {
  address?: string;
  listRef?: React.RefObject<import("react-native").FlatList<any> | null>;
  /** Either a plain callback, or a Reanimated worklet scroll handler. */
  onScroll?: ((event: NativeSyntheticEvent<NativeScrollEvent>) => void) | any;
  listHeader?: React.ReactNode;
  scrollEnabled?: boolean;
  /** Called right before a card navigates away (e.g. to close an enclosing sheet). */
  onBeforeNavigate?: () => void;
  /** Off on someone else's profile whose owner keeps their replies private. */
  showReplies?: boolean;
}

/** Web-parity Posts tab: text posts merged with comments and replies. */
const PostsRoute: React.FC<PostsRouteProps> = ({
  address,
  listRef,
  onScroll,
  listHeader,
  scrollEnabled = true,
  onBeforeNavigate,
  showReplies = true,
}) => {
  const { t } = useTranslation();
  const cinematicPhone = useCinematicPhone();
  const cinematic = cinematicPhone && !!listHeader;
  const navigation = useNavigation<any>();
  const user = useUser() as any;
  const ownAddress = user?.walletAddress || user?.address;
  const isOwnProfile = !!(
    address && ownAddress && address.toLowerCase() === ownAddress.toLowerCase()
  );
  // A text post opened here continues into this creator's next text posts.
  const feedSource = useProvidedProfileFeed(address ? { minter: address, postType: "feed-simple" } : null);
  const postsKey = JSON.stringify(["posts", address, isOwnProfile]);
  const repliesKey = JSON.stringify(["replies", address]);
  const [cachedPosts] = useState(() => readTabList<UnifiedFeedItem>(postsKey));
  const [cachedReplies] = useState(() => readTabList<UserReplyItem>(repliesKey));
  const [posts, setPosts] = useState<UnifiedFeedItem[]>(() => cachedPosts?.items ?? []);
  const [replies, setReplies] = useState<UserReplyItem[]>(() => cachedReplies?.items ?? []);
  const [loading, setLoading] = useState(() => !(cachedPosts && cachedReplies));
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  // Report drags and flings so work that pauses while a feed moves pauses here too.
  const scrollLifecycle = useFeedScrollLifecycle(noopScroll, noopScroll);
  const postPageRef = useRef(cachedPosts?.page ?? 0);
  const postEndRef = useRef(cachedPosts?.end ?? false);

  const loadReplies = useCallback(async (profileAddress: string) => {
    let page = 1;
    let all: UserReplyItem[] = [];
    let hasMore = true;
    while (hasMore && page <= MAX_REPLY_PAGES) {
      const response = await getUserReplies({
        address: profileAddress,
        page,
        limit: 50,
      });
      const batch = response.result.items || [];
      all = [...all, ...batch];
      hasMore = response.result.pagination?.hasMore ?? batch.length >= 50;
      page += 1;
    }
    return all;
  }, []);

  const loadPostsPage = useCallback(
    async (profileAddress: string, page: number, append: boolean) => {
      if (isOwnProfile) {
        const response = await getMyPosts({ page, unit: PAGE_SIZE });
        const batch = (response.result || []).filter(
          (item: any) => item.postType === "feed-simple",
        ) as unknown as UnifiedFeedItem[];
        setPosts((previous) => (append ? [...previous, ...batch] : batch));
        postPageRef.current = page;
        postEndRef.current = response.hasMore === false || (response.result || []).length < PAGE_SIZE;
        return;
      }
      const response = await getUnifiedFeed({
        minter: profileAddress,
        postType: "feed-simple",
        sortBy: "createdAt",
        sortOrder: "desc",
        // 'all' resolves to minted+signed server-side; 'minted' alone hides
        // off-chain (mint-opt-out) posts from their own author's profile.
        status: "all",
        page: page + 1,
        limit: PAGE_SIZE,
      });
      const batch = response.result || [];
      setPosts((previous) => (append ? [...previous, ...batch] : batch));
      postPageRef.current = page;
      postEndRef.current = batch.length < PAGE_SIZE;
    },
    [isOwnProfile],
  );

  const loadAll = useCallback(
    async (isRefresh = false) => {
      if (!address) {
        setPosts([]);
        setReplies([]);
        setLoading(false);
        return;
      }
      if (!isRefresh) setLoading(true);
      setLoadFailed(false);
      postEndRef.current = false;
      postPageRef.current = 0;

      const postsPromise = loadPostsPage(address, 0, false).catch((error) => {
        console.warn("[PostsRoute] posts load failed", error);
        setLoadFailed(true);
        if (!isRefresh) setPosts([]);
      });
      const repliesPromise = loadReplies(address)
        .then(setReplies)
        .catch((error) => {
          console.warn("[PostsRoute] comments load failed", error);
          setLoadFailed(true);
          if (!isRefresh) setReplies([]);
        });
      try {
        await Promise.all([postsPromise, repliesPromise]);
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [address, loadPostsPage, loadReplies],
  );

  useEffect(() => {
    // Back on this tab a moment after leaving it: show what it had, as it was.
    // An older copy stays on screen (no spinner) while it refreshes.
    const hitPosts = readTabList<UnifiedFeedItem>(postsKey);
    const hitReplies = readTabList<UserReplyItem>(repliesKey);
    if (hitPosts && hitReplies && isTabListFresh(hitPosts) && isTabListFresh(hitReplies)) {
      setPosts(hitPosts.items);
      setReplies(hitReplies.items);
      postPageRef.current = hitPosts.page;
      postEndRef.current = hitPosts.end;
      setLoading(false);
      return;
    }
    loadAll(!!(hitPosts && hitReplies));
    // The keys are derived from the same inputs as loadAll.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadAll]);

  useEffect(() => {
    if (loading || loadFailed) return;
    writeTabList(postsKey, posts, postPageRef.current, postEndRef.current);
    writeTabList(repliesKey, replies, 0, true);
  }, [postsKey, repliesKey, posts, replies, loading, loadFailed]);

  const loadMorePosts = useCallback(async () => {
    if (!address || loadingMore || postEndRef.current || loading) return;
    setLoadingMore(true);
    try {
      await loadPostsPage(address, postPageRef.current + 1, true);
    } finally {
      setLoadingMore(false);
    }
  }, [address, loadingMore, loading, loadPostsPage]);

  useEffect(() => { warmInitialReplyPosts(replies); }, [replies]);

  // Posts deleted elsewhere this session, such as from Select posts, leave at once.
  const deletedVersion = useDeletedPostsVersion();
  const merged = useMemo<ProfilePostRow[]>(() => {
    const rows: ProfilePostRow[] = [
      ...posts.filter((post) => !isPostDeletedSync(post.tokenId ?? "")).map((post) => ({
        kind: "post" as const,
        key: `post-${post.tokenId ?? post.id}`,
        createdAt: post.createdAt || "",
        item: post,
      })),
      ...(showReplies ? replies : []).map((reply) => ({
        kind: "reply" as const,
        key: `reply-${reply.id}-${reply.createdAt}`,
        createdAt: reply.createdAt || "",
        item: reply,
      })),
    ];
    // Each date is read once, not twice per comparison: a long comment
    // history is hundreds of rows.
    const timed = rows.map((row) => ({ row, at: new Date(row.createdAt).getTime() }));
    timed.sort((first, second) => second.at - first.at);
    return timed.map((entry) => entry.row);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [posts, replies, showReplies, deletedVersion]);

  const rowKeyExtractor = useCallback((row: ProfilePostRow) => row.key, []);
  const rowItemType = useCallback((row: ProfilePostRow) => (row.kind === "reply" ? "reply" : cardType(row.item)), []);
  // About one and a half screens past each edge, as the Home feed draws.
  const drawDistance = Math.round(useWindowDimensions().height * 1.5);
  const { visibilityStore, viewabilityConfig, onViewableItemsChanged } = useVisibleFeedCards();

  // One handler for every reply row. A new closure per render broke the
  // cards' memo, so each row coming into view redrew every reply mounted.
  const openReply = useCallback(
    (reply: UserReplyItem) => {
      const tokenId = reply.tokenId ?? reply.post?.tokenId;
      if (!tokenId) return;
      onBeforeNavigate?.();
      navigation.navigate(ScreenNames.FeedDetail, {
        tokenId: String(tokenId),
        commentId: String(reply.id),
      });
    },
    [navigation, onBeforeNavigate],
  );

  const renderRow = useCallback(
    ({ item }: { item: ProfilePostRow }) => {
      if (item.kind === "reply") {
        return (
          <View className={cinematic ? undefined : "px-2"}>
            <UserReplyCard
              // Its like state is its own: a recycled cell starts fresh per reply.
              key={item.key}
              cinematic={cinematic}
              item={item.item}
              onPress={openReply}
            />
          </View>
        );
      }
      return (
        <View className="px-2">
          <VisibleFeedCard
            cinematic={cinematic}
            item={item.item}
            store={visibilityStore}
            rowKey={item.key}
            onBeforeNavigate={onBeforeNavigate}
            // Hold one of your own text posts to pick its profile background.
            onHold={isOwnProfile && !(item.item as any).isRepost && gridTileKind(item.item) === "text" ? holdForBackground(item.item as any) : undefined}
          />
        </View>
      );
    },
    [cinematic, visibilityStore, openReply, onBeforeNavigate, isOwnProfile],
  );

  // Same element between renders, so the profile header isn't rebuilt each
  // time a row scrolls into view.
  const headerElement = useMemo(() => (listHeader ? <>{listHeader}</> : undefined), [listHeader]);

  if (loading) {
    return (
      <PaneAnimatedScrollView onScroll={onScroll} scrollEventThrottle={16} showsVerticalScrollIndicator={false}>
        {listHeader}
        <View className="items-center justify-center py-10">
          <ActivityIndicator color={theme.colors.accent} />
        </View>
      </PaneAnimatedScrollView>
    );
  }

  // A failed load with nothing to show is not an empty profile: say so and
  // offer a retry, instead of "No posts or replies yet" with no way out.
  if (loadFailed && merged.length === 0) {
    return (
      <PaneAnimatedScrollView onScroll={onScroll} scrollEventThrottle={16} showsVerticalScrollIndicator={false}>
        {listHeader}
        <View style={{ alignItems: "center", justifyContent: "center", paddingVertical: 40, paddingHorizontal: 24, gap: 12 }}>
          <Icon name="WifiOff" size={48} color="#808089" />
          <Text style={{ color: "#A6A9AC", fontSize: 14, textAlign: "center" }}>{t("common.failedToLoad")}</Text>
          <Pressable
            onPress={() => loadAll()}
            hitSlop={8}
            accessibilityRole="button"
            style={{ height: 40, borderWidth: 1, borderColor: "rgba(255,255,255,0.30)", borderRadius: 12, paddingHorizontal: 16, justifyContent: "center", alignItems: "center" }}
          >
            <Text style={{ color: "#FFFFFF", fontSize: 14, fontWeight: "500" }}>{t("common.retry")}</Text>
          </Pressable>
        </View>
      </PaneAnimatedScrollView>
    );
  }

  if (merged.length === 0) {
    return (
      <PaneAnimatedScrollView onScroll={onScroll} scrollEventThrottle={16} showsVerticalScrollIndicator={false}>
        {listHeader}
        <ProfileEmptyState
          kind="posts"
          title={t("profile.noPostsOrReplies")}
        />
      </PaneAnimatedScrollView>
    );
  }

  return (
    <ProfileFeedOriginContext.Provider value={feedSource}>
    <View className="flex-1">
      <MenuViewport>
      <PaneAnimatedFlashList
      ref={listRef}
        data={merged}
        keyExtractor={rowKeyExtractor}
        getItemType={rowItemType}
        maintainVisibleContentPosition={KEEP_POSITION}
        drawDistance={drawDistance}
        maxItemsInRecyclePool={10}
        ListHeaderComponent={headerElement}
        ListHeaderComponentStyle={profileHeaderBleed(0, cinematic ? 0 : 8)}
        scrollEnabled={scrollEnabled}
        renderItem={renderRow}
        contentContainerStyle={{
          paddingTop: cinematic ? 0 : 8,
        }}
        onScroll={onScroll}
        onScrollBeginDrag={scrollLifecycle.begin}
        onScrollEndDrag={scrollLifecycle.endDrag}
        onMomentumScrollBegin={scrollLifecycle.momentumBegin}
        onMomentumScrollEnd={scrollLifecycle.momentumEnd}
        scrollEventThrottle={16}
        viewabilityConfig={viewabilityConfig}
        onViewableItemsChanged={onViewableItemsChanged}
        refreshControl={
          <DeHubRefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              loadAll(true);
            }}
            tintColor={theme.colors.accent}
          />
        }
        onEndReached={loadMorePosts}
        onEndReachedThreshold={PAGE_LEAD}
        ListFooterComponent={
          <ProfilePagingFooter loading={loadingMore} color={theme.colors.accent} inset={TAB_BAR_CONTENT_INSET} />
        }
        showsVerticalScrollIndicator={false}
      />
      </MenuViewport>
      <DeHubRefreshMark refreshing={refreshing} />
    </View>
    </ProfileFeedOriginContext.Provider>
  );
};

// Memoised: the tabs component re-renders while you scroll (its tab bar pins
// and unpins); that should not rebuild this tab and its list.
const KEEP_POSITION = { autoscrollToTopThreshold: 100 } as const;

/** Recycle cells between cards of one shape, as Home's feed does. */
function cardType(item: any): string {
  const type = resolveContentType(item);
  if (type === "short") return "video";
  if (type !== "image") return type;
  const n = Array.isArray(item?.imageUrls) && item.imageUrls.length > 0 ? item.imageUrls.length : item?.imageUrl || item?.thumbnailUrl ? 1 : 0;
  return n > 1 ? "gallery" : n === 1 ? "image" : "text";
}

export default React.memo(PostsRoute);
