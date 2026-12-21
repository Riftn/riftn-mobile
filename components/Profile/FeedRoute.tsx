import React, { useCallback, useMemo, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Platform, View, Text, useWindowDimensions, type NativeSyntheticEvent, type NativeScrollEvent } from 'react-native';
import { useProfilePins } from '../../hooks/usePinnedPosts';
import InfiniteFeed, { type InfiniteFeedRenderItemInfo } from '../Feed/InfiniteFeed';
import { getUnifiedFeed, type FeedPostType, type FeedRange, type FeedSortBy, type UnifiedFeedItem } from '../../services/feed.unified.service';
import { getNFT, type GetNFTsResponse, type GetNFTsResult } from '../../services/nft.service';
import { useAuthState } from '../../context/AuthContext';
import { useUser } from '../../context/AuthContext';
import { getMyPosts } from '../../services/user.service';
import { getUserReposts } from '../../services/repost.service';
import { ProfilePostReview } from './ProfilePostReview';
import type { ReviewPost } from '../../libs/profilePostReview';
import ProfileEmptyState from './ProfileEmptyState';
import ProfileGridTile, { gridTileKind, type GridTileKind } from './ProfileGridTile';
import { profileEventNumber } from '../../libs/profileEvent';
import { useNavigation } from '@react-navigation/native';
import { ScreenNames } from '../../navigation/ScreenNames';
import { seedPostDetail, warmRequest } from '../../libs/navPrefetch';
import { noteProfileFeedOpen, useProvidedProfileFeed } from '../../libs/profileFeedOrigin';
import { useProfilePostBg } from './PostBackground';
import { postBgToken } from '../../libs/postBackgrounds';
import FeedCard from '../Home/FeedCard';
import HeldPostMenu, { useHeldPostMenu } from '../Home/HeldPostMenu';
import FeedCardSkeleton from '../Feed/FeedCardSkeleton';
import Icon from '../ui/Icon';
import { isReelSlide, isReplayRow } from '../../libs/profileReel';
import { useProfileViewMode } from '../../libs/profileViewMode';
import { useCinematicPhone } from '../../hooks/useCinematicPhone';
import { GridDragHost } from './GridDrag';
import { TAB_BAR_CONTENT_INSET } from '../../navigation/tabBarLayout';
import { loadArrangeRows } from './ProfileArrangeSheet';
import { moveInOrder, postsBefore } from '../../libs/profileGridMove';
import { saveProfileOrder } from '../../services/profile-order.service';
import { toastError, toastSuccess } from '../../libs/toast';
import { RouteBusyMark } from '../../context/RouteBusyContext';

const PAGE_SIZE = 10;
const tokenOf = (item: UnifiedFeedItem | undefined) => Number(item?.tokenId ?? item?.id);
/** How many of a person's latest reposts join their All tab, as on web. */
const REPOST_LIMIT = 50;
const timeOf = (value: unknown) => {
  const ms = new Date(String(value ?? '')).getTime();
  return Number.isFinite(ms) ? ms : NaN;
};

// One recycle pool per tile kind: photo, video, text and song tiles draw different trees.
const gridItemTypeOf = (item: any) => gridTileKind(item as UnifiedFeedItem);

interface FeedRouteProps {
  /** Channel toolbar state, threaded to the API rather than applied on screen. */
  sortBy?: FeedSortBy;
  sortOrder?: "asc" | "desc";
  search?: string;
  category?: string;
  range?: FeedRange;
  postType?: FeedPostType;
  isPPV?: boolean;
  hasBounty?: boolean;
  isLocked?: boolean;
  address?: string;
  listRef?: React.RefObject<import("react-native").FlatList<any> | null>;
  /** Profile header rendered as the scrollable list header (banner, info, tabs). */
  listHeader?: React.ReactNode;
  onBeforeNavigate?: () => void;
  /** Either a plain callback, or a Reanimated worklet scroll handler (InfiniteFeed accepts both). */
  onScroll?: ((event: NativeSyntheticEvent<NativeScrollEvent>) => void) | any;
  scrollEnabled?: boolean;
  /** The creator has saved their own order of posts. */
  hasCustomOrder?: boolean;
  /** A drag on the grid saved a new order. */
  onOrderSaved?: (custom: boolean) => void;
}

