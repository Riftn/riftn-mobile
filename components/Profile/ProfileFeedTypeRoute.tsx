import { TAB_BAR_PAGE_END } from "../../navigation/tabBarPageEnd";
import React, { useCallback, useMemo } from "react";
import { useTranslation as _useCopy } from "react-i18next";
import { View, type NativeSyntheticEvent, type NativeScrollEvent } from "react-native";
import InfiniteFeed, { type InfiniteFeedRenderItemInfo } from "../Feed/InfiniteFeed";
import FeedCard from "../Home/FeedCard";
import { ProfilePostsLoading } from "./ProfileTabNote";
import { useCinematicPhone } from "../../hooks/useCinematicPhone";
import {
  getUnifiedFeed,
  type FeedPostType,
  type UnifiedFeedItem,
} from "../../services/feed.unified.service";
import type { GetNFTsResponse, GetNFTsResult } from "../../services/nft.service";
import { useAuthState } from "../../context/AuthContext";
import ProfileEmptyState, { type ProfileEmptyStateKind } from "./ProfileEmptyState";
import { ProfileFeedOriginContext, useProvidedProfileFeed } from "../../libs/profileFeedOrigin";
import { FEED_PAGE_LEAD, growingPage } from "../../libs/pageLead";

interface ProfileFeedTypeRouteProps {
  address?: string;
  listRef?: React.RefObject<import("react-native").FlatList<any> | null>;
  /** Which single post type to show (e.g. "feed-simple" for Posts, "feed-audio" for Audio). */
  postType: FeedPostType;
  onScroll?: (e: NativeSyntheticEvent<NativeScrollEvent>) => void;
  listHeader?: React.ReactNode;
  emptyKind?: ProfileEmptyStateKind;
  emptyTitle?: string;
  emptySubtitle?: string;
  onBeforeNavigate?: () => void;
}

/**
 * A profile content tab that lists a single feed post type (Posts, Audio, …)
 * using the unified feed endpoint. Mirrors FeedRoute but scoped to one type.
 */
const ProfileFeedTypeRoute: React.FC<ProfileFeedTypeRouteProps> = ({
  address,
  listRef,
  postType,
  onScroll,
  listHeader,
  emptyKind = "songs",
  emptyTitle,
  emptySubtitle,
  onBeforeNavigate,
}) => {
  const { t: _copy } = _useCopy();
  const { isSignedIn } = useAuthState();
  const cinematicPhone = useCinematicPhone();
  const cinematic = cinematicPhone && !!listHeader;
  // A post opened here continues into this creator's next posts of this type.
  const feedSource = useProvidedProfileFeed(address ? { minter: address, postType } : null);

  const fetchPage = useCallback(
    async (page: number, limit: number): Promise<GetNFTsResponse> => {
      if (!address) return { result: [] };
      const ask = growingPage(page, limit);
      const res = await getUnifiedFeed({
        minter: address,
        postType,
        sortBy: "createdAt",
        sortOrder: "desc",
        // 'all' resolves to minted+signed server-side; 'minted' alone hides
        // off-chain (mint-opt-out) posts from their own author's profile.
        status: "all",
        page: ask.page + 1, // /feed uses 1-indexed pages
        limit: ask.limit,
      });
      return { result: res.result as unknown as GetNFTsResult[], hasMore: res.pagination?.hasMore || res.result.length >= ask.limit };
    },
    [address, postType],
  );

  // Stable identity: InfiniteFeed's own renderItem useCallback lists this in
  // its deps, so a fresh arrow per render invalidated it and re-rendered every
  // cell in the window on any re-render of this route.
  const renderItem = useCallback(
    ({ item, isVisible, isAutoplayActive }: InfiniteFeedRenderItemInfo) => (
      <View className={cinematic || listHeader ? 'px-2' : undefined}>
        <FeedCard
          cinematic={cinematic}
          item={item as UnifiedFeedItem}
          isVisible={isVisible}
          isAutoplayActive={isAutoplayActive}
          onBeforeNavigate={onBeforeNavigate}
        />
      </View>
    ),
    [cinematic, listHeader, onBeforeNavigate],
  );

  // Held between renders. The list builds its query key from cacheKey and
  // folds the loading and empty elements into its header: new ones on every
  // render re-subscribed its listeners and rebuilt the header each time.
  const cacheKey = useMemo(() => ["profile-feed-type", address ?? "", postType], [address, postType]);
  const loadingComponent = useMemo(
    () => <ProfilePostsLoading cinematic={cinematic} inset={8} />,
    [cinematic],
  );
  const emptyComponent = useMemo(
    () => (
      <ProfileEmptyState
        kind={emptyKind}
        title={emptyTitle ?? _copy("copy.f9a83d6ac749", { defaultValue: "No audio yet" })}
        subtitle={emptySubtitle}
      />
    ),
    [emptyKind, emptyTitle, emptySubtitle, _copy],
  );

  return (
    <ProfileFeedOriginContext.Provider value={feedSource}>
    <View className={`flex-1 ${listHeader ? '' : 'px-2'}`}>
      <InfiniteFeed
        listRef={listRef}
        insideNavigatorScreen={false}
        cacheKey={cacheKey}
        fetchPage={fetchPage}
        pageSize={10}
        endReachedThreshold={FEED_PAGE_LEAD}
        isSignedIn={isSignedIn}
        contentContainerStyle={{ paddingBottom: TAB_BAR_PAGE_END, paddingTop: listHeader ? 0 : 8 }}
        enableBackToTop={false}
        onScroll={onScroll}
        headerComponent={listHeader}
        loadingComponent={loadingComponent}
        emptyComponent={emptyComponent}
        // isVisible must be forwarded or FeedCard falls back to its own
        // `true` default and every windowed row attaches a video player.
        renderItem={renderItem}
      />
    </View>
    </ProfileFeedOriginContext.Provider>
  );
};

// Memoised: the tabs component re-renders while you scroll (its tab bar pins
// and unpins); that should not rebuild this tab and its list.
export default React.memo(ProfileFeedTypeRoute);