/**
 * Profile "All" tab — every piece of the user's own content (text, images,
 * videos, audio), matching the web profile's home feed. Uses the unified feed
 * with no postType filter (the `feed-all` postType returns nothing for a
 * minter-scoped query).
 */
/** Two rows of empty tiles while the first page loads. */
function GridSkeleton() {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: 1 }}>
      <RouteBusyMark />
      {Array.from({ length: 6 }, (_, i) => (
        <View key={i} style={{ width: '33.333%', aspectRatio: 3 / 4, padding: 1 }}>
          <View className="flex-1 rounded-[3px] bg-white/5" />
        </View>
      ))}
    </View>
  );
}

const FeedRoute: React.FC<FeedRouteProps> = ({
  address,
  listRef,
  listHeader,
  onBeforeNavigate,
  onScroll,
  scrollEnabled = true,
  sortBy,
  sortOrder,
  search,
  category,
  range,
  postType,
  isPPV,
  hasBounty,
  isLocked,
  hasCustomOrder = false,
  onOrderSaved,
}) => {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const { isSignedIn } = useAuthState();
  const user = useUser() as any;
  const ownAddress = user?.walletAddress || user?.address;
  const isOwnProfile = !!(
    address && ownAddress && address.toLowerCase() === ownAddress.toLowerCase()
  );

  const isDefaultView =
    (sortBy ?? 'createdAt') === 'createdAt' &&
    (sortOrder ?? 'desc') === 'desc' &&
    !search && !category && !range && !postType &&
    !isPPV && !hasBounty && !isLocked;

  // Pinned posts sit at the top of All, newest pin first, like a pinned post
  // anywhere else. A sorted or filtered view is a search, so they stay out.
  const { data: pins } = useProfilePins(address);
  // Memoised with the header below: a new header element re-renders the whole
  // profile header and the list under it.
  const pinnedPosts = useMemo(() => (isDefaultView ? (pins || []) : []), [isDefaultView, pins]);
  const navigation = useNavigation<any>();
  // A post opened here continues into the rest of this list on its page.
  const feedSource = useProvidedProfileFeed(address ? {
    minter: address, postType, sortBy, sortOrder, search, category, range, isPPV, hasBounty, isLocked,
  } : null);

  // A tile opens the profile reel: this creator's posts one by one, full
  // screen, from the tapped one (libs/profileReel). Likes, comments and share
  // ride along on every slide; a still slide links on to its post page.
  const postBg = useProfilePostBg();
  const { menu: postMenu, hold: holdTile } = useHeldPostMenu();

  const openTile = useCallback((item: UnifiedFeedItem, kind: GridTileKind, images?: string[]) => {
    const tokenId = item.tokenId ?? item.id;
    if (tokenId == null) return;
    onBeforeNavigate?.();
    const eventNumber = kind === 'photo' || kind === 'text' ? profileEventNumber(item) : undefined;
    if (eventNumber) {
      navigation.navigate(ScreenNames.Events, { eventNumber, fromProfile: true });
      return;
    }
    seedPostDetail(tokenId, item);
    warmRequest(`nft:${tokenId}`, () => getNFT(tokenId as any));
    const row = item as any;
    // Viewers go directly to the room. Keep the owner's live management path.
    const replay = isReplayRow(row);
    if (replay || (row.postType === 'live' && !isOwnProfile)) {
      navigation.navigate(ScreenNames.LiveViewer, {
        isLive: !replay,
        ...(images?.[0] ? { poster: images[0] } : {}),
        nft: item,
        streamId: row.stream?._id || row.stream?.id || row.streamId,
        tokenId,
      });
      return;
    }
    const origin = noteProfileFeedOpen(feedSource, tokenId);
    // The reel only shows a song's title. Its player lives on the post page.
    if (kind === 'audio' || !origin || !isReelSlide(row)) {
      navigation.navigate(ScreenNames.FeedDetail, { postId: String(tokenId) });
      return;
    }
    // A repost is somebody else's post: it opens full screen too, and goes on
    // through its own creator's posts rather than this profile's.
    const author = row.isRepost ? (row.minterUser?.address || row.minter || row.owner) : null;
    const reelOrigin = row.isRepost ? (author ? { minter: String(author) } : null) : origin;
    if (!reelOrigin) {
      navigation.navigate(ScreenNames.FeedDetail, { postId: String(tokenId) });
      return;
    }
    navigation.navigate(ScreenNames.ShortsViewer, {
      initialIndex: 0,
      initialItems: [item],
      initialThumbnail: images?.[0],
      feedParams: { profileFeed: reelOrigin, fromId: String(tokenId), reel: true, reelBgId: row.isRepost ? undefined : postBgToken(postBg) },
    });
  }, [navigation, onBeforeNavigate, feedSource, postBg, isOwnProfile]);

  const viewMode = useProfileViewMode();
  const isList = viewMode === 'list';
  // Immersive phones: the list uses Home's cinematic cards (edge-to-edge
  // media, the video row under the picture, hairlines), as the other tabs do.
  const cinematic = useCinematicPhone() && !!listHeader;
  const tileWidth = Math.ceil(useWindowDimensions().width / 3);

  const cacheKey = useMemo(() => [
    "profile-feed-all",
    address ?? "",
    sortBy ?? "createdAt",
    sortOrder ?? "desc",
    search ?? "",
    category ?? "",
    range ?? "",
    postType ?? "all",
    isPPV ? "ppv" : "",
    hasBounty ? "bounty" : "",
    isLocked ? "locked" : "",
  ], [address, sortBy, sortOrder, search, category, range, postType, isPPV, hasBounty, isLocked]);

  // Your own grid, showing the order a drag would change (your saved order, or
  // newest first before one is saved): each tile carries a grip to move it by.
  const plainView = !search && !category && !range && (!postType || postType === 'all') && !isPPV && !hasBounty && !isLocked;
  // The All tab passes postType "all", which is no filter at all.
  const newestFirst = (sortBy ?? 'createdAt') === 'createdAt' && (sortOrder ?? 'desc') === 'desc';
  const canArrange = isOwnProfile && !isList && !!address && plainView
    && (sortBy === 'custom' || (newestFirst && !hasCustomOrder));
  const [holding, setHolding] = useState(false);
  const [saving, setSaving] = useState(false);
  // What each place in the grid holds, as the list last drew it.
  const placed = useRef<(UnifiedFeedItem | undefined)[]>([]);
  const getCount = useCallback(() => placed.current.length, []);
  // A new sort or search is a new list: forget the old places.
  useMemo(() => { placed.current = []; }, [cacheKey]);
  const dropTile = useCallback(async (from: number, to: number) => {
    const moved = tokenOf(placed.current[from]);
    if (!address || !Number.isFinite(moved)) return;
    const before = postsBefore(placed.current, from, to).map(tokenOf).filter(Number.isFinite);
    const queryKey = ["infinite-feed", ...cacheKey, PAGE_SIZE];
    const previous = queryClient.getQueryData(queryKey);
    // Show it in its new place at once; the saved order follows.
    queryClient.setQueryData(queryKey, (old: any) => {
      if (!old?.pages) return old;
      const flat: any[] = old.pages.flatMap((page: any) => page.result || []);
      const at = flat.findIndex((row) => tokenOf(row) === moved);
      if (at < 0) return old;
      const [row] = flat.splice(at, 1);
      const anchor = before.length ? flat.findIndex((other) => tokenOf(other) === before[0]) : -1;
      flat.splice(anchor + 1, 0, row);
      let cursor = 0;
      return {
        ...old,
        pages: old.pages.map((page: any) => {
          const size = (page.result || []).length;
          const result = flat.slice(cursor, cursor + size);
          cursor += size;
          return { ...page, result };
        }),
      };
    });
    setSaving(true);
    try {
      const rows = await loadArrangeRows(address);
      const next = moveInOrder(rows.map((row) => row.tokenId), moved, before);
      if (!next) throw new Error("post not in the saved order");
      await saveProfileOrder(next);
      onOrderSaved?.(true);
      void queryClient.invalidateQueries({ queryKey: ["infinite-feed"] });
      toastSuccess(t("profile.arrange.saved", "Your order is saved"));
    } catch {
      queryClient.setQueryData(queryKey, previous);
      toastError(t("profile.arrange.saveFailed", "Could not save your order. Please try again."));
    } finally {
      setSaving(false);
    }
  }, [address, cacheKey, queryClient, onOrderSaved, t]);

  // Pinned posts lead the grid as their own row of tiles, wearing a Pinned chip.
  // In the list they lead as full cards under a small Pinned line.
  const header = useMemo(() => pinnedPosts.length && isList ? (
    <>
      {listHeader}
      {pinnedPosts.map((item) => (
        <View key={`pinned-${item.tokenId}`} className="px-2">
          <View className={cinematic ? "flex-row items-center gap-1.5 px-2 pt-3" : "flex-row items-center gap-1.5 px-2 pt-2 pb-1"}>
            <Icon name="Pin" size={14} color="#9CA3AF" />
            <Text className="text-xs text-theme-neutrals-400">{t("profile.tabPinned", "Pinned")}</Text>
          </View>
          <FeedCard
            cinematic={cinematic}
            item={item as UnifiedFeedItem}
            isVisible
            isAutoplayActive={false}
            onBeforeNavigate={onBeforeNavigate}
          />
        </View>
      ))}
    </>
  ) : pinnedPosts.length ? (
    <>
      {listHeader}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: 1 }}>
        {pinnedPosts.map((item) => (
          <View key={`pinned-${item.tokenId}`} style={{ width: '33.333%' }}>
            <ProfileGridTile tileWidth={tileWidth} item={item as UnifiedFeedItem} pinned isVisible onPress={openTile} ownerHold={isOwnProfile} onHold={holdTile} />
          </View>
        ))}
      </View>
    </>
  ) : listHeader, [pinnedPosts, isList, listHeader, t, onBeforeNavigate, openTile, isOwnProfile, holdTile, tileWidth, cinematic]);

  // Reposts join the All tab the way they do on web (Requests df517431): the
  // latest 50, each placed by when it was reposted, wearing a Repost chip.
  // Each page of the person's own posts takes the reposts that fall between
  // its oldest post and the page before it; the last page takes the rest.
  const repostFloors = useRef(new Map<number, number>());
  const repostsPlaced = useRef(new Set<number>());
  const loadReposts = useCallback(async (): Promise<UnifiedFeedItem[]> => {
    if (!address) return [];
    try {
      return await queryClient.fetchQuery({
        queryKey: ['profile-reposts', address.toLowerCase()],
        queryFn: async () => (await getUserReposts({ address, page: 1, limit: REPOST_LIMIT })).result as UnifiedFeedItem[],
        staleTime: 60 * 1000,
      });
    } catch {
      // A private account, or a blip: the person's own posts still show.
      return [];
    }
  }, [address, queryClient]);

  const fetchPage = useCallback(
    async (page: number, limit: number): Promise<GetNFTsResponse> => {
      if (!address) return { result: [] };
      const isDefaultView =
        (sortBy ?? 'createdAt') === 'createdAt' &&
        (sortOrder ?? 'desc') === 'desc' &&
        !search && !category && !range && !postType &&
        !isPPV && !hasBounty && !isLocked;
      const withReposts = async (own: GetNFTsResponse): Promise<GetNFTsResponse> => {
        if (!isDefaultView) return own;
        if (page === 0) {
          repostFloors.current.clear();
          repostsPlaced.current.clear();
        }
        const rows = (own.result || []) as unknown as UnifiedFeedItem[];
        const hasMore = typeof own.hasMore === 'boolean' ? own.hasMore : rows.length >= limit;
        const times = rows.map((row) => timeOf(row.createdAt)).filter(Number.isFinite);
        const floor = hasMore && times.length ? Math.min(...times) : -Infinity;
        const ceiling = page === 0 ? Infinity : repostFloors.current.get(page - 1) ?? -Infinity;
        repostFloors.current.set(page, floor);
        if (ceiling === -Infinity) return { ...own, hasMore };
        const ownIds = new Set(rows.map(tokenOf));
        const reposts = (await loadReposts()).filter((item) => {
          const id = tokenOf(item);
          const at = timeOf((item as any).repostedAt ?? item.createdAt);
          if (!Number.isFinite(id) || ownIds.has(id) || repostsPlaced.current.has(id)) return false;
          return Number.isFinite(at) ? at > floor && at <= ceiling : !hasMore;
        });
        if (!reposts.length) return { ...own, hasMore };
        reposts.forEach((item) => repostsPlaced.current.add(tokenOf(item)));
        const merged = [...rows, ...reposts.map((item) => ({ ...item, isRepost: true }))];
        const sortTime = (row: any) => timeOf(row.isRepost ? row.repostedAt ?? row.createdAt : row.createdAt);
        // A saved custom order keeps the person's own posts where they put them.
        if (!hasCustomOrder) merged.sort((a, b) => (sortTime(b) || 0) - (sortTime(a) || 0));
        return { ...own, result: merged as unknown as GetNFTsResult[], hasMore };
      };
      // The public feed correctly withholds future posts. On the creator's
      // own unfiltered profile use the authenticated list, which includes
      // scheduled posts so a successful schedule never appears to vanish.
      if (isOwnProfile && isDefaultView) {
        return withReposts(await getMyPosts({ page, unit: limit }));
      }
      const res = await getUnifiedFeed({
        minter: address,
        sortBy: sortBy ?? 'createdAt',
        sortOrder: sortOrder ?? 'desc',
        search: search || undefined,
        category: category || undefined,
        range,
        // Sent only for a type the deployed API already knows: an unrecognised
        // postType is answered with an unfiltered feed rather than an error.
        postType: postType && postType !== 'all' ? postType : undefined,
        // Only ever true — `false` would exclude free posts rather than widen.
        isPPV: isPPV || undefined,
        hasBounty: hasBounty || undefined,
        isLocked: isLocked || undefined,
        // 'all' resolves to minted+signed server-side; 'minted' alone hides
        // off-chain (mint-opt-out) posts from their own author's profile.
        status: 'all',
        page: page + 1, // /feed uses 1-indexed pages
        limit,
      });
      return withReposts({ result: res.result as unknown as GetNFTsResult[] });
    },
    [address, sortBy, sortOrder, search, category, range, postType, isPPV, hasBounty, isLocked, isOwnProfile, hasCustomOrder, loadReposts],
  );

  // Stable identity: InfiniteFeed's own renderItem useCallback lists this in
  // its deps, so a fresh arrow per render invalidated it and re-rendered every
  // cell in the window on any re-render of this route.
  const renderItem = useCallback(
    ({ item, index, isVisible }: InfiniteFeedRenderItemInfo) => {
      placed.current[index] = item as UnifiedFeedItem;
      // Only text tiles use visibility (translation). Preserve memoization
      // for media tiles as they enter and leave the viewport.
      const visibleText = isVisible && gridItemTypeOf(item) === "text";
      return <ProfileGridTile tileWidth={tileWidth} item={item as UnifiedFeedItem} isVisible={visibleText} onPress={openTile} ownerHold={isOwnProfile} index={index} onHold={holdTile} />;
    },
    [openTile, isOwnProfile, holdTile, tileWidth],
  );
  // isVisible must be forwarded or FeedCard falls back to its own `true`
  // default and every windowed row attaches a video player.
  const renderListItem = useCallback(
    ({ item, isVisible, isAutoplayActive }: InfiniteFeedRenderItemInfo) => (
      <View className="px-2">
        {(item as any).isRepost && !cinematic ? (
          <View className="flex-row items-center gap-1.5 px-2 pt-2 pb-1">
            <Icon name="Repeat2" size={14} color="#9CA3AF" />
            <Text className="text-xs text-theme-neutrals-400">{t("feedCard.reposted", "Reposted")}</Text>
          </View>
        ) : null}
        <FeedCard
          cinematic={cinematic}
          // In the cinematic card the Reposted line sits inside the post, as on Home.
          showRepostLabel={cinematic && !!(item as any).isRepost}
          item={item as UnifiedFeedItem}
          isVisible={isVisible}
          isAutoplayActive={isAutoplayActive}
          onBeforeNavigate={onBeforeNavigate}
        />
      </View>
    ),
    [onBeforeNavigate, t, cinematic],
  );

  const reviewTools = useCallback((items: readonly GetNFTsResult[]) => {
    if (!isSignedIn || !isOwnProfile || !address || !ownAddress) return null;
    const posts = items.map((item): ReviewPost => {
      const row = item as UnifiedFeedItem & { isRepost?: boolean; isOptimistic?: boolean };
      const kind = gridTileKind(row);
      return {
        tokenId: row.tokenId ?? '',
        title: row.name || row.description || '',
        authorAddress: row.minter || row.minterUser?.address,
        isOwner: row.isOwner,
        kind: kind === 'photo' ? 'image' : kind === 'text' || kind === 'article' ? 'post'
          : kind === 'audio' ? 'audio' : 'video',
        isRepost: row.isRepost,
        isOptimistic: row.isOptimistic,
        isLivePost: row.postType === 'live',
      };
    });
    return <ProfilePostReview context={{ viewer: ownAddress, profile: address, posts }} />;
  }, [address, ownAddress, isSignedIn, isOwnProfile]);

  // Held between renders: the list folds these into its header, and a new
  // element there rebuilt that header on every render of this tab (a tile
  // held, a drag saving, any change to the signed-in account).
  const loadingComponent = useMemo(
    () => (isList ? <View className="px-2">{cinematic ? <FeedCardSkeleton count={3} cinematic edgeInset={8} /> : <FeedCardSkeleton count={3} />}</View> : <GridSkeleton />),
    [isList, cinematic],
  );
  const emptyComponent = useMemo(
    () => (
      <ProfileEmptyState
        kind="home"
        title={t("profile.noPostsYet")}
        subtitle={t("profile.noPostsYetSub")}
      />
    ),
    [t],
  );

  return (
    <GridDragHost enabled={canArrange && !saving} getCount={getCount} onDrop={dropTile} onHoldChange={setHolding}>
      <InfiniteFeed
        // Grid and list lay rows out differently (3 columns vs 1): a fresh
        // list for each, reading the same cached pages.
        key={viewMode}
        listRef={listRef}
        insideNavigatorScreen={false}
        // Everything fetchPage closes over has to be in here: InfiniteFeed
        // reads fetchPage through a ref, so a key that omits the toolbar state
        // keeps serving the first sort/search/filter the tab was ever opened
        // with.
        cacheKey={cacheKey}
        fetchPage={fetchPage}
        // Ten tiles are only four rows. Give the Android grid enough time
        // to fetch the next page before a fling reaches those last rows.
        pageSize={PAGE_SIZE}
        endReachedThreshold={Platform.OS === "android" && !isList ? 1.5 : 0.6}
        isSignedIn={isSignedIn}
        contentContainerStyle={{ paddingBottom: TAB_BAR_CONTENT_INSET, paddingTop: 0, paddingHorizontal: isList ? 0 : 1 }}
        numColumns={isList ? undefined : 3}
        gridItemType={isList ? undefined : gridItemTypeOf}
        enableBackToTop={false}
        headerComponent={header}
        renderHeaderTools={isOwnProfile && isSignedIn ? reviewTools : undefined}
        loadingComponent={loadingComponent}
        onScroll={onScroll}
        scrollEnabled={scrollEnabled && !holding}
        emptyComponent={emptyComponent}
        renderItem={isList ? renderListItem : renderItem}
      />
      <HeldPostMenu menu={postMenu} />
    </GridDragHost>
  );
};

// Memoised: the tabs component re-renders while you scroll (its tab bar pins
// and unpins) and when it builds other tabs in the background. None of that
// changes this tab's props, so it should not rebuild this tab and its list.
export default React.memo(FeedRoute);
